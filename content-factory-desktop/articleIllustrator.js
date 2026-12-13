/**
 * 文章配图生成器
 * 按文章小标题生成 2-3 张本地编辑卡片（HTML/CSS + 无头 Edge 截图），
 * 不依赖外部图片库，发布时由 toutiaoPublisher 插入到对应段落之后。
 */
const fs = require('fs');
const path = require('path');
const os = require('os');

const DATA_DIR = path.join(process.env.APPDATA || os.homedir(), 'ai-content-factory');
const ARTICLE_IMAGES_DIR = path.join(DATA_DIR, 'article-images');
fs.mkdirSync(ARTICLE_IMAGES_DIR, { recursive: true });

const IMAGE_WIDTH = 1200;
const IMAGE_HEIGHT = 675;
const IMAGE_SCALE = 2;

const PALETTE = {
  news: {
    bg: 'linear-gradient(135deg,#18191d 0%,#0b0c0f 55%,#1d0b0b 100%)',
    accent: '#ff3b30',
    kicker: '#ff6b60',
    tag: '#ffb0aa',
    tagBg: 'rgba(255,59,48,.14)',
    tagBorder: 'rgba(255,59,48,.42)',
    brand: '热点观察',
    tagText: '#今日热点#',
  },
  tech: {
    bg: 'radial-gradient(circle at 78% 20%,#1d2b64 0%,#0a0f24 42%,#05060d 100%)',
    accent: '#4de1ff',
    kicker: '#7fe8ff',
    tag: '#a9f1ff',
    tagBg: 'rgba(77,225,255,.12)',
    tagBorder: 'rgba(77,225,255,.4)',
    brand: '科技观察',
    tagText: '#科技新鲜事#',
  },
  life: {
    bg: 'linear-gradient(160deg,#2b120b 0%,#4a1d0f 46%,#180c07 100%)',
    accent: '#ffb020',
    kicker: '#ffcf7a',
    tag: '#ffe0a3',
    tagBg: 'rgba(255,176,32,.14)',
    tagBorder: 'rgba(255,176,32,.45)',
    brand: '城市观察',
    tagText: '#城市生活#',
  },
  ent: {
    bg: 'radial-gradient(circle at 70% 22%,#4a104a 0%,#1a0620 46%,#09030f 100%)',
    accent: '#ff5fa2',
    kicker: '#ff9ecb',
    tag: '#ffc2de',
    tagBg: 'rgba(255,95,162,.14)',
    tagBorder: 'rgba(255,95,162,.42)',
    brand: '娱乐观察',
    tagText: '#今日娱乐#',
  },
};

