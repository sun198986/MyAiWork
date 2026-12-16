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
    // 话题页后面可能混入推荐内容，优先只保留带活动话题的帖子
    const topicTag = posts
      .map((post) => String(post.content || '').match(/#[^#\n]{0,24}你问我答#/)?.[0])
      .find(Boolean);
    if (topicTag) {
      const tagged = posts.filter((post) => String(post.content || '').includes(topicTag));
      if (tagged.length >= 2) posts = tagged;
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