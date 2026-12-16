/**
 * 主题封面生成器
 * 用 Playwright 渲染 1200x935（头条号单图约 1.284:1）的 HTML 模板并截图。
 * 底图优先用本地 magpie AI 写实图（按标题匹配场景），失败或未登录时回退本地 SVG 插画，不抓取外部图库。
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { shanghaiSceneSvg, pickSceneFor } = require('./articleIllustrator');

const DATA_DIR = path.join(process.env.APPDATA || os.homedir(), 'ai-content-factory');
const COVERS_DIR = path.join(DATA_DIR, 'covers');
fs.mkdirSync(COVERS_DIR, { recursive: true });

const TEMPLATE_NAMES = ['news', 'tech', 'life', 'ent'];
// 头条号单图封面的实际裁切比例约 1.284:1（1734×1350），按这个比例出图可避免标题被裁掉
const COVER_WIDTH = 1200;
const COVER_HEIGHT = 935;
const COVER_SCALE = 2;

function escapeHtml(value) {
  // 清掉解码失败留下的 U+FFFD，避免封面标题出现黑色问号菱形
  return String(value == null ? '' : value).replace(/\uFFFD/g, '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function resolveTemplate(title, city, style, requested) {
  if (TEMPLATE_NAMES.includes(requested)) return requested;
  const text = `${title || ''} ${city || ''} ${style || ''}`;
  if (/(AI|人工智能|大模型|芯片|半导体|机器人|科技|量子|航天|算法|数码|手机|新能源|电车|电动车|汽车|渗透率|自动驾驶|算力|英伟达|OpenAI)/i.test(text)) return 'tech';
  if (/(房价|外卖|早餐|地铁|医院|学校|工资|就业|养老|彩礼|菜市场|通勤|物业|邻居|拆迁|公交|本地|同城|城市)/.test(text) || city) return 'life';
  if (/(电影|明星|综艺|演唱会|恋情|官宣|离婚|结婚|演员|歌手|红毯|热搜)/.test(text)) return 'ent';
  return 'news';
}

function headlineSize(title) {
  const len = Array.from(title).length;
  if (len <= 10) return 108;
  if (len <= 15) return 92;
  if (len <= 20) return 78;
  if (len <= 26) return 66;
  if (len <= 32) return 58;
  return 50;
}

function shortTitle(title, max = 34) {
  const chars = Array.from(String(title || '').replace(/\s+/g, ' ').trim());
  if (chars.length <= max) return chars.join('');
  return chars.slice(0, max).join('') + '…';
}

function estimateWidth(text, size) {
  let width = 0;
  for (const ch of Array.from(String(text))) {
    if (/[一-鿿　-〿＀-￯]/.test(ch)) width += size;
    else if (ch === ' ') width += size * 0.3;
    else if (/[A-Z]/.test(ch)) width += size * 0.66;
    else width += size * 0.55;
  }
  return width;
}

function splitClauses(title) {
  const text = String(title || '').replace(/\s+/g, ' ').trim();
  if (!text) return [];
  const parts = text.split(/(?<=[，。！？、：；,.!?:;])\s*/).filter(Boolean);
  if (parts.length < 2) return [text];
  // 太短的提示语（如“突发：”）与下一句合并，避免孤零零一行
  for (let i = 0; i < parts.length - 1; i++) {
    if (Array.from(parts[i]).length < 5) {
      parts[i + 1] = parts[i] + parts[i + 1];
      parts.splice(i, 1);
      i--;
    }
  }
  return parts;
}

