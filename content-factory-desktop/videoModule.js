/**
 * AI 视频模块
 *
 * 链路：文字分镜（百炼文本模型）→ 视频片段（wan3.0-video）
 *       → 配音（qwen-audio-3.0-tts-plus）→ FFmpeg 合成 1080×1920 MP4
 *
 * 设计约定：
 * - 视频任务必须异步执行：/v1/videos 提交后轮询 /v1/videos/{id}，
 *   不能复用 start.js 里同步缓冲的 /api/llm 代理。
 * - 所有生成物保存在仓库根目录 workspace\videos\jobs\<jobId>\；
 *   该目录已在 .gitignore 中忽略，不提交；不把本地绝对路径返回给前端。
 * - 视频/配音都是付费调用；UI 默认提供「试跑 1 个镜头」，完整生成由用户确认。
 * - 最终成片默认烧录「AI 生成 · 非实景画面」角标；发布仍由用户手动完成。
 *
 * 环境变量：
 *   CF_VIDEO_MODEL       默认 bailian-token-plan/wan3.0-video
 *   CF_TTS_MODEL         默认 bailian-token-plan/qwen-audio-3.0-tts-plus
 *   CF_VIDEO_SIZE        默认 720x1280
 *   CF_VIDEO_SECONDS     默认 5
 *   CF_VIDEO_TIMEOUT_MS  默认 20 分钟
 *   CF_GATEWAY_URL       默认 http://127.0.0.1:3425
 *   CF_VIDEO_DIR         默认仓库根目录/workspace/videos
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const ffmpegPath = require('ffmpeg-static');
const ffprobePath = require('ffprobe-static').path;
const characters = require('./characterModule');

// 项目可能跑在 Node 16（没有全局 fetch / AbortSignal.timeout），统一兜底
const fetchImpl = globalThis.fetch || require('node-fetch');

async function fetchWithTimeout(url, options = {}, timeoutMs = 60000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// 默认放在代码 workspace 下，方便直接打开检查；可用 CF_VIDEO_DIR 覆盖
const DATA_DIR = process.env.CF_VIDEO_DIR
  ? path.resolve(process.env.CF_VIDEO_DIR)
  : path.join(__dirname, '..', 'workspace', 'videos');
const JOBS_DIR = path.join(DATA_DIR, 'jobs');
fs.mkdirSync(JOBS_DIR, { recursive: true });

const GATEWAY = process.env.CF_GATEWAY_URL || 'http://127.0.0.1:3425';
const VIDEO_MODEL = process.env.CF_VIDEO_MODEL || 'bailian-token-plan/wan3.0-video';
const TTS_MODEL = process.env.CF_TTS_MODEL || 'bailian-token-plan/qwen-audio-3.0-tts-plus';
const VIDEO_SIZE = process.env.CF_VIDEO_SIZE || '720x1280';
const VIDEO_SECONDS = Number(process.env.CF_VIDEO_SECONDS) || 5;
const VIDEO_TIMEOUT_MS = Number(process.env.CF_VIDEO_TIMEOUT_MS) || 20 * 60 * 1000;
const TTS_TIMEOUT_MS = Number(process.env.CF_TTS_TIMEOUT_MS) || 120000;
const LLM_TIMEOUT_MS = Number(process.env.CF_LLM_TIMEOUT_MS) || 180000;
const MAX_SCENES = 6;

const LLM_MODEL_MAP = {
  'qwen4-max': 'bailian-token-plan/qwen4-max[1m]',
  'deepseek-flash': 'bailian-token-plan/deepseek-v4.1-flash[1m]',
};

const jobs = new Map();
const saveChains = new Map();
let loaded = null;

function nowIso() {
  return new Date().toISOString();
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function clampText(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

function publicJob(job) {
  const clone = JSON.parse(JSON.stringify(job));
  delete clone.dir;
  for (const scene of clone.scenes || []) {
    delete scene.audioPath;
    delete scene.videoPath;
    delete scene.taskId;
  }
  return clone;
}

function saveJob(job) {
  const snapshot = publicJob(job);
  snapshot.updatedAt = nowIso();
  job.updatedAt = snapshot.updatedAt;
  jobs.set(job.id, job);
  const previous = saveChains.get(job.id) || Promise.resolve();
  const next = previous
    .catch(() => {})
    .then(() => fsp.writeFile(path.join(job.dir, 'job.json'), JSON.stringify(snapshot, null, 2), 'utf8'));
  saveChains.set(job.id, next);
  next.then(
    () => { if (saveChains.get(job.id) === next) saveChains.delete(job.id); },
    () => { if (saveChains.get(job.id) === next) saveChains.delete(job.id); },
  );
  return next;
}

async function loadJobs() {
  if (loaded) return loaded;
  loaded = (async () => {
    let names = [];
    try {
      names = await fsp.readdir(JOBS_DIR);
    } catch {
      return;
    }
    for (const name of names) {
      const dir = path.join(JOBS_DIR, name);
      const file = path.join(dir, 'job.json');
      try {
        const job = JSON.parse(await fsp.readFile(file, 'utf8'));
        job.dir = dir;
        if (job.status === 'running' || job.status === 'queued' || job.status === 'composing') {
          job.status = 'failed';
          job.step = '已中断';
          job.error = '服务重启，任务已中断。请重新生成。';
          job.updatedAt = nowIso();
          await fsp.writeFile(file, JSON.stringify(publicJob(job), null, 2), 'utf8');
        }
        jobs.set(job.id, job);
      } catch {
        // 单个任务文件损坏时忽略，不影响其他任务
      }
    }
  })();
  return loaded;
}

function readError(json, fallback) {
  return json?.error?.message || json?.error || json?.message || fallback;
}

async function fetchJson(url, options = {}, timeoutMs = 60000) {
  const resp = await fetchWithTimeout(url, options, timeoutMs);
  const raw = await resp.text();
  let json = null;
  try {
    json = raw ? JSON.parse(raw) : null;
  } catch {
    // 非 JSON 错误在下面统一处理
  }
  if (!resp.ok) {
    throw new Error(readError(json, `接口返回 HTTP ${resp.status}`));
  }
  if (!json) throw new Error('接口没有返回 JSON');
  return json;
}

function extractJson(text) {
  const raw = String(text || '').trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : raw;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('模型没有返回有效的 JSON 分镜');
  return JSON.parse(candidate.slice(start, end + 1));
}

async function callLlm(messages, model, apiKey, maxTokens = 4000) {
  const modelId = LLM_MODEL_MAP[model] || LLM_MODEL_MAP['qwen4-max'];
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey || 'magpie'}`,
  };
  const base = {
    model: modelId,
    messages,
    temperature: 0.8,
    max_tokens: maxTokens,
  };
  let resp = await fetchWithTimeout(`${GATEWAY}/v1/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ ...base, response_format: { type: 'json_object' } }),
  }, LLM_TIMEOUT_MS);
  let raw = await resp.text();
  if (!resp.ok && resp.status === 400) {
    // 有些模型不支持 response_format，去掉后重试一次
    resp = await fetchWithTimeout(`${GATEWAY}/v1/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify(base),
    }, LLM_TIMEOUT_MS);
    raw = await resp.text();
  }
  let json = null;
  try {
    json = raw ? JSON.parse(raw) : null;
  } catch {
    // 下面统一报错
  }
  if (!resp.ok) throw new Error(readError(json, `分镜接口返回 HTTP ${resp.status}`));
  const content = json?.choices?.[0]?.message?.content;
  if (!content) throw new Error('分镜接口没有返回内容');
  return content;
}

function characterBrief(character) {
  if (!character || !character.appearance) return '';
  return `
【固定角色】
- 角色名：${character.name}
- 形象：${character.appearance}
- 性格与口吻：${character.personality || '按主题自然发挥'}
- 所有镜头必须是同一个角色，毛色、体型、项圈、耳朵等识别点不能变
- 每个 visualPrompt 开头先原样带上上面这段形象描述，再写这个镜头的动作和环境
`;
}

function withCharacter(prompt, character) {
  const text = String(prompt || '').trim();
  if (!character || !character.appearance) return text;
  const marker = character.appearance.slice(0, 12);
  if (text.includes(marker)) return text;
  return `${character.appearance}。${text}`;
}

function withCharacters(prompt, characterList) {
  const text = String(prompt || '').trim();
  const missing = (characterList || []).filter(character => {
    if (!character?.appearance) return false;
    return !text.includes(character.appearance.slice(0, 12));
  });
  if (!missing.length) return text;
  return `${missing.map(character => character.appearance).join('。')}。${text}`;
}

function buildPlanPrompt(topic, tone, sceneCount, character) {
  return `请为下面这个短视频主题写一份竖屏分镜脚本。

【主题】${topic}
【口吻】${tone}
【镜头数量】${sceneCount} 个
【每个镜头时长】5 秒
${characterBrief(character)}

要求：
- 只输出 JSON，不要 Markdown，不要解释
- 结构必须是：
{
  "title": "12-24 字的视频标题",
  "summary": "一句话说明这条视频讲什么",
  "scenes": [
    {
      "title": "镜头小标题",
      "narration": "这个镜头的口播，18-30 个汉字，口语，像跟朋友说话",
      "visualPrompt": "这个镜头的写实画面描述，要能直接交给视频模型；不出现任何文字、字幕、logo、水印；不出现清晰可辨认的人物正脸，优先用背影、手部、环境或局部虚化",
      "caption": "屏幕字幕，12-18 个汉字"
    }
  ]
}
- 开头要有钩子，结尾要有落点，整体讲一件具体的事，不要空泛
- 不要编造具体人物、数据、新闻事件；不确定的内容不要写
- 不要写“家人们”“谁懂啊”“绝绝子”这类网络套话
- narration 和 caption 必须使用简体中文`;
}

function cleanNarration(text) {
  return String(text || '')
    .replace(/[（(][^（）()]{0,30}[）)]/g, '')
    .replace(/(^|[。！？；\n])\s*[^：:。！？\n]{1,6}[：:]\s*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizePlan(parsed, fallbackTitle, tone, sceneCount, character) {
  const scenes = (Array.isArray(parsed.scenes) ? parsed.scenes : [])
    .slice(0, sceneCount)
    .map((scene, index) => {
      const rawPrompt = clampText(scene.visualPrompt, 900);
      return {
        id: `s${index + 1}`,
        title: clampText(scene.title, 40) || `镜头 ${index + 1}`,
        narration: cleanNarration(clampText(scene.narration, 120)),
        caption: clampText(scene.caption, 40),
        visualPrompt: rawPrompt ? withCharacter(rawPrompt, character) : '',
        duration: 5,
      };
    })
    .filter(scene => scene.narration && scene.visualPrompt);
  if (scenes.length < 2) throw new Error('模型返回的镜头太少，请重新生成');
  return {
    title: clampText(parsed.title, 60) || fallbackTitle,
    summary: clampText(parsed.summary, 160),
    tone,
    scenes,
  };
}

async function generatePlan(body = {}) {
  const topic = clampText(body.topic, 200);
  if (topic.length < 2) throw new Error('先写一个视频主题');
  const tone = clampText(body.tone, 20) || '生活口播';
  const sceneCount = Math.max(3, Math.min(MAX_SCENES, Number(body.sceneCount) || 4));
  const model = body.model === 'qwen4-max' ? 'qwen4-max' : 'deepseek-flash';
  const character = body.characterId ? await characters.getCharacter(body.characterId) : null;
  const content = await callLlm([
    {
      role: 'system',
      content: '你是短视频编导，擅长把普通人的生活话题拆成可拍摄的竖屏分镜。只输出合法 JSON，不要输出 Markdown 代码块。',
    },
    { role: 'user', content: buildPlanPrompt(topic, tone, sceneCount, character) },
  ], model, body.apiKey);
  return normalizePlan(extractJson(content), topic, tone, sceneCount, character);
}

function buildScriptPlanPrompt(script, sceneCount, character) {
  return `请把下面这个剧本拆成 ${sceneCount} 个竖屏短视频镜头，每个镜头 5 秒。

【剧本】
${script}
${characterBrief(character)}

只输出 JSON：
{
  "title": "12-24 字的视频标题",
  "summary": "一句话说明这条视频讲什么",
  "scenes": [
    {
      "title": "镜头小标题",
      "narration": "这个镜头要说的口播/台词，18-35 个汉字，尽量沿用剧本原话，必要时压缩",
      "visualPrompt": "这个镜头的写实画面描述，要能直接交给视频模型；写清主体、动作、环境、光线；不出现任何文字、字幕、logo、水印；不出现清晰可辨认的人物正脸，优先用背影、手部、环境或局部虚化",
      "caption": "屏幕字幕，12-18 个汉字"
    }
  ]
}

要求：
- 严格按剧本的叙事顺序拆镜头，不要新增剧本没有的事件、人物、数据或台词
- 保留剧本的关键台词、情绪和转折；如果剧本是对话，narration 用最能推进剧情的几句
- narration 会被直接送进 TTS 朗读：不要出现“店员：”“他：”“旁白：”这类说话人标签，不要写括号里的动作/表情提示，把对白改写成自然的口播句子
- 每个镜头只讲一个动作或一个情绪点，画面要具体可拍
- 镜头之间要有连贯性：同一场景的人物、服装、光线保持一致
- 开头镜头要有钩子，结尾镜头要有落点
- 不要写“家人们”“谁懂啊”“绝绝子”这类网络套话
- narration 和 caption 必须使用简体中文`;
}

async function generatePlanFromScript(body = {}) {
  const script = String(body.script || '').trim();
  if (script.length < 30) throw new Error('剧本内容太短，先在「剧本」里写或上传一段');
  if (script.length > 16000) throw new Error('剧本太长（超过 1.6 万字），请先精简或分段处理');
  const sceneCount = Math.max(3, Math.min(MAX_SCENES, Number(body.sceneCount) || 4));
  const model = body.model === 'qwen4-max' ? 'qwen4-max' : 'deepseek-flash';
  const fallbackTitle = clampText(body.title, 60) || '剧本改编视频';
  const character = body.characterId ? await characters.getCharacter(body.characterId) : null;
  const content = await callLlm([
    {
      role: 'system',
      content: '你是短视频编导，擅长把已有剧本拆成可拍摄、适合 AI 视频模型的竖屏分镜。只输出合法 JSON，不要输出 Markdown 代码块。不要改掉剧本的核心事实和台词。',
    },
    { role: 'user', content: buildScriptPlanPrompt(script, sceneCount, character) },
  ], model, body.apiKey, 10000);
  return normalizePlan(extractJson(content), fallbackTitle, '剧本改编', sceneCount, character);
}

function buildVideoPrompt(scene, referenceCount = 0) {
  let referenceHint = '';
  if (referenceCount > 1) {
    referenceHint = '以参考图1和参考图2中的两只狗为唯一主角，保持它们各自的脸型、毛色、体型和项圈完全一致，不要串换形象。';
  } else if (referenceCount === 1) {
    referenceHint = '以参考图中的这只狗为唯一主角，保持它的脸型、毛色、体型和项圈完全一致。';
  }
  return `${referenceHint}${scene.visualPrompt}。竖屏 9:16 构图，真实生活纪实摄影风格，镜头稳定，自然光，浅景深，画面干净；不要出现任何文字、字幕、logo、水印；不要出现清晰可辨认的人物正脸；不要出现血腥、暴力、擦边内容。`;
}

/**
 * 把角色主参考图压成 720px 宽的 JPEG，再转成 data URI。
 * /v1/videos 的图生视频字段是 input_reference（不是 image）。
 */
