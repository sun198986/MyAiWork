/**
 * 剧本模块
 *
 * - AI 初稿：给主题/类型/时长，生成可拍摄的竖屏短剧本
 * - AI 打磨：把当前剧本和用户建议交给模型，返回新版和修改说明
 * - 只负责文本，不直接生成视频；视频页可读取当前剧本再拆成分镜
 *
 * 环境变量沿用视频模块：
 *   CF_GATEWAY_URL  默认 http://127.0.0.1:3425
 */
const fetchImpl = globalThis.fetch || require('node-fetch');

const GATEWAY = process.env.CF_GATEWAY_URL || 'http://127.0.0.1:3425';
const LLM_TIMEOUT_MS = Number(process.env.CF_SCRIPT_TIMEOUT_MS) || 180000;
const MODEL_MAP = {
  'qwen4-max': 'bailian-token-plan/qwen4-max[1m]',
  'deepseek-flash': 'bailian-token-plan/deepseek-v4.1-flash[1m]',
};

async function fetchWithTimeout(url, options = {}, timeoutMs = 60000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function clampText(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

function readError(json, fallback) {
  return json?.error?.message || json?.error || json?.message || fallback;
}

function extractJson(text) {
  const raw = String(text || '').trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw;
  const start = candidate.indexOf('{');
  if (start < 0) throw new Error('模型没有返回 JSON 对象');
  let depth = 0;
  let inString = false;
  let escaped = false;
  let end = -1;
  for (let index = start; index < candidate.length; index += 1) {
    const char = candidate[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
    } else if (char === '{') {
      depth += 1;
    } else if (char === '}') {
      depth -= 1;
      if (depth === 0) {
        end = index;
        break;
      }
    }
  }
  if (end < 0) throw new Error('模型返回的 JSON 不完整（可能被截断）');
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch (err) {
    throw new Error(`模型返回的 JSON 无法解析：${err.message}`);
  }
}

async function callLlm(system, user, model, apiKey, maxTokens = 8000, temperature = 0.8) {
  const modelId = MODEL_MAP[model] || MODEL_MAP['deepseek-flash'];
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey || 'magpie'}`,
  };
  const base = {
    model: modelId,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    max_tokens: maxTokens,
    temperature,
  };
  let resp = await fetchWithTimeout(`${GATEWAY}/v1/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ ...base, response_format: { type: 'json_object' } }),
  }, LLM_TIMEOUT_MS);
  let raw = await resp.text();
  if (!resp.ok && resp.status === 400) {
    // 部分模型不支持 response_format，去掉后重试一次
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
  if (!resp.ok) throw new Error(readError(json, `剧本接口返回 HTTP ${resp.status}`));
  const content = json?.choices?.[0]?.message?.content;
  if (!content) throw new Error('剧本接口没有返回内容');
  return {
    content,
    finishReason: json?.choices?.[0]?.finish_reason || '',
  };
}

/**
 * 模型偶尔会把 JSON 写截断，或者返回一段解释文字。
 * 第一次解析失败时，用更高的 token 上限和更严格的 JSON 指令重试一次。
 */
async function requestJson({ system, user, model, apiKey, maxTokens, temperature, label }) {
  let lastError = null;
  let lastFinishReason = '';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const retryUser = attempt === 0
      ? user
      : `${user}\n\n上一次输出没有形成完整 JSON，可能被截断了。请重新输出一个完整、合法的 JSON 对象：所有字符串用双引号，不要输出 Markdown 代码块，不要省略结尾的大括号。`;
    const tokens = attempt === 0
      ? maxTokens
      : Math.min(32000, Math.round(maxTokens * 1.35));
    let finishReason = '';
    try {
      const result = await callLlm(
        system,
        retryUser,
        model,
        apiKey,
        tokens,
        attempt === 0 ? temperature : Math.min(temperature, 0.55),
      );
      finishReason = result.finishReason;
      return extractJson(result.content);
    } catch (err) {
      lastError = err;
      lastFinishReason = finishReason;
      console.warn(`[剧本] ${label}第 ${attempt + 1} 次没有拿到有效 JSON`, {
        model,
        finishReason,
        error: err.message,
      });
    }
  }
  const reason = lastError?.message || '未知错误';
  const finish = lastFinishReason ? `（finish_reason=${lastFinishReason}）` : '';
  throw new Error(`${label}失败：${reason}${finish}。模型这次没有按 JSON 返回，已自动重试一次；请再点一次或换一个模型。`);
}

function normalizeResult(parsed, fallbackTitle, includeChanges = false) {
  const title = clampText(parsed.title, 60) || fallbackTitle;
  const content = String(parsed.content || '').trim().slice(0, 16000);
  if (content.length < 20) throw new Error('模型返回的剧本太短，请重试');
  const result = { title, content };
  if (includeChanges) {
    result.changes = (Array.isArray(parsed.changes) ? parsed.changes : [])
      .map(item => clampText(item, 120))
      .filter(Boolean)
      .slice(0, 8);
  } else {
    result.notes = (Array.isArray(parsed.notes) ? parsed.notes : [])
      .map(item => clampText(item, 120))
      .filter(Boolean)
      .slice(0, 8);
  }
  return result;
}

