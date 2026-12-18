/**
 * 角色模块
 *
 * 管理视频用的固定角色（定妆照 + 形象描述），并把这些描述接进视频分镜。
 * 参考图和角色卡都存放在 workspace/videos/characters/ 下，该目录已 gitignore，
 * 图片不提交；只有代码和 HANDOFF 进仓库。
 *
 * 约定：
 * - 角色 ID 只允许小写字母、数字、下划线和短横线，防止路径穿越
 * - 参考图只接收 png/jpg/jpeg/webp，只按固定文件名读取
 * - 形象描述会被拼进分镜和视频提示词，修改后重新生成定妆照即可生效
 */
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const { requestImage, detectImage } = require('./aiImageBackground');

const DATA_DIR = process.env.CF_CHARACTER_DIR
  ? path.resolve(process.env.CF_CHARACTER_DIR)
  : path.join(__dirname, '..', 'workspace', 'videos', 'characters');

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const MAX_APPEARANCE = 1200;
const MAX_STYLE = 1200;
const MAX_PERSONALITY = 600;
const MAX_SCENE = 200;

const VIEWS = {
  front: '正面坐姿半身，端端正正看向镜头',
  side: '45 度侧面站立全身，四脚着地，自然回头看向镜头，尾巴自然下垂',
  full: '正面坐姿全身，端端正正坐在老小区水泥台阶上，尾巴自然放在地上，看向镜头',
};

const DEFAULT_STYLE = '真实生活纪实摄影，浅景深，毛发细节清晰。竖版 9:16 构图。'
  + '画面中不要出现任何文字、字母、数字、招牌、logo、水印；不要出现人物；不要出现其他动物。';

const DEFAULT_CHARACTERS = {
  meiqiu: {
    id: 'meiqiu',
    name: '煤球',
    species: '全黑小型梗犬串串幼犬',
    personality: '毒舌、高冷、嫌弃脸，但离不开主人；第一人称，短句，冷幽默，不卖萌。',
    appearance: '一只全黑的小型梗犬串串幼犬，粗糙微卷的黑毛，胸口一小撮白毛，下巴有白色胡须，'
      + '脖子上戴一条荧光绿色尼龙项圈，体型小、腿偏短，左耳从中间折下来、右耳竖着，'
      + '眼睛明亮，表情高冷、有点嫌弃',
    style: `真实生活纪实摄影，浅景深，黑色毛发边缘有轮廓光。竖版 9:16 构图。`
      + `画面中不要出现任何文字、字母、数字、招牌、logo、水印；不要出现人物；不要出现其他动物。`,
    scene: '老巷子、修车铺、夜宵摊、小区门口',
    primaryImage: 'front-B.png',
  },
  xiaoman: {
    id: 'xiaoman',
    name: '小满',
    species: '黄白花中华田园犬幼犬',
    personality: '好奇、嘴硬、有点怂但爱面子；第一人称，短句，像跟熟人聊天，不卖萌。',
    appearance: '一只黄白花中华田园犬幼犬，短毛，白色胸口、白色四爪、尾巴尖白色，'
      + '脖子上戴一条细红色项圈，体型偏瘦小，左耳直立、右耳自然耷拉，眼睛明亮，表情好奇温和',
    style: DEFAULT_STYLE,
    scene: '老小区楼道、电梯、水泥台阶、小花园',
    primaryImage: 'front.png',
  },
};

const DEFAULT_ORDER = ['meiqiu', 'xiaoman'];