async function buildReferenceDataUri(character, workDir) {
  if (!character?.id || !character.primaryImage) return null;
  const source = characters.resolveImagePath(character.id, character.primaryImage);
  if (!source || !fs.existsSync(source)) return null;
  const outFile = path.join(workDir, `reference-${character.id}.jpg`);
  await runProcess(ffmpegPath, [
    '-y',
    '-i', source,
    '-vf', 'scale=720:-2:flags=lanczos',
    '-q:v', '3',
    '-frames:v', '1',
    outFile,
  ]);
  const buffer = await fsp.readFile(outFile);
  if (!buffer.length) return null;
  return `data:image/jpeg;base64,${buffer.toString('base64')}`;
}

async function createVideoTask(prompt, seconds, referenceDataUris) {
  const references = (Array.isArray(referenceDataUris) ? referenceDataUris : [referenceDataUris])
    .filter(Boolean);
  const body = {
    model: VIDEO_MODEL,
    prompt,
    size: VIDEO_SIZE,
    seconds: String(seconds || VIDEO_SECONDS),
  };
  if (references.length > 1) body.reference_images = references;
  else if (references.length === 1) body.input_reference = references[0];
  const json = await fetchJson(`${GATEWAY}/v1/videos`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer magpie',
    },
    body: JSON.stringify(body),
  }, 60000);
  const taskId = json.id || json.data?.id || json.video_id || json.task_id;
  if (!taskId) {
    const url = json.url || json.data?.url || json.output?.url;
    if (url) return { url };
    throw new Error('视频接口没有返回任务 ID');
  }
  return { taskId, json };
}