const WORD_SET = new Set([
  '外卖', '房子', '房价', '楼市', '新政', '买房', '卖房', '房贷', '首付', '房租', '租金', '公积金', '装修', '物业', '小区', '邻居', '拆迁',
  '硕士', '博士', '大学', '毕业', '就业', '工作', '工资', '加班', '裁员', '副业', '存款', '收入', '成本', '消费', '价格', '降价', '涨价', '省钱',
  '地铁', '号线', '尽头', '通勤', '公交', '打车', '网约车', '司机', '早餐', '午饭', '晚饭', '菜市场', '超市', '商场', '饭店', '咖啡馆',
  '医院', '医生', '护士', '学校', '教师', '高考', '中考', '考研', '考公', '公务员', '教育', '孩子', '父母', '老人', '养老', '退休', '社保', '医保',
  '婚姻', '彩礼', '离婚', '结婚', '恋爱', '相亲', '年轻人', '中年人', '大学生', '毕业生', '打工人', '上班族', '创业者', '老板', '公司', '行业',
  '科技', '人工智能', '大模型', '模型', '芯片', '半导体', '机器人', '量子', '航天', '算法', '数码', '手机', '电脑', '新能源', '电动车', '汽车',
  '自动驾驶', '算力', '数据中心', '互联网', '软件', '硬件', '系统', '应用', '产品', '用户', '数据', '安全', '隐私', '网络', '信号', '电池', '充电',
  '续航', '眼镜', '耳机', '相机', '屏幕', '处理器', '显卡', '游戏', '玩家', '国产', '集体', '普通人', '到底', '多少', '多少钱', '能不能', '为什么',
  '演唱会', '门票', '抢票', '秒空', '明星', '电影', '综艺', '恋情', '官宣', '演员', '歌手', '红毯', '热搜', '娱乐', '影视', '票房', '导演', '粉丝',
  '直播', '短视频', '平台', '流量', '热点', '话题', '新闻', '事件', '评论', '观察', '政策', '市场', '机会', '选择', '问题',
  '北京', '上海', '广州', '深圳', '杭州', '成都', '武汉', '南京', '西安', '重庆', '天津', '苏州', '长沙', '郑州', '青岛', '宁波', '厦门', '福州',
  '合肥', '济南', '沈阳', '大连', '哈尔滨', '长春', '昆明', '贵阳', '南宁', '海口', '太原', '石家庄', '兰州', '银川', '西宁', '乌鲁木齐',
  '海淀', '朝阳', '浦东', '松江', '通州', '天河', '南山', '福田', '余杭', '滨江', '武侯', '江岸', '鼓楼', '雁塔',
  '破防', '扛不住', '不住', '急着', '先别', '不要', '不能', '不会', '可以', '可能', '应该', '需要', '值得', '真的', '其实', '已经', '正在', '还在',
  '社区', '街道', '公园', '图书馆', '博物馆', '城市', '生活', '民生', '本地', '同城', '身边事', '普通人', '老百姓', '一家人', '一家人家',
]);
const STARTERS = new Set(Array.from('先别但而却还就也都又才让把被给从到对和与及或是再有没不更最很真可能会能要想说但'));
const ENDINGS = new Set(Array.from('的了着过地得，。！？、：；'));

function splitPointScore(chars, i, target) {
  if (i < 3 || i > chars.length - 3) return -Infinity;
  if (WORD_SET.has(chars[i - 1] + chars[i])) return -Infinity;
  let score = -Math.abs(i - target);
  if (STARTERS.has(chars[i])) score += 2.5;
  if (ENDINGS.has(chars[i - 1])) score += 2;
  return score;
}

function bestSplitIndex(chars, target) {
  let best = target;
  let bestScore = -Infinity;
  for (let i = Math.max(3, target - 4); i <= Math.min(chars.length - 3, target + 4); i++) {
    const score = splitPointScore(chars, i, target);
    if (score > bestScore) { bestScore = score; best = i; }
  }
  return bestScore === -Infinity ? target : best;
}

function splitLongLine(line, size) {
  const maxChars = Math.max(4, Math.floor(1010 / size));
  const chars = Array.from(line);
  if (chars.length <= maxChars) return [line];
  const count = Math.ceil(chars.length / maxChars);
  const target = Math.ceil(chars.length / count);
  const index = bestSplitIndex(chars, target);
  if (index <= 0 || index >= chars.length) return [line];
  const first = chars.slice(0, index).join('');
  const second = chars.slice(index).join('');
  return [...splitLongLine(first, size), ...splitLongLine(second, size)];
}

function layoutHeadline(title) {
  let lines = splitClauses(title);
  // 最多三行：把最短的相邻两句合并
  while (lines.length > 3) {
    let best = 0;
    let bestLen = Infinity;
    for (let i = 0; i < lines.length - 1; i++) {
      const len = Array.from(lines[i] + lines[i + 1]).length;
      if (len < bestLen) { bestLen = len; best = i; }
    }
    lines.splice(best, 2, lines[best] + lines[best + 1]);
  }

  let size = headlineSize(title);
  for (let i = 0; i < 4; i++) {
    const maxWidth = Math.max(...lines.map(line => estimateWidth(line, size)));
    if (maxWidth <= 1010) break;
    size = Math.max(46, Math.floor(size * 1010 / maxWidth));
  }

  lines = lines.flatMap(line => splitLongLine(line, size));
  return { lines, size };
}

