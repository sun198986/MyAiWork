/**
 * 头条文章正文读取（供评论草稿助手使用）
 *
 * 只允许 toutiao.com 域名，避免把本地服务当成任意 URL 代理（SSRF）。
 * 用系统 Edge + Playwright 渲染页面，尽量拿到标题和正文；
 * 头条改版、视频页或触发风控时返回明确错误，由前端提示用户直接粘贴正文。
 */
const { chromium } = require('playwright-core');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
  + '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const MAX_CONTENT = 8000;
const HEAT_CONCURRENCY = 4;
const HEAT_PAGE_TIMEOUT = 9000;
const HEAT_CACHE_TTL = 5 * 60 * 1000;
const heatCache = new Map();

function isToutiaoUrl(input) {
  let parsed;
  try {
    parsed = new URL(String(input || '').trim());
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.toLowerCase();
  return host === 'toutiao.com' || host.endsWith('.toutiao.com');
}

function cleanText(value) {
  return String(value || '')
    .replace(/ /g, ' ')
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** 粗略判断是不是提问，并给“值得回答”的潜力打分；用于没有热度数据时兜底排序 */
function scoreQuestion(text) {
  const value = String(text || '').replace(/\s+/g, '');
  if (!value) return { isQuestion: false, score: 0 };
  const questionPattern = /[?？]|(吗|呢|怎么|为什么|为啥|如何|哪|多少|该不该|会不会|能不能|是不是|有没有|要不要|求问|请问|想问)/;
  const isQuestion = questionPattern.test(value);
  let score = 0;
  if (/[?？]/.test(value)) score += 3;
  if (/(吗|呢|怎么|为什么|为啥|如何|哪|多少|该不该|会不会|能不能|是不是|有没有|要不要|求问|请问|想问)/.test(value)) score += 2;
  if (value.length >= 20 && value.length <= 200) score += 2;
  if (value.length > 300) score -= 1;
  const stripped = value.replace(/#[^#]*#/g, '').replace(/\[[^\]]*\]/g, '').trim();
  if (stripped.length < 8) score -= 3;
  return { isQuestion, score };
}

/** 读取单条帖子的评论数和点赞数，失败返回 0，不影响整页读取 */
async function readPostHeat(context, post) {
  const cached = heatCache.get(post.id);
  if (cached && Date.now() - cached.at < HEAT_CACHE_TTL) return cached.stats;
  let page;
  try {
    page = await context.newPage();
    // 热度只需要侧栏数字，图片/视频/字体不加载，速度更快
    await page.route('**/*', (route) => {
      const type = route.request().resourceType();
      if (type === 'image' || type === 'media' || type === 'font') return route.abort();
      return route.continue();
    });
    await page.goto(post.url, { waitUntil: 'domcontentloaded', timeout: HEAT_PAGE_TIMEOUT });
    await page.waitForSelector('.detail-side-interaction', { timeout: 4000 }).catch(() => {});
    const stats = await page.evaluate(() => {
      const read = (selector) => {
        const text = document.querySelector(selector)?.innerText || '';
        const match = String(text).replace(/,/g, '').match(/([\d.]+)\s*(万|w)?/i);
        if (!match) return 0;
        const value = Number(match[1]);
        return Number.isFinite(value) ? Math.round(value * (match[2] ? 10000 : 1)) : 0;
      };
      return {
        likeCount: read('.detail-like span'),
        commentCount: read('.detail-interaction-comment span'),
      };
    });
    if (heatCache.size > 500) heatCache.clear();
    heatCache.set(post.id, { at: Date.now(), stats });
    return stats;
  } catch {
    return { likeCount: 0, commentCount: 0 };
  } finally {
    if (page) await page.close().catch(() => {});
  }
}

/** 限制并发，逐条补评论/点赞数；任何一条失败都只记 0 */
async function enrichPostsWithHeat(context, posts, limit = HEAT_CONCURRENCY) {
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, posts.length) }, async () => {
    while (true) {
      const index = next++;
      if (index >= posts.length) return;
      const post = posts[index];
      const stats = await readPostHeat(context, post);
      post.likeCount = stats.likeCount;
      post.commentCount = stats.commentCount;
      post.heat = stats.commentCount * 3 + stats.likeCount;
    }
  });
  await Promise.all(runners);
}