function videoUrlFromInfo(info) {
  return info?.url
    || info?.video_url
    || info?.output?.url
    || info?.output?.video_url
    || info?.data?.url
    || info?.data?.video_url
    || info?.result?.url
    || info?.result?.video_url
    || null;
}

async function pollVideoTask(taskId, onProgress) {
  const deadline = Date.now() + VIDEO_TIMEOUT_MS;
  let lastProgress = 0;
  while (Date.now() < deadline) {
    await sleep(3000);
    const info = await fetchJson(`${GATEWAY}/v1/videos/${encodeURIComponent(taskId)}`, {
      headers: { Authorization: 'Bearer magpie' },
    }, 60000);
    const status = String(info.status || info.data?.status || '').toLowerCase();
    const progress = Number(info.progress ?? info.data?.progress ?? 0);
    if (progress > lastProgress) {
      lastProgress = progress;
      onProgress?.(Math.min(70, Math.round(progress * 0.7)), `视频生成中 ${Math.round(progress)}%`);
    } else {
      onProgress?.(undefined, '视频生成中…');
    }
    if (['completed', 'succeeded', 'success'].includes(status)) return info;
    if (['failed', 'error', 'cancelled', 'canceled'].includes(status)) {
      throw new Error(readError(info.error ? { error: info.error } : info, '视频生成失败'));
    }
  }
  throw new Error('视频生成超时（20 分钟）');
}