function clampText(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

function normalizeId(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
}

function normalizeMeta(raw, fallback) {
  const base = fallback || {};
  return {
    id: base.id,
    name: clampText(raw?.name, 40) || base.name || '未命名角色',
    species: clampText(raw?.species, 60) || base.species || '小狗',
    personality: clampText(raw?.personality, MAX_PERSONALITY) || base.personality || '',
    appearance: clampText(raw?.appearance, MAX_APPEARANCE) || base.appearance || '',
    style: clampText(raw?.style, MAX_STYLE) || base.style || DEFAULT_STYLE,
    scene: clampText(raw?.scene, MAX_SCENE) || base.scene || '',
    primaryImage: clampText(raw?.primaryImage, 120) || base.primaryImage || '',
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : '',
  };
}

function buildPrompt(character) {
  if (!character || !character.appearance) return '';
  return `${character.appearance}。${character.style || DEFAULT_STYLE}`;
}

function labelFor(file) {
  const base = String(file).replace(/\.[^.]+$/, '');
  const fixed = {
    front: '正面',
    'front-A': '正面 A',
    'front-B': '正面 B',
    side: '侧面全身',
    full: '正面全身',
    'contact-sheet': '拼图',
  };
  if (fixed[base]) return fixed[base];
  if (base.startsWith('gen-')) return '新定妆照';
  return base;
}

function imageOrder(file) {
  const base = String(file).replace(/\.[^.]+$/, '');
  const order = ['front-B', 'front', 'side', 'full', 'front-A', 'contact-sheet'];
  const index = order.indexOf(base);
  if (index >= 0) return index;
  return base.startsWith('gen-') ? 20 : 30;
}

function imageUrl(id, file) {
  return `/api/characters/file/${encodeURIComponent(id)}/${encodeURIComponent(file)}`;
}

async function imageFiles(id) {
  let entries = [];
  try {
    entries = await fsp.readdir(path.join(DATA_DIR, id), { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter(entry => entry.isFile() && IMAGE_EXTS.has(path.extname(entry.name).toLowerCase()))
    .map(entry => entry.name)
    .sort((a, b) => imageOrder(a) - imageOrder(b) || a.localeCompare(b));
}

async function readStored(id) {
  try {
    const raw = await fsp.readFile(path.join(DATA_DIR, id, 'character.json'), 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

async function writeStored(character) {
  const dir = path.join(DATA_DIR, character.id);
  await fsp.mkdir(dir, { recursive: true });
  const payload = {
    id: character.id,
    name: character.name,
    species: character.species,
    personality: character.personality,
    appearance: character.appearance,
    style: character.style,
    scene: character.scene,
    primaryImage: character.primaryImage,
    updatedAt: character.updatedAt || new Date().toISOString(),
  };
  await fsp.writeFile(path.join(dir, 'character.json'), JSON.stringify(payload, null, 2), 'utf8');
  return payload;
}

async function loadCharacter(id) {
  const safeId = normalizeId(id);
  if (!safeId) return null;
  const fallback = DEFAULT_CHARACTERS[safeId] || { id: safeId };
  const stored = await readStored(safeId);
  const character = normalizeMeta(stored || {}, fallback);
  character.id = safeId;
  if (!character.updatedAt) character.updatedAt = stored?.updatedAt || '';

  const files = await imageFiles(safeId);
  if (character.primaryImage && !files.includes(character.primaryImage)) {
    character.primaryImage = '';
  }
  if (!character.primaryImage) character.primaryImage = files[0] || '';
  character.images = files.map(file => ({
    file,
    label: labelFor(file),
    url: imageUrl(safeId, file),
    primary: file === character.primaryImage,
  }));
  character.primaryUrl = character.primaryImage ? imageUrl(safeId, character.primaryImage) : '';
  character.prompt = buildPrompt(character);
  return character;
}

async function characterDirs() {
  try {
    const entries = await fsp.readdir(DATA_DIR, { withFileTypes: true });
    return entries.filter(entry => entry.isDirectory()).map(entry => entry.name);
  } catch {
    return [];
  }
}

async function listCharacters() {
  const dirs = await characterDirs();
  const ids = Array.from(new Set([...DEFAULT_ORDER, ...dirs.map(normalizeId).filter(Boolean)]));
  const characters = await Promise.all(ids.map(loadCharacter));
  return characters.filter(Boolean);
}

async function getCharacter(id) {
  return loadCharacter(id);
}

async function createCharacter(body = {}) {
  const name = clampText(body.name, 40);
  if (!name) throw new Error('先给角色起个名字');
  const appearance = clampText(body.appearance, MAX_APPEARANCE);
  if (!appearance) throw new Error('形象描述不能为空');

  let id = '';
  do {
    id = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  } while (fs.existsSync(path.join(DATA_DIR, id)));

  const now = new Date().toISOString();
  const character = normalizeMeta({
    ...body,
    id,
    name,
    appearance,
    updatedAt: now,
  }, { id, name });
  character.id = id;
  await writeStored(character);
  return loadCharacter(id);
}

async function saveCharacter(body = {}) {
  const id = normalizeId(body.id);
  if (!id) throw new Error('缺少角色 ID');
  const current = await loadCharacter(id);
  const next = normalizeMeta({
    ...current,
    ...body,
    updatedAt: new Date().toISOString(),
  }, DEFAULT_CHARACTERS[id] || current || { id });
  next.id = id;
  if (!next.appearance) throw new Error('形象描述不能为空');
  if (next.primaryImage) {
    const files = await imageFiles(id);
    if (!files.includes(next.primaryImage)) next.primaryImage = current?.primaryImage || files[0] || '';
  }
  await writeStored(next);
  return loadCharacter(id);
}

/**
 * 按当前形象描述生成定妆照。默认正面、侧面、全身各一张。
 * 生成的图片直接落盘，返回最新的角色数据和逐张错误。
 */
async function generateCharacterImages(body = {}) {
  const id = normalizeId(body.id);
  if (!id) throw new Error('缺少角色 ID');
  const character = await loadCharacter(id);
  if (!character || !character.appearance) throw new Error('请先填写角色形象描述');

  const requested = Array.isArray(body.views) ? body.views : ['front', 'side', 'full'];
  const views = Array.from(new Set(requested.filter(view => VIEWS[view]))).slice(0, 3);
  if (!views.length) throw new Error('没有可生成的视角');
  const size = typeof body.size === 'string' && /^\d{2,5}x\d{2,5}$/.test(body.size)
    ? body.size
    : '720x1280';

  const generated = [];
  const errors = [];
  for (const view of views) {
    const prompt = `${character.appearance}。${VIEWS[view]}。${character.style || DEFAULT_STYLE}`;
    try {
      const buffer = await requestImage(prompt, size);
      const { ext } = detectImage(buffer);
      const file = `gen-${Date.now()}-${view}.${ext}`;
      const dir = path.join(DATA_DIR, id);
      await fsp.mkdir(dir, { recursive: true });
      await fsp.writeFile(path.join(dir, file), buffer);
      generated.push(file);
    } catch (err) {
      errors.push(`${view}: ${err?.message || err}`);
    }
  }

  if (generated.length) {
    const latest = await loadCharacter(id);
    if (!latest.primaryImage) {
      latest.primaryImage = generated[0];
    }
    latest.updatedAt = new Date().toISOString();
    await writeStored(latest);
  } else {
    throw new Error(errors[0] || '定妆照生成失败');
  }

  return {
    character: await loadCharacter(id),
    generated,
    errors,
  };
}

function resolveImagePath(id, name) {
  const safeId = normalizeId(id);
  const base = path.basename(String(name || ''));
  if (!safeId || !base || base !== String(name || '')) return null;
  if (!IMAGE_EXTS.has(path.extname(base).toLowerCase())) return null;
  return path.join(DATA_DIR, safeId, base);
}

function contentTypeFor(name) {
  const ext = path.extname(String(name || '')).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  return 'image/png';
}

module.exports = {
  DATA_DIR,
  buildPrompt,
  contentTypeFor,
  createCharacter,
  generateCharacterImages,
  getCharacter,
  listCharacters,
  resolveImagePath,
  saveCharacter,
};