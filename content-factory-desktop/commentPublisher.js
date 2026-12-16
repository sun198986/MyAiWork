/**
 * 头条评论半自动填入
 * - 复用头条号扫码登录态，打开单条帖子
 * - 只把评论填进输入框，停在发送前
 * - 绝不点发送、绝不按回车、绝不批量操作
 * - 验证码/登录失效立即停下，交给用户自己处理
 */
const { chromium } = require('playwright-core');
const { SESSION_PATH, hasSession } = require('./toutiaoPublisher');
const { normalizePostUrl } = require('./commentChecks');

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

let commentBrowser = null;
let commentContext = null;
let commentPage = null;
let lastFill = { status: 'idle', message: '', url: '', at: null };

function getStatus() {
  return {
    hasSession: hasSession(),
    windowOpen: Boolean(commentBrowser && commentBrowser.isConnected() && commentPage && !commentPage.isClosed()),
    lastFill,
    sessionPath: SESSION_PATH,
  };
}

async function closeCommentWindow() {
  if (commentBrowser) {
    await commentBrowser.close().catch(() => {});
  }
  commentBrowser = null;
  commentContext = null;
  commentPage = null;
  return getStatus();
}

async function ensureBrowser() {
  if (!commentBrowser || !commentBrowser.isConnected()) {
    commentBrowser = await chromium.launch({
      channel: 'msedge',
      headless: false,
      args: ['--start-maximized'],
    });
    commentContext = await commentBrowser.newContext({
      storageState: SESSION_PATH,
      viewport: null,
      locale: 'zh-CN',
      userAgent: USER_AGENT,
    });
    commentPage = await commentContext.newPage();
  }
  if (!commentPage || commentPage.isClosed()) {
    commentPage = await commentContext.newPage();
  }
  return commentPage;
}

async function firstVisible(locator) {
  const count = await locator.count().catch(() => 0);
  for (let index = 0; index < count; index += 1) {
    const item = locator.nth(index);
    if (await item.isVisible().catch(() => false)) return item;
  }
  return null;
}

async function findCommentBox(page) {
  const selectors = [
    '.ttp-comment-input .comment-textarea',
    '.comment-textarea',
    '.ttp-comment-input [contenteditable="true"]',
    '[class*="comment"] [contenteditable="true"]',
  ];
  for (const selector of selectors) {
    const box = await firstVisible(page.locator(selector));
    if (box) return box;
  }
  return null;
}

function loginError(bodyText) {
  if (/登录后(?:才能)?评论|请先登录|扫码登录|登录\/注册/.test(bodyText)) {
    return '头条登录已失效，请先到「发布」里重新扫码登录';
  }
  if (/内容不存在|页面不存在|该内容已删除|帖子已删除/.test(bodyText)) {
    return '这条帖子打不开了，可能已被删除';
  }
  return '';
}

async function prepareComment({ url, text }) {
  if (!hasSession()) {
    throw new Error('还没有头条登录态，请先到「发布」里扫码登录');
  }
  const { url: postUrl, postId } = normalizePostUrl(url);
  const value = String(text || '').trim();
  if (!value) throw new Error('评论是空的');
  if (value.length > 1000) throw new Error('评论超过 1000 字，先改短一点');

  let page;
  try {
    page = await ensureBrowser();
  } catch (err) {
    commentBrowser = null;
    commentContext = null;
    commentPage = null;
    throw new Error(`打开浏览器失败：${err.message || err}`);
  }

  try {
    await page.goto(postUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(1200);

    if (/login|passport/i.test(page.url())) {
      throw new Error('头条登录已失效，请先到「发布」里重新扫码登录');
    }

    const box = await findCommentBox(page);
    if (!box) {
      const bodyText = await page.evaluate(() => document.body?.innerText || '').catch(() => '');
      throw new Error(loginError(bodyText) || '没找到评论框，可能页面还没加载完，或这条帖子不能评论');
    }

    await box.scrollIntoViewIfNeeded().catch(() => {});
    await box.click();
    // fill 只写入内容，不会触发发送；后面绝对不按 Enter、不点发送按钮
    await box.fill(value);
    await page.waitForTimeout(300);

    // 头条的评论按钮由 React 状态控制，单纯 fill 时按钮会一直是灰的。
    // 在末尾输入一个空格再退格，触发一次真实输入事件，让按钮变亮；文字内容不变。
    await box.evaluate((el) => {
      el.focus();
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    });
    await page.keyboard.type(' ');
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(400);

    const filled = String(await box.innerText().catch(() => '')).trim();
    const normalize = (text) => String(text || '').replace(/\s+/g, '');
    if (!filled || normalize(filled) !== normalize(value)) {
      throw new Error('评论框内容和草稿不一致，请手动复制粘贴');
    }

    const submit = await page.evaluate(() => {
      const button = document.querySelector('.submit-btn');
      if (!button) return { found: false, enabled: null };
      return { found: true, enabled: !/\bdisable\b/.test(String(button.className || '')) };
    });

    await page.bringToFront().catch(() => {});
    const submitDisabled = submit.found && submit.enabled === false;
    lastFill = {
      status: 'success',
      message: submitDisabled ? '已填入，但评论按钮还是灰的' : '已填入评论框，未发送',
      url: postUrl,
      at: Date.now(),
    };
    return {
      ok: true,
      postId,
      url: postUrl,
      submitEnabled: submit.enabled,
      message: submitDisabled
        ? '已填入评论框，但「评论」按钮还是灰的。请检查头条登录状态或账号评论权限。'
        : '已填入评论框，还没有发送。请到浏览器里自己检查一遍，再点发送。',
    };
  } catch (err) {
    lastFill = {
      status: 'error',
      message: err.message || '填入失败',
      url: postUrl,
      at: Date.now(),
    };
    throw err;
  }
}

module.exports = {
  getStatus,
  prepareComment,
  closeCommentWindow,
};