async function downloadToFile(url, filePath) {
  const fullUrl = url.startsWith('http') ? url : `${GATEWAY}${url.startsWith('/') ? '' : '/'}${url}`;
  const resp = await fetchWithTimeout(fullUrl, {
    headers: { Authorization: 'Bearer magpie' },
  }, 300000);
  if (!resp.ok) throw new Error(`下载视频失败（HTTP ${resp.status}）`);
  const buffer = Buffer.from(await resp.arrayBuffer());
  if (buffer.length < 1024) throw new Error('下载到的视频文件为空');
  await fsp.writeFile(filePath, buffer);
}

async function downloadVideoContent(taskId, filePath) {
  const resp = await fetchWithTimeout(`${GATEWAY}/v1/videos/${encodeURIComponent(taskId)}/content`, {
    headers: { Authorization: 'Bearer magpie' },
  }, 300000);
  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    throw new Error(text ? `下载视频失败：${text.slice(0, 200)}` : `下载视频失败（HTTP ${resp.status}）`);
  }
  const buffer = Buffer.from(await resp.arrayBuffer());
  if (buffer.length < 1024) throw new Error('下载到的视频文件为空');
  await fsp.writeFile(filePath, buffer);
}

async function generateVideoClip(scene, outFile, onProgress, referenceDataUris) {
  const references = (Array.isArray(referenceDataUris) ? referenceDataUris : [referenceDataUris])
    .filter(Boolean);
  const created = await createVideoTask(buildVideoPrompt(scene, references.length), VIDEO_SECONDS, references);
  onProgress?.(8, '已提交视频任务');
  if (created.url) {
    onProgress?.(60, '正在下载视频');
    await downloadToFile(created.url, outFile);
    return;
  }
  const info = await pollVideoTask(created.taskId, onProgress);
  const url = videoUrlFromInfo(info);
  if (url) {
    onProgress?.(75, '正在下载视频');
    await downloadToFile(url, outFile);
  } else {
    onProgress?.(75, '正在下载视频');
    await downloadVideoContent(created.taskId, outFile);
  }
}