function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function stripInlineMarkdown(text) {
  return String(text == null ? '' : text)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`{1,3}([^`]+)`{1,3}/g, '$1')
    .replace(/^>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function shortText(text, max) {
  const chars = Array.from(String(text || '').trim());
  if (chars.length <= max) return chars.join('');
  return chars.slice(0, max).join('') + '…';
}

function trimSummary(text, max = 128) {
  const plain = String(text || '').replace(/\s+/g, ' ').trim();
  const chars = Array.from(plain);
  if (chars.length <= max) return plain;
  const cut = chars.slice(0, max).join('');
  const hit = cut.match(/^[\s\S]*[。！？!?；;]/);
  return (hit ? hit[0] : cut + '…').trim();
}

function headingFromParagraph(text) {
  const plain = stripInlineMarkdown(text);
  const sentence = (plain.split(/[。！？!?]/)[0] || plain).trim();
  const pieces = sentence.split(/([，,；;：:、])/).filter(Boolean);
  let picked = '';
  for (const piece of pieces) {
    if (picked && Array.from(picked + piece).length > 22) break;
    picked += piece;
  }
  picked = picked.replace(/[，,；;：:、]$/, '').trim();
  return shortText(picked || sentence, 24);
}

/**
 * 把 Markdown 正文切成“小标题 + 段落”的候选卡片。
 * anchor 用于发布时在纯文本正文里定位插入点。
 */
function extractCandidates(content) {
  const body = String(content || '').replace(/^#\s+.+\n?/, '');
  const blocks = body.split(/\n{2,}/).map(b => b.trim()).filter(Boolean);
  const sections = [];
  let current = null;

  for (const block of blocks) {
    const headingMatch = block.match(/^#{1,6}\s+(.+)$/) || block.match(/^\*\*([^*\n]+)\*\*$/);
    if (headingMatch) {
      current = {
        heading: stripInlineMarkdown(headingMatch[1]),
        anchor: stripInlineMarkdown(headingMatch[1]),
        anchorType: 'heading',
        paragraphs: [],
      };
      sections.push(current);
      continue;
    }
    const plain = stripInlineMarkdown(block);
    if (!plain) continue;
    if (!current) {
      current = {
        heading: '',
        anchor: plain,
        anchorType: 'paragraph',
        paragraphs: [],
      };
      sections.push(current);
    }
    current.paragraphs.push(plain);
  }

  const candidates = [];
  for (const section of sections) {
    if (!section.paragraphs.length) continue;
    if (section.heading) {
      candidates.push({
        heading: section.heading,
        summary: section.paragraphs.join(' '),
        anchor: section.anchor,
        anchorType: 'heading',
      });
      // 只有一个标题的长文章：从后续段落补一张卡片
      if (section.paragraphs.length >= 3) {
        for (const paragraph of section.paragraphs.slice(1, 3)) {
          candidates.push({
            heading: headingFromParagraph(paragraph),
            summary: paragraph,
            anchor: paragraph,
            anchorType: 'paragraph',
          });
        }
      }
    } else {
      const paragraph = section.paragraphs[0];
      candidates.push({
        heading: headingFromParagraph(paragraph),
        summary: paragraph,
        anchor: paragraph,
        anchorType: 'paragraph',
      });
    }
  }

  // 没有小标题时，直接按段落生成卡片
  if (!candidates.length) {
    for (const block of blocks) {
      const plain = stripInlineMarkdown(block);
      if (!plain) continue;
      candidates.push({
        heading: headingFromParagraph(plain),
        summary: plain,
        anchor: plain,
        anchorType: 'paragraph',
      });
    }
  }

  return candidates;
}

function pickCandidates(candidates, max = 3) {
  const uniq = [];
  const seen = new Set();
  for (const item of candidates) {
    const key = `${item.anchor}|${item.heading}`;
    if (seen.has(key)) continue;
    seen.add(key);
    uniq.push(item);
  }
  if (uniq.length <= max) return uniq;
  const picked = [];
  const used = new Set();
  for (let i = 0; i < max; i++) {
    const index = Math.round((i * (uniq.length - 1)) / (max - 1));
    if (used.has(index)) continue;
    used.add(index);
    picked.push(uniq[index]);
  }
  return picked;
}

function headingSize(text) {
  const len = Array.from(text).length;
  if (len <= 10) return 82;
  if (len <= 16) return 68;
  if (len <= 22) return 58;
  if (len <= 30) return 50;
  return 44;
}

function skylineSvg() {
  return `<svg class="skyline" viewBox="0 0 1200 180" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M0 180V126h38v-20h30v20h34V94h48v32h38V72h36v54h44V104h54v22h32V64h46v62h40V110h58v16h34V80h48v46h44V94h40v32h50V56h40v70h50V116h44v-22h40v22h50V86h48v40h54V124h40v56Z" fill="#160a06"/>
    <g fill="#ffb020" opacity="0.5">
      <rect x="64" y="126" width="7" height="8"/><rect x="78" y="126" width="7" height="8"/>
      <rect x="186" y="98" width="7" height="8"/><rect x="200" y="98" width="7" height="8"/>
      <rect x="292" y="84" width="7" height="8"/><rect x="306" y="84" width="7" height="8"/>
      <rect x="440" y="116" width="7" height="8"/><rect x="456" y="116" width="7" height="8"/>
      <rect x="552" y="70" width="7" height="8"/><rect x="568" y="70" width="7" height="8"/>
      <rect x="706" y="102" width="7" height="8"/><rect x="722" y="102" width="7" height="8"/>
      <rect x="840" y="96" width="7" height="8"/><rect x="856" y="96" width="7" height="8"/>
      <rect x="984" y="92" width="7" height="8"/><rect x="1000" y="92" width="7" height="8"/>
      <rect x="1104" y="132" width="7" height="8"/><rect x="1120" y="132" width="7" height="8"/>
    </g>
  </svg>`;
}

function templateDeco(template, city) {
  if (template === 'tech') {
    return `<div class="glow glow1"></div><div class="glow glow2"></div>
      <svg class="circuit" viewBox="0 0 1200 675" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M720 675V452H900V310H1080V180H1200" stroke="#4de1ff" stroke-opacity=".3"/>
        <path d="M800 675V510H980V374H1200" stroke="#8b5cf6" stroke-opacity=".28"/>
        <path d="M660 675V552H780V430H900" stroke="#4de1ff" stroke-opacity=".15"/>
        <circle cx="900" cy="310" r="5" fill="#4de1ff"/><circle cx="980" cy="374" r="4" fill="#8b5cf6"/>
        <circle cx="1080" cy="180" r="4" fill="#4de1ff"/><circle cx="780" cy="430" r="3" fill="#4de1ff"/>
      </svg>
      <div class="code-mark">&lt;/&gt;</div>`;
  }
  if (template === 'life') {
    return `<div class="sun"></div>${skylineSvg()}${city ? `<div class="city-mark">${escapeHtml(city)}</div>` : ''}`;
  }
  if (template === 'ent') {
    return `<div class="glow glow1"></div><div class="glow glow2"></div>
      <div class="stars"></div><div class="star-mark">✦</div>`;
  }
  return `<div class="news-block"></div><div class="news-line"></div><div class="quote">“</div><div class="grid"></div>`;
}

function buildCardHtml({ heading, summary, index, total, template, city }) {
  const p = PALETTE[template] || PALETTE.news;
  const displayHeading = shortText(heading || '文章要点', 34);
  const size = headingSize(displayHeading);
  const displaySummary = trimSummary(summary, 128);
  const kicker = city ? `头条本地 · ${city}` : `${p.brand} · 文章配图`;
  const tag = city ? `#${city}身边事#` : p.tagText;
  const indexLabel = `${String(index).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;

  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:${IMAGE_WIDTH}px;height:${IMAGE_HEIGHT}px;overflow:hidden;background:#000}
  body{font-family:"Microsoft YaHei","PingFang SC","Noto Sans CJK SC","Source Han Sans SC",sans-serif;-webkit-font-smoothing:antialiased}
  .card{position:relative;width:${IMAGE_WIDTH}px;height:${IMAGE_HEIGHT}px;overflow:hidden;color:#fff;background:#0b0c0f}
  .bg,.deco{position:absolute;inset:0;overflow:hidden}
  .bg{background:${p.bg}}
  .deco{pointer-events:none}
  .content{position:relative;z-index:3;height:100%;padding:44px 64px 36px;display:flex;flex-direction:column}
  .top{display:flex;align-items:center;justify-content:space-between}
  .kicker{display:flex;align-items:center;gap:12px;font-size:19px;font-weight:700;letter-spacing:3px;color:${p.kicker}}
  .kicker .bar{width:38px;height:3px;border-radius:2px;background:${p.accent}}
  .index{font-family:Georgia,serif;font-size:20px;letter-spacing:2px;color:rgba(255,255,255,.48)}
  .main{flex:1;display:flex;flex-direction:column;justify-content:center;padding:6px 0 0}
  h1{font-size:${size}px;line-height:1.2;font-weight:900;letter-spacing:1px;max-width:1000px;text-shadow:0 6px 36px rgba(0,0,0,.4);
    text-wrap:balance;
    display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .rule{width:72px;height:5px;border-radius:3px;background:${p.accent};margin:18px 0 16px}
  .summary{font-size:23px;line-height:1.72;color:rgba(255,255,255,.7);max-width:920px;
    display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .bottom{display:flex;align-items:center;justify-content:space-between}
  .tag{font-size:17px;font-weight:700;letter-spacing:1px;padding:7px 16px;border-radius:999px;
    background:${p.tagBg};border:1px solid ${p.tagBorder};color:${p.tag}}
  .brand{font-size:14px;letter-spacing:3px;color:rgba(255,255,255,.4);font-weight:600}
  .ghost{position:absolute;right:44px;bottom:-86px;font-family:Georgia,serif;font-size:300px;line-height:1;font-weight:900;color:rgba(255,255,255,.05)}
  .news-block{position:absolute;width:520px;height:900px;right:-220px;top:-160px;background:#e8262d;transform:rotate(24deg);opacity:.88}
  .news-line{position:absolute;width:700px;height:1px;right:-80px;top:430px;background:rgba(255,255,255,.2);transform:rotate(24deg)}
  .quote{position:absolute;left:30px;top:-90px;font-family:Georgia,serif;font-size:470px;line-height:1;font-weight:900;color:rgba(255,255,255,.05)}
  .grid{position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.045) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.045) 1px,transparent 1px);background-size:70px 70px;-webkit-mask-image:linear-gradient(90deg,#000,transparent 72%);mask-image:linear-gradient(90deg,#000,transparent 72%)}
  .glow{position:absolute;border-radius:50%;filter:blur(12px)}
  .glow1{width:520px;height:520px;right:0;top:-190px;background:radial-gradient(circle,${template === 'ent' ? 'rgba(255,95,162,.32)' : 'rgba(77,225,255,.32)'},transparent 66%)}
  .glow2{width:460px;height:460px;right:-120px;bottom:-180px;background:radial-gradient(circle,rgba(139,92,246,.4),transparent 68%)}
  .circuit{position:absolute;inset:0;width:100%;height:100%;opacity:.9}
  .code-mark{position:absolute;right:52px;bottom:110px;font-family:Consolas,monospace;font-size:130px;font-weight:700;color:rgba(77,225,255,.1);letter-spacing:-5px}
  .sun{position:absolute;width:420px;height:420px;border-radius:50%;right:30px;top:-130px;background:radial-gradient(circle,#ffd48a 0%,#ff8a3d 44%,rgba(255,107,53,0) 70%);filter:blur(2px);opacity:.92}
  .skyline{position:absolute;left:0;right:0;bottom:0;width:100%;height:190px;opacity:.9}
  .city-mark{position:absolute;right:28px;bottom:82px;writing-mode:vertical-rl;font-size:46px;line-height:1;letter-spacing:12px;font-weight:900;color:rgba(255,255,255,.12)}
  .stars{position:absolute;inset:0;background-image:radial-gradient(rgba(255,255,255,.55) 1px,transparent 1px);background-size:80px 80px;opacity:.13}
  .star-mark{position:absolute;right:84px;top:130px;font-size:200px;line-height:1;color:rgba(255,255,255,.07)}
</style></head>
<body><div class="card">
  <div class="bg"></div><div class="deco">${templateDeco(template, city)}</div>
  <div class="ghost">${String(index).padStart(2, '0')}</div>
  <div class="content">
    <div class="top"><div class="kicker"><span class="bar"></span>${escapeHtml(kicker)}</div><div class="index">${indexLabel}</div></div>
    <div class="main"><h1>${escapeHtml(displayHeading)}</h1><div class="rule"></div><p class="summary">${escapeHtml(displaySummary)}</p></div>
    <div class="bottom"><div class="tag">${escapeHtml(tag)}</div><div class="brand">AI 内容工厂 · 配图</div></div>
  </div>
</div></body></html>`;
}

