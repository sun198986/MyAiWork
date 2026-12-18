/**
 * 文档归档
 *
 * 所有上传/生成的文字类文档统一写到仓库内的 workspace/documents/，
 * 默认不在 .gitignore 中，方便随代码提交到 GitHub。
 *
 * 只接收白名单类型和文本内容，不接受任意路径；视频、音频、图片、登录态
 * 不走这里。
 */
const fsp = require('fs/promises');
const path = require('path');

const DOCS_DIR = process.env.CF_DOCS_DIR
  ? path.resolve(process.env.CF_DOCS_DIR)
  : path.join(__dirname, '..', 'workspace', 'documents');

const KINDS = new Set([
  'scripts',
  'articles',
  'wechat',
  'micro-posts',
  'comments',
  'video-plans',
]);

const EXTS = new Set(['md', 'txt', 'json', 'html', 'csv']);
const MAX_CONTENT = 500000;
const writes = new Map();

function clampText(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

function safeSegment(value, fallback) {
  let result = String(value || '')
    .normalize('NFKC')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^\.+/, '')
    .trim()
    .replace(/[. ]+$/g, '')
    .slice(0, 90);
  result = result.replace(/\.(md|txt|json|html|csv)$/i, '');
  return result || fallback;
}

function yamlString(value) {
  return JSON.stringify(String(value == null ? '' : value));
}

function timestamp() {
  const date = new Date();
  const pad = number => String(number).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '-',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('');
}

function normalizeMeta(meta) {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return {};
  const result = {};
  Object.entries(meta).slice(0, 30).forEach(([key, value]) => {
    const safeKey = String(key).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
    if (!safeKey) return;
    const text = typeof value === 'object' ? JSON.stringify(value) : String(value == null ? '' : value);
    result[safeKey] = text.slice(0, 1000);
  });
  return result;
}

/** 正文如果已经以同名 # 标题开头，先去掉，避免和 frontmatter 后补的标题重复 */
function stripLeadingTitle(content, title) {
  let body = String(content || '')
  const normalizedTitle = String(title || '').trim()
  while (true) {
    const match = body.match(/^\s*#\s+(.+?)\s*(?:\r?\n|$)/)
    if (!match || match[1].trim() !== normalizedTitle) break
    body = body.slice(match[0].length).replace(/^\s+/, '')
  }
  return body
}

function buildMarkdown({ kind, id, title, content, meta, now }) {
  const lines = [
    '---',
    `kind: ${yamlString(kind)}`,
    `id: ${yamlString(id)}`,
    `title: ${yamlString(title)}`,
    `updatedAt: ${yamlString(now)}`,
  ];
  Object.entries(meta).forEach(([key, value]) => {
    lines.push(`meta.${key}: ${yamlString(value)}`);
  });
  lines.push('---', '', `# ${title}`, '', stripLeadingTitle(content, title), '');
  return lines.join('\n');
}

function buildJson({ kind, id, title, content, meta, now }) {
  return JSON.stringify({
    kind,
    id,
    title,
    content,
    meta,
    updatedAt: now,
  }, null, 2);
}

/**
 * 同一个文件连续保存时串行写入，避免自动归档和手动保存互相覆盖。
 */
function writeQueued(file, content) {
  const previous = writes.get(file) || Promise.resolve();
  const task = previous.catch(() => {}).then(() => fsp.writeFile(file, content, 'utf8'));
  writes.set(file, task);
  task.finally(() => {
    if (writes.get(file) === task) writes.delete(file);
  }).catch(() => {});
  return task;
}

async function saveDocument(body = {}) {
  const kind = String(body.kind || '').trim();
  if (!KINDS.has(kind)) throw new Error('未知的文档类型');
  const ext = String(body.ext || 'md').trim().toLowerCase();
  if (!EXTS.has(ext)) throw new Error('不支持的文档格式');
  const content = String(body.content == null ? '' : body.content);
  if (!content.trim()) throw new Error('文档内容为空');
  if (content.length > MAX_CONTENT) throw new Error('文档内容过长');
  const title = clampText(body.title, 200) || '未命名文档';
  const id = clampText(body.id, 160);
  const meta = normalizeMeta(body.meta);
  const now = new Date().toISOString();
  const name = id
    ? safeSegment(id, 'document')
    : `${timestamp()}-${safeSegment(title, 'document')}`;
  const dir = path.join(DOCS_DIR, kind);
  const file = path.join(dir, `${name}.${ext}`);
  const payload = ext === 'md'
    ? buildMarkdown({ kind, id, title, content, meta, now })
    : ext === 'json'
      ? buildJson({ kind, id, title, content, meta, now })
      : content;
  await fsp.mkdir(dir, { recursive: true });
  await writeQueued(file, payload);
  return {
    ok: true,
    kind,
    id,
    title,
    path: path.relative(path.join(__dirname, '..'), file).replace(/\\/g, '/'),
    chars: content.length,
    updatedAt: now,
  };
}

async function walk(dir, result) {
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(full, result);
      continue;
    }
    if (!EXTS.has(path.extname(entry.name).slice(1).toLowerCase())) continue;
    try {
      const stat = await fsp.stat(full);
      const parts = path.relative(DOCS_DIR, full).split(path.sep);
      result.push({
        path: path.relative(path.join(__dirname, '..'), full).replace(/\\/g, '/'),
        name: entry.name,
        kind: parts.length > 1 ? parts[0] : 'root',
        bytes: stat.size,
        updatedAt: stat.mtime.toISOString(),
      });
    } catch {
      // 单个文件损坏时跳过
    }
  }
}

async function listDocuments(kind) {
  const root = kind && KINDS.has(kind) ? path.join(DOCS_DIR, kind) : DOCS_DIR;
  const result = [];
  await walk(root, result);
  result.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return { count: result.length, documents: result.slice(0, 500) };
}

module.exports = {
  DOCS_DIR,
  saveDocument,
  listDocuments,
};