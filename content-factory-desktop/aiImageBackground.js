/**
 * AI 配图底图生成器
 *
 * 调用本地 magpie 网关的文生图模型（默认百炼 wan2.7-image-pro），
 * 为文章配图生成写实照片底图；生成失败或未登录时返回 null，
 * 由 articleIllustrator 自动回退到原来的本地 SVG 插画。
 *
 * 设计约定：
 * - 只生成“无文字底图”，标题/摘要等中文文字仍由本地 Edge 叠字渲染，
 *   避免图片模型写错中文。
 * - 图片按「模型 + 尺寸 + prompt」哈希缓存在 %APPDATA%\ai-content-factory\article-images\ai-backgrounds\，
 *   同一场景/光线/城市只生成一次，后续文章直接复用，控制调用成本。
 * - 每个场景最多 3 种光线变体，按小标题哈希选择，兼顾多样性。
 * - 正文配图默认 1280x720；封面调用方可传 size: '1280x1024'（5:4）。
 *
 * 环境变量：
 *   CF_AI_IMAGES=0          关闭 AI 底图，强制使用本地插画
 *   CF_IMAGE_API_URL        生图接口，默认 http://127.0.0.1:3425/v1/images/generations
 *   CF_IMAGE_MODEL          生图模型，默认 wan2.7-image-pro（百炼）
 *   CF_IMAGE_SIZE           请求尺寸，默认 1280x720
 *   CF_IMAGE_TOKEN          网关 Token，默认读 MAGPIE_TOKEN，否则 magpie
 *   CF_IMAGE_TIMEOUT_MS     单张超时，默认 120000
 *   CF_IMAGE_FAILURE_COOLDOWN_MS  失败后跳过 AI 底图的冷却时间，默认 600000
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
// 项目运行的 Node 16 没有全局 fetch，用 node-fetch 兜底
const fetch = globalThis.fetch || require('node-fetch');

const DATA_DIR = path.join(process.env.APPDATA || os.homedir(), 'ai-content-factory');
const ARTICLE_IMAGES_DIR = path.join(DATA_DIR, 'article-images');
const AI_BACKGROUND_DIR = path.join(ARTICLE_IMAGES_DIR, 'ai-backgrounds');
fs.mkdirSync(AI_BACKGROUND_DIR, { recursive: true });

const API_URL = process.env.CF_IMAGE_API_URL || 'http://127.0.0.1:3425/v1/images/generations';
const MODEL = process.env.CF_IMAGE_MODEL || 'wan2.7-image-pro';
const SIZE = process.env.CF_IMAGE_SIZE || '1280x720';
const TOKEN = process.env.CF_IMAGE_TOKEN || process.env.MAGPIE_TOKEN || 'magpie';
const TIMEOUT_MS = Number(process.env.CF_IMAGE_TIMEOUT_MS) || 120000;
const FAILURE_COOLDOWN_MS = Number(process.env.CF_IMAGE_FAILURE_COOLDOWN_MS) || 10 * 60 * 1000;
const ENABLED = process.env.CF_AI_IMAGES !== '0';

// 网关未登录 / 模型异常时，一段时间内直接跳过 AI 底图，避免每次生成文章都等超时
let cooldownUntil = 0;

/** 按场景给出写实照片描述；只描述画面，不写任何需要模型生成的中文文字 */
const SCENE_PROMPTS = {
  waibaidu: '上海苏州河畔的清晨，外白渡桥与河岸步道，河面波光，远处城市楼群，晨雾与柔和晨光',
  sihang: '上海苏州河边的老仓库改造街区，红砖仓库与滨河步道，傍晚暖色灯光，真实城市质感',
  lujiazui: '上海陆家嘴黄浦江畔的城市天际线，东方明珠与高层建筑，清晨薄雾或黄昏灯光，江面倒影',
  rental: '中国城市老小区里一间普通出租房，简单家具、木地板、窗外自然光，干净整洁，室内无人',
  moving: '中国城市住宅门口和客厅堆着搬家纸箱、行李箱和钥匙，午后窗光，生活化场景，室内无人',
  contract: '中国家庭餐桌上摊开的租房合同、钥匙、计算器和账单，俯拍视角，暖色室内光，文件上的字迹虚化不可读',
  commute: '中国城市早高峰地铁站台，列车进站，通勤人群背影虚化，冷色晨光与站台灯光',
  market: '中国城市清晨的菜市场，蔬菜水果摊位、暖色灯泡、地面微湿，摊主背影虚化，烟火气',
  office: '中国城市写字楼夜晚的办公室工位，电脑屏幕微光、桌面文件与水杯，窗外城市灯火，室内无人',
  clinic: '中国城市社区卫生服务中心的夜间门诊场景，亮着灯的诊室与药房取药窗口，走廊候诊椅和导诊台，暖白灯光，环境整洁，人物背影虚化，真实纪实感',
  kitchen: '中国家庭厨房的灶台，热锅与蒸汽、调料瓶、窗外自然光，温暖生活感，室内无人',
  family: '中国家庭餐桌上的家常菜和碗筷，暖黄灯光，饭菜热气，温馨日常，室内无人',
  home: '中国普通家庭客厅的日常生活场景，沙发、茶几、绿植和窗外自然光，生活化细节，室内无人',
  couple: '中国城市里一对普通情侣的日常生活片段，公园长椅、街边或家中客厅，人物背影或局部虚化，不出现清晰可辨认的面部，真实纪实感，温暖自然光',
  park: '中国城市公园的清晨，草地与白色小野花，露珠，绿色虚化光斑，柔和晨光和浅景深',
  construction: '中国城市旧城改造施工现场，塔吊、围挡与新建楼体，傍晚金色光线，纪实摄影感',
  rain: '中国城市雨天的街道，湿润路面反光，行人撑伞背影虚化，霓虹与车灯，电影感',
  city: '中国城市街头的生活场景，店铺招牌灯光、行道树、行人背影虚化，傍晚自然光，纪实感',
};

