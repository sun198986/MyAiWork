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
  const sceneSvg = city === '上海' ? shanghaiSceneSvg(index - 1) : '';
  const isScene = Boolean(sceneSvg);
  const kicker = isScene ? '上海 · 城市观察 · 原创插画' : (city ? `头条本地 · ${city}` : `${p.brand} · 文章配图`);
  const tag = city ? `#${city}身边事#` : p.tagText;
  const indexLabel = `${String(index).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
  const headingMax = isScene ? 700 : 1000;
  const summaryMax = isScene ? 600 : 920;
  const titleSize = isScene ? Math.min(size, 62) : size;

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
  .scene-scrim{position:absolute;inset:0;z-index:2;background:linear-gradient(90deg,rgba(4,9,16,.95) 0%,rgba(4,9,16,.84) 38%,rgba(4,9,16,.42) 60%,rgba(4,9,16,0) 82%)}
  .scene-badge{position:absolute;right:56px;top:92px;z-index:4;font-size:13px;font-weight:700;letter-spacing:2px;
    color:rgba(255,255,255,.82);background:rgba(6,14,24,.52);border:1px solid rgba(255,255,255,.18);
    border-radius:999px;padding:6px 13px;backdrop-filter:blur(4px)}
  .scene-note{position:absolute;right:56px;bottom:76px;z-index:4;font-size:11px;letter-spacing:1px;color:rgba(255,255,255,.5)}
  .scene-mode h1{text-wrap:wrap}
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
  <div class="bg"></div><div class="deco">${sceneSvg || templateDeco(template, city)}</div>
  ${sceneSvg ? '<div class="scene-scrim"></div>' : ''}
  <div class="ghost">${String(index).padStart(2, '0')}</div>
  <div class="content${isScene ? ' scene-mode' : ''}">
    <div class="top"><div class="kicker"><span class="bar"></span>${escapeHtml(kicker)}</div><div class="index">${indexLabel}</div></div>
    ${isScene ? '<div class="scene-badge">上海地标 · 原创插画</div>' : ''}
    <div class="main"><h1>${escapeHtml(displayHeading)}</h1><div class="rule"></div><p class="summary">${escapeHtml(displaySummary)}</p></div>
    ${isScene ? '<div class="scene-note">原创矢量插画 · 非实景照片</div>' : ''}
    <div class="bottom"><div class="tag">${escapeHtml(tag)}</div><div class="brand">${isScene ? 'AI 内容工厂 · 上海地标插画' : 'AI 内容工厂 · 配图'}</div></div>
  </div>
</div></body></html>`;
}

async function generateArticleImages({ title, content, template, city, style }) {
  const safeTitle = String(title || '').trim();
  const safeContent = String(content || '').trim();
  if (!safeTitle) throw new Error('标题为空');
  if (!safeContent) throw new Error('文章内容为空');
  const isShanghaiScene = city === '上海';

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
        caption: isShanghaiScene
          ? shortText(`${item.heading}（原创上海地标插画，非实景照片）`, 58)
          : shortText(item.heading, 46),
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
  shanghaiSceneSvg,
};