/**
 * 头条号半自动发布
 * - 扫码登录一次，登录态保存在本机
 * - 发布时打开发布页并填入标题/正文，由用户检查后手动点发布
 * - 不保存密码，不自动点发布，不绕过验证码
 */
const fs = require('fs');
const path = require('path');
const os = require('os');

const DATA_DIR = path.join(process.env.APPDATA || os.homedir(), 'ai-content-factory');
const SESSION_PATH = path.join(DATA_DIR, 'toutiao-session.json');
const SCREENSHOT_PATH = path.join(DATA_DIR, 'last-publish.png');
const LOGIN_URL = 'https://mp.toutiao.com/auth/page/login';
const PUBLISH_URL = 'https://mp.toutiao.com/profile_v4/graphic/publish';

fs.mkdirSync(DATA_DIR, { recursive: true });

let loginState = { status: 'idle', message: '' };
let loginTask = null;
let publishBrowser = null;
let lastPublish = { status: 'idle', message: '', at: null };

function getChromium() {
  try {
    return require('playwright-core').chromium;
  } catch {
    throw new Error('缺少 playwright-core，请在项目目录运行 npm install');
  }
}

function readSession() {
  try {
    return JSON.parse(fs.readFileSync(SESSION_PATH, 'utf8'));
  } catch {
    return null;
  }
}

function hasSession() {
  const session = readSession();
  if (!session || !Array.isArray(session.cookies)) return false;
  return session.cookies.some(cookie =>
    /toutiao\.com$/i.test(String(cookie.domain || '').replace(/^\./, '')) &&
    /session|sid_tt|uid_tt|sid_guard|passport/i.test(String(cookie.name || '')) &&
    cookie.value
  );
}

function getStatus() {
  return {
    hasSession: hasSession(),
    login: loginState,
    lastPublish,
    sessionPath: SESSION_PATH,
  };
}