const TEMPLATE_PROMPTS = {
  news: '中国城市街区与社区的真实清晨场景，街道、店铺与晨光，纪实摄影感',
  tech: '现代数据中心与光纤线路的抽象特写，蓝绿色灯光，写实科技感',
  life: '中国城市普通人的日常生活场景，住宅楼、街边小店与绿树，温暖自然光',
  ent: '剧院舞台灯光与观众席的虚化光影，紫红色调，写实摄影感',
};

const LIGHT_VARIANTS = [
  '清晨柔和的自然光',
  '傍晚温暖的侧光',
  '阴天柔和的漫射光',
];

const STYLE_SUFFIX = '写实摄影照片风格，真实质感与细节，浅景深，高清；'
  + '画面中不要出现任何文字、字母、水印、logo；不要出现清晰可辨认的人物面部；横版构图';

function sha1(text) {
  return crypto.createHash('sha1').update(String(text)).digest('hex');
}

function pickLightVariant(heading, seed) {
  const digest = crypto.createHash('sha1').update(`${heading || ''}|${seed || ''}`).digest();
  return LIGHT_VARIANTS[digest[0] % LIGHT_VARIANTS.length];
}

function buildBackgroundPrompt({ sceneId, sceneLabel, template, city, heading }) {
  const base = SCENE_PROMPTS[sceneId] || TEMPLATE_PROMPTS[template] || TEMPLATE_PROMPTS.life;
  const light = pickLightVariant(heading, sceneId || sceneLabel || template);
  const place = city && !base.includes(city) ? `拍摄地点在中国${city}，` : '';
  return `${place}${base}，${light}。${STYLE_SUFFIX}`;
}

function cacheKey(prompt, size = SIZE) {
  // nowm：关闭水印后换新缓存，避免继续复用带「AI生成」角标的旧底图
  return sha1(`${MODEL}|${size}|nowm|${prompt}`).slice(0, 24);
}