async function generateArticleImages({ title, content, template, city, style }) {
  const safeTitle = String(title || '').trim();
  const safeContent = String(content || '').trim();
  if (!safeTitle) throw new Error('标题为空');
  if (!safeContent) throw new Error('文章内容为空');

  const { resolveTemplate } = require('./coverDesigner');
  const resolved = resolveTemplate(safeTitle, city, style, template);
  const candidates = extractCandidates(safeContent);
  if (!candidates.length) throw new Error('没有可生成配图的段落');

  // 有小标题时优先用小标题，避免第一张图重复开头段落
  const headingCandidates = candidates.filter(item => item.anchorType === 'heading');
  const pool = headingCandidates.length >= 2 ? headingCandidates : candidates;
  const picked = pickCandidates(pool, 3);
  const { chromium } = require('playwright-core');
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: IMAGE_WIDTH, height: IMAGE_HEIGHT },
      deviceScaleFactor: IMAGE_SCALE,
    });
    const images = [];
    for (let i = 0; i < picked.length; i++) {
      const item = picked[i];
      const html = buildCardHtml({
        heading: item.heading,
        summary: item.summary,
        index: i + 1,
        total: picked.length,
        template: resolved,
        city: city || '',
      });
      await page.setContent(html, { waitUntil: 'load' });
      await page.waitForTimeout(200);
      const name = `article-${Date.now()}-${i + 1}-${Math.random().toString(36).slice(2, 7)}.png`;
      const filePath = path.join(ARTICLE_IMAGES_DIR, name);
      await page.screenshot({ path: filePath, type: 'png' });
      images.push({
        path: filePath,
        url: `/api/article-images/file/${name}`,
        anchor: item.anchor,
        anchorType: item.anchorType,
        heading: item.heading,
        summary: trimSummary(item.summary, 80),
        caption: shortText(item.heading, 46),
        index: i + 1,
        template: resolved,
        width: IMAGE_WIDTH * IMAGE_SCALE,
        height: IMAGE_HEIGHT * IMAGE_SCALE,
      });
    }
    return { template: resolved, images };
  } finally {
    await browser.close().catch(() => {});
  }
}

function isArticleImagePath(filePath) {
  if (!filePath) return false;
  const resolved = path.resolve(String(filePath));
  return resolved.startsWith(path.resolve(ARTICLE_IMAGES_DIR) + path.sep) && fs.existsSync(resolved);
}

module.exports = {
  ARTICLE_IMAGES_DIR,
  generateArticleImages,
  isArticleImagePath,
  extractCandidates,
};