const DRAFT_SYSTEM = `你是短视频编剧，擅长写 9:16 竖屏、可直接拍摄或口播的短剧本。
你只输出合法 JSON，不要输出 Markdown 代码块，不要解释 JSON 以外的内容。
剧本要具体、有画面、有口语感，不写空泛的抒情和口号。
不编造真实人物、机构、数据、新闻；不确定的事实不要写。`;

function buildDraftPrompt(topic, genre, duration) {
  return `请根据下面的信息写一个短视频剧本初稿。

【主题】${topic}
【类型】${genre}
【目标时长】${duration}

只输出这个 JSON 结构：
{
  "title": "12-24 字的剧本标题",
  "content": "完整剧本正文，用分场格式写",
  "notes": ["这条剧本的创作说明", "拍摄时要注意的点"]
}

content 必须按下面的分场格式写，场次按内容需要安排：
场景 1｜地点/时间
画面：具体能看到什么，人物在做什么
声音：环境声/音乐提示（可选）
台词/旁白：谁说的、怎么说；没有台词就写旁白
场景 2｜……

要求：
- 开头 3 秒就要有钩子，别从背景介绍开始
- 总时长控制在 ${duration} 左右，台词量按正常口播速度估算
- 台词像真人说话，句子短，少用书面语和形容词堆砌
- 画面描述要能直接交给摄影/视频模型，写清主体、动作、环境、光线
- 剧情类要有冲突或转折；口播类要有一个具体的生活细节
- 不要写“家人们”“谁懂啊”“绝绝子”这类网络套话
- 不要写拍摄预算、演员调度、镜头焦段等制作说明，除非用户主题明确要求
- notes 用 2-4 条说清楚剧本思路和需要用户确认的地方`;
}

const POLISH_SYSTEM = `你是短视频编剧和剧本医生，擅长在保留作者原意和事实的前提下，把剧本改得更好看、更好拍。
你只输出合法 JSON，不要输出 Markdown 代码块，不要解释 JSON 以外的内容。
不添加剧本里没有的真实人物、机构、数据、新闻；不把用户的个人经历改写成虚构事实。`;

function buildPolishPrompt(title, content, suggestion) {
  return `请打磨下面这个短视频剧本。

【当前标题】${title || '未命名'}
【用户建议】${suggestion || '整体打磨：开头更抓人，台词更口语，删掉重复和解释性旁白，结尾留一点余味。'}

【当前剧本】
${content}

请输出这个 JSON 结构：
{
  "title": "打磨后的标题；没有必要时保留原标题",
  "content": "打磨后的完整剧本正文，保持原来的分场格式",
  "changes": ["这次具体改了什么", "为什么这么改"]
}

打磨要求：
- 优先执行用户建议；用户没提到的部分不要大改
- 保留原剧本的叙事顺序、人物关系和事实，不要新增未经用户提供的真实事件/数据
- 开头 3 秒要有钩子；台词更口语、更短；删掉重复解释和空泛抒情
- 画面描述要更具体、可拍；如果原剧本只有台词，补上必要的动作和环境
- 不要为了“高级感”把话说得绕；保持普通人能听懂的口语
- changes 用 2-5 条，具体说明改动，不要写“整体优化”这种空话`;
}

async function draftScript(body = {}) {
  const topic = clampText(body.topic, 300);
  if (topic.length < 2) throw new Error('先写一个剧本主题，或上传一份剧本再打磨');
  const genre = clampText(body.genre, 20) || '生活口播';
  const duration = clampText(body.duration, 20) || '60 秒';
  const model = body.model === 'qwen4-max' ? 'qwen4-max' : 'deepseek-flash';
  const parsed = await requestJson({
    system: DRAFT_SYSTEM,
    user: buildDraftPrompt(topic, genre, duration),
    model,
    apiKey: body.apiKey,
    maxTokens: 16000,
    temperature: 0.85,
    label: '生成初稿',
  });
  return normalizeResult(parsed, topic, false);
}

async function polishScript(body = {}) {
  const content = String(body.content || '').trim();
  if (content.length < 20) throw new Error('剧本内容太短，先写一点或上传剧本');
  if (content.length > 16000) throw new Error('剧本太长（超过 1.6 万字），请分段打磨');
  const title = clampText(body.title, 60);
  const suggestion = clampText(body.suggestion, 600);
  const model = body.model === 'qwen4-max' ? 'qwen4-max' : 'deepseek-flash';
  const parsed = await requestJson({
    system: POLISH_SYSTEM,
    user: buildPolishPrompt(title, content, suggestion),
    model,
    apiKey: body.apiKey,
    maxTokens: 32000,
    temperature: 0.75,
    label: '打磨剧本',
  });
  return normalizeResult(parsed, title || '未命名剧本', true);
}

module.exports = {
  draftScript,
  polishScript,
};