function startLogin() {
  if (loginTask) return getStatus();

  loginState = { status: 'waiting', message: '已打开登录窗口，请用今日头条 App 扫码登录' };
  loginTask = (async () => {
    const chromium = getChromium();
    let browser;
    try {
      browser = await chromium.launch({
        channel: 'msedge',
        headless: false,
        args: ['--start-maximized'],
      });
      const context = await browser.newContext({ viewport: null });
      const page = await context.newPage();
      await page.goto(LOGIN_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.bringToFront().catch(() => {});

      const deadline = Date.now() + 5 * 60 * 1000;
      while (Date.now() < deadline) {
        if (!browser.isConnected()) throw new Error('登录窗口已关闭');
        await page.waitForTimeout(1500).catch(() => {
          throw new Error('登录窗口已关闭');
        });

        const url = page.url();
        const cookies = await context.cookies('https://mp.toutiao.com').catch(() => []);
        const loggedIn = cookies.some(cookie =>
          /^(sessionid|sessionid_ss|sid_tt|uid_tt|sid_guard|passport_csrf_token)/.test(cookie.name) &&
          cookie.value
        );
        if (loggedIn && !url.includes('/auth/page/login')) {
          await context.storageState({ path: SESSION_PATH });
          loginState = { status: 'success', message: '头条号登录成功' };
          await browser.close().catch(() => {});
          return;
        }
      }
      throw new Error('登录超时（5 分钟），请重试');
    } catch (err) {
      loginState = { status: 'error', message: err.message || '登录失败' };
      if (browser) await browser.close().catch(() => {});
    } finally {
      loginTask = null;
    }
  })();

  return getStatus();
}

function clearLogin() {
  loginState = { status: 'idle', message: '' };
  lastPublish = { status: 'idle', message: '', at: null };
  try {
    fs.unlinkSync(SESSION_PATH);
  } catch {}
  return getStatus();
}

async function findVisible(root, selectors) {
  for (const selector of selectors) {
    const locator = root.locator(selector).first();
    const count = await locator.count().catch(() => 0);
    if (!count) continue;
    const visible = await locator.isVisible().catch(() => false);
    if (visible) return { locator, selector };
  }
  return null;
}

async function fillTitle(page, title) {
  const hit = await findVisible(page, [
    'textarea[placeholder*="标题"]',
    'input[placeholder*="标题"]',
    'textarea[placeholder*="请输入标题"]',
    'input[placeholder*="请输入标题"]',
    '[class*="title"] textarea',
    '[class*="title"] input',
    'textarea',
  ]);
  if (!hit) return false;
  await hit.locator.click();
  // 头条号标题上限 30 字
  await page.keyboard.insertText(title.slice(0, 30));
  return true;
}

async function findEditor(page) {
  const hit = await findVisible(page, [
    '.ProseMirror',
    '.ql-editor',
    '[contenteditable="true"]',
    '[class*="editor"] [contenteditable="true"]',
    'iframe',
  ]);
  if (!hit) return null;
  if (hit.selector === 'iframe') {
    const frame = await hit.locator.contentFrame();
    if (!frame) return null;
    const editable = await findVisible(frame, ['.ProseMirror', '[contenteditable="true"]', 'body']);
    return editable ? editable.locator : null;
  }
  return hit.locator;
}

/** 等编辑器把排队的文字真正渲染完，避免图片插进半截段落 */
async function waitEditorIdle(page, editor, stableMs = 500, timeout = 15000) {
  const started = Date.now();
  let last = -1;
  let stableSince = 0;
  while (Date.now() - started < timeout) {
    let length = -1;
    try {
      length = await editor.evaluate(el => String(el.innerText || el.textContent || '').length);
    } catch {}
    if (length === last) {
      if (Date.now() - stableSince >= stableMs) return length;
    } else {
      last = length;
      stableSince = Date.now();
    }
    await page.waitForTimeout(150);
  }
  return last;
}

/**
 * 在正文里找到配图锚点，把光标放到“标题后第一段”或“锚点段落”的末尾。
 * 先整篇插入文字，再按 DOM 定位插图，避免长文本输入队列和插图互相打断。
 */
async function placeCaretAfterAnchor(page, editor, image) {
  const coords = await editor.evaluate((el, payload) => {
    const normalize = value => String(value || '').replace(/[\s#*_`>]/g, '').trim();
    const wanted = normalize(payload.anchor);
    if (!wanted) return null;

    const nodes = Array.from(el.querySelectorAll('p, h1, h2, h3, h4, h5, h6, li, blockquote'));
    let target = null;
    for (const node of nodes) {
      const text = normalize(node.innerText || node.textContent);
      if (!text) continue;
      if (text === wanted || (text.length > 8 && text.includes(wanted.slice(0, 24)))) {
        target = node;
        break;
      }
    }
    if (!target) return null;

    let after = target;
    if (payload.anchorType === 'heading') {
      let next = target.nextElementSibling;
      while (next && !normalize(next.innerText || next.textContent)) next = next.nextElementSibling;
      if (next) after = next;
    }

    after.scrollIntoView({ block: 'center' });
    const rect = after.getBoundingClientRect();
    return {
      x: Math.max(rect.left + 24, rect.right - 24),
      y: Math.max(rect.top + 12, rect.bottom - 8),
    };
  }, { anchor: image.anchor, anchorType: image.anchorType });

  if (!coords) return false;
  await page.waitForTimeout(350);
  await page.mouse.click(coords.x, coords.y);
  await page.keyboard.press('End');
  await page.waitForTimeout(200);
  return true;
}

/**
 * 在光标处插入一张正文配图：工具栏图片按钮 → 本地上传 → 选文件 → 确定。
 * 已通过无头 Edge 实测该流程会把图片插入到当前光标位置。
 */
async function insertInlineImage(page, imagePath, caption) {
  const imageButton = page.locator('.syl-toolbar-button:has(svg path[d^="M1 12.5l7.921"])').first();
  if (!(await imageButton.count().catch(() => 0))) {
    return { ok: false, error: '未找到正文图片按钮' };
  }
  await imageButton.click();
  await page.waitForTimeout(900);

  const uploadEntry = page.getByText('本地上传', { exact: true });
  if (!(await uploadEntry.count().catch(() => 0))) {
    await page.keyboard.press('Escape').catch(() => {});
    return { ok: false, error: '未找到本地上传入口' };
  }

  let inserted = false;
  try {
    const chooserPromise = page.waitForEvent('filechooser', { timeout: 10000 });
    await uploadEntry.last().click();
    const chooser = await chooserPromise;
    await chooser.setFiles(imagePath);
    await page.waitForTimeout(4000);

    const confirm = page.getByText('确定', { exact: true });
    if (await confirm.count().catch(() => 0)) {
      await confirm.last().click();
      await page.waitForTimeout(2500);
    }
    inserted = true;
  } catch (err) {
    await page.keyboard.press('Escape').catch(() => {});
    return { ok: false, error: err.message || '配图上传失败' };
  }

  if (caption) {
    const captionBox = page.locator('textarea.pgc-img-caption-ipt').last();
    if (await captionBox.count().catch(() => 0)) {
      try {
        await captionBox.click();
        await page.keyboard.insertText(String(caption).slice(0, 50));
        await page.waitForTimeout(600);
      } catch {}
    }
  }

  // 有些版本插入完成后会保留素材面板，挡住下方封面区，按 Esc 收起
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(500);
  return { ok: inserted, error: '' };
}

async function fillBody(context, page, content, images) {
  const editor = await findEditor(page);

  if (editor) {
    await editor.click();
    await page.keyboard.insertText(content);
    await waitEditorIdle(page, editor);

    if (!images || !images.length) {
      return { ok: true, imagesInserted: 0, imageErrors: [] };
    }

    let imagesInserted = 0;
    const imageErrors = [];
    for (const image of images) {
      const placed = await placeCaretAfterAnchor(page, editor, image);
      if (!placed) {
        imageErrors.push(`未找到配图位置：${String(image.anchor || '').slice(0, 20)}`);
        continue;
      }
      const result = await insertInlineImage(page, image.path, image.caption);
      if (result.ok) imagesInserted++;
      else imageErrors.push(result.error || '配图插入失败');
      await waitEditorIdle(page, editor);
    }
    return { ok: true, imagesInserted, imageErrors };
  }

  // 自动填入失败时，把正文放进剪贴板，用户可以在发布页 Ctrl+V
  try {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://mp.toutiao.com' });
    await page.evaluate(async text => {
      await navigator.clipboard.writeText(text);
    }, content);
  } catch {}
  return { ok: false, imagesInserted: 0, imageErrors: [] };
}

async function uploadCover(page, coverPath) {
  // 正文有配图时，头条会把配图自动列为封面候选并挡住上传入口，先收起素材面板
  const localUploadHint = page.getByText('本地上传', { exact: true });
  if (await localUploadHint.count().catch(() => 0)) {
    if (await localUploadHint.last().isVisible().catch(() => false)) {
      await page.keyboard.press('Escape').catch(() => {});
      await page.waitForTimeout(600);
    }
  }

  // 默认“三图”时没有独立上传入口，切到“单图”再替换
  const singleOption = page.getByText('单图', { exact: true });
  if (await singleOption.count().catch(() => 0)) {
    await singleOption.first().click().catch(() => {});
    await page.waitForTimeout(1000);
  }

  let trigger = page.locator('.article-cover-add').first();
  let triggerCount = await trigger.count().catch(() => 0);
  let triggerVisible = triggerCount > 0 && await trigger.isVisible().catch(() => false);
  let replacing = false;

  // 草稿里可能已经有封面：点“编辑替换”/“替换”同样能打开上传弹窗
  if (!triggerVisible) {
    for (const text of ['编辑替换', '替换']) {
      const replace = page.getByText(text, { exact: true });
      const replaceCount = await replace.count().catch(() => 0);
      const replaceVisible = replaceCount > 0 && await replace.first().isVisible().catch(() => false);
      if (replaceVisible) {
        trigger = replace.first();
        triggerCount = replaceCount;
        triggerVisible = true;
        replacing = true;
        break;
      }
    }
  }
  if (!triggerVisible || !triggerCount) return false;

  await trigger.click();
  await page.waitForTimeout(1200);

  // 图片面板默认可能停在“正文图片”，先切到“上传图片”标签
  const uploadTab = page.getByText('上传图片', { exact: true });
  if (await uploadTab.count().catch(() => 0)) {
    await uploadTab.first().click().catch(() => {});
    await page.waitForTimeout(800);
  }

  const uploadEntry = page.getByText('本地上传', { exact: true });
  if (!(await uploadEntry.count().catch(() => 0))) return false;
  const chooserPromise = page.waitForEvent('filechooser', { timeout: 10000 });
  await uploadEntry.last().click();
  const chooser = await chooserPromise;
  await chooser.setFiles(coverPath);
  await page.waitForTimeout(4000);

  const confirm = page.getByText('确定', { exact: true });
  if (await confirm.count().catch(() => 0)) {
    await confirm.last().click();
    await page.waitForTimeout(2500);
  }
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(400);

  // 部分版本上传后会重置回“三图”，再切一次单图，保证使用刚上传的封面
  if (await singleOption.count().catch(() => 0)) {
    await singleOption.first().click().catch(() => {});
    await page.waitForTimeout(900);
  }
  const coverMode = await page.evaluate(() => {
    const checked = document.querySelector('.article-cover-radio-group .byte-radio-inner.checked');
    const label = checked ? checked.closest('label') : null;
    return label ? (label.innerText || '').trim() : '';
  }).catch(() => '');
  console.log(`[头条发布] 封面展示模式: ${coverMode || '未知'}`);

  // 新增封面后“添加封面”入口会消失；替换封面后“编辑/替换”仍在
  if (replacing) {
    const stillThere = (await page.getByText('编辑替换', { exact: true }).count().catch(() => 0)) > 0 ||
      (await page.getByText('替换', { exact: true }).count().catch(() => 0)) > 0;
    return stillThere || (await page.locator('.article-cover-add').count().catch(() => 1)) === 0;
  }
  return (await page.locator('.article-cover-add').count().catch(() => 1)) === 0;
}

async function publishArticle({ title, content, coverPath, images }) {
  if (!hasSession()) throw new Error('请先登录头条号');
  if (!title || !String(title).trim()) throw new Error('标题为空');
  if (!content || !String(content).trim()) throw new Error('正文为空');

  // 去掉 Markdown 分隔线和多余空行，避免把 --- 填进编辑器
  const cleanContent = String(content)
    .replace(/^[-*_]{3,}\s*$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!cleanContent) throw new Error('正文为空');

  let coverUploaded = false;
  let coverError = '';
  if (coverPath) {
    try {
      const { isCoverPath } = require('./coverDesigner');
      if (!isCoverPath(coverPath)) coverError = '封面文件不存在';
    } catch (err) {
      coverError = err.message || '封面模块加载失败';
    }
  }

  const requestedImages = Array.isArray(images) ? images : [];
  const validImages = [];
  const imageErrors = [];
  if (requestedImages.length) {
    try {
      const { isArticleImagePath } = require('./articleIllustrator');
      for (const image of requestedImages) {
        if (!image || !image.path) continue;
        if (!isArticleImagePath(image.path)) {
          imageErrors.push('配图文件不存在');
          continue;
        }
        validImages.push({
          path: image.path,
          anchor: String(image.anchor || ''),
          anchorType: image.anchorType === 'paragraph' ? 'paragraph' : 'heading',
          caption: String(image.caption || '').slice(0, 50),
        });
      }
    } catch (err) {
      imageErrors.push(err.message || '配图模块加载失败');
    }
  }

  const chromium = getChromium();
  if (publishBrowser) {
    await publishBrowser.close().catch(() => {});
    publishBrowser = null;
  }

  const browser = await chromium.launch({
    channel: 'msedge',
    headless: false,
    args: ['--start-maximized'],
  });
  publishBrowser = browser;
  browser.on('disconnected', () => {
    if (publishBrowser === browser) publishBrowser = null;
  });

  try {
    const context = await browser.newContext({ storageState: SESSION_PATH, viewport: null });
    const page = await context.newPage();
    await page.goto(PUBLISH_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(6000);
    await page.bringToFront().catch(() => {});

    if (page.url().includes('/auth/page/login')) {
      try { fs.unlinkSync(SESSION_PATH); } catch {}
      loginState = { status: 'error', message: '头条号登录已过期，请重新登录' };
      throw new Error('头条号登录已过期，请重新登录');
    }

    const filledTitle = await fillTitle(page, String(title).trim());
    const bodyResult = await fillBody(context, page, cleanContent, validImages);
    const filledBody = bodyResult.ok;
    let imagesInserted = bodyResult.imagesInserted || 0;
    imageErrors.push(...(bodyResult.imageErrors || []));

    if (coverPath && !coverError) {
      try {
        coverUploaded = await uploadCover(page, coverPath);
        if (!coverUploaded) coverError = '未找到封面上传入口';
      } catch (err) {
        coverError = err.message || '封面上传失败';
      }
    }

    const imageNote = validImages.length
      ? `，正文配图：请求 ${validImages.length} 张，插入 ${imagesInserted} 张${imageErrors.length ? `（${imageErrors[0]}）` : ''}`
      : '';
    console.log(`[头条发布] 封面: ${coverPath ? '已请求' : '未请求'}，上传: ${coverUploaded ? '成功' : '未成功'}${coverError ? `（${coverError}）` : ''}${imageNote}`);

    await page.screenshot({ path: SCREENSHOT_PATH, fullPage: false }).catch(() => {});

    const coverNote = coverPath
      ? (coverUploaded
        ? '，主题封面已自动上传'
        : `，封面未能自动上传${coverError ? `（${coverError}）` : ''}，请在发布页手动添加`)
      : '';
    const imagesNote = validImages.length
      ? (imagesInserted === validImages.length
        ? `，${imagesInserted} 张正文配图已插入`
        : `，正文配图仅插入 ${imagesInserted}/${validImages.length} 张${imageErrors.length ? `（${imageErrors[0]}）` : ''}，请检查`)
      : '';
    const complete = filledTitle && filledBody && (!coverPath || coverUploaded) &&
      (!validImages.length || imagesInserted === validImages.length);
    const message = filledTitle && filledBody
      ? `已打开头条号发布页并填入标题和正文${coverNote}${imagesNote}，请检查后手动点击发布（正文为纯文本，标题层级和加粗可在编辑器里补充）`
      : '已打开头条号发布页，但自动填入不完整，请检查页面并手动粘贴（正文已尝试复制到剪贴板）';

    lastPublish = { status: complete ? 'ready' : 'partial', message, at: new Date().toISOString() };
    return {
      ok: true,
      filledTitle,
      filledBody,
      coverUploaded,
      coverError,
      imagesRequested: validImages.length,
      imagesInserted,
      imageErrors,
      message,
      url: page.url(),
      screenshot: SCREENSHOT_PATH,
    };
  } catch (err) {
    await browser.close().catch(() => {});
    if (publishBrowser === browser) publishBrowser = null;
    lastPublish = { status: 'error', message: err.message || '打开发布页失败', at: new Date().toISOString() };
    throw err;
  }
}

async function closePublishWindow() {
  if (publishBrowser) {
    await publishBrowser.close().catch(() => {});
    publishBrowser = null;
  }
  return getStatus();
}

module.exports = {
  SESSION_PATH,
  getStatus,
  startLogin,
  clearLogin,
  publishArticle,
  closePublishWindow,
};