function detectImage(buffer) {
  if (buffer.length > 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (buffer.length > 12 && buffer.slice(0, 4).toString('ascii') === 'RIFF'
    && buffer.slice(8, 12).toString('ascii') === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return { ext: 'png', mime: 'image/png' };
}

function toDataUri(buffer, mime) {
  return `data:${mime};base64,${buffer.toString('base64')}`;
}

function readCached(key, prompt) {
  for (const ext of ['png', 'jpg', 'webp']) {
    const filePath = path.join(AI_BACKGROUND_DIR, `bg-${key}.${ext}`);
    if (!fs.existsSync(filePath)) continue;
    try {
      const buffer = fs.readFileSync(filePath);
      if (!buffer.length) continue;
      const detected = detectImage(buffer);
      return { dataUri: toDataUri(buffer, detected.mime), prompt, cached: true };
    } catch {
      // 缓存损坏时忽略，走重新生成
    }
  }
  return null;
}

async function downloadImage(url) {
  if (url.startsWith('data:')) {
    const comma = url.indexOf(',');
    if (comma < 0) throw new Error('图片 data URI 格式不合法');
    const meta = url.slice(5, comma);
    const payload = url.slice(comma + 1);
    return meta.includes(';base64')
      ? Buffer.from(payload, 'base64')
      : Buffer.from(decodeURIComponent(payload), 'binary');
  }
  const resp = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!resp.ok) throw new Error(`下载生成图片失败（HTTP ${resp.status}）`);
  return Buffer.from(await resp.arrayBuffer());
}

async function requestImage(prompt, size = SIZE) {
  const resp = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${TOKEN}`,
    },
    body: JSON.stringify({
      model: MODEL,
      prompt,
      n: 1,
      size,
      // 关闭百炼生图自带的「AI 生成」角标水印
      watermark: false,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  const raw = await resp.text();
  let json = null;
  try {
    json = raw ? JSON.parse(raw) : null;
  } catch {
    // 网关异常时可能返回 HTML，下面统一报错
  }
  if (!resp.ok) {
    const message = json?.error?.message || json?.error || json?.message;
    throw new Error(message ? String(message) : `生图接口返回 HTTP ${resp.status}`);
  }

  const item = Array.isArray(json?.data) ? json.data[0] : null;
  let buffer = null;
  if (typeof item === 'string') {
    buffer = await downloadImage(item);
  } else if (item?.b64_json) {
    buffer = Buffer.from(item.b64_json, 'base64');
  } else if (item?.url) {
    buffer = await downloadImage(item.url);
  } else if (json?.images?.[0]) {
    const image = json.images[0];
    buffer = typeof image === 'string' ? await downloadImage(image) : null;
    if (!buffer && image?.b64_json) buffer = Buffer.from(image.b64_json, 'base64');
    if (!buffer && image?.url) buffer = await downloadImage(image.url);
  }

  if (!buffer || !buffer.length) throw new Error('生图接口没有返回图片数据');
  return buffer;
}

const inflight = new Map();

/**
 * 生成或读取一张 AI 底图。
 * 成功返回 { dataUri, prompt, cached }；失败返回 null（调用方回退 SVG）。
 */
async function getAiBackground(options = {}) {
  if (!ENABLED) return null;
  if (Date.now() < cooldownUntil) return null;
  const prompt = buildBackgroundPrompt(options);
  if (!prompt) return null;
  const size = options.size || SIZE;
  const key = cacheKey(prompt, size);

  const cached = readCached(key, prompt);
  if (cached) return cached;

  if (inflight.has(key)) return inflight.get(key);

  const task = (async () => {
    try {
      const buffer = await requestImage(prompt, size);
      const { ext, mime } = detectImage(buffer);
      const filePath = path.join(AI_BACKGROUND_DIR, `bg-${key}.${ext}`);
      fs.writeFileSync(filePath, buffer);
      return { dataUri: toDataUri(buffer, mime), prompt, cached: false };
    } catch (err) {
      const shouldLog = Date.now() >= cooldownUntil;
      cooldownUntil = Math.max(cooldownUntil, Date.now() + FAILURE_COOLDOWN_MS);
      if (shouldLog) {
        const minutes = Math.max(1, Math.round(FAILURE_COOLDOWN_MS / 60000));
        console.warn(`[AI配图] 底图生成失败，${minutes} 分钟内跳过 AI 底图并回退本地插画:`, err?.message || err);
      }
      return null;
    }
  })();

  inflight.set(key, task);
  try {
    return await task;
  } finally {
    inflight.delete(key);
  }
}

function isAiImageEnabled() {
  return ENABLED;
}

module.exports = {
  AI_BACKGROUND_DIR,
  buildBackgroundPrompt,
  detectImage,
  getAiBackground,
  isAiImageEnabled,
  requestImage,
};