async function synthesizeSpeech(text, outFile, pitch = 1) {
  const factor = Number(pitch);
  const shifted = Number.isFinite(factor)
    && factor >= 0.7
    && factor <= 1.3
    && Math.abs(factor - 1) > 0.01;
  const target = shifted ? `${outFile}.raw.mp3` : outFile;
  const resp = await fetchWithTimeout(`${GATEWAY}/v1/audio/speech`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer magpie',
    },
    body: JSON.stringify({
      model: TTS_MODEL,
      input: text,
      response_format: 'mp3',
    }),
  }, TTS_TIMEOUT_MS);
  const buffer = Buffer.from(await resp.arrayBuffer());
  const contentType = String(resp.headers.get('content-type') || '').toLowerCase();
  if (!resp.ok) {
    let message = `配音接口返回 HTTP ${resp.status}`;
    try {
      message = readError(JSON.parse(buffer.toString('utf8')), message);
    } catch {
      // 保持默认错误
    }
    throw new Error(message);
  }
  if (contentType.includes('audio') || (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33)) {
    await fsp.writeFile(target, buffer);
    if (shifted) await shiftPitch(target, outFile, factor);
    return;
  }
  // 兼容网关返回 JSON / base64 音频的情况
  let json = null;
  try {
    json = JSON.parse(buffer.toString('utf8'));
  } catch {
    // 下面统一报错
  }
  const audio = json?.data?.[0]?.b64_json || json?.audio || json?.data;
  if (typeof audio !== 'string') throw new Error('配音接口没有返回音频');
  await fsp.writeFile(target, Buffer.from(audio, 'base64'));
  if (shifted) await shiftPitch(target, outFile, factor);
}

/**
 * 用 ffmpeg 做变调：asetrate 改变音高和速度，再用 atempo 把时长拉回来。
 * 仅用于同一 TTS 音色下区分不同角色；失败时回退原始配音，不影响任务。
 */
async function shiftPitch(input, output, factor) {
  try {
    const rate = await probeSampleRate(input);
    await runProcess(ffmpegPath, [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-i', input,
      '-af', `asetrate=${rate}*${factor},aresample=${rate},atempo=${(1 / factor).toFixed(4)}`,
      '-c:a', 'libmp3lame', '-b:a', '128k',
      output,
    ]);
  } catch (err) {
    console.warn('[配音] 变调失败，使用原始音色:', err?.message || err);
    await fsp.copyFile(input, output).catch(() => {});
  } finally {
    await fsp.unlink(input).catch(() => {});
  }
}

async function probeSampleRate(filePath) {
  try {
    const { stdout } = await runProcess(ffprobePath, [
      '-v', 'error',
      '-select_streams', 'a:0',
      '-show_entries', 'stream=sample_rate',
      '-of', 'default=nw=1:nk=1',
      filePath,
    ]);
    const value = Number(String(stdout).trim());
    return Number.isFinite(value) && value > 0 ? value : 44100;
  } catch {
    return 44100;
  }
}

function runProcess(bin, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      cwd: options.cwd,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk.toString(); });
    child.stderr.on('data', chunk => { stderr += chunk.toString(); });
    child.on('error', reject);
    child.on('close', code => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error((stderr || stdout || `进程退出码 ${code}`).trim().slice(-1200)));
    });
  });
}

async function probeDuration(filePath) {
  try {
    const { stdout } = await runProcess(ffprobePath, [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=nw=1:nk=1',
      filePath,
    ]);
    const value = Number(String(stdout).trim());
    return Number.isFinite(value) && value > 0 ? value : VIDEO_SECONDS;
  } catch {
    return VIDEO_SECONDS;
  }
}