function skylineSvg() {
  return `<svg class="skyline" viewBox="0 0 1200 240" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M0 240V168h38v-26h30v26h34V126h48v42h38V96h36v72h44V138h54v30h32V86h46v82h40V146h58v22h34V108h48v60h44V126h40v42h50V78h40v90h50V154h44v-30h40v30h50V116h48v52h54V166h40v74Z" fill="#160a06"/>
    <g fill="#ffb020" opacity="0.55">
      <rect x="64" y="168" width="7" height="9"/><rect x="78" y="168" width="7" height="9"/>
      <rect x="186" y="132" width="7" height="9"/><rect x="200" y="132" width="7" height="9"/>
      <rect x="292" y="112" width="7" height="9"/><rect x="306" y="112" width="7" height="9"/>
      <rect x="440" y="154" width="7" height="9"/><rect x="456" y="154" width="7" height="9"/>
      <rect x="552" y="94" width="7" height="9"/><rect x="568" y="94" width="7" height="9"/>
      <rect x="706" y="136" width="7" height="9"/><rect x="722" y="136" width="7" height="9"/>
      <rect x="840" y="128" width="7" height="9"/><rect x="856" y="128" width="7" height="9"/>
      <rect x="984" y="122" width="7" height="9"/><rect x="1000" y="122" width="7" height="9"/>
      <rect x="1104" y="174" width="7" height="9"/><rect x="1120" y="174" width="7" height="9"/>
    </g>
  </svg>`;
}

function pickCoverScene(title) {
  if (/苏州河|外白渡|桥|河岸|步道|贯通/.test(title)) return 0;
  if (/四行|仓库|普陀|长宁/.test(title)) return 1;
  return 2;
}

function templateDeco(template, city) {
  if (template === 'tech') {
    return `<div class="glow glow1"></div><div class="glow glow2"></div>
      <svg class="circuit" viewBox="0 0 1200 935" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M720 935V618H900V426H1080V248H1200" stroke="#4de1ff" stroke-opacity=".32"/>
        <path d="M800 935V700H980V512H1200" stroke="#8b5cf6" stroke-opacity=".3"/>
        <path d="M660 935V760H780V590H900" stroke="#4de1ff" stroke-opacity=".16"/>
        <circle cx="900" cy="426" r="5" fill="#4de1ff"/><circle cx="980" cy="512" r="4" fill="#8b5cf6"/>
        <circle cx="1080" cy="248" r="4" fill="#4de1ff"/><circle cx="780" cy="590" r="3" fill="#4de1ff"/>
      </svg>
      <div class="code-mark">&lt;/&gt;</div>`;
  }
  if (template === 'life') {
    return `<div class="sun"></div>${skylineSvg()}${city ? `<div class="city-mark">${escapeHtml(city)}</div>` : ''}`;
  }
  if (template === 'ent') {
    return `<div class="ent-glow ent-glow1"></div><div class="ent-glow ent-glow2"></div>
      <div class="ent-stars"></div><div class="star-mark">✦</div>`;
  }
  return `<div class="news-block"></div><div class="news-line"></div><div class="news-quote">“</div><div class="news-grid"></div>`;
}

const KICKER = {
  news: '热点观察',
  tech: '科技前沿',
  life: '城市生活',
  ent: '娱乐观察',
};
const TAG = {
  news: '#今日热点#',
  tech: '#科技新鲜事#',
  life: '#城市生活#',
  ent: '#今日娱乐#',
};
const BRAND = {
  news: '热点观察',
  tech: '科技观察',
  life: '城市观察',
  ent: '娱乐观察',
};
const STYLE_MATCH = {
  news: /新闻|热点|评论|时评/,
  tech: /科技|科普|数码|互联网/,
  life: /民生|生活|城市|社会|本地/,
  ent: /娱乐|明星|影视|综艺/,
};

function defaultKicker(template, city, style) {
  if (city) return `头条本地 · ${city}`;
  const base = KICKER[template];
  const suffix = style && !STYLE_MATCH[template].test(style) ? ` · ${style}` : '';
  return base + suffix;
}

function defaultTag(template, city) {
  return city ? `#${city}身边事#` : TAG[template];
}

function buildHtml({ title, kicker, tag, template, city, style, aiBackground, sceneLabel }) {
  const displayTitle = shortTitle(title);
  const { lines, size } = layoutHeadline(displayTitle);
  const titleHtml = lines.map(line => `<span class="line">${escapeHtml(line)}</span>`).join('');
  const isAi = Boolean(aiBackground);
  const sceneVariant = !isAi && city === '上海' ? pickCoverScene(displayTitle) : -1;
  const sceneSvg = sceneVariant >= 0
    ? shanghaiSceneSvg(sceneVariant).replace(
      'preserveAspectRatio="xMidYMid slice"',
      `preserveAspectRatio="${sceneVariant === 0 ? 'xMidYMid' : 'xMaxYMid'} slice"`,
    )
    : '';
  const isScene = Boolean(sceneSvg);
  const displayKicker = isAi
    ? (city ? `${city} · 城市观察 · AI 配图` : 'AI 配图')
    : isScene ? '上海 · 城市观察 · 原创插画' : kicker;
  const brand = isAi
    ? 'AI 内容工厂 · AI 配图'
    : isScene ? '上海地标 · 原创插画' : (city ? '城市观察' : BRAND[template]);
  const badge = isAi
    ? (sceneLabel ? `${sceneLabel} · AI 生成图` : 'AI 生成图')
    : '上海地标 · 原创插画';
  const note = isAi ? 'AI 生成示意图 · 非实景照片' : '原创矢量插画 · 非实景照片';
  const deco = isAi
    ? `<img class="ai-bg" src="${aiBackground}" alt="">`
    : (sceneSvg || templateDeco(template, city));
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:${COVER_WIDTH}px;height:${COVER_HEIGHT}px;overflow:hidden;background:#000}
  body{font-family:"Microsoft YaHei","PingFang SC","Noto Sans CJK SC","Source Han Sans SC",sans-serif;-webkit-font-smoothing:antialiased}
  .cover{position:relative;width:${COVER_WIDTH}px;height:${COVER_HEIGHT}px;overflow:hidden;color:#fff;background:#0b0c0f}
  .bg,.deco{position:absolute;inset:0;overflow:hidden}
  .deco{pointer-events:none}
  .content{position:relative;z-index:3;height:100%;padding:64px 72px 54px;display:flex;flex-direction:column}
  .kicker{display:flex;align-items:center;gap:12px;font-size:22px;font-weight:700;letter-spacing:3px;color:#ff6b60}
  .kicker .bar{width:46px;height:3px;border-radius:2px;background:#ff3b30}
  .headline-wrap{flex:1;display:flex;flex-direction:column;justify-content:center;padding:26px 0 12px}
  h1{font-size:${size}px;line-height:1.14;font-weight:900;letter-spacing:1px;max-width:1010px;text-shadow:0 8px 46px rgba(0,0,0,.4)}
  h1 .line{display:block;white-space:nowrap}
  .rule{width:88px;height:6px;border-radius:3px;background:#ff3b30;margin-top:26px}
  .bottom{display:flex;align-items:center;justify-content:space-between}
  .tag{font-size:21px;font-weight:700;letter-spacing:1px;padding:9px 20px;border-radius:999px;background:rgba(255,59,48,.14);border:1px solid rgba(255,59,48,.42);color:#ffb0aa}
  .brand{font-size:17px;letter-spacing:3px;color:rgba(255,255,255,.45);font-weight:600}
  .news-block{position:absolute;width:540px;height:1250px;right:-230px;top:-200px;background:#e8262d;transform:rotate(24deg);opacity:.9}
  .news-line{position:absolute;width:760px;height:1px;right:-100px;top:640px;background:rgba(255,255,255,.2);transform:rotate(24deg)}
  .news-quote{position:absolute;left:34px;top:-140px;font-family:Georgia,serif;font-size:680px;line-height:1;font-weight:900;color:rgba(255,255,255,.055)}
  .news-grid{position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.045) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.045) 1px,transparent 1px);background-size:80px 80px;-webkit-mask-image:linear-gradient(90deg,#000,transparent 72%);mask-image:linear-gradient(90deg,#000,transparent 72%)}
  .tpl-news .bg{background:linear-gradient(135deg,#18191d 0%,#0b0c0f 55%,#1d0b0b 100%)}
  .tpl-tech .bg{background:radial-gradient(circle at 78% 20%,#1d2b64 0%,#0a0f24 42%,#05060d 100%)}
  .tpl-tech .kicker{color:#7fe8ff}.tpl-tech .kicker .bar,.tpl-tech .rule{background:#4de1ff}
  .tpl-tech .tag{background:rgba(77,225,255,.12);border-color:rgba(77,225,255,.4);color:#a9f1ff}
  .glow{position:absolute;border-radius:50%;filter:blur(12px)}
  .glow1{width:620px;height:620px;right:0;top:-220px;background:radial-gradient(circle,rgba(77,225,255,.34),transparent 66%)}
  .glow2{width:540px;height:540px;right:-140px;bottom:-220px;background:radial-gradient(circle,rgba(139,92,246,.42),transparent 68%)}
  .circuit{position:absolute;inset:0;width:100%;height:100%;opacity:.9}
  .code-mark{position:absolute;right:58px;bottom:150px;font-family:Consolas,monospace;font-size:170px;font-weight:700;color:rgba(77,225,255,.11);letter-spacing:-6px}
  .tpl-life .bg{background:linear-gradient(160deg,#2b120b 0%,#4a1d0f 46%,#180c07 100%)}
  .tpl-life .kicker{color:#ffcf7a}.tpl-life .kicker .bar,.tpl-life .rule{background:#ffb020}
  .tpl-life .tag{background:rgba(255,176,32,.14);border-color:rgba(255,176,32,.45);color:#ffe0a3}
  .sun{position:absolute;width:520px;height:520px;border-radius:50%;right:40px;top:-160px;background:radial-gradient(circle,#ffd48a 0%,#ff8a3d 44%,rgba(255,107,53,0) 70%);filter:blur(2px);opacity:.92}
  .skyline{position:absolute;left:0;right:0;bottom:0;width:100%;height:280px;opacity:.9}
  .city-mark{position:absolute;right:32px;bottom:120px;writing-mode:vertical-rl;font-size:56px;line-height:1;letter-spacing:14px;font-weight:900;color:rgba(255,255,255,.12)}
  .city-scene{position:absolute;inset:0;width:100%;height:100%}
  .ai-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .ai-scrim{position:absolute;inset:0;z-index:2;background:linear-gradient(180deg,rgba(4,9,16,.5) 0%,rgba(4,9,16,.2) 42%,rgba(4,9,16,.04) 70%,rgba(4,9,16,.42) 100%),linear-gradient(90deg,rgba(4,9,16,.45) 0%,rgba(4,9,16,.28) 40%,rgba(4,9,16,.06) 72%,rgba(4,9,16,0) 100%)}
  .ai-scrim::before{content:"";position:absolute;inset:0;background:radial-gradient(ellipse 38% 22% at 0% 0%,rgba(4,9,16,.98) 0%,rgba(4,9,16,.95) 55%,rgba(4,9,16,.6) 78%,rgba(4,9,16,0) 100%)}
  .ai-scrim + .scene-badge{backdrop-filter:blur(6px)}
  .scene-scrim{position:absolute;inset:0;z-index:2;background:linear-gradient(180deg,rgba(4,9,16,.94) 0%,rgba(4,9,16,.78) 34%,rgba(4,9,16,.34) 58%,rgba(4,9,16,0) 80%),linear-gradient(90deg,rgba(4,9,16,.72) 0%,rgba(4,9,16,.22) 58%,rgba(4,9,16,0) 78%)}
  .cover-scene-mode .headline-wrap{justify-content:flex-start;padding-top:52px}
  .cover-scene-mode h1{text-shadow:0 10px 52px rgba(0,0,0,.68)}
  .scene-badge{position:absolute;right:72px;top:58px;z-index:4;font-size:16px;font-weight:700;letter-spacing:2px;
    color:rgba(255,255,255,.84);background:rgba(6,14,24,.55);border:1px solid rgba(255,255,255,.2);
    border-radius:999px;padding:8px 16px;backdrop-filter:blur(4px)}
  .scene-note{position:absolute;right:72px;bottom:100px;z-index:4;font-size:13px;letter-spacing:1px;color:rgba(255,255,255,.52)}
  .tpl-ent .bg{background:radial-gradient(circle at 70% 22%,#4a104a 0%,#1a0620 46%,#09030f 100%)}
  .tpl-ent .kicker{color:#ff9ecb}.tpl-ent .kicker .bar,.tpl-ent .rule{background:#ff5fa2}
  .tpl-ent .tag{background:rgba(255,95,162,.14);border-color:rgba(255,95,162,.42);color:#ffc2de}
  .ent-glow{position:absolute;border-radius:50%;filter:blur(18px)}
  .ent-glow1{width:640px;height:640px;right:-60px;top:-260px;background:radial-gradient(circle,rgba(255,95,162,.32),transparent 66%)}
  .ent-glow2{width:560px;height:560px;right:120px;bottom:-320px;background:radial-gradient(circle,rgba(139,92,246,.36),transparent 68%)}
  .ent-stars{position:absolute;inset:0;background-image:radial-gradient(rgba(255,255,255,.55) 1px,transparent 1px);background-size:96px 96px;opacity:.13}
  .star-mark{position:absolute;right:92px;top:180px;font-size:260px;line-height:1;color:rgba(255,255,255,.07)}
</style></head>
<body><div class="cover tpl-${template}${(isAi || isScene) ? ' cover-scene-mode' : ''}">
  <div class="bg"></div><div class="deco">${deco}</div>
  ${isAi
    ? `<div class="ai-scrim"></div><div class="scene-badge">${escapeHtml(badge)}</div>`
    : isScene ? '<div class="scene-scrim"></div><div class="scene-badge">上海地标 · 原创插画</div>' : ''}
  <div class="content">
    <div class="kicker"><span class="bar"></span>${escapeHtml(displayKicker)}</div>
    <div class="headline-wrap"><h1>${titleHtml}</h1><div class="rule"></div></div>
    ${(isAi || isScene) ? `<div class="scene-note">${escapeHtml(note)}</div>` : ''}
    <div class="bottom"><div class="tag">${escapeHtml(tag)}</div><div class="brand">${brand}</div></div>
  </div>
</div></body></html>`;
}

async function generateCover({ title, kicker, tag, template, city, style }) {
  const safeTitle = String(title || '').trim();
  if (!safeTitle) throw new Error('标题为空');
  const resolved = resolveTemplate(safeTitle, city, style, template);

  // 封面底图优先用本地 AI 写实图；失败/未登录时 getAiBackground 返回 null，自动回退本地插画
  let aiBackground = '';
  let sceneLabel = '';
  if (process.env.CF_AI_COVER !== '0') {
    try {
      const scene = pickSceneFor({ heading: safeTitle, summary: `${style || ''} ${kicker || ''}` }, city || '', new Map());
      sceneLabel = scene?.label || '';
      const { getAiBackground, isAiImageEnabled } = require('./aiImageBackground');
      if (isAiImageEnabled()) {
        const bg = await getAiBackground({
          sceneId: scene?.id || '',
          sceneLabel: scene?.label || '',
          template: resolved,
          city: city || '',
          heading: safeTitle,
          size: '1280x1024',
        });
        aiBackground = bg?.dataUri || '';
      }
    } catch {
      aiBackground = '';
    }
  }

  const html = buildHtml({
    title: safeTitle,
    kicker: kicker || defaultKicker(resolved, city, style),
    tag: tag || defaultTag(resolved, city),
    template: resolved,
    city: city || '',
    style: style || '',
    aiBackground,
    sceneLabel,
  });

  const { chromium } = require('playwright-core');
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: COVER_WIDTH, height: COVER_HEIGHT }, deviceScaleFactor: COVER_SCALE });
    await page.setContent(html, { waitUntil: 'load' });
    await page.waitForTimeout(250);
    const name = `cover-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.png`;
    const filePath = path.join(COVERS_DIR, name);
    await page.screenshot({ path: filePath, type: 'png' });
    return {
      path: filePath,
      url: `/api/cover/file/${name}`,
      template: resolved,
      width: COVER_WIDTH * COVER_SCALE,
      height: COVER_HEIGHT * COVER_SCALE,
    };
  } finally {
    await browser.close().catch(() => {});
  }
}

function isCoverPath(filePath) {
  if (!filePath) return false;
  const resolved = path.resolve(String(filePath));
  return resolved.startsWith(path.resolve(COVERS_DIR) + path.sep) && fs.existsSync(resolved);
}

module.exports = {
  COVERS_DIR,
  generateCover,
  isCoverPath,
  resolveTemplate,
};