async function extractToutiaoArticle(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!isToutiaoUrl(url)) throw new Error('只支持头条文章链接（toutiao.com）');

  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const context = await browser.newContext({
      userAgent: UA,
      locale: 'zh-CN',
      viewport: { width: 1280, height: 900 },
    });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
    await page.waitForSelector('body', { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(1500);

    const data = await page.evaluate(() => {
      const raw = (value) => String(value || '').replace(/ /g, ' ').trim();
      const oneLine = (value) => raw(value).replace(/\s+/g, ' ');
      const meta = (name) => document.querySelector(`meta[property="${name}"]`)?.content
        || document.querySelector(`meta[name="${name}"]`)?.content || '';

      const article = document.querySelector('article');
      const selectors = [
        '.article-content',
        '.article__content',
        '.tt-article-content',
        '.syl-article-base',
        '[class*="article-content"]',
        '[class*="articleContent"]',
      ];
      let content = article && raw(article.innerText).length > 80 ? raw(article.innerText) : '';
      if (!content) {
        // 「你问我答」等问答页：问题和回答通常不在 <article> 里，合并常见问答容器
        const qaSelectors = [
          '.question-content', '.question-title', '.answer-content', '.answer-text',
          '[class*="question-content"]', '[class*="answer-content"]',
          '[class*="qa-content"]', '[class*="wenda"]',
        ];
        const qaText = qaSelectors
          .flatMap((selector) => Array.from(document.querySelectorAll(selector))
            .map((el) => raw(el.innerText)))
          .filter((text) => text.length > 10)
          .filter((text, index, list) => list.indexOf(text) === index)
          .join('\n\n');
        if (qaText.length > 80) content = qaText;
      }
      if (!content) {
        for (const selector of selectors) {
          const el = document.querySelector(selector);
          const text = raw(el?.innerText);
          if (text.length > 200) {
            content = text;
            break;
          }
        }
      }
      if (!content) {
        const paragraphs = Array.from(document.querySelectorAll('p'))
          .map((p) => oneLine(p.innerText))
          .filter((text) => text.length >= 20);
        content = paragraphs.join('\n');
      }
      if (!content) content = raw(document.body?.innerText || '');

      // 「你问我答」等话题聚合页：每条帖子是 .thread，React props 里有 thread_id 和正文
      const stripHtml = (value) => raw(String(value || '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, ''));
      const posts = [];
      const seenIds = new Set();
      for (const el of Array.from(document.querySelectorAll('.thread'))) {
        const fiberKey = Object.keys(el).find((key) => key.startsWith('__reactFiber'));
        if (!fiberKey) continue;
        let fiber = el[fiberKey];
        let item = null;
        for (let depth = 0; fiber && depth < 12; depth += 1, fiber = fiber.return) {
          const props = fiber.memoizedProps;
          if (props?.data?.thread_id) {
            item = props.data;
            break;
          }
        }
        if (!item) continue;
        const id = String(item.thread_id_str || item.thread_id || '');
        if (!id || seenIds.has(id)) continue;
        const postContent = stripHtml(item.content || item.rich_content || '');
        if (postContent.length < 8) continue;
        seenIds.add(id);
        posts.push({
          id,
          author: raw(item.user?.screen_name || item.user?.name || ''),
          time: Number(item.publish_time || item.create_time || 0),
          content: postContent.slice(0, 1200),
          url: `https://www.toutiao.com/w/${id}/`,
        });
        if (posts.length >= 30) break;
      }

      return {
        ogTitle: oneLine(meta('og:title')),
        docTitle: oneLine(document.title),
        h1: oneLine(document.querySelector('h1')?.innerText),
        pathname: location.pathname,
        content,
        posts,
      };
    });

    if (String(data.pathname || '').includes('/video/')) {
      throw new Error('这是视频页，读不到文字正文，请直接粘贴你想评论的内容');
    }

    const title = [data.ogTitle, data.docTitle, data.h1]
      .map((value) => cleanText(value)
        .replace(/\s*[-_|]\s*今日头条.*$/, '')
        .replace(/^展开\s*/, '')
        .replace(/\s+/g, ' ')
        .trim())
      .find((value) => value && value !== '头条热榜' && value !== '展开') || '';

    let posts = Array.isArray(data.posts) ? data.posts : [];
    // 提问质量分在 Node 侧算，页面 evaluate 里拿不到这个函数
    posts = posts.map((post) => {
      const question = scoreQuestion(post.content);
      return { ...post, isQuestion: question.isQuestion, questionScore: question.score };
    });
    // 话题页后面可能混入推荐内容，优先只保留带活动话题的帖子
    const topicTag = posts
      .map((post) => String(post.content || '').match(/#[^#\n]{0,24}你问我答#/)?.[0])
      .find(Boolean);
    if (topicTag) {
      const tagged = posts.filter((post) => String(post.content || '').includes(topicTag));
      if (tagged.length >= 2) posts = tagged;
    }
    if (posts.length > 1) {
      await enrichPostsWithHeat(context, posts);
      // 问答场景里评论数最能代表“有多少人在答”，评论权重高于点赞；
      // 没有热度数据时，再看提问是否清楚、是否适合回答
      posts.sort((a, b) => (b.heat || 0) - (a.heat || 0)
        || (b.questionScore || 0) - (a.questionScore || 0)
        || (b.time || 0) - (a.time || 0));
    }
    let content = cleanText(data.content);
    if (posts.length === 1) content = posts[0].content;
    if (posts.length > 1) content = '';
    if (content.length > MAX_CONTENT) content = content.slice(0, MAX_CONTENT);

    if (content.length < 80 && !posts.length) {
      throw new Error('没有读到文章正文，请直接粘贴你想评论的内容');
    }
    return { title: title.slice(0, 120), content, url, posts };
  } finally {
    await browser.close().catch(() => {});
  }
}

module.exports = {
  extractToutiaoArticle,
  isToutiaoUrl,
};