function assTime(seconds) {
  const total = Math.max(0, Number(seconds) || 0);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = Math.floor(total % 60);
  const centis = Math.round((total - Math.floor(total)) * 100);
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(Math.min(99, centis)).padStart(2, '0')}`;
}

function escapeAss(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/{/g, '\\{')
    .replace(/}/g, '\\}')
    .replace(/\r?\n/g, '\\N')
    .trim();
}

function wrapCaption(text, max = 16) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  // 优先在中文标点后断行；没有标点时再按字数硬切，避免字幕正好卡在词中间
  const parts = clean.split(/(?<=[，。！？；：、])/).filter(Boolean);
  const lines = [];
  let current = '';
  const pushLong = (part) => {
    let rest = part;
    while (rest.length > max) {
      lines.push(rest.slice(0, max));
      rest = rest.slice(max);
    }
    current = rest;
  };
  for (const part of parts) {
    if ((current + part).length <= max) {
      current += part;
    } else {
      if (current) lines.push(current);
      if (part.length > max) pushLong(part);
      else current = part;
    }
  }
  if (current) lines.push(current);
  if (lines.length <= 2) return lines;
  // 超过两行时把后面的内容并到第二行，宁可略长也不丢字幕
  return [lines[0], lines.slice(1).join('')];
}

function buildAss(job, durations) {
  const total = durations.reduce((sum, value) => sum + value, 0);
  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'PlayResX: 1080',
    'PlayResY: 1920',
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: Caption,Microsoft YaHei,54,&H00FFFFFF,&H00FFFFFF,&H80000000,&H80000000,0,0,0,0,100,100,0,0,1,3,0,2,60,60,150,1',
    'Style: Label,Microsoft YaHei,26,&H00FFFFFF,&H00FFFFFF,&HCC000000,&HCC000000,0,0,0,0,100,100,0,0,3,6,0,7,36,36,36,1',
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  let cursor = 0;
  job.scenes.forEach((scene, index) => {
    const duration = durations[index];
    const captionLines = job.captions === false ? [] : wrapCaption(scene.caption || scene.narration);
    if (captionLines.length) {
      const caption = captionLines.map(escapeAss).join('\\N');
      header.push(`Dialogue: 0,${assTime(cursor)},${assTime(cursor + duration)},Caption,,0,0,0,,${caption}`);
    }
    cursor += duration;
  });
  if (job.aiLabel !== false) {
    header.push(`Dialogue: 0,${assTime(0)},${assTime(Math.max(1, total))},Label,,0,0,0,,${escapeAss('AI 生成 · 非实景画面')}`);
  }
  return header.join('\n');
}

async function normalizeClip(clipPath, outPath, duration) {
  await runProcess(ffmpegPath, [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-stream_loop', '-1',
    '-i', clipPath,
    '-t', String(duration),
    '-vf', 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,setsar=1',
    '-an',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
    '-pix_fmt', 'yuv420p',
    outPath,
  ]);
}

async function normalizeAudio(audioPath, outPath, duration) {
  if (!audioPath) {
    await runProcess(ffmpegPath, [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi',
      '-i', 'anullsrc=r=48000:cl=stereo',
      '-t', String(duration),
      '-c:a', 'pcm_s16le',
      outPath,
    ]);
    return;
  }
  await runProcess(ffmpegPath, [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-i', audioPath,
    '-af', `apad,atrim=0:${duration},aresample=48000`,
    '-ac', '2',
    '-c:a', 'pcm_s16le',
    outPath,
  ]);
}

async function composeVideo(job) {
  const workDir = path.join(job.dir, 'work');
  await fsp.mkdir(workDir, { recursive: true });
  const durations = [];
  const videoList = [];
  const audioList = [];

  for (let i = 0; i < job.scenes.length; i += 1) {
    const scene = job.scenes[i];
    const duration = Math.max(3, Math.min(20, Number(scene.duration) || VIDEO_SECONDS));
    durations.push(duration);
    const clipName = `clip-${String(i + 1).padStart(2, '0')}.mp4`;
    const audioName = `audio-${String(i + 1).padStart(2, '0')}.wav`;
    const clipPath = path.join(workDir, clipName);
    const audioPath = path.join(workDir, audioName);
    await normalizeClip(scene.videoPath, clipPath, duration);
    await normalizeAudio(scene.audioPath, audioPath, duration);
    videoList.push(`file 'work/${clipName}'`);
    audioList.push(`file 'work/${audioName}'`);
    job.progress = Math.min(94, 82 + Math.round(((i + 1) / job.scenes.length) * 12));
    job.step = `合成镜头 ${i + 1}/${job.scenes.length}`;
    await saveJob(job);
  }

  await fsp.writeFile(path.join(job.dir, 'video-list.txt'), `${videoList.join('\n')}\n`, 'utf8');
  await fsp.writeFile(path.join(job.dir, 'audio-list.txt'), `${audioList.join('\n')}\n`, 'utf8');
  await fsp.writeFile(path.join(job.dir, 'captions.ass'), buildAss(job, durations), 'utf8');

  const baseArgs = [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'concat', '-safe', '0', '-i', 'video-list.txt',
    '-f', 'concat', '-safe', '0', '-i', 'audio-list.txt',
  ];
  const outputArgs = [
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '128k',
    '-shortest', '-movflags', '+faststart',
    'final.mp4',
  ];
  try {
    await runProcess(ffmpegPath, [...baseArgs, '-vf', 'subtitles=captions.ass', ...outputArgs], { cwd: job.dir });
  } catch (err) {
    job.warning = `字幕烧录失败，已输出无字幕版本：${String(err.message || err).slice(0, 200)}`;
    await runProcess(ffmpegPath, [...baseArgs, ...outputArgs], { cwd: job.dir });
  }
  return path.join(job.dir, 'final.mp4');
}

async function pool(items, limit, worker) {
  let index = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const current = index;
      index += 1;
      if (current >= items.length) return;
      await worker(items[current], current);
    }
  });
  await Promise.all(runners);
}

async function runJob(job) {
  try {
    job.status = 'running';
    job.step = '生成配音';
    job.progress = 2;
    await saveJob(job);

    await pool(job.scenes, 3, async (scene) => {
      if (job.cancelled) throw new Error('任务已取消');
      scene.status = 'audio';
      scene.progress = 8;
      job.step = `配音 · ${scene.title}`;
      await saveJob(job);
      const audioFile = path.join(job.dir, `audio-${scene.id}.mp3`);
      await synthesizeSpeech(scene.narration, audioFile, scene.voicePitch);
      if (job.cancelled) throw new Error('任务已取消');
      const audioDuration = await probeDuration(audioFile);
      scene.audioPath = audioFile;
      scene.audioUrl = `/api/video/files/${job.id}/audio-${scene.id}.mp3`;
      scene.duration = Math.max(VIDEO_SECONDS, Math.min(15, Math.ceil(audioDuration + 0.4)));
      scene.status = 'pending';
      scene.progress = 22;
      await saveJob(job);
    });

    job.step = '生成视频片段';
    await saveJob(job);

    // 图生视频：单角色传 input_reference，双角色传 reference_images 数组，锁住各自长相。
    const characterIds = Array.isArray(job.characterIds) && job.characterIds.length
      ? job.characterIds
      : (job.characterId ? [job.characterId] : []);
    const referenceDataUris = [];
    const referenceImages = [];
    for (const id of characterIds) {
      const character = await characters.getCharacter(id).catch(() => null);
      const uri = await buildReferenceDataUri(character, job.dir).catch(() => null);
      if (uri) {
        referenceDataUris.push(uri);
        referenceImages.push(character?.primaryImage || '');
      }
    }
    job.referenceImage = referenceImages.join(',');
    await saveJob(job);

    await pool(job.scenes, 2, async (scene) => {
      if (job.cancelled) throw new Error('任务已取消');
      scene.status = 'video';
      scene.progress = 26;
      job.step = `视频 · ${scene.title}`;
      await saveJob(job);
      const videoFile = path.join(job.dir, `clip-${scene.id}.mp4`);
      await generateVideoClip(scene, videoFile, (progress, step) => {
        if (typeof progress === 'number') scene.progress = Math.max(scene.progress || 0, Math.min(80, 20 + Math.round(progress * 0.75)));
        if (step) job.step = `${step} · ${scene.title}`;
        void saveJob(job);
      }, referenceDataUris);
      if (job.cancelled) throw new Error('任务已取消');
      scene.videoPath = videoFile;
      scene.videoUrl = `/api/video/files/${job.id}/clip-${scene.id}.mp4`;
      scene.status = 'done';
      scene.progress = 100;
      await saveJob(job);
    });

    if (job.cancelled) throw new Error('任务已取消');
    job.status = 'composing';
    job.step = '合成视频';
    job.progress = 84;
    await saveJob(job);
    await composeVideo(job);
    if (job.cancelled) throw new Error('任务已取消');
    job.finalUrl = `/api/video/files/${job.id}/final.mp4`;
    job.status = 'done';
    job.step = '完成';
    job.progress = 100;
    await saveJob(job);
  } catch (err) {
    job.status = job.cancelled ? 'cancelled' : 'failed';
    job.error = job.cancelled ? '任务已取消' : (err.message || '视频生成失败');
    job.step = job.cancelled ? '已取消' : '失败';
    for (const scene of job.scenes) {
      if (scene.status !== 'done') {
        scene.status = 'failed';
        scene.error = scene.error || job.error;
      }
    }
    await saveJob(job).catch(() => {});
  }
}

async function createJob(body = {}) {
  await loadJobs();
  const title = clampText(body.title, 60) || 'AI 视频';
  const requestedIds = Array.isArray(body.characterIds)
    ? body.characterIds
    : (body.characterId ? [body.characterId] : []);
  const characterIds = Array.from(new Set(
    requestedIds.map(id => String(id || '').trim()).filter(Boolean),
  )).slice(0, 2);
  const characterList = (await Promise.all(
    characterIds.map(id => characters.getCharacter(id).catch(() => null)),
  )).filter(Boolean);
  const character = characterList[0] || null;
  const rawScenes = Array.isArray(body.scenes) ? body.scenes.slice(0, MAX_SCENES) : [];
  if (!rawScenes.length) throw new Error('没有可生成的分镜');
  const scenes = rawScenes.map((scene, index) => {
    const narration = clampText(scene.narration, 120);
    const rawPrompt = clampText(scene.visualPrompt, 900);
    if (!narration) throw new Error(`第 ${index + 1} 个镜头缺少口播`);
    if (!rawPrompt) throw new Error(`第 ${index + 1} 个镜头缺少画面描述`);
    const visualPrompt = withCharacters(rawPrompt, characterList);
    const rawPitch = Number(scene.voicePitch);
    const voicePitch = Number.isFinite(rawPitch) ? Math.max(0.7, Math.min(1.3, rawPitch)) : 1;
    return {
      id: `s${index + 1}`,
      title: clampText(scene.title, 40) || `镜头 ${index + 1}`,
      narration,
      caption: clampText(scene.caption, 40) || narration.slice(0, 18),
      visualPrompt,
      voicePitch,
      duration: VIDEO_SECONDS,
      status: 'pending',
      progress: 0,
      videoUrl: null,
      audioUrl: null,
      error: null,
    };
  });
  const id = `v${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`;
  const dir = path.join(JOBS_DIR, id);
  await fsp.mkdir(dir, { recursive: true });
  const job = {
    id,
    title,
    characterId: character?.id || null,
    characterIds: characterList.map(item => item.id),
    characterName: characterList.map(item => item.name).join('、'),
    status: 'queued',
    step: '排队中',
    progress: 0,
    aiLabel: body.aiLabel !== false,
    captions: body.captions !== false,
    scenes,
    finalUrl: null,
    error: null,
    warning: null,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    dir,
  };
  await saveJob(job);
  void runJob(job);
  return publicJob(job);
}

async function getJob(id) {
  await loadJobs();
  const job = jobs.get(String(id || ''));
  return job ? publicJob(job) : null;
}

async function listJobs() {
  await loadJobs();
  return Array.from(jobs.values())
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .slice(0, 20)
    .map(publicJob);
}

async function cancelJob(id) {
  await loadJobs();
  const job = jobs.get(String(id || ''));
  if (!job) return null;
  if (!['queued', 'running', 'composing'].includes(job.status)) return publicJob(job);
  job.cancelled = true;
  job.status = 'cancelled';
  job.step = '已取消';
  job.error = '任务已取消';
  await saveJob(job);
  return publicJob(job);
}

async function sendVideoFile(req, res, jobId, name) {
  if (!/^[a-z0-9-]{4,40}$/i.test(jobId) || !/^[a-zA-Z0-9._-]+$/.test(name)) {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: '文件名不合法' }));
    return;
  }
  const job = await getJob(jobId);
  if (!job) {
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: '任务不存在' }));
    return;
  }
  const jobDir = path.join(JOBS_DIR, jobId);
  const filePath = path.resolve(jobDir, name);
  if (!filePath.startsWith(path.resolve(jobDir) + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: '禁止访问' }));
    return;
  }
  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: '文件不存在' }));
    return;
  }
  if (!stat.isFile()) {
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: '文件不存在' }));
    return;
  }
  const mime = {
    '.mp4': 'video/mp4',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.png': 'image/png',
    '.json': 'application/json; charset=utf-8',
  }[path.extname(name).toLowerCase()] || 'application/octet-stream';
  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match) {
      let start = match[1] ? Number(match[1]) : 0;
      let end = match[2] ? Number(match[2]) : stat.size - 1;
      if (!Number.isFinite(start) || start < 0) start = 0;
      if (!Number.isFinite(end) || end >= stat.size) end = stat.size - 1;
      if (start > end || start >= stat.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
        res.end();
        return;
      }
      res.writeHead(206, {
        'Content-Type': mime,
        'Content-Length': end - start + 1,
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Access-Control-Allow-Origin': '*',
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }
  }
  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache',
    'Access-Control-Allow-Origin': '*',
  });
  fs.createReadStream(filePath).pipe(res);
}

module.exports = {
  DATA_DIR,
  JOBS_DIR,
  generatePlan,
  generatePlanFromScript,
  createJob,
  getJob,
  listJobs,
  cancelJob,
  sendVideoFile,
};