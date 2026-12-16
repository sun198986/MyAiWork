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
  // U+FFFD 是解码失败留下的替换字符，图片里会显示成黑色问号菱形；旧草稿里可能残留，渲染前清掉
  return String(value == null ? '' : value).replace(/\uFFFD/g, '').replace(/[&<>"']/g, c => ({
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
  const plain = String(text || '')
    .replace(/#[^#\s]{1,30}#/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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
    const headingMatch = block.match(/^#{1,6}\s+([^\n]+)/) || block.match(/^\*\*([^*\n]+)\*\*/);
    if (headingMatch) {
      const heading = stripInlineMarkdown(headingMatch[1]).trim();
      current = {
        heading,
        anchor: heading,
        anchorType: 'heading',
        paragraphs: [],
      };
      sections.push(current);
      // 小标题和正文之间没有空行时，同一块里剩下的内容仍算本节正文
      const rest = stripInlineMarkdown(block.slice(headingMatch[0].length)).trim();
      if (rest) current.paragraphs.push(rest);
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

function shanghaiSceneSvg(variant) {
  const scene = ((variant % 3) + 3) % 3;
  if (scene === 1) return sihangSceneSvg();
  if (scene === 2) return lujiazuiSceneSvg();
  return waibaiduSceneSvg();
}

/**
 * 上海地标插画：全部由本文件内的 SVG 几何图形绘制，
 * 不使用任何第三方照片、图库素材、商标或人物肖像。
 * 公共建筑只做简化轮廓表现，画面标注“原创矢量插画 · 非实景照片”。
 */
function waibaiduSceneSvg() {
  return `<svg class="city-scene" viewBox="0 0 1200 675" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="wb-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#06101f"/><stop offset=".46" stop-color="#12395a"/>
      <stop offset=".78" stop-color="#8d4f44"/><stop offset="1" stop-color="#e89a58"/>
    </linearGradient>
    <linearGradient id="wb-water" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0d2235"/><stop offset="1" stop-color="#050b12"/>
    </linearGradient>
    <radialGradient id="wb-glow" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#ffcf8a" stop-opacity=".55"/><stop offset="1" stop-color="#ffcf8a" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="675" fill="url(#wb-sky)"/>
  <circle cx="930" cy="238" r="150" fill="url(#wb-glow)"/>
  <circle cx="930" cy="238" r="46" fill="#ffe0ad" opacity=".92"/>
  <path d="M0 470V392h40v-28h26v28h34v-56h44v56h30v-18h48v18h34v-70h52v70h30v-30h40v30h36v-52h50v52h34v-22h44v22h30v-64h56v64h40v-18h52v18h34v-46h48v46h38v-28h44v28h30v-58h52v58h44v-20h40v20h34v-40h44v40h30v-24h48v24h40v78z" fill="#0a1725"/>
  <path d="M980 470V300h34v-28h26v-28h30v28h26v28h34v170z" fill="#101e2d"/>
  <g fill="#f6b76a" opacity=".55">
    <rect x="992" y="318" width="8" height="10"/><rect x="1010" y="318" width="8" height="10"/><rect x="1028" y="318" width="8" height="10"/><rect x="1046" y="318" width="8" height="10"/>
    <rect x="992" y="344" width="8" height="10"/><rect x="1010" y="344" width="8" height="10"/><rect x="1028" y="344" width="8" height="10"/><rect x="1046" y="344" width="8" height="10"/>
    <rect x="992" y="370" width="8" height="10"/><rect x="1010" y="370" width="8" height="10"/><rect x="1028" y="370" width="8" height="10"/><rect x="1046" y="370" width="8" height="10"/>
  </g>
  <rect y="470" width="1200" height="205" fill="url(#wb-water)"/>
  <g opacity=".28" stroke="#ffb46a">
    <path d="M120 512h180M360 540h220M680 508h190M920 552h160" stroke-width="2"/>
    <path d="M200 584h150M520 596h240M860 578h180" stroke-width="1.5"/>
  </g>
  <g fill="none" stroke="#64798c" stroke-linecap="round">
    <path d="M40 470H1160" stroke-width="16"/>
    <path d="M40 500H1160" stroke-width="7" opacity=".55"/>
    <path d="M470 470V330M530 470V330M470 330H530" stroke-width="9"/>
    <path d="M850 470V330M910 470V330M850 330H910" stroke-width="9"/>
    <g stroke-width="4" opacity=".85">
      <path d="M40 470L130 400L220 470L310 400L400 470L470 400"/>
      <path d="M530 400L620 470L710 400L800 470L850 400"/>
      <path d="M910 400L1000 470L1090 400L1160 440"/>
      <path d="M40 470L130 540L220 470L310 540L400 470L470 540" opacity=".5"/>
      <path d="M530 540L620 470L710 540L800 470L850 540" opacity=".5"/>
      <path d="M910 540L1000 470L1090 540L1160 500" opacity=".5"/>
      <path d="M470 330L530 470M530 330L470 470M850 330L910 470M910 330L850 470"/>
    </g>
    <g stroke="#ffc078" stroke-width="3" opacity=".85">
      <path d="M90 458v-14M170 458v-14M250 458v-14M330 458v-14M410 458v-14M490 458v-14M570 458v-14M650 458v-14M730 458v-14M810 458v-14M890 458v-14M970 458v-14M1050 458v-14M1130 458v-14"/>
    </g>
  </g>
  <g transform="translate(0 1000) scale(1 -1)" opacity=".13" fill="none" stroke="#8fb3c9" stroke-linecap="round">
    <path d="M40 470H1160" stroke-width="16"/>
    <path d="M470 470V330M530 470V330M470 330H530" stroke-width="9"/>
    <path d="M850 470V330M910 470V330M850 330H910" stroke-width="9"/>
  </g>
  <path d="M0 610Q180 588 360 602T720 598T1080 590L1200 600V675H0Z" fill="#050b12"/>
  <g fill="#050b12">
    <path d="M70 610v-52c0-26 18-44 40-44s40 18 40 44v52z"/>
    <path d="M1010 604v-44c0-22 16-38 34-38s34 16 34 38v44z"/>
  </g>
  <g stroke="#0b1622" stroke-width="7" fill="none">
    <path d="M40 610H1160M90 610v-48M230 610v-44M370 610v-50M510 610v-46M650 610v-48M790 610v-44M930 610v-50M1070 610v-46"/>
  </g>
  <g fill="#ffbd7a" opacity=".85">
    <circle cx="90" cy="558" r="4"/><circle cx="230" cy="562" r="4"/><circle cx="370" cy="556" r="4"/><circle cx="510" cy="560" r="4"/><circle cx="650" cy="558" r="4"/><circle cx="790" cy="562" r="4"/><circle cx="930" cy="556" r="4"/><circle cx="1070" cy="560" r="4"/>
  </g>
  <g fill="#02060b">
    <circle cx="560" cy="572" r="5"/><path d="M555 580h10l4 24h-18z"/>
    <circle cx="600" cy="576" r="4"/><path d="M596 583h8l3 20h-14z"/>
    <circle cx="640" cy="570" r="5"/><path d="M635 578h10l4 26h-18z"/>
  </g>
</svg>`;
}

function lujiazuiSceneSvg() {
  return `<svg class="city-scene" viewBox="0 0 1200 675" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="lj-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#050d1a"/><stop offset=".5" stop-color="#102a44"/>
      <stop offset=".8" stop-color="#6b3f4a"/><stop offset="1" stop-color="#d97a4f"/>
    </linearGradient>
    <linearGradient id="lj-water" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0a1d30"/><stop offset="1" stop-color="#04090f"/>
    </linearGradient>
    <radialGradient id="lj-glow" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#ffca86" stop-opacity=".45"/><stop offset="1" stop-color="#ffca86" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="675" fill="url(#lj-sky)"/>
  <circle cx="980" cy="176" r="140" fill="url(#lj-glow)"/>
  <circle cx="980" cy="176" r="40" fill="#ffe1b0" opacity=".85"/>
  <path d="M560 500V430h40v-26h34v26h44v-48h50v48h30v-20h44v20h38v-58h48v58h36v-30h42v30h40v-46h50v46h44v-24h46v24h42v-36h38v36h40v70z" fill="#081626"/>
  <g fill="#f6b76a" opacity=".4">
    <rect x="590" y="452" width="7" height="9"/><rect x="608" y="452" width="7" height="9"/>
    <rect x="700" y="440" width="7" height="9"/><rect x="718" y="440" width="7" height="9"/>
    <rect x="830" y="454" width="7" height="9"/><rect x="848" y="454" width="7" height="9"/>
    <rect x="960" y="442" width="7" height="9"/><rect x="978" y="442" width="7" height="9"/>
    <rect x="1080" y="456" width="7" height="9"/><rect x="1098" y="456" width="7" height="9"/>
  </g>
  <!-- 上海中心 -->
  <path d="M742 500C760 390 780 270 800 205C810 172 826 172 836 205C856 270 876 390 894 500Z" fill="#153149" stroke="#2f5c78" stroke-width="2"/>
  <path d="M800 205C806 300 818 410 826 500" stroke="#4e87a6" stroke-width="3" opacity=".55" fill="none"/>
  <g fill="#ffd08a" opacity=".55">
    <rect x="780" y="330" width="6" height="8"/><rect x="798" y="300" width="6" height="8"/><rect x="816" y="360" width="6" height="8"/><rect x="834" y="410" width="6" height="8"/>
  </g>
  <!-- 环球金融中心 -->
  <path d="M910 500L930 232H986L1006 500Z" fill="#102638" stroke="#315a72" stroke-width="2"/>
  <path d="M948 258H968L976 430H940Z" fill="#0a1826"/>
  <g fill="#ffd08a" opacity=".5">
    <rect x="920" y="300" width="5" height="8"/><rect x="920" y="340" width="5" height="8"/><rect x="920" y="380" width="5" height="8"/><rect x="980" y="320" width="5" height="8"/><rect x="980" y="360" width="5" height="8"/>
  </g>
  <!-- 东方明珠 -->
  <g stroke="#d9e7f2" stroke-width="7" fill="none" opacity=".95">
    <path d="M1050 500L1072 350M1114 500L1092 350"/>
    <path d="M1092 350V218M1092 180V120"/>
  </g>
  <g fill="#e8b7bd" opacity=".95">
    <circle cx="1092" cy="360" r="30"/><circle cx="1092" cy="272" r="24"/><circle cx="1092" cy="200" r="17"/>
  </g>
  <g fill="#ffd6a0" opacity=".7">
    <circle cx="1082" cy="352" r="4"/><circle cx="1102" cy="352" r="4"/><circle cx="1084" cy="266" r="3"/><circle cx="1100" cy="266" r="3"/>
  </g>
  <!-- 金茂大厦 -->
  <g fill="#132b3f" stroke="#2d536b" stroke-width="2">
    <rect x="1130" y="300" width="42" height="200"/>
    <rect x="1138" y="258" width="26" height="44"/>
    <rect x="1144" y="226" width="14" height="34"/>
    <path d="M1144 226L1151 196L1158 226Z"/>
  </g>
  <g fill="#ffd08a" opacity=".55">
    <rect x="1138" y="320" width="6" height="8"/><rect x="1158" y="320" width="6" height="8"/><rect x="1138" y="360" width="6" height="8"/><rect x="1158" y="360" width="6" height="8"/>
  </g>
  <rect y="500" width="1200" height="175" fill="url(#lj-water)"/>
  <g opacity=".3" stroke="#ffd08a">
    <path d="M760 530h90M920 552h110M1060 522h80M620 572h130M980 590h120" stroke-width="2"/>
  </g>
  <g opacity=".18" fill="#d9e7f2">
    <rect x="758" y="500" width="120" height="70"/><rect x="918" y="500" width="78" height="58"/><rect x="1060" y="500" width="70" height="64"/>
  </g>
  <path d="M0 610Q200 588 400 602T800 596T1200 590V675H0Z" fill="#050b12"/>
  <g stroke="#0b1622" stroke-width="7" fill="none">
    <path d="M20 610H1180M70 610v-46M210 610v-52M350 610v-44M490 610v-48M630 610v-44M770 610v-50M910 610v-46M1050 610v-50"/>
  </g>
  <g fill="#050b12">
    <path d="M60 610v-46c0-24 16-40 36-40s36 16 36 40v46z"/>
    <path d="M1010 606v-40c0-20 14-34 30-34s30 14 30 34v40z"/>
  </g>
  <g fill="#ffbd7a" opacity=".85">
    <circle cx="70" cy="562" r="4"/><circle cx="210" cy="556" r="4"/><circle cx="350" cy="564" r="4"/><circle cx="490" cy="560" r="4"/><circle cx="630" cy="564" r="4"/><circle cx="770" cy="558" r="4"/><circle cx="910" cy="562" r="4"/><circle cx="1050" cy="558" r="4"/>
  </g>
  <g fill="#02060b">
    <circle cx="450" cy="572" r="5"/><path d="M445 580h10l4 24h-18z"/>
    <circle cx="500" cy="576" r="4"/><path d="M496 583h8l3 20h-14z"/>
    <circle cx="550" cy="570" r="5"/><path d="M545 578h10l4 26h-18z"/>
  </g>
</svg>`;
}

function sihangSceneSvg() {
  return `<svg class="city-scene" viewBox="0 0 1200 675" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="sh-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#06111e"/><stop offset=".5" stop-color="#143047"/>
      <stop offset=".8" stop-color="#8c563f"/><stop offset="1" stop-color="#e39a5c"/>
    </linearGradient>
    <linearGradient id="sh-water" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0c2132"/><stop offset="1" stop-color="#050b12"/>
    </linearGradient>
    <radialGradient id="sh-glow" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#ffcf8a" stop-opacity=".5"/><stop offset="1" stop-color="#ffcf8a" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="675" fill="url(#sh-sky)"/>
  <circle cx="980" cy="214" r="140" fill="url(#sh-glow)"/>
  <circle cx="980" cy="214" r="42" fill="#ffe0ad" opacity=".9"/>
  <path d="M0 500V420h36v-24h30v24h40v-44h46v44h30v-18h42v18h38v-54h50v54h34v-26h40v26h36v-42h46v42h34v-20h50v20h38v-34h44v34h40v80z" fill="#081726" opacity=".9"/>
  <!-- 远处桥梁 -->
  <g stroke="#3f586b" stroke-width="4" fill="none" opacity=".7">
    <path d="M0 472H330M40 472V430M110 472V430M180 472V430M250 472V430M320 472V430"/>
    <path d="M40 430L110 472L180 430L250 472L320 430" opacity=".7"/>
  </g>
  <!-- 四行仓库 -->
  <g>
    <rect x="690" y="298" width="470" height="212" fill="#182b3b"/>
    <rect x="690" y="298" width="470" height="14" fill="#253f52"/>
    <rect x="850" y="218" width="104" height="292" fill="#1c3244"/>
    <rect x="850" y="218" width="104" height="12" fill="#2c4a5f"/>
    <path d="M850 218L902 176L954 218Z" fill="#152838"/>
    <g fill="#f2b46a" opacity=".8">
      <rect x="720" y="332" width="34" height="50" rx="17"/><rect x="782" y="332" width="34" height="50" rx="17"/><rect x="980" y="332" width="34" height="50" rx="17"/><rect x="1042" y="332" width="34" height="50" rx="17"/>
      <rect x="720" y="402" width="34" height="50" rx="17"/><rect x="782" y="402" width="34" height="50" rx="17"/><rect x="980" y="402" width="34" height="50" rx="17"/><rect x="1042" y="402" width="34" height="50" rx="17"/>
      <rect x="720" y="472" width="34" height="38" rx="17"/><rect x="782" y="472" width="34" height="38" rx="17"/><rect x="980" y="472" width="34" height="38" rx="17"/><rect x="1042" y="472" width="34" height="38" rx="17"/>
    </g>
    <g fill="#132432">
      <rect x="730" y="332" width="4" height="50"/><rect x="740" y="332" width="4" height="50"/>
      <rect x="792" y="332" width="4" height="50"/><rect x="802" y="332" width="4" height="50"/>
      <rect x="990" y="332" width="4" height="50"/><rect x="1000" y="332" width="4" height="50"/>
      <rect x="1052" y="332" width="4" height="50"/><rect x="1062" y="332" width="4" height="50"/>
    </g>
    <path d="M870 510V430c0-24 14-42 32-42s32 18 32 42v80z" fill="#0d1c29"/>
    <g fill="#f2b46a" opacity=".75">
      <rect x="884" y="240" width="10" height="20"/><rect x="910" y="240" width="10" height="20"/>
      <rect x="884" y="278" width="10" height="20"/><rect x="910" y="278" width="10" height="20"/>
    </g>
  </g>
  <rect y="500" width="1200" height="175" fill="url(#sh-water)"/>
  <g opacity=".28" stroke="#ffb46a">
    <path d="M720 530h120M900 552h160M1080 522h80M40 560h220M300 590h180" stroke-width="2"/>
  </g>
  <g opacity=".14" fill="#f2b46a">
    <rect x="710" y="500" width="420" height="80"/>
  </g>
  <path d="M0 612Q180 590 360 604T720 598T1080 590L1200 600V675H0Z" fill="#050b12"/>
  <g fill="#050b12">
    <path d="M80 612v-58c0-28 20-48 44-48s44 20 44 48v58z"/>
    <path d="M200 612v-44c0-22 16-38 34-38s34 16 34 38v44z"/>
    <path d="M520 612v-40c0-20 14-34 30-34s30 14 30 34v40z"/>
  </g>
  <g stroke="#0b1622" stroke-width="7" fill="none">
    <path d="M20 612H1180M100 612v-50M240 612v-42M380 612v-48M520 612v-44M660 612v-50M800 612v-44M940 612v-48M1080 612v-42"/>
  </g>
  <g fill="#ffbd7a" opacity=".85">
    <circle cx="100" cy="562" r="4"/><circle cx="240" cy="570" r="4"/><circle cx="380" cy="564" r="4"/><circle cx="520" cy="568" r="4"/><circle cx="660" cy="562" r="4"/><circle cx="800" cy="568" r="4"/><circle cx="940" cy="564" r="4"/><circle cx="1080" cy="570" r="4"/>
  </g>
  <g fill="#02060b">
    <circle cx="420" cy="574" r="5"/><path d="M415 582h10l4 24h-18z"/>
    <circle cx="470" cy="578" r="4"/><path d="M466 585h8l3 20h-14z"/>
    <circle cx="520" cy="572" r="5"/><path d="M515 580h10l4 26h-18z"/>
  </g>
</svg>`;
}

/* ── 内容场景插画：按小标题关键词匹配，全部为本地矢量绘制 ── */

const SCENE_SKY = {
  dusk: ['#06101f', '#12395a', '#8d4f44', '#e89a58'],
  night: ['#050b16', '#0d2034', '#26394a', '#6b4438'],
  morning: ['#12233a', '#2f4f68', '#c68a5c', '#f0c07c'],
}

function sceneWrap(prefix, inner, { moonX = 960, moonY = 196, moonR = 40, sky = SCENE_SKY.dusk } = {}) {
  return `<svg class="city-scene" viewBox="0 0 1200 675" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="${prefix}-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${sky[0]}"/><stop offset=".46" stop-color="${sky[1]}"/>
      <stop offset=".78" stop-color="${sky[2]}"/><stop offset="1" stop-color="${sky[3]}"/>
    </linearGradient>
    <radialGradient id="${prefix}-glow" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#ffcf8a" stop-opacity=".5"/><stop offset="1" stop-color="#ffcf8a" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="675" fill="url(#${prefix}-sky)"/>
  <circle cx="${moonX}" cy="${moonY}" r="140" fill="url(#${prefix}-glow)"/>
  <circle cx="${moonX}" cy="${moonY}" r="${moonR}" fill="#ffe0ad" opacity=".92"/>
  ${inner}
</svg>`
}

function distantSkyline(color = '#081726', opacity = 1) {
  return `<path d="M0 500V420h36v-24h30v24h40v-44h46v44h30v-18h42v18h38v-54h50v54h34v-26h40v26h36v-42h46v42h34v-20h50v20h38v-34h44v34h40v80z" fill="${color}" opacity="${opacity}"/>`
}

function streetBase(y, color = '#050b12') {
  return `<rect y="${y}" width="1200" height="${675 - y}" fill="${color}"/>
  <g stroke="#0b1622" stroke-width="7" fill="none">
    <path d="M20 ${y}H1180M110 ${y}v42M250 ${y}v46M390 ${y}v40M530 ${y}v44M670 ${y}v42M810 ${y}v46M950 ${y}v40M1090 ${y}v44"/>
  </g>
  <g fill="#ffbd7a" opacity=".8">
    <circle cx="110" cy="${y - 48}" r="4"/><circle cx="250" cy="${y - 44}" r="4"/><circle cx="390" cy="${y - 50}" r="4"/>
    <circle cx="530" cy="${y - 46}" r="4"/><circle cx="670" cy="${y - 48}" r="4"/><circle cx="810" cy="${y - 44}" r="4"/>
    <circle cx="950" cy="${y - 50}" r="4"/><circle cx="1090" cy="${y - 46}" r="4"/>
  </g>`
}

function peopleSilhouette(points, color = '#02060b') {
  return `<g fill="${color}">${points.map(([x, y, s = 1]) => `
    <circle cx="${x}" cy="${y}" r="${5 * s}"/>
    <path d="M${x - 5 * s} ${y + 7 * s}h${10 * s}l${4 * s} ${22 * s}h-${18 * s}z"/>`).join('')}
  </g>`
}

/** 租房 / 看房：老公房、亮灯的窗户、路灯和看房的人 */
function rentalSceneSvg(variant = 0) {
  const shifted = variant % 2 === 1;
  const inner = `
  <g${shifted ? ' transform="translate(96 -26)"' : ''}>
  ${distantSkyline('#081726', '.85')}
  <g>
    <rect x="470" y="300" width="180" height="290" fill="#142636"/>
    <path d="M470 300L560 246L650 300Z" fill="#0e1d2a"/>
    <rect x="660" y="264" width="200" height="326" fill="#172b3c"/>
    <path d="M660 264L760 206L860 264Z" fill="#101f2c"/>
    <rect x="870" y="312" width="180" height="278" fill="#132434"/>
    <path d="M870 312L960 260L1050 312Z" fill="#0e1c28"/>
    <rect x="1060" y="280" width="150" height="310" fill="#172b3c"/>
    <path d="M1060 280L1135 230L1210 280Z" fill="#101f2c"/>
  </g>
  <g fill="#f6b76a">
    <rect x="500" y="334" width="20" height="28" opacity=".8"/><rect x="536" y="334" width="20" height="28" opacity=".35"/>
    <rect x="572" y="334" width="20" height="28" opacity=".7"/><rect x="608" y="334" width="20" height="28" opacity=".25"/>
    <rect x="500" y="392" width="20" height="28" opacity=".3"/><rect x="536" y="392" width="20" height="28" opacity=".75"/>
    <rect x="572" y="392" width="20" height="28" opacity=".55"/><rect x="608" y="392" width="20" height="28" opacity=".85"/>
    <rect x="500" y="450" width="20" height="28" opacity=".65"/><rect x="536" y="450" width="20" height="28" opacity=".3"/>
    <rect x="572" y="450" width="20" height="28" opacity=".8"/><rect x="608" y="450" width="20" height="28" opacity=".4"/>
    <rect x="690" y="300" width="22" height="30" opacity=".7"/><rect x="730" y="300" width="22" height="30" opacity=".3"/>
    <rect x="770" y="300" width="22" height="30" opacity=".85"/><rect x="810" y="300" width="22" height="30" opacity=".45"/>
    <rect x="690" y="360" width="22" height="30" opacity=".35"/><rect x="730" y="360" width="22" height="30" opacity=".8"/>
    <rect x="770" y="360" width="22" height="30" opacity=".5"/><rect x="810" y="360" width="22" height="30" opacity=".7"/>
    <rect x="690" y="420" width="22" height="30" opacity=".8"/><rect x="730" y="420" width="22" height="30" opacity=".55"/>
    <rect x="770" y="420" width="22" height="30" opacity=".3"/><rect x="810" y="420" width="22" height="30" opacity=".75"/>
    <rect x="900" y="348" width="20" height="26" opacity=".6"/><rect x="934" y="348" width="20" height="26" opacity=".3"/>
    <rect x="968" y="348" width="20" height="26" opacity=".8"/><rect x="900" y="402" width="20" height="26" opacity=".4"/>
    <rect x="934" y="402" width="20" height="26" opacity=".85"/><rect x="968" y="402" width="20" height="26" opacity=".5"/>
    <rect x="1086" y="316" width="20" height="26" opacity=".7"/><rect x="1120" y="316" width="20" height="26" opacity=".35"/>
    <rect x="1154" y="316" width="20" height="26" opacity=".6"/><rect x="1086" y="372" width="20" height="26" opacity=".3"/>
    <rect x="1120" y="372" width="20" height="26" opacity=".8"/><rect x="1154" y="372" width="20" height="26" opacity=".5"/>
  </g>
  <g stroke="#2c465b" stroke-width="3" opacity=".75" fill="none">
    <path d="M490 384h150M490 442h150M680 354h190M680 414h190M890 396h150M1080 366h120"/>
  </g>
  <g fill="#22394c">
    <rect x="512" y="470" width="34" height="24" rx="2"/><rect x="724" y="456" width="34" height="24" rx="2"/>
    <rect x="1004" y="462" width="34" height="24" rx="2"/><rect x="1122" y="430" width="34" height="24" rx="2"/>
  </g>
  <g stroke="#0b1622" stroke-width="8" fill="none">
    <path d="M420 590V470M404 470h32M410 430h20"/>
    <path d="M436 590V482"/>
  </g>
  <circle cx="420" cy="428" r="15" fill="#ffcf8a" opacity=".85"/>
  <g stroke="#0b1622" stroke-width="5" fill="none">
    <circle cx="880" cy="562" r="22"/><circle cx="952" cy="562" r="22"/>
    <path d="M880 562h72M902 540l22 22M930 540l22 22M880 542h74"/>
  </g>
  </g>
  ${streetBase(590)}
  ${peopleSilhouette([[744, 598], [786, 604, .9], [1150, 600, .95]])}
  <g stroke="#15304a" stroke-width="2" opacity=".45"><path d="M0 620H1200M0 648H1200"/></g>`
  return sceneWrap('rt', inner, shifted
    ? { sky: SCENE_SKY.morning, moonX: 260, moonY: 210, moonR: 30 }
    : { moonX: 930, moonY: 148, moonR: 34 })
}

/** 搬家 / 入住：纸箱、行李、钥匙和空房间 */
function movingSceneSvg() {
  const inner = `
  <rect width="1200" height="675" fill="#121c26"/>
  <rect width="1200" height="520" fill="#182733"/>
  <g>
    <rect x="740" y="70" width="380" height="300" fill="#08131f" stroke="#2b465a" stroke-width="10"/>
    <g opacity=".75">
      <path d="M770 340V270h34v-36h42v36h28v-52h44v52h30v-28h42v28h32v-38h38v38h28v70z" fill="#102334"/>
      <circle cx="1020" cy="150" r="24" fill="#ffe0ad" opacity=".8"/>
      <g fill="#f6b76a" opacity=".55">
        <rect x="806" y="288" width="7" height="9"/><rect x="824" y="288" width="7" height="9"/>
        <rect x="880" y="258" width="7" height="9"/><rect x="898" y="258" width="7" height="9"/>
        <rect x="960" y="280" width="7" height="9"/><rect x="978" y="280" width="7" height="9"/>
      </g>
    </g>
    <path d="M930 70v300M740 220h380" stroke="#2b465a" stroke-width="7" fill="none"/>
  </g>
  <rect y="520" width="1200" height="155" fill="#0a1219"/>
  <g fill="#8a6a44">
    <rect x="520" y="404" width="150" height="118" rx="4"/>
    <rect x="700" y="444" width="190" height="78" rx="4"/>
    <rect x="980" y="416" width="140" height="106" rx="4"/>
  </g>
  <g stroke="#5c4529" stroke-width="4" fill="none">
    <path d="M520 444h150M595 404v118M700 483h190M795 444v78M980 460h140M1050 416v106"/>
  </g>
  <g fill="#d9c7a8" opacity=".55">
    <rect x="548" y="416" width="70" height="10" rx="2"/><rect x="728" y="456" width="90" height="8" rx="2"/>
    <rect x="1008" y="428" width="64" height="8" rx="2"/>
  </g>
  <g>
    <rect x="600" y="330" width="120" height="86" rx="10" fill="#22394c" stroke="#3a5a70" stroke-width="4"/>
    <rect x="640" y="330" width="14" height="26" fill="#3a5a70"/>
    <g stroke="#0b1622" stroke-width="5"><path d="M600 370h-30v46h30M720 370h30v46h-30"/></g>
  </g>
  <g>
    <rect x="420" y="330" width="90" height="54" rx="6" fill="#203447"/>
    <circle cx="438" cy="386" r="14" fill="#ffcf8a" opacity=".85"/>
    <g stroke="#d9c7a8" stroke-width="4" fill="none">
      <circle cx="468" cy="340" r="10"/><circle cx="486" cy="340" r="10"/>
      <path d="M478 350v22M470 350v22"/>
    </g>
  </g>
  <g>
    <path d="M860 120v70" stroke="#ffcf8a" stroke-width="4"/>
    <circle cx="860" cy="120" r="20" fill="#ffcf8a" opacity=".14"/>
    <path d="M842 190h36l-8 22h-20z" fill="#ffcf8a" opacity=".85"/>
  </g>
  <g fill="#02060b">
    <circle cx="880" cy="430" r="18"/><path d="M854 452h52l18 54h-88z"/>
    <path d="M826 470h-44v-34h44z" fill="#8a6a44" stroke="#5c4529" stroke-width="3"/>
    <path d="M816 470l30 20" stroke="#02060b" stroke-width="11" fill="none"/>
  </g>
  <g stroke="#0d1b28" stroke-width="3" opacity=".8"><path d="M0 570H1200M0 612H1200"/></g>`
  return sceneWrap('mv', inner, { sky: SCENE_SKY.night, moonX: 1020, moonY: 150, moonR: 0 })
}

/** 谈钱和合同：桌上的合同、钥匙、计算器和一杯热茶 */
function contractSceneSvg() {
  const inner = `
  <rect width="1200" height="675" fill="#141c25"/>
  <rect width="1200" height="470" fill="#1a2a36"/>
  <circle cx="970" cy="140" r="190" fill="#ffcf8a" opacity=".12"/>
  <g stroke="#ffcf8a" fill="none">
    <path d="M960 80v120" stroke-width="4"/>
    <path d="M922 200h76l-14 28h-48z" fill="#ffcf8a" opacity=".9" stroke="none"/>
  </g>
  <g stroke="#ffcf8a" stroke-width="2" opacity=".1">
    <path d="M960 214v210M900 330h120M840 380h240M780 430h360"/>
  </g>
  <rect y="468" width="1200" height="24" fill="#6b452a"/>
  <rect y="492" width="1200" height="183" fill="#0b1219"/>
  <g transform="rotate(-4 840 420)">
    <rect x="660" y="300" width="330" height="210" rx="4" fill="#d9d2c2"/>
    <g stroke="#8a8272" stroke-width="4" opacity=".65" fill="none">
      <path d="M694 344h210M694 374h256M694 404h228M694 434h180M694 464h212"/>
    </g>
    <g fill="#b23a30" opacity=".7"><rect x="920" y="466" width="34" height="16"/></g>
  </g>
  <g transform="rotate(7 1000 450)">
    <rect x="986" y="352" width="220" height="150" rx="4" fill="#cfc7b6"/>
    <g stroke="#8a8272" stroke-width="4" opacity=".6" fill="none">
      <path d="M1014 388h160M1014 416h178M1014 444h140M1014 472h164"/>
    </g>
  </g>
  <g transform="rotate(-18 700 420)">
    <rect x="620" y="392" width="180" height="14" rx="7" fill="#22394c"/>
    <path d="M798 392l24 7-24 7z" fill="#ffcf8a"/>
    <path d="M624 392l-18 7 18 7z" fill="#d9c7a8"/>
  </g>
  <g>
    <rect x="420" y="360" width="120" height="80" rx="8" fill="#22394c" stroke="#3a5a70" stroke-width="4"/>
    <rect x="444" y="382" width="72" height="26" rx="3" fill="#8fb3c9" opacity=".6"/>
    <g fill="#8fb3c9" opacity=".75">
      <rect x="446" y="422" width="16" height="10"/><rect x="470" y="422" width="16" height="10"/>
      <rect x="494" y="422" width="16" height="10"/>
    </g>
  </g>
  <g>
    <circle cx="590" cy="404" r="30" fill="#d9c7a8"/>
    <circle cx="590" cy="404" r="22" fill="#5c4529" opacity=".35"/>
    <g stroke="#d9c7a8" stroke-width="5" fill="none">
      <circle cx="646" cy="386" r="10"/><circle cx="668" cy="386" r="10"/>
      <path d="M656 396v28M648 396v28"/>
    </g>
  </g>
  <g>
    <path d="M800 448h74v-34h-74z" fill="#d9d2c2"/>
    <path d="M874 414c18 0 18 30 0 30" fill="none" stroke="#d9d2c2" stroke-width="9"/>
    <g stroke="#dfe8ee" stroke-width="3" opacity=".3" fill="none"><path d="M820 430c-6-12 6-16-2-28M842 430c-6-12 6-16-2-28"/></g>
  </g>
  <g fill="#ffcf8a" opacity=".9">
    <circle cx="548" cy="470" r="4"/><circle cx="560" cy="476" r="4"/><circle cx="536" cy="478" r="4"/>
  </g>
  <g stroke="#0d1b28" stroke-width="3" opacity=".8"><path d="M0 560H1200M0 616H1200"/></g>`
  return sceneWrap('hc', inner, { sky: SCENE_SKY.night, moonX: 970, moonY: 140, moonR: 0 })
}

/** 通勤：地铁站台与进站列车 */
function commuteSceneSvg() {
  const inner = `
  <rect width="1200" height="675" fill="#07101a"/>
  <g opacity=".5">${distantSkyline('#0a1826')}</g>
  <rect y="440" width="1200" height="100" fill="#0a1622"/>
  <rect y="460" width="1200" height="40" fill="#132434"/>
  <g fill="#f6b76a" opacity=".35">
    <rect x="60" y="468" width="120" height="8"/><rect x="60" y="484" width="80" height="6"/>
  </g>
  <g>
    <path d="M330 300h700c50 0 90 40 90 90v140H330z" fill="#1b3144"/>
    <path d="M330 300h700c50 0 90 40 90 90H330z" fill="#24405a"/>
    <rect x="330" y="390" width="790" height="14" fill="#0e1e2c"/>
    <path d="M330 300c-34 24-48 58-48 100v130h48z" fill="#213c52"/>
    <circle cx="322" cy="450" r="20" fill="#ffe0ad" opacity=".9"/>
    <circle cx="322" cy="450" r="34" fill="#ffe0ad" opacity=".16"/>
    <g fill="#0c1a27">
      <rect x="380" y="330" width="150" height="48" rx="6"/><rect x="560" y="330" width="150" height="48" rx="6"/>
      <rect x="740" y="330" width="150" height="48" rx="6"/><rect x="920" y="330" width="150" height="48" rx="6"/>
    </g>
    <g fill="#8fc7de" opacity=".55">
      <rect x="388" y="338" width="134" height="32" rx="3"/><rect x="568" y="338" width="134" height="32" rx="3"/>
      <rect x="748" y="338" width="134" height="32" rx="3"/><rect x="928" y="338" width="134" height="32" rx="3"/>
    </g>
    <g fill="#0a1622">
      <rect x="430" y="404" width="80" height="126"/><rect x="700" y="404" width="80" height="126"/><rect x="970" y="404" width="80" height="126"/>
    </g>
    <g fill="#ffcf8a" opacity=".5">
      <rect x="440" y="418" width="60" height="6"/><rect x="710" y="418" width="60" height="6"/><rect x="980" y="418" width="60" height="6"/>
    </g>
    <rect x="360" y="418" width="46" height="18" rx="4" fill="#ffcf8a" opacity=".8"/>
  </g>
  <rect y="530" width="1200" height="30" fill="#0a1118"/>
  <g stroke="#3b5568" stroke-width="5"><path d="M0 566H1200M0 590H1200"/></g>
  <g stroke="#ffb020" stroke-width="8"><path d="M0 612H1200" opacity=".9"/></g>
  <g stroke="#1a2c3c" stroke-width="4" fill="none"><path d="M40 612V470M320 612V470M620 612V470M900 612V470M1180 612V470"/></g>
  <rect y="620" width="1200" height="55" fill="#050b12"/>
  ${peopleSilhouette([[150, 576], [210, 582, .9], [270, 575, .95], [600, 580, .85], [660, 574, 1]])}
  <g stroke="#a9c6d8" stroke-width="2" opacity=".12">
    <path d="M880 250v130M930 230v150M980 260v120M1030 220v160M1080 240v140"/>
  </g>`
  return sceneWrap('cm', inner, { sky: SCENE_SKY.night, moonX: 1020, moonY: 120, moonR: 0 })
}

/** 菜场：摊位、暖灯、蔬菜和买菜的人 */
function marketSceneSvg() {
  const inner = `
  ${distantSkyline('#081726', '.7')}
  <rect y="300" width="1200" height="292" fill="#132230"/>
  <g>
    <rect x="430" y="322" width="240" height="250" fill="#182b3b"/>
    <rect x="700" y="322" width="240" height="250" fill="#152736"/>
    <rect x="970" y="322" width="230" height="250" fill="#182b3b"/>
    <path d="M406 322h288l-18-38H424z" fill="#7b322b"/>
    <path d="M676 322h288l-18-38H694z" fill="#7b322b"/>
    <path d="M946 322h288l-18-38H964z" fill="#7b322b"/>
    <g fill="#d9b98a" opacity=".85">
      <path d="M446 284h46l-12 38h-46z"/><path d="M538 284h46l-12 38h-46z"/><path d="M630 284h46l-12 38h-46z"/>
      <path d="M716 284h46l-12 38h-46z"/><path d="M808 284h46l-12 38h-46z"/><path d="M900 284h46l-12 38h-46z"/>
      <path d="M986 284h46l-12 38h-46z"/><path d="M1078 284h46l-12 38h-46z"/><path d="M1170 284h40l-12 38h-40z"/>
    </g>
  </g>
  <g stroke="#0b1622" stroke-width="6"><path d="M430 322v250M670 322v250M700 322v250M940 322v250M970 322v250M1200 322v250"/></g>
  <g>
    <rect x="456" y="470" width="190" height="22" fill="#2b4457"/>
    <rect x="728" y="470" width="190" height="22" fill="#2b4457"/>
    <rect x="998" y="470" width="180" height="22" fill="#2b4457"/>
    <g fill="#4f7a3a">
      <circle cx="480" cy="452" r="15"/><circle cx="512" cy="448" r="17"/><circle cx="548" cy="454" r="14"/>
      <circle cx="586" cy="448" r="16"/><circle cx="620" cy="454" r="13"/>
      <circle cx="752" cy="450" r="16"/><circle cx="788" cy="454" r="13"/><circle cx="824" cy="448" r="17"/>
    </g>
    <g fill="#d9832e">
      <circle cx="866" cy="454" r="12"/><circle cx="896" cy="450" r="11"/>
      <circle cx="1024" cy="452" r="14"/><circle cx="1056" cy="448" r="12"/><circle cx="1088" cy="454" r="13"/>
      <circle cx="1124" cy="450" r="11"/>
    </g>
    <g fill="#8b3a2f">
      <rect x="472" y="486" width="76" height="26" rx="3"/><rect x="560" y="486" width="76" height="26" rx="3"/>
      <rect x="760" y="486" width="76" height="26" rx="3"/><rect x="1020" y="486" width="76" height="26" rx="3"/>
    </g>
  </g>
  <g stroke="#0b1622" stroke-width="3" fill="none" opacity=".9">
    <path d="M430 246V150M670 246V150M700 246V150M940 246V150M970 246V150M1200 246V150"/>
  </g>
  <g fill="#ffcf8a">
    <circle cx="550" cy="252" r="11"/><circle cx="820" cy="252" r="11"/><circle cx="1090" cy="252" r="11"/>
  </g>
  <g fill="#ffcf8a" opacity=".22">
    <circle cx="550" cy="252" r="40"/><circle cx="820" cy="252" r="40"/><circle cx="1090" cy="252" r="40"/>
  </g>
  ${streetBase(590)}
  ${peopleSilhouette([[700, 566, 1.1], [1090, 568, 1.05], [330, 590, 1.1]])}
  <path d="M318 596l-26 46M330 590l30 44" stroke="#02060b" stroke-width="7" fill="none"/>
  <g stroke="#15304a" stroke-width="2" opacity=".4"><path d="M0 624H1200"/></g>`
  return sceneWrap('mk', inner, { moonX: 240, moonY: 160, moonR: 26 })
}

/** 办公室：夜晚的工位、显示器和窗外城市 */
function officeSceneSvg() {
  const inner = `
  <rect width="1200" height="675" fill="#0a1420"/>
  <g>
    <rect x="520" y="120" width="680" height="380" fill="#08131f"/>
    <g opacity=".7">
      <path d="M560 440V330h40v-40h50v40h30v-60h44v60h34v-30h48v30h36v-52h50v52h34v-24h44v24h36v-40h44v40h32v110z" fill="#0f2233"/>
      <g fill="#f6b76a" opacity=".5">
        <rect x="600" y="350" width="8" height="10"/><rect x="620" y="350" width="8" height="10"/>
        <rect x="700" y="300" width="8" height="10"/><rect x="720" y="300" width="8" height="10"/>
        <rect x="800" y="330" width="8" height="10"/><rect x="820" y="330" width="8" height="10"/>
        <rect x="900" y="310" width="8" height="10"/><rect x="920" y="310" width="8" height="10"/>
        <rect x="1000" y="300" width="8" height="10"/><rect x="1020" y="300" width="8" height="10"/>
        <rect x="1100" y="320" width="8" height="10"/><rect x="1120" y="320" width="8" height="10"/>
      </g>
    </g>
    <circle cx="1080" cy="190" r="30" fill="#ffe0ad" opacity=".8"/>
    <g stroke="#1e364a" stroke-width="6" fill="none">
      <path d="M520 120v380M860 120v380M1200 120v380M520 250h680M520 374h680"/>
    </g>
  </g>
  <g stroke="#22394c" stroke-width="4" fill="none"><path d="M380 120v430M300 120h900"/></g>
  <g fill="#ffcf8a" opacity=".75">
    <rect x="420" y="132" width="110" height="7" rx="3"/><rect x="620" y="132" width="110" height="7" rx="3"/>
    <rect x="820" y="132" width="110" height="7" rx="3"/><rect x="1020" y="132" width="110" height="7" rx="3"/>
  </g>
  <g fill="#15283a">
    <rect x="420" y="470" width="300" height="18" rx="4"/><rect x="780" y="470" width="300" height="18" rx="4"/>
    <rect x="440" y="488" width="14" height="70"/><rect x="686" y="488" width="14" height="70"/>
    <rect x="800" y="488" width="14" height="70"/><rect x="1046" y="488" width="14" height="70"/>
  </g>
  <g>
    <rect x="470" y="380" width="150" height="88" rx="5" fill="#0c1a27" stroke="#2b4a60" stroke-width="3"/>
    <rect x="482" y="392" width="126" height="64" rx="3" fill="#35708c" opacity=".6"/>
    <rect x="500" y="404" width="70" height="5" fill="#bfe6f5" opacity=".8"/>
    <rect x="500" y="418" width="96" height="4" fill="#bfe6f5" opacity=".5"/>
    <rect x="500" y="430" width="52" height="4" fill="#bfe6f5" opacity=".5"/>
    <rect x="530" y="468" width="30" height="10" fill="#22394c"/>
    <rect x="820" y="380" width="150" height="88" rx="5" fill="#0c1a27" stroke="#2b4a60" stroke-width="3"/>
    <rect x="832" y="392" width="126" height="64" rx="3" fill="#35708c" opacity=".55"/>
    <rect x="850" y="404" width="80" height="5" fill="#bfe6f5" opacity=".8"/>
    <rect x="850" y="418" width="62" height="4" fill="#bfe6f5" opacity=".5"/>
    <rect x="880" y="468" width="30" height="10" fill="#22394c"/>
  </g>
  <g fill="#02060b">
    <circle cx="610" cy="386" r="16"/><path d="M588 404h44l14 74h-72z"/>
    <circle cx="960" cy="392" r="15"/><path d="M939 410h42l13 68h-68z"/>
  </g>
  <g fill="#22394c">
    <path d="M508 558h44v16h-44z"/><path d="M596 558h44v16h-44z"/>
    <path d="M858 558h44v16h-44z"/><path d="M946 558h44v16h-44z"/>
  </g>
  <rect y="560" width="1200" height="115" fill="#050b12"/>
  <g stroke="#0d1b28" stroke-width="3" opacity=".8"><path d="M0 596H1200M0 632H1200"/></g>`
  return sceneWrap('of', inner, { sky: SCENE_SKY.night, moonX: 1080, moonY: 190, moonR: 0 })
}

/** 厨房：灶台、热气、窗外的夜 */
function kitchenSceneSvg() {
  const inner = `
  <rect width="1200" height="675" fill="#16242f"/>
  <rect width="1200" height="430" fill="#1d3040"/>
  <g stroke="#294152" stroke-width="2" opacity=".8">
    <path d="M0 90h1200M0 180h1200M0 270h1200M0 360h1200"/>
    <path d="M80 0v430M240 0v430M400 0v430M560 0v430M720 0v430M880 0v430M1040 0v430M1200 0v430"/>
  </g>
  <g>
    <rect x="760" y="96" width="330" height="250" fill="#08131f" stroke="#2b465a" stroke-width="8"/>
    <g opacity=".75">
      <path d="M790 346V270h30v-34h38v34h26v-50h40v50h28v-26h38v26h30v-36h34v36h26v76z" fill="#102334"/>
      <g fill="#f6b76a" opacity=".6">
        <rect x="820" y="286" width="7" height="9"/><rect x="838" y="286" width="7" height="9"/>
        <rect x="900" y="250" width="7" height="9"/><rect x="918" y="250" width="7" height="9"/>
        <rect x="980" y="276" width="7" height="9"/><rect x="998" y="276" width="7" height="9"/>
        <rect x="1050" y="270" width="7" height="9"/><rect x="1068" y="270" width="7" height="9"/>
      </g>
    </g>
    <circle cx="1010" cy="160" r="24" fill="#ffe0ad" opacity=".8"/>
    <path d="M925 96v250M760 220h330" stroke="#2b465a" stroke-width="6" fill="none"/>
  </g>
  <circle cx="950" cy="370" r="150" fill="#ffcf8a" opacity=".1"/>
  <g>
    <rect x="430" y="392" width="740" height="26" fill="#d9d2c2" opacity=".9"/>
    <rect x="430" y="418" width="740" height="160" fill="#263b4a"/>
    <g stroke="#1d3040" stroke-width="4"><path d="M560 418v160M760 418v160M960 418v160"/></g>
    <g transform="translate(210 0)">
      <rect x="640" y="348" width="150" height="44" rx="8" fill="#0e1c28"/>
      <rect x="612" y="380" width="206" height="14" rx="7" fill="#2c4457"/>
      <g stroke="#0b1622" stroke-width="6"><path d="M600 380h-30M830 380h30"/></g>
      <g fill="#eef5fa" opacity=".26">
        <path d="M700 320c-24-30 22-48-4-82 34 28 6 56 28 82z"/>
        <path d="M726 316c-16-22 14-36-2-60 24 20 4 40 18 60z"/>
      </g>
    </g>
    <g fill="#9fb4c4" opacity=".7">
      <rect x="470" y="300" width="8" height="60" rx="4"/><rect x="500" y="316" width="8" height="44" rx="4"/>
      <rect x="530" y="306" width="8" height="54" rx="4"/>
    </g>
    <path d="M466 300h76v14h-76z" fill="#3a5164"/>
  </g>
  <g fill="#02060b" transform="translate(120 0)">
    <circle cx="880" cy="330" r="18"/><path d="M855 350h50l16 42h-82z"/>
    <path d="M934 392l40 24" stroke="#02060b" stroke-width="10" fill="none"/>
  </g>
  <g fill="#ffcf8a" opacity=".85"><rect x="860" y="150" width="6" height="76"/></g>
  <path d="M810 226h96l-30 34h-36z" fill="#ffcf8a" opacity=".8"/>
  <circle cx="858" cy="160" r="52" fill="#ffcf8a" opacity=".12"/>
  <rect y="578" width="1200" height="97" fill="#050b12"/>`
  return sceneWrap('kt', inner, { sky: SCENE_SKY.night, moonX: 1100, moonY: 100, moonR: 0 })
}

/** 家庭：饭桌、吊灯和一家人 */
function familySceneSvg() {
  const inner = `
  <rect width="1200" height="675" fill="#182632"/>
  <rect width="1200" height="470" fill="#203342"/>
  <g>
    <rect x="430" y="90" width="330" height="230" fill="#08131f" stroke="#2b465a" stroke-width="8"/>
    <g opacity=".7">
      <path d="M460 320V250h30v-32h38v32h26v-48h40v48h28v-24h38v24h30v-34h34v34h26v70z" fill="#102334"/>
      <circle cx="700" cy="150" r="22" fill="#ffe0ad" opacity=".8"/>
      <g fill="#f6b76a" opacity=".55">
        <rect x="494" y="262" width="7" height="9"/><rect x="512" y="262" width="7" height="9"/>
        <rect x="570" y="230" width="7" height="9"/><rect x="588" y="230" width="7" height="9"/>
        <rect x="640" y="252" width="7" height="9"/><rect x="658" y="252" width="7" height="9"/>
      </g>
    </g>
    <path d="M885 90v230M430 205h330" stroke="#2b465a" stroke-width="6" fill="none"/>
  </g>
  <g stroke="#22394c" stroke-width="6" fill="none"><path d="M0 470h1200"/></g>
  <g transform="translate(50 0)">
    <rect x="600" y="470" width="500" height="20" rx="6" fill="#7a4a2c"/>
    <rect x="640" y="490" width="14" height="96" fill="#5c351f"/>
    <rect x="1046" y="490" width="14" height="96" fill="#5c351f"/>
    <g fill="#d9c7a8">
      <ellipse cx="700" cy="462" rx="34" ry="12"/><ellipse cx="800" cy="462" rx="34" ry="12"/>
      <ellipse cx="900" cy="462" rx="34" ry="12"/><ellipse cx="1000" cy="462" rx="34" ry="12"/>
    </g>
    <g fill="#c47b3a">
      <circle cx="700" cy="454" r="10"/><circle cx="800" cy="454" r="9"/><circle cx="900" cy="454" r="11"/><circle cx="1000" cy="454" r="9"/>
    </g>
    <g fill="#4f7a3a">
      <circle cx="744" cy="456" r="8"/><circle cx="846" cy="456" r="8"/><circle cx="946" cy="458" r="7"/>
    </g>
    <g stroke="#dfe8ee" stroke-width="3" opacity=".22" fill="none">
      <path d="M700 438c-8-14 8-20-2-34M800 440c-8-14 8-20-2-34"/>
    </g>
  </g>
  <g fill="#02060b" transform="translate(50 0)">
    <circle cx="640" cy="392" r="24"/><path d="M606 420h68l26 60h-120z"/>
    <circle cx="1000" cy="396" r="23"/><path d="M967 422h66l28 58h-122z"/>
    <circle cx="820" cy="384" r="20"/><path d="M791 408h58l22 72h-102z"/>
  </g>
  <g stroke="#ffcf8a" opacity=".9">
    <path d="M930 120v90" stroke-width="4"/>
    <path d="M890 210h80l-14 28h-52z" fill="#ffcf8a" opacity=".9" stroke="none"/>
  </g>
  <circle cx="930" cy="132" r="58" fill="#ffcf8a" opacity=".16"/>
  <circle cx="930" cy="300" r="190" fill="#ffcf8a" opacity=".07"/>
  <rect y="586" width="1200" height="89" fill="#050b12"/>
  <g stroke="#0d1b28" stroke-width="3" opacity=".8"><path d="M0 622H1200M0 654H1200"/></g>`
  return sceneWrap('fm', inner, { sky: SCENE_SKY.night, moonX: 700, moonY: 150, moonR: 0 })
}

/** 社区医院 / 门诊：夜间亮灯的诊室、药房取药窗口和候诊的人 */
function clinicSceneSvg() {
  const inner = `
  ${distantSkyline('#081726', '.8')}
  <g>
    <rect x="190" y="200" width="820" height="380" fill="#13293a"/>
    <rect x="190" y="200" width="820" height="18" fill="#1d3d52"/>
    <rect x="238" y="248" width="252" height="152" rx="4" fill="#08131f"/>
    <g fill="#f6b76a">
      <rect x="256" y="268" width="60" height="44" opacity=".7"/>
      <rect x="330" y="268" width="60" height="44" opacity=".4"/>
      <rect x="404" y="268" width="60" height="44" opacity=".65"/>
      <rect x="256" y="330" width="60" height="44" opacity=".35"/>
      <rect x="330" y="330" width="60" height="44" opacity=".75"/>
      <rect x="404" y="330" width="60" height="44" opacity=".5"/>
    </g>
    <g fill="#0a1724" opacity=".8">
      <rect x="268" y="360" width="72" height="10" rx="4"/>
      <rect x="354" y="360" width="72" height="10" rx="4"/>
    </g>
    <rect x="548" y="248" width="200" height="152" rx="4" fill="#0a1826"/>
    <g fill="#f6b76a" opacity=".55">
      <rect x="568" y="270" width="52" height="46"/>
      <rect x="636" y="270" width="52" height="46"/>
      <rect x="568" y="330" width="52" height="46"/>
      <rect x="636" y="330" width="52" height="46"/>
    </g>
    <path d="M548 326h200" stroke="#2b465a" stroke-width="6"/>
    <rect x="500" y="400" width="190" height="180" fill="#07121e"/>
    <rect x="476" y="386" width="238" height="16" rx="4" fill="#24475e"/>
    <rect x="540" y="420" width="110" height="160" fill="#f6b76a" opacity=".14"/>
    <path d="M595 420v160M540 500h110" stroke="#0a1826" stroke-width="5"/>
    <rect x="760" y="420" width="190" height="160" fill="#0a1826"/>
    <g fill="#f6b76a" opacity=".5">
      <rect x="780" y="440" width="150" height="8" rx="4"/>
      <rect x="780" y="466" width="150" height="8" rx="4"/>
      <rect x="780" y="492" width="110" height="8" rx="4"/>
    </g>
    <g transform="translate(900 250)">
      <rect x="-34" y="-12" width="68" height="24" rx="5" fill="#36c98a"/>
      <rect x="-12" y="-34" width="24" height="68" rx="5" fill="#36c98a"/>
    </g>
    <circle cx="900" cy="250" r="72" fill="#36c98a" opacity=".12"/>
  </g>
  <rect y="580" width="1200" height="95" fill="#050b12"/>
  <g stroke="#0d1b28" stroke-width="3" opacity=".8"><path d="M0 620H1200M0 652H1200"/></g>
  <g stroke="#ffcf8a" stroke-width="5" fill="none">
    <path d="M420 580V470M398 470h44M404 436h32"/>
    <path d="M1040 580V470M1018 470h44M1024 436h32"/>
  </g>
  <circle cx="420" cy="434" r="13" fill="#ffcf8a" opacity=".85"/>
  <circle cx="1040" cy="434" r="13" fill="#ffcf8a" opacity=".85"/>
  ${peopleSilhouette([[470, 600], [560, 606, .95], [770, 602, 1.05], [1080, 604, .9]])}
  <g stroke="#15304a" stroke-width="2" opacity=".4"><path d="M0 634H1200M0 660H1200"/></g>`
  return sceneWrap('cl', inner, { sky: SCENE_SKY.night, moonX: 1030, moonY: 122, moonR: 0 })
}

/** 公园：树、长椅、散步的人 */
function parkSceneSvg() {
  const inner = `
  ${distantSkyline('#0a1a29', '.55')}
  <path d="M0 590V430c90-40 170-46 250-20v180z" fill="#0c1c2a" opacity=".8"/>
  <path d="M0 590V500c120-24 220-20 320 16v74z" fill="#081420"/>
  <g fill="#102b34">
    <circle cx="1010" cy="300" r="130"/><circle cx="1120" cy="350" r="100"/><circle cx="930" cy="380" r="86"/>
    <circle cx="700" cy="340" r="90"/><circle cx="620" cy="400" r="64"/>
  </g>
  <g stroke="#0a1a24" stroke-width="14" fill="none">
    <path d="M1010 380v210M700 400v190M620 430v160M1120 420v170"/>
  </g>
  <g stroke="#ffcf8a" stroke-width="6" fill="none">
    <path d="M880 590V450M858 450h44M864 410h32"/>
  </g>
  <circle cx="880" cy="408" r="13" fill="#ffcf8a" opacity=".85"/>
  <g fill="#1d3a4a">
    <rect x="780" y="548" width="150" height="12" rx="4"/><rect x="792" y="560" width="10" height="34"/>
    <rect x="910" y="560" width="10" height="34"/><rect x="780" y="500" width="12" height="50"/>
    <rect x="918" y="500" width="12" height="50"/>
  </g>
  <path d="M0 650c220-46 420-52 620-20s360 34 580-10v55H0z" fill="#050b12"/>
  ${peopleSilhouette([[520, 566, 1], [570, 572, .9], [960, 578, 1]])}
  <g stroke="#15304a" stroke-width="2" opacity=".35"><path d="M0 620H1200M0 648H1200"/></g>`
  return sceneWrap('pk', inner, { sky: SCENE_SKY.morning, moonX: 260, moonY: 190, moonR: 30 })
}

/** 城市更新：塔吊、脚手架、施工围挡 */
function constructionSceneSvg() {
  const inner = `
  ${distantSkyline('#081726', '.75')}
  <g>
    <rect x="470" y="330" width="200" height="260" fill="#1a2b38"/>
    <rect x="500" y="270" width="140" height="60" fill="#22394c"/>
    <g stroke="#2f4a5e" stroke-width="6" fill="none">
      <path d="M470 330h200M470 390h200M470 450h200M470 510h200M520 330v260M580 330v260M640 330v260"/>
    </g>
    <rect x="880" y="280" width="220" height="310" fill="#182a38"/>
    <g stroke="#2c465a" stroke-width="6" fill="none">
      <path d="M880 280h220M880 345h220M880 410h220M880 475h220M930 280v310M990 280v310M1050 280v310"/>
    </g>
    <g stroke="#d9b98a" stroke-width="3" opacity=".55" fill="none">
      <path d="M470 330L670 590M670 330L470 590M880 280L1100 590M1100 280L880 590"/>
    </g>
  </g>
  <g stroke="#7f95a6" stroke-width="8" fill="none">
    <path d="M760 590V180M700 180h200M760 180h120M760 180v-40"/>
    <path d="M700 180v40M900 180v40"/>
  </g>
  <g fill="#ffcf8a">
    <circle cx="760" cy="130" r="7"/><circle cx="700" cy="230" r="5"/><circle cx="900" cy="230" r="5"/>
  </g>
  <g fill="#ff5a4a" opacity=".85"><circle cx="760" cy="126" r="14"/><circle cx="760" cy="126" r="34" opacity=".2"/></g>
  <g fill="#ffcf8a">
    <rect x="520" y="430" width="120" height="14" rx="4"/><rect x="940" y="380" width="130" height="14" rx="4"/>
  </g>
  <rect y="590" width="1200" height="85" fill="#050b12"/>
  <g fill="#1f3a4d">
    <rect x="300" y="548" width="880" height="10"/><rect x="320" y="558" width="10" height="46"/>
    <rect x="600" y="558" width="10" height="46"/><rect x="900" y="558" width="10" height="46"/><rect x="1150" y="558" width="10" height="46"/>
  </g>
  <g fill="#ffb020" opacity=".8">
    <rect x="340" y="530" width="150" height="8" rx="3"/><rect x="700" y="530" width="150" height="8" rx="3"/>
  </g>
  ${peopleSilhouette([[420, 560, 1], [470, 566, .9]])}
  <g stroke="#15304a" stroke-width="2" opacity=".4"><path d="M0 624H1200M0 652H1200"/></g>`
  return sceneWrap('ct', inner, { sky: SCENE_SKY.night, moonX: 300, moonY: 150, moonR: 26 })
}

/** 雨天：伞、湿路面和店铺灯光 */
function rainSceneSvg() {
  const inner = `
  ${distantSkyline('#081726', '.8')}
  <g>
    <rect x="0" y="360" width="1200" height="230" fill="#0e1c29"/>
    <g fill="#182c3c">
      <rect x="40" y="380" width="200" height="210"/><rect x="280" y="400" width="160" height="190"/>
      <rect x="480" y="370" width="200" height="220"/><rect x="720" y="400" width="170" height="190"/>
      <rect x="930" y="380" width="220" height="210"/>
    </g>
    <g fill="#f6b76a">
      <rect x="70" y="410" width="60" height="46" opacity=".55"/><rect x="150" y="410" width="60" height="46" opacity=".75"/>
      <rect x="300" y="426" width="46" height="40" opacity=".5"/><rect x="360" y="426" width="46" height="40" opacity=".7"/>
      <rect x="510" y="402" width="60" height="44" opacity=".7"/><rect x="590" y="402" width="60" height="44" opacity=".4"/>
      <rect x="750" y="426" width="46" height="40" opacity=".65"/><rect x="812" y="426" width="46" height="40" opacity=".45"/>
      <rect x="960" y="410" width="60" height="44" opacity=".6"/><rect x="1040" y="410" width="60" height="44" opacity=".8"/>
    </g>
    <path d="M30 380h220l-18-26H48zM270 400h180l-16-24H286zM470 370h220l-18-26H488zM710 400h190l-16-24H726zM920 380h240l-18-26H938z" fill="#7b322b" opacity=".9"/>
  </g>
  <rect y="578" width="1200" height="97" fill="#0a141d"/>
  <g stroke="#ffcf8a" opacity=".18" stroke-width="8" stroke-linecap="round">
    <path d="M90 610v54M170 606v58M250 612v50M330 606v58M410 612v54M490 608v56M570 614v50M650 608v56M730 612v54M810 606v58M890 612v52M970 606v58M1050 612v54M1130 608v56"/>
  </g>
  <g fill="#02060b">
    <path d="M430 540c0-46 36-82 82-82s82 36 82 82z"/><path d="M512 540v46" stroke="#02060b" stroke-width="6"/>
    <path d="M650 554c0-38 30-68 68-68s68 30 68 68z"/><path d="M718 554v40" stroke="#02060b" stroke-width="6"/>
    <path d="M840 548c0-42 32-74 74-74s74 32 74 74z"/><path d="M914 548v44" stroke="#02060b" stroke-width="6"/>
    <path d="M240 566c0-30 24-54 54-54s54 24 54 54z"/><path d="M294 566v34" stroke="#02060b" stroke-width="6"/>
  </g>
  <g stroke="#a9c6d8" stroke-width="2" opacity=".16">
    <path d="M60 40v90M130 0v110M200 60v80M270 20v120M340 70v90M410 30v110M480 0v120M550 50v100M620 20v110M690 70v90M760 30v120M830 60v90M900 10v120M970 50v100M1040 20v110M1110 60v90M1180 30v120"/>
  </g>
  ${peopleSilhouette([[160, 560, .9]])}
  <g stroke="#15304a" stroke-width="2" opacity=".4"><path d="M0 624H1200M0 652H1200"/></g>`
  return sceneWrap('rn', inner, { sky: SCENE_SKY.night, moonX: 220, moonY: 130, moonR: 0 })
}

/** 城市街头：兜底场景，店铺、路灯、行人和车 */
function genericCitySceneSvg() {
  const inner = `
  ${distantSkyline('#081726', '.9')}
  <g>
    <rect x="40" y="330" width="220" height="260" fill="#132434"/>
    <rect x="280" y="360" width="190" height="230" fill="#172b3c"/>
    <rect x="490" y="318" width="230" height="272" fill="#142636"/>
    <rect x="740" y="352" width="200" height="238" fill="#172b3c"/>
    <rect x="960" y="330" width="220" height="260" fill="#132434"/>
    <g fill="#f6b76a">
      <rect x="72" y="368" width="46" height="36" opacity=".65"/><rect x="140" y="368" width="46" height="36" opacity=".35"/>
      <rect x="308" y="398" width="42" height="34" opacity=".5"/><rect x="372" y="398" width="42" height="34" opacity=".75"/>
      <rect x="520" y="356" width="52" height="38" opacity=".7"/><rect x="596" y="356" width="52" height="38" opacity=".4"/>
      <rect x="768" y="390" width="44" height="34" opacity=".6"/><rect x="832" y="390" width="44" height="34" opacity=".8"/>
      <rect x="992" y="368" width="48" height="36" opacity=".45"/><rect x="1062" y="368" width="48" height="36" opacity=".7"/>
    </g>
    <g fill="#1d3548">
      <rect x="60" y="470" width="180" height="120"/><rect x="500" y="458" width="200" height="132"/>
      <rect x="980" y="470" width="180" height="120"/>
    </g>
    <g fill="#ffcf8a" opacity=".35">
      <rect x="80" y="492" width="60" height="76"/><rect x="160" y="492" width="60" height="76"/>
      <rect x="520" y="482" width="70" height="86"/><rect x="610" y="482" width="70" height="86"/>
      <rect x="1000" y="492" width="60" height="76"/><rect x="1080" y="492" width="60" height="76"/>
    </g>
    <path d="M40 330h220l-16-24H56zM280 360h190l-16-24H296zM490 318h230l-16-24H506zM740 352h200l-16-24H756zM960 330h220l-16-24H976z" fill="#7b322b" opacity=".8"/>
  </g>
  ${streetBase(590)}
  <g stroke="#0b1622" stroke-width="5" fill="none">
    <circle cx="360" cy="556" r="18"/><circle cx="416" cy="556" r="18"/><path d="M360 556h56M378 538l18 18M398 538l18 18"/>
  </g>
  <g fill="#ffcf8a"><circle cx="360" cy="556" r="4"/><circle cx="416" cy="556" r="4"/></g>
  ${peopleSilhouette([[760, 584, 1], [812, 590, .9], [1080, 586, 1.05]])}
  <g stroke="#a9c6d8" stroke-width="2" opacity=".1">
    <path d="M900 40v80M960 0v100M1020 50v80M1080 20v100"/>
  </g>`
  return sceneWrap('gc', inner, { moonX: 940, moonY: 150, moonR: 34 })
}

/* ── 场景匹配规则：按小标题和段落里的关键词选择，避免“租房配外白渡桥” ── */

const SCENE_RULES = [
  {
    id: 'waibaidu',
    label: '苏州河畔',
    shanghaiOnly: true,
    keywords: ['外白渡', '苏州河', '河岸', '滨水', '步道', '贯通'],
    render: () => waibaiduSceneSvg(),
  },
  {
    id: 'sihang',
    label: '苏河仓库',
    shanghaiOnly: true,
    keywords: ['四行仓库', '四行', '仓库', '普陀', '长宁'],
    render: () => sihangSceneSvg(),
  },
  {
    id: 'lujiazui',
    label: '陆家嘴',
    shanghaiOnly: true,
    keywords: ['陆家嘴', '东方明珠', '浦东', '外滩', '上海中心', '环球金融', '金茂'],
    render: () => lujiazuiSceneSvg(),
  },
  {
    id: 'rental',
    label: '看房租房',
    keywords: ['租房', '房租', '房东', '合租', '看房', '押金', '签合同', '中介', '老公房', '漏水', '户型', '装修', '房贷', '租客'],
    render: () => rentalSceneSvg(),
  },
  {
    id: 'moving',
    label: '搬家入住',
    keywords: ['搬家', '入住', '交接', '退租', '行李', '纸箱', '钥匙', '搬走', '搬进来'],
    render: () => movingSceneSvg(),
  },
  {
    id: 'contract',
    label: '合同账单',
    keywords: ['合同', '押金', '定金', '中介费', '房租', '租金', '转账', '条款', '签约', '房产证', '身份证', '水电费', '账单'],
    render: () => contractSceneSvg(),
  },
  {
    id: 'commute',
    label: '通勤路上',
    keywords: ['地铁', '公交', '通勤', '早高峰', '晚高峰', '站台', '骑车', '堵车', '上班路', '下班路', '换乘'],
    render: () => commuteSceneSvg(),
  },
  {
    id: 'market',
    label: '菜场烟火',
    keywords: ['菜场', '买菜', '菜价', '摊主', '早市', '生鲜', '超市', '打折', '菜市场'],
    render: () => marketSceneSvg(),
  },
  {
    id: 'office',
    label: '办公室',
    keywords: ['加班', '开会', '同事', '工位', '办公室', '领导', '项目', '职场', '打卡', '裁员', '跳槽', '绩效'],
    render: () => officeSceneSvg(),
  },
  {
    id: 'kitchen',
    label: '厨房烟火',
    keywords: ['做饭', '厨房', '烧菜', '炒菜', '煲汤', '一顿饭', '外卖', '灶台', '锅'],
    render: () => kitchenSceneSvg(),
  },
  {
    id: 'clinic',
    label: '社区医院',
    keywords: ['社区医院', '社区卫生', '卫生服务中心', '延时门诊', '门诊', '配药', '药房', '挂号', '诊室', '医生', '护士', '看病', '就医', '三甲', '医院', '卫生院', '体检', '疫苗'],
    render: () => clinicSceneSvg(),
  },
  {
    id: 'family',
    label: '家里饭桌',
    keywords: ['爸妈', '父母', '家人', '老家', '饭桌', '年夜饭', '团圆', '孩子', '老人', '亲戚', '一家人'],
    render: () => familySceneSvg(),
  },
  {
    id: 'park',
    label: '公园散步',
    keywords: ['公园', '散步', '遛弯', '晨练', '长椅', '树荫', '跑步', '广场'],
    render: () => parkSceneSvg(),
  },
  {
    id: 'construction',
    label: '城市更新',
    keywords: ['施工', '工地', '塔吊', '拆迁', '改造', '修路', '新建', '城市变化', '旧改', '加装电梯'],
    render: () => constructionSceneSvg(),
  },
  {
    id: 'rain',
    label: '雨天街头',
    keywords: ['下雨', '雨天', '暴雨', '梅雨', '雨伞', '台风', '淋雨'],
    render: () => rainSceneSvg(),
  },
]

const CITY_FALLBACK_SCENE = {
  id: 'city',
  label: '城市街头',
  render: () => genericCitySceneSvg(),
}

function scoreScene(text, keywords) {
  let score = 0
  for (const keyword of keywords) {
    let from = 0
    while (true) {
      const index = text.indexOf(keyword, from)
      if (index < 0) break
      score += keyword.length >= 3 ? 3 : keyword.length === 2 ? 2 : 1
      from = index + keyword.length
    }
  }
  return score
}

/**
 * 按内容为一张配图挑场景。
 * - 上海地标只在正文真的写到对应地名时出现
 * - 3 张图尽量不重复同一场景
 * - 没有命中时：外地/本地稿用通用城市街头，其他稿回退到模板装饰
 */
function pickSceneFor(item, city, used) {
  const text = `${item.heading || ''} ${item.summary || ''}`
  const scored = SCENE_RULES
    .map((rule, order) => ({ rule, order, score: scoreScene(text, rule.keywords) }))
    .filter(entry => entry.score > 0 && (!entry.rule.shanghaiOnly || city === '上海'))
    .sort((a, b) => b.score - a.score || a.order - b.order)

  if (!scored.length) {
    if (!city) return null
    const count = used.get(CITY_FALLBACK_SCENE.id) || 0
    used.set(CITY_FALLBACK_SCENE.id, count + 1)
    return { ...CITY_FALLBACK_SCENE, svg: CITY_FALLBACK_SCENE.render(count) }
  }

  const fresh = scored.find(entry => !used.has(entry.rule.id))
  const chosen = (fresh || scored[0]).rule
  const count = used.get(chosen.id) || 0
  used.set(chosen.id, count + 1)
  return { ...chosen, svg: chosen.render(count) }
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

function buildCardHtml({ heading, summary, index, total, template, city, scene, aiBackground }) {
  const p = PALETTE[template] || PALETTE.news;
  const displayHeading = shortText(heading || '文章要点', 34);
  const size = headingSize(displayHeading);
  const displaySummary = trimSummary(summary, 128);
  const sceneSvg = scene ? scene.svg : '';
  const isAi = Boolean(aiBackground);
  const isScene = !isAi && Boolean(sceneSvg);
  const isVisual = isAi || isScene;
  const kicker = isAi
    ? (city ? `${city} · 城市观察 · AI 配图` : `${p.brand} · AI 配图`)
    : isScene
      ? (city ? `${city} · 城市观察 · 原创插画` : '生活观察 · 原创插画')
      : (city ? `头条本地 · ${city}` : `${p.brand} · 文章配图`);
  const tag = city ? `#${city}身边事#` : p.tagText;
  const indexLabel = `${String(index).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
  const headingMax = isVisual ? 700 : 1000;
  const summaryMax = isVisual ? 600 : 920;
  const titleSize = isVisual ? Math.min(size, 62) : size;
  const badge = isAi
    ? (scene && scene.label ? `${scene.label} · AI 生成图` : 'AI 生成图')
    : (isScene ? `${scene.label} · 原创插画` : '');
  const note = isAi
    ? 'AI 生成示意图 · 非实景照片'
    : (isScene ? '原创矢量插画 · 非实景照片' : '');
  const brand = isAi
    ? 'AI 内容工厂 · AI 配图'
    : (isScene ? 'AI 内容工厂 · 内容插画' : 'AI 内容工厂 · 配图');
  const visualDeco = isAi
    ? `<img class="ai-bg" src="${aiBackground}" alt="">`
    : (sceneSvg || templateDeco(template, city));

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
  .main{flex:1;display:flex;flex-direction:column;justify-content:center;padding:6px 0 0;max-width:${headingMax}px}
  h1{font-size:${titleSize}px;line-height:1.2;font-weight:900;letter-spacing:1px;max-width:${headingMax}px;text-shadow:0 6px 36px rgba(0,0,0,.55);
    text-wrap:balance;
    display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .rule{width:72px;height:5px;border-radius:3px;background:${p.accent};margin:18px 0 16px}
  .summary{font-size:23px;line-height:1.72;color:rgba(255,255,255,.78);max-width:${summaryMax}px;
    display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .city-scene{position:absolute;inset:0;width:100%;height:100%}
  .ai-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .ai-scrim{position:absolute;inset:0;z-index:2;background:
    linear-gradient(180deg,rgba(4,9,16,.18) 0%,rgba(4,9,16,.02) 34%,rgba(4,9,16,.5) 100%),
    linear-gradient(90deg,rgba(4,9,16,.7) 0%,rgba(4,9,16,.52) 34%,rgba(4,9,16,.18) 62%,rgba(4,9,16,.03) 86%,rgba(4,9,16,0) 100%)}
  .ai-scrim::before{content:"";position:absolute;inset:0;
    background:radial-gradient(ellipse 40% 24% at 0% 0%,rgba(4,9,16,.98) 0%,rgba(4,9,16,.95) 55%,rgba(4,9,16,.62) 78%,rgba(4,9,16,0) 100%)}
  .scene-scrim{position:absolute;inset:0;z-index:2;background:
    linear-gradient(180deg,rgba(4,9,16,.16) 0%,rgba(4,9,16,0) 28%,rgba(4,9,16,.34) 100%),
    linear-gradient(90deg,rgba(4,9,16,.96) 0%,rgba(4,9,16,.9) 38%,rgba(4,9,16,.66) 62%,rgba(4,9,16,.22) 84%,rgba(4,9,16,0) 100%)}
  .scene-badge{position:absolute;right:56px;top:92px;z-index:4;font-size:13px;font-weight:700;letter-spacing:2px;
    color:rgba(255,255,255,.82);background:rgba(6,14,24,.52);border:1px solid rgba(255,255,255,.18);
    border-radius:999px;padding:6px 13px;backdrop-filter:blur(4px)}
  .scene-note{position:absolute;right:56px;bottom:76px;z-index:4;font-size:11px;letter-spacing:1px;color:rgba(255,255,255,.5)}
  .scene-mode h1{text-wrap:wrap}
  .scene-mode .summary{text-shadow:0 2px 16px rgba(0,0,0,.72)}
  .scene-mode .kicker,.scene-mode .index,.scene-mode .bottom{text-shadow:0 1px 12px rgba(0,0,0,.55)}
  .scene-mode .tag{background:rgba(255,176,32,.16);border-color:rgba(255,176,32,.5);color:#ffe0a3}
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
  <div class="bg"></div><div class="deco">${visualDeco}</div>
  ${isVisual ? `<div class="${isAi ? 'ai-scrim' : 'scene-scrim'}"></div>` : ''}
  <div class="ghost">${String(index).padStart(2, '0')}</div>
  <div class="content${isVisual ? ' scene-mode' : ''}">
    <div class="top"><div class="kicker"><span class="bar"></span>${escapeHtml(kicker)}</div><div class="index">${indexLabel}</div></div>
    ${badge ? `<div class="scene-badge">${escapeHtml(badge)}</div>` : ''}
    <div class="main"><h1>${escapeHtml(displayHeading)}</h1><div class="rule"></div><p class="summary">${escapeHtml(displaySummary)}</p></div>
    ${note ? `<div class="scene-note">${escapeHtml(note)}</div>` : ''}
    <div class="bottom"><div class="tag">${escapeHtml(tag)}</div><div class="brand">${escapeHtml(brand)}</div></div>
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
  // “还有一点 / 写在最后”这类收尾段落不适合做配图，优先跳过
  const meaningfulHeadings = headingCandidates.filter(item =>
    !/^(还有一点|最后|写在最后|小结|总结|结语|说明|附[:：]?|后记|结尾)/.test(item.heading)
  );
  const pool = meaningfulHeadings.length >= 2
    ? meaningfulHeadings
    : (headingCandidates.length >= 2 ? headingCandidates : candidates);
  const picked = pickCandidates(pool, 3);
  const usedScenes = new Map();
  const plan = picked.map((item) => ({
    item,
    scene: pickSceneFor(item, city || '', usedScenes),
    aiBackground: '',
  }));

  // 先并发生成 AI 写实底图；未登录 / 网关不可用 / 超时都会单张回退到 SVG 插画
  let aiBackgrounds = null;
  try {
    aiBackgrounds = require('./aiImageBackground');
  } catch (err) {
    console.warn('[配图] AI 底图模块加载失败，使用本地插画:', err?.message || err);
  }
  if (aiBackgrounds && aiBackgrounds.isAiImageEnabled()) {
    await Promise.all(plan.map(async (entry) => {
      const bg = await aiBackgrounds.getAiBackground({
        sceneId: entry.scene?.id || '',
        sceneLabel: entry.scene?.label || '',
        template: resolved,
        city: city || '',
        heading: entry.item.heading || '',
      });
      entry.aiBackground = bg?.dataUri || '';
    }));
  }

  const { chromium } = require('playwright-core');
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: IMAGE_WIDTH, height: IMAGE_HEIGHT },
      deviceScaleFactor: IMAGE_SCALE,
    });
    const images = [];
    for (let i = 0; i < plan.length; i++) {
      const { item, scene, aiBackground } = plan[i];
      const html = buildCardHtml({
        heading: item.heading,
        summary: item.summary,
        index: i + 1,
        total: plan.length,
        template: resolved,
        city: city || '',
        scene,
        aiBackground,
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
        caption: aiBackground
          ? shortText(`${item.heading}（AI 生成示意图，非实景照片）`, 58)
          : scene
            ? shortText(`${item.heading}（原创插画，非实景照片）`, 58)
            : shortText(item.heading, 46),
        imageSource: aiBackground ? 'ai' : (scene ? 'svg' : 'template'),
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
  pickSceneFor,
  shanghaiSceneSvg,
};