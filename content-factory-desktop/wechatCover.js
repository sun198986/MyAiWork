/**
 * 公众号封面生成器
 *
 * 输出两张图：
 * - 首图 900×383（2.35:1，实际 1800×766）
 * - 分享小图 200×200（实际 600×600）
 *
 * 底图优先走本地 magpie 的文生图；失败时回退到本地 CSS 渐变，
 * 不抓取外部图库，也不在图片里生成中文，标题由 Edge 本地叠字。
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { resolveTemplate } = require('./coverDesigner');
const { pickSceneFor } = require('./articleIllustrator');

const DATA_DIR = path.join(process.env.APPDATA || os.homedir(), 'ai-content-factory');
const WECHAT_COVERS_DIR = path.join(DATA_DIR, 'wechat-covers');
fs.mkdirSync(WECHAT_COVERS_DIR, { recursive: true });

const WIDE_WIDTH = 900;
const WIDE_HEIGHT = 383;
const WIDE_SCALE = 2;
const SQUARE_SIZE = 200;
const SQUARE_SCALE = 3;

function escapeHtml(value) {
  // 清掉解码失败留下的 U+FFFD，避免封面标题出现黑色问号菱形
  return String(value == null ? '' : value).replace(/\uFFFD/g, '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function shortText(value, max) {
  const chars = Array.from(String(value || '').replace(/\s+/g, ' ').trim());
  if (chars.length <= max) return chars.join('');
  return chars.slice(0, max).join('') + '…';
}

function wideTitleSize(title) {
  const len = Array.from(String(title || '')).length;
  if (len <= 8) return 62;
  if (len <= 12) return 54;
  if (len <= 16) return 47;
  if (len <= 20) return 41;
  if (len <= 24) return 36;
  return 31;
}

function squareTitleSize(title) {
  const len = Array.from(String(title || '')).length;
  if (len <= 6) return 29;
  if (len <= 10) return 25;
  if (len <= 14) return 22;
  if (len <= 18) return 19;
  return 17;
}

const PALETTES = {
  news: ['#0b1220', '#15233f', '#3b6cf6'],
  tech: ['#041717', '#0d3333', '#22c55e'],
  life: ['#1a1208', '#3a2410', '#f59e0b'],
  ent: ['#1a0618', '#3a0d2e', '#ec4899'],
};

function pickWechatScene(title, digest) {
  const value = `${title || ''} ${digest || ''}`;
  if (/(恋爱|情侣|分手|吵架|冷战|和好|异地|暧昧|约会|结婚|彩礼|婚姻|伴侣|对象|感情|相处|见家长|备婚|亲密关系|边界|安全感|沟通)/.test(value)) {
    return { id: 'couple', label: '情侣日常' };
  }
  if (/(家务|工资|存款|房贷|租房|买房|父母|婆婆|岳母|家庭|孩子|过年|回谁家|亲戚)/.test(value)) {
    return { id: 'home', label: '家庭生活' };
  }
  return pickSceneFor({ heading: title, summary: digest || '' }, '', new Map());
}

async function getBackground({ title, digest, template }) {
  if (process.env.CF_AI_COVER === '0') return '';
  try {
    const { getAiBackground, isAiImageEnabled } = require('./aiImageBackground');
    if (!isAiImageEnabled()) return '';
    const scene = pickWechatScene(title, digest);
    const background = await getAiBackground({
      sceneId: scene?.id || '',
      sceneLabel: scene?.label || '',
      template,
      heading: title,
      size: '1280x720',
    });
    return background?.dataUri || '';
  } catch {
    return '';
  }
}

function backgroundStyle(template) {
  const [from, mid, to] = PALETTES[template] || PALETTES.life;
  return `radial-gradient(circle at 78% 18%, ${to}55 0%, transparent 34%),`
    + `linear-gradient(135deg, ${from} 0%, ${mid} 58%, ${from} 100%)`;
}

function buildWideHtml({ title, digest, profileName, column, template, aiBackground }) {
  const sourceNote = aiBackground ? '' : '本地模板封面 · 非实景照片';
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:${WIDE_WIDTH}px;height:${WIDE_HEIGHT}px;margin:0;overflow:hidden;background:#0b0c0f;
    font-family:"Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif}
  .cover{position:relative;width:${WIDE_WIDTH}px;height:${WIDE_HEIGHT}px;overflow:hidden;color:#fff;background:#0b0c0f}
  .bg{position:absolute;inset:0;background:${backgroundStyle(template)}}
  .bg img{width:100%;height:100%;object-fit:cover;display:block}
  .scrim{position:absolute;inset:0;background:
    linear-gradient(90deg,rgba(7,9,16,.94) 0%,rgba(7,9,16,.78) 42%,rgba(7,9,16,.2) 100%),
    linear-gradient(180deg,rgba(7,9,16,.08) 0%,rgba(7,9,16,.2) 58%,rgba(7,9,16,.7) 100%)}
  .mark{position:absolute;right:12px;top:-86px;font-size:320px;line-height:1;font-weight:900;
    color:rgba(255,255,255,.055);font-family:Georgia,serif}
  .content{position:relative;z-index:2;height:100%;padding:42px 54px 30px;display:flex;flex-direction:column}
  .kicker{display:flex;align-items:center;gap:12px;font-size:14px;font-weight:800;letter-spacing:4px;
    color:rgba(255,255,255,.78)}
  .kicker .bar{width:24px;height:3px;border-radius:2px;background:${PALETTES[template]?.[2] || '#8b5cf6'};
    box-shadow:0 0 18px ${PALETTES[template]?.[2] || '#8b5cf6'}88}
  h1{font-size:${wideTitleSize(title)}px;line-height:1.18;letter-spacing:1px;font-weight:900;
    margin:18px 0 0;max-width:788px;text-shadow:0 10px 42px rgba(0,0,0,.7);
    display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
  .digest{font-size:14px;line-height:1.75;color:rgba(255,255,255,.74);margin-top:14px;max-width:600px;
    display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .bottom{margin-top:auto;display:flex;align-items:center;justify-content:space-between;gap:16px}
  .brand{font-size:15px;font-weight:800;letter-spacing:1px;color:rgba(255,255,255,.9)}
  .column{font-size:12px;font-weight:700;letter-spacing:2px;color:rgba(255,255,255,.72);
    border:1px solid rgba(255,255,255,.24);border-radius:999px;padding:5px 12px;background:rgba(255,255,255,.06)}
  .note{position:absolute;right:24px;bottom:18px;z-index:3;font-size:10px;letter-spacing:1px;
    color:rgba(255,255,255,.45)}
  </style></head><body><div class="cover">
    <div class="bg">${aiBackground ? `<img src="${aiBackground}" alt="">` : ''}</div>
    <div class="scrim"></div><div class="mark">“</div>
    <div class="content">
      <div class="kicker"><span class="bar"></span>${escapeHtml(column || '关系观察')}</div>
      <h1>${escapeHtml(title)}</h1>
      ${digest ? `<div class="digest">${escapeHtml(digest)}</div>` : ''}
      <div class="bottom">
        <div class="brand">${escapeHtml(profileName || '公众号')}</div>
        <div class="column">${escapeHtml(column || '关系观察')}</div>
      </div>
    </div>
    ${sourceNote ? `<div class="note">${sourceNote}</div>` : ''}
  </div></body></html>`;
}

function buildSquareHtml({ title, profileName, template, aiBackground }) {
  const sourceNote = aiBackground ? '' : '模板封面';
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:${SQUARE_SIZE}px;height:${SQUARE_SIZE}px;margin:0;overflow:hidden;background:#0b0c0f;
    font-family:"Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif}
  .cover{position:relative;width:${SQUARE_SIZE}px;height:${SQUARE_SIZE}px;overflow:hidden;color:#fff;background:#0b0c0f}
  .bg{position:absolute;inset:0;background:${backgroundStyle(template)}}
  .bg img{width:100%;height:100%;object-fit:cover;display:block}
  .scrim{position:absolute;inset:0;background:
    linear-gradient(180deg,rgba(7,9,16,.82) 0%,rgba(7,9,16,.28) 42%,rgba(7,9,16,.86) 100%),
    linear-gradient(90deg,rgba(7,9,16,.32),rgba(7,9,16,.08))}
  .content{position:relative;z-index:2;height:100%;padding:15px;display:flex;flex-direction:column}
  .brand{font-size:9px;font-weight:800;letter-spacing:2px;color:rgba(255,255,255,.72);text-transform:uppercase}
  .rule{width:18px;height:2px;border-radius:1px;margin-top:7px;background:${PALETTES[template]?.[2] || '#8b5cf6'}}
  h1{font-size:${squareTitleSize(title)}px;line-height:1.2;font-weight:900;letter-spacing:.5px;
    margin:auto 0;text-shadow:0 4px 20px rgba(0,0,0,.65);
    display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
  .foot{display:flex;justify-content:space-between;align-items:flex-end;gap:6px;
    font-size:8px;color:rgba(255,255,255,.52);letter-spacing:.5px}
  .ai{font-size:7px;color:rgba(255,255,255,.38)}
  </style></head><body><div class="cover">
    <div class="bg">${aiBackground ? `<img src="${aiBackground}" alt="">` : ''}</div>
    <div class="scrim"></div>
    <div class="content">
      <div><div class="brand">${escapeHtml(profileName || '公众号')}</div><div class="rule"></div></div>
      <h1>${escapeHtml(shortText(title, 30))}</h1>
      <div class="foot"><span>${escapeHtml(shortText(profileName || '', 10))}</span>${sourceNote ? `<span class="ai">${sourceNote}</span>` : ''}</div>
    </div>
  </div></body></html>`;
}

async function generateWechatCover({ title, digest, profileName, column, template }) {
  const safeTitle = String(title || '').trim();
  if (!safeTitle) throw new Error('标题为空');
  const resolved = resolveTemplate(safeTitle, '', `${digest || ''} ${column || ''}`, template);
  const aiBackground = await getBackground({ title: safeTitle, digest, template: resolved });

  const { chromium } = require('playwright-core');
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const widePage = await browser.newPage({
      viewport: { width: WIDE_WIDTH, height: WIDE_HEIGHT },
      deviceScaleFactor: WIDE_SCALE,
    });
    await widePage.setContent(buildWideHtml({
      title: safeTitle,
      digest: String(digest || '').trim(),
      profileName: String(profileName || '').trim(),
      column: String(column || '').trim(),
      template: resolved,
      aiBackground,
    }), { waitUntil: 'load' });
    await widePage.waitForTimeout(220);
    const wideName = `wechat-wide-${stamp}.png`;
    const widePath = path.join(WECHAT_COVERS_DIR, wideName);
    await widePage.screenshot({ path: widePath, type: 'png' });
    await widePage.close().catch(() => {});

    const squarePage = await browser.newPage({
      viewport: { width: SQUARE_SIZE, height: SQUARE_SIZE },
      deviceScaleFactor: SQUARE_SCALE,
    });
    await squarePage.setContent(buildSquareHtml({
      title: safeTitle,
      profileName: String(profileName || '').trim(),
      template: resolved,
      aiBackground,
    }), { waitUntil: 'load' });
    await squarePage.waitForTimeout(220);
    const squareName = `wechat-square-${stamp}.png`;
    const squarePath = path.join(WECHAT_COVERS_DIR, squareName);
    await squarePage.screenshot({ path: squarePath, type: 'png' });

    return {
      wide: {
        path: widePath,
        url: `/api/wechat-cover/file/${wideName}`,
        width: WIDE_WIDTH * WIDE_SCALE,
        height: WIDE_HEIGHT * WIDE_SCALE,
      },
      square: {
        path: squarePath,
        url: `/api/wechat-cover/file/${squareName}`,
        width: SQUARE_SIZE * SQUARE_SCALE,
        height: SQUARE_SIZE * SQUARE_SCALE,
      },
      template: resolved,
    };
  } finally {
    await browser.close().catch(() => {});
  }
}

function isWechatCoverPath(filePath) {
  if (!filePath) return false;
  const resolved = path.resolve(String(filePath));
  return resolved.startsWith(path.resolve(WECHAT_COVERS_DIR) + path.sep) && fs.existsSync(resolved);
}

module.exports = {
  WECHAT_COVERS_DIR,
  generateWechatCover,
  isWechatCoverPath,
  pickWechatScene,
};