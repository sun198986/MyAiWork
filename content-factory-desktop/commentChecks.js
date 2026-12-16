/**
 * 评论填入前的本地辅助检查
 * - 只做本地判断：长度、联系方式/广告词、是否重复填过
 * - 不联网、不读取平台数据，检查结果只用于提醒用户
 * - 历史记录只存在本机 %APPDATA%\ai-content-factory\comment-history.json
 */
const fs = require('fs');
const path = require('path');
const os = require('os');

const DATA_DIR = path.join(process.env.APPDATA || os.homedir(), 'ai-content-factory');
const HISTORY_PATH = path.join(DATA_DIR, 'comment-history.json');
const HISTORY_LIMIT = 500;
const DUPLICATE_WINDOW = 30 * 24 * 60 * 60 * 1000;

const RISKY_RULES = [
  {
    id: 'contact',
    label: '联系方式',
    level: 'block',
    re: /(?:微信|weixin|wechat|vx|v信|威信|qq|扣扣)\s*(?:号|[:：])?\s*[a-z0-9_-]{5,}/i,
    detail: '评论里有微信号/QQ 号，容易被当成广告或导流',
  },
  {
    id: 'phone',
    label: '手机号',
    level: 'block',
    re: /(?<!\d)1[3-9]\d{9}(?!\d)/,
    detail: '评论里有手机号，容易被平台判定为广告',
  },
  {
    id: 'link',
    label: '链接 / 二维码',
    level: 'block',
    re: /(?:https?:\/\/|www\.|扫码|二维码)/i,
    detail: '评论里有链接或二维码，容易被平台判定为广告',
  },
  {
    id: 'promo',
    label: '导流 / 广告词',
    level: 'warn',
    re: /(加我|私聊|私信我|带你|返利|招代理|代理加盟|刷单|代购|优惠券|引流|推广|拉群|进群)/,
    detail: '像广告或导流话术，发出去容易招人反感',
  },
  {
    id: 'finance',
    label: '金融风险词',
    level: 'warn',
    re: /(贷款|网贷|套现|代还|投资群|荐股|博彩|赌博|彩票)/,
    detail: '涉及金融或博彩风险词，建议换一种说法',
  },
  {
    id: 'illegal',
    label: '违规词',
    level: 'warn',
    re: /(办证|发票|枪支|毒品|色情)/,
    detail: '涉及违规词，建议删掉',
  },
];

function normalizeText(text) {
  return String(text || '')
    .replace(/\s+/g, '')
    .replace(/[^\p{Script=Han}a-zA-Z0-9]/gu, '')
    .toLowerCase();
}

/** 只接受头条单条帖子 /w/<数字>/，其它页面一律拒绝 */
function normalizePostUrl(raw) {
  let parsed;
  try {
    parsed = new URL(String(raw || '').trim());
  } catch {
    throw new Error('帖子链接格式不对');
  }
  if (parsed.protocol !== 'https:') throw new Error('只支持 https 链接');
  const host = parsed.hostname.toLowerCase();
  if (host !== 'toutiao.com' && !host.endsWith('.toutiao.com')) {
    throw new Error('只支持今日头条的帖子链接');
  }
  const match = parsed.pathname.match(/^\/w\/(\d+)\/?$/);
  if (!match) {
    throw new Error('目前只支持单条微头条帖子（https://www.toutiao.com/w/...）');
  }
  return {
    url: `https://www.toutiao.com/w/${match[1]}/`,
    postId: match[1],
  };
}

function readHistory() {
  try {
    const list = JSON.parse(fs.readFileSync(HISTORY_PATH, 'utf8'));
    return Array.isArray(list) ? list.filter(item => item && item.text && item.postId) : [];
  } catch {
    return [];
  }
}

function writeHistory(list) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const payload = JSON.stringify(list.slice(0, HISTORY_LIMIT), null, 2);
  const tmp = `${HISTORY_PATH}.tmp`;
  try {
    fs.writeFileSync(tmp, payload, 'utf8');
    fs.renameSync(tmp, HISTORY_PATH);
  } catch {
    try { fs.unlinkSync(tmp); } catch {}
    fs.writeFileSync(HISTORY_PATH, payload, 'utf8');
  }
}

function checkDuplicate({ postId, text }) {
  const norm = normalizeText(text);
  if (!norm) return null;
  const history = readHistory();
  const now = Date.now();
  const samePost = history.find(item =>
    String(item.postId) === String(postId) && normalizeText(item.text) === norm
  );
  if (samePost) {
    return {
      id: 'duplicate',
      label: '重复评论',
      level: 'block',
      detail: '这条帖子下已经填过一模一样的话，换一条草稿吧',
    };
  }
  const elsewhere = history.find(item =>
    String(item.postId) !== String(postId) &&
    normalizeText(item.text) === norm &&
    now - Number(item.at || 0) < DUPLICATE_WINDOW
  );
  if (elsewhere) {
    return {
      id: 'duplicate',
      label: '重复评论',
      level: 'warn',
      detail: '最近在别的帖子下填过一样的话，重复感会比较强',
    };
  }
  return {
    id: 'duplicate',
    label: '重复评论',
    level: 'ok',
    detail: '本地没有填过相同内容',
  };
}

function checkComment({ url, text }) {
  const { postId, url: postUrl } = normalizePostUrl(url);
  const value = String(text || '').trim();
  const checks = [];

  if (!value) {
    checks.push({
      id: 'length',
      label: '长度',
      level: 'block',
      detail: '评论是空的',
    });
  } else if (value.length < 10) {
    checks.push({
      id: 'length',
      label: '长度',
      level: 'warn',
      detail: `只有 ${value.length} 字，太短了，容易像水评论`,
    });
  } else if (value.length > 300) {
    checks.push({
      id: 'length',
      label: '长度',
      level: 'warn',
      detail: `${value.length} 字偏长，头条评论区可能会折叠`,
    });
  } else {
    checks.push({
      id: 'length',
      label: '长度',
      level: 'ok',
      detail: `${value.length} 字，长度合适`,
    });
  }

  const risky = RISKY_RULES
    .map(rule => ({ rule, match: value.match(rule.re) }))
    .filter(item => item.match);

  if (risky.length === 0) {
    checks.push({
      id: 'risky',
      label: '广告 / 风险词',
      level: 'ok',
      detail: '没发现联系方式、链接或明显广告词',
    });
  } else {
    checks.push({
      id: 'risky',
      label: '广告 / 风险词',
      level: risky.some(item => item.rule.level === 'block') ? 'block' : 'warn',
      detail: risky.map(item => `${item.rule.label}：${item.rule.detail}`).join('；'),
    });
  }

  const duplicate = checkDuplicate({ postId, text: value });
  if (duplicate) checks.push(duplicate);

  return { postId, postUrl, checks };
}

function recordComment({ postId, url, text, title }) {
  const value = String(text || '').trim();
  if (!postId || !value) return;
  const history = readHistory();
  history.unshift({
    at: Date.now(),
    postId: String(postId),
    url: String(url || ''),
    title: String(title || '').slice(0, 120),
    text: value,
  });
  try {
    writeHistory(history);
  } catch (err) {
    // 历史记录只用于重复提醒，写不进去不影响已经填入的评论
    console.warn('[评论检查] 历史记录写入失败：', err.message || err);
  }
}

module.exports = {
  HISTORY_PATH,
  normalizePostUrl,
  checkComment,
  recordComment,
};