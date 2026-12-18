/**
 * AI 内容工厂 - 一键启动
 * 双击或 node start.js 即可运行
 */
const { exec, spawn } = require('child_process');
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const url = require('url');

const PORT = 3456;
const DIST = path.join(__dirname, 'dist');

// ── 任务栏托盘 ──
// 用 Windows 自带的 PowerShell + WinForms 实现，避免引入原生依赖。
let trayProcess = null;

function startTray() {
  if (process.platform !== 'win32' || trayProcess) return;
  try {
    const script = fs.readFileSync(path.join(__dirname, 'tray.ps1'), 'utf8').replace(/^﻿/, '');
    // -EncodedCommand 需要 UTF-16LE 的 base64，这样中文菜单不会乱码
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    trayProcess = spawn('powershell.exe', [
      '-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden',
      '-EncodedCommand', encoded,
    ], {
      windowsHide: true,
      stdio: 'ignore',
      env: { ...process.env, AICF_PORT: String(PORT), AICF_PARENT_PID: String(process.pid) },
    });
    trayProcess.on('exit', () => { trayProcess = null; });
    trayProcess.on('error', (err) => {
      trayProcess = null;
      console.warn('托盘启动失败:', err.message);
    });
    console.log('[托盘] 已挂到任务栏右下角');
  } catch (err) {
    console.warn('托盘启动失败:', err.message);
  }
}

function stopTray() {
  if (!trayProcess) return;
  try { trayProcess.kill(); } catch {}
  trayProcess = null;
}

process.on('exit', stopTray);
process.on('SIGINT', () => { stopTray(); process.exit(0); });
process.on('SIGTERM', () => { stopTray(); process.exit(0); });

// ── 1. 构建 ──
if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.log('[1/3] 构建前端资源...');
  exec('npm run build', { cwd: __dirname }, (err) => {
    if (err) { console.error('构建失败:', err.message); process.exit(1); }
    startServer();
  });
} else {
  startServer();
}

// ── API 代理 ──
function proxyRequest(host, path, headers, res) {
  const opts = {
    hostname: host,
    port: 443,
    path: path,
    method: 'GET',
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      ...headers,
    },
  };
  const proxy = https.request(opts, (pres) => {
    // 必须按 Buffer 拼接后一次性解码，逐 chunk 转字符串会把跨包的中文字符截成 U+FFFD
    const chunks = [];
    pres.on('data', (chunk) => chunks.push(chunk));
    pres.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      res.writeHead(pres.statusCode, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      res.end(body);
    });
  });
  proxy.on('error', () => {
    res.writeHead(502);
    res.end(JSON.stringify({ error: 'proxy error' }));
  });
  proxy.end();
}

// ── 头条本地频道 ──
// 头条本地页是 SSR，需要先领一个 ttwid Cookie；城市通过 local_city_cache 指定。
const LOCAL_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const localFeedCache = new Map();
// 评论助手最近一次成功读取的链接，重启后清空；前端首次打开时用它预填
let lastCommentUrl = '';
let ttwidCache = { value: '', expiresAt: 0 };

function httpsJson(opts, body) {
  return new Promise((resolve, reject) => {
    const req = https.request(opts, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.setTimeout(15000, () => req.destroy(new Error('timeout')));
    req.end(body);
  });
}

async function getTtwid() {
  if (ttwidCache.value && Date.now() < ttwidCache.expiresAt) return ttwidCache.value;
  const body = JSON.stringify({
    region: 'cn', aid: 1768, needFid: false, service: 'www.ixigua.com',
    migrate_info: { ticket: '', source: 'node' },
    cbUrlProtocol: 'https', union: true,
  });
  const r = await httpsJson({
    hostname: 'ttwid.bytedance.com',
    path: '/ttwid/union/register/',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': LOCAL_UA,
      'Content-Length': Buffer.byteLength(body),
    },
  }, body);
  const cookies = r.headers['set-cookie'] || [];
  const hit = cookies.find(c => c.startsWith('ttwid='));
  if (!hit) throw new Error('ttwid 初始化失败');
  const value = hit.split(';')[0];
  ttwidCache = { value, expiresAt: Date.now() + 6 * 24 * 3600 * 1000 };
  return value;
}

function parseLocalPage(html, fallbackCity) {
  const titleMatch = html.match(/<title>([^<]*)<\/title>/);
  const detectedCity = titleMatch
    ? titleMatch[1].replace(/\s*-\s*今日头条.*$/, '').trim()
    : '';
  const city = detectedCity || fallbackCity || '本地';

  const renderMatch = html.match(/<script[^>]*id="RENDER_DATA"[^>]*>([\s\S]*?)<\/script>/);
  if (!renderMatch) throw new Error('头条本地页解析失败（可能触发了风控）');

  let data;
  try {
    data = JSON.parse(decodeURIComponent(renderMatch[1]));
  } catch {
    throw new Error('头条本地页数据解析失败');
  }

  const list = data?.data?.initialFeedList || [];
  const seen = new Set();
  const items = [];
  for (const item of list) {
    const raw = String(item.title || item.content || '').replace(/\s+/g, ' ').trim();
    if (!raw) continue;
    let title;
    if (item.cell_type === 0) {
      title = raw;
    } else {
      const parts = raw.split(/[。！？!?]/).map(s => s.trim()).filter(Boolean);
      title = parts[0] || raw;
      // 第一句太短时补上第二句，避免出现「2005年，北京」这种残缺话题
      if (title.length < 14 && parts[1]) title += '。' + parts[1];
    }
    if (!title) continue;
    if (title.length > 64) title = title.slice(0, 64) + '…';
    if (title.length < 6 || seen.has(title)) continue;
    seen.add(title);

    const groupId = item.group_id || item.thread_id_str || item.id;
    let link = item.article_url || item.display_url || '';
    if (!link && groupId) {
      link = item.cell_type === 32
        ? `https://www.toutiao.com/w/${item.id}/`
        : `https://www.toutiao.com/group/${groupId}/`;
    }

    const digg = Number(item.digg_count) || 0;
    const comment = Number(item.comment_count) || 0;
    items.push({
      title,
      hotValue: digg + comment * 2,
      url: link,
      source: item.source || item.user?.name || '头条本地',
      platform: '头条',
      localMatch: title.includes(city) ? 1 : 0,
    });
  }

  items.sort((a, b) => (b.localMatch - a.localMatch) || (b.hotValue - a.hotValue));
  return {
    city,
    items: items.slice(0, 30).map(({ localMatch, ...rest }) => rest),
    fetchedAt: new Date().toISOString(),
  };
}

async function fetchLocalFeed(city) {
  const cacheKey = city || '__auto__';
  const cached = localFeedCache.get(cacheKey);
  if (cached && Date.now() - cached.time < 120000) return cached.data;

  const ttwid = await getTtwid();
  const cookie = [ttwid];
  if (city) cookie.push(`local_city_cache=${encodeURIComponent(city)}`);
  const r = await httpsJson({
    hostname: 'www.toutiao.com',
    path: '/?channel=local',
    method: 'GET',
    headers: {
      'User-Agent': LOCAL_UA,
      'Accept': 'text/html,application/xhtml+xml',
      'Accept-Language': 'zh-CN,zh;q=0.9',
      'Referer': 'https://www.toutiao.com/',
      'Cookie': cookie.join('; '),
    },
  });
  if (r.status !== 200) throw new Error(`头条本地频道 HTTP ${r.status}`);
  const data = parseLocalPage(r.body, city);
  localFeedCache.set(cacheKey, { time: Date.now(), data });
  return data;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    // 按 Buffer 拼接后统一解码，避免中文正好跨 TCP 包时出现 U+FFFD
    const chunks = [];
    req.on('data', (chunk) => { chunks.push(chunk); });
    req.on('end', () => {
      try {
        const body = Buffer.concat(chunks).toString('utf8');
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error('请求数据格式错误'));
      }
    });
    req.on('error', reject);
  });
}

function startServer() {
  // ── 2. 静态文件服务器 ──
  const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript',
    '.css': 'text/css',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.json': 'application/json',
  };

  const server = http.createServer((req, res) => {
    const reqUrl = req.url;

    // ── 头条号半自动发布 ──
    if (reqUrl.startsWith('/api/publish/toutiao')) {
      const action = reqUrl.split('?')[0]
        .replace('/api/publish/toutiao', '')
        .replace(/^\//, '') || 'status';
      let publisher;
      try {
        publisher = require('./toutiaoPublisher');
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
        res.end(JSON.stringify({ error: err.message || '发布模块加载失败' }));
        return;
      }

      const send = (statusCode, payload) => {
        res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
        res.end(JSON.stringify(payload));
      };

      if (action === 'status') {
        send(200, publisher.getStatus());
        return;
      }
      if (action === 'login' && req.method === 'POST') {
        try {
          send(200, publisher.startLogin());
        } catch (err) {
          send(500, { error: err.message || '打开登录窗口失败' });
        }
        return;
      }
      if (action === 'logout' && req.method === 'POST') {
        send(200, publisher.clearLogin());
        return;
      }
      if (action === 'close' && req.method === 'POST') {
        publisher.closePublishWindow()
          .then(result => send(200, result))
          .catch(err => send(400, { error: err.message || '关闭窗口失败' }));
        return;
      }
      if (action === 'publish' && req.method === 'POST') {
        readJsonBody(req)
          .then(body => publisher.publishArticle(body))
          .then(result => send(200, result))
          .catch(err => send(400, { error: err.message || '打开发布页失败' }));
        return;
      }
      if (action === 'micro' && req.method === 'POST') {
        readJsonBody(req)
          .then(body => publisher.publishMicroPost(body))
          .then(result => send(200, result))
          .catch(err => send(400, { error: err.message || '打开微头条发布页失败' }));
        return;
      }
      if (action === 'confirm' && req.method === 'POST') {
        readJsonBody(req)
          .catch(() => ({}))
          .then(body => publisher.confirmPublish(body || {}))
          .then(result => send(result.ok ? 200 : 400, result))
          .catch(err => send(400, { error: err.message || '确认发布失败' }));
        return;
      }

      send(404, { error: '未知操作' });
      return;
    }

    // ── 主题封面 ──
    if (reqUrl.startsWith('/api/cover/file/')) {
      let name;
      try {
        name = decodeURIComponent(reqUrl.split('?')[0].replace('/api/cover/file/', ''));
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: '文件名不合法' }));
        return;
      }
      if (!/^[a-zA-Z0-9._-]+$/.test(name)) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: '文件名不合法' }));
        return;
      }
      let coversDir;
      try {
        coversDir = require('./coverDesigner').COVERS_DIR;
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: err.message || '封面模块加载失败' }));
        return;
      }
      fs.readFile(path.join(coversDir, name), (err, data) => {
        if (err) {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: '封面不存在' }));
          return;
        }
        res.writeHead(200, {
          'Content-Type': 'image/png',
          'Cache-Control': 'public, max-age=86400',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(data);
      });
      return;
    }

    if (reqUrl.split('?')[0] === '/api/cover/generate' && req.method === 'POST') {
      readJsonBody(req)
        .then((body) => {
          const title = String(body.title || '').trim().slice(0, 80);
          if (!title) throw new Error('标题为空');
          const allowed = ['auto', 'news', 'tech', 'life', 'ent'];
          const template = allowed.includes(body.template) ? body.template : 'auto';
          return require('./coverDesigner').generateCover({
            title,
            template,
            city: String(body.city || '').trim().slice(0, 20),
            style: String(body.style || '').trim().slice(0, 20),
            kicker: String(body.kicker || '').trim().slice(0, 40),
            tag: String(body.tag || '').trim().slice(0, 40),
          });
        })
        .then((result) => {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify(result));
        })
        .catch((err) => {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify({ error: err.message || '封面生成失败' }));
        });
      return;
    }

    // ── 文章配图 ──
    if (reqUrl.startsWith('/api/article-images/file/')) {
      let name;
      try {
        name = decodeURIComponent(reqUrl.split('?')[0].replace('/api/article-images/file/', ''));
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: '文件名不合法' }));
        return;
      }
      if (!/^[a-zA-Z0-9._-]+$/.test(name)) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: '文件名不合法' }));
        return;
      }
      let imagesDir;
      try {
        imagesDir = require('./articleIllustrator').ARTICLE_IMAGES_DIR;
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: err.message || '配图模块加载失败' }));
        return;
      }
      fs.readFile(path.join(imagesDir, name), (err, data) => {
        if (err) {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: '配图不存在' }));
          return;
        }
        res.writeHead(200, {
          'Content-Type': 'image/png',
          'Cache-Control': 'public, max-age=86400',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(data);
      });
      return;
    }

    if (reqUrl.split('?')[0] === '/api/article-images/generate' && req.method === 'POST') {
      readJsonBody(req)
        .then((body) => {
          const title = String(body.title || '').trim().slice(0, 80);
          const content = String(body.content || '').trim();
          if (!title) throw new Error('标题为空');
          if (!content) throw new Error('文章内容为空');
          const allowed = ['auto', 'news', 'tech', 'life', 'ent'];
          const template = allowed.includes(body.template) ? body.template : 'auto';
          return require('./articleIllustrator').generateArticleImages({
            title,
            content: content.slice(0, 30000),
            template,
            city: String(body.city || '').trim().slice(0, 20),
            style: String(body.style || '').trim().slice(0, 20),
          });
        })
        .then((result) => {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify(result));
        })
        .catch((err) => {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify({ error: err.message || '配图生成失败' }));
        });
      return;
    }

    // ── 公众号封面 ──
    if (reqUrl.startsWith('/api/wechat-cover/file/')) {
      let name;
      try {
        name = decodeURIComponent(reqUrl.split('?')[0].replace('/api/wechat-cover/file/', ''));
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: '文件名不合法' }));
        return;
      }
      if (!/^[a-zA-Z0-9._-]+$/.test(name)) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: '文件名不合法' }));
        return;
      }
      let coversDir;
      try {
        coversDir = require('./wechatCover').WECHAT_COVERS_DIR;
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: err.message || '公众号封面模块加载失败' }));
        return;
      }
      fs.readFile(path.join(coversDir, name), (err, data) => {
        if (err) {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: '封面不存在' }));
          return;
        }
        res.writeHead(200, {
          'Content-Type': 'image/png',
          'Cache-Control': 'public, max-age=86400',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(data);
      });
      return;
    }

    if (reqUrl.split('?')[0] === '/api/wechat-cover/generate' && req.method === 'POST') {
      readJsonBody(req)
        .then((body) => {
          const title = String(body.title || '').trim().slice(0, 80);
          if (!title) throw new Error('标题为空');
          const allowed = ['auto', 'news', 'tech', 'life', 'ent'];
          const template = allowed.includes(body.template) ? body.template : 'auto';
          return require('./wechatCover').generateWechatCover({
            title,
            digest: String(body.digest || '').trim().slice(0, 200),
            profileName: String(body.profileName || '').trim().slice(0, 40),
            column: String(body.column || '').trim().slice(0, 20),
            template,
          });
        })
        .then((result) => {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify(result));
        })
        .catch((err) => {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify({ error: err.message || '公众号封面生成失败' }));
        });
      return;
    }

    // ── 评论助手：最近一次读取的链接 ──
    if (reqUrl.split('?')[0] === '/api/comment/last' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      res.end(JSON.stringify({ url: lastCommentUrl }));
      return;
    }

    // ── 评论助手：读取头条文章正文 ──
    if (reqUrl.split('?')[0] === '/api/comment/extract' && req.method === 'POST') {
      readJsonBody(req)
        .then((body) => {
          const targetUrl = String(body.url || '').trim();
          if (!targetUrl) throw new Error('请填写文章链接');
          return require('./commentExtractor').extractToutiaoArticle(targetUrl)
            .then((result) => {
              lastCommentUrl = targetUrl;
              return result;
            });
        })
        .then((result) => {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify(result));
        })
        .catch((err) => {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify({ error: err.message || '读取文章失败' }));
        });
      return;
    }

    // ── 评论助手：填入前检查（本地，不联网）──
    if (reqUrl.split('?')[0] === '/api/comment/check' && req.method === 'POST') {
      readJsonBody(req)
        .then((body) => require('./commentChecks').checkComment({
          url: String(body.url || '').trim(),
          text: String(body.text || ''),
        }))
        .then((result) => {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify(result));
        })
        .catch((err) => {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify({ error: err.message || '检查失败' }));
        });
      return;
    }

    // ── 评论助手：只填入评论框，不发送 ──
    if (reqUrl.split('?')[0] === '/api/comment/prepare' && req.method === 'POST') {
      readJsonBody(req)
        .then((body) => {
          const targetUrl = String(body.url || '').trim();
          const text = String(body.text || '').trim();
          const confirmed = body.confirm === true;
          const checksModule = require('./commentChecks');
          const result = checksModule.checkComment({ url: targetUrl, text });
          const blocked = result.checks.filter(item => item.level === 'block');
          if (blocked.length) {
            const err = new Error(blocked[0].detail || '这条评论不能填入');
            err.statusCode = 409;
            err.checks = result.checks;
            err.blocked = true;
            throw err;
          }
          const warnings = result.checks.filter(item => item.level === 'warn');
          if (warnings.length && !confirmed) {
            const err = new Error('还有检查项需要你确认');
            err.statusCode = 409;
            err.checks = result.checks;
            err.needConfirm = true;
            throw err;
          }
          return require('./commentPublisher').prepareComment({ url: result.postUrl, text })
            .then((filled) => {
              checksModule.recordComment({
                postId: result.postId,
                url: result.postUrl,
                text,
                title: body.title,
              });
              return { ...filled, checks: result.checks };
            });
        })
        .then((result) => {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify(result));
        })
        .catch((err) => {
          const status = Number(err.statusCode) || 400;
          res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify({
            error: err.message || '填入失败',
            checks: err.checks || [],
            blocked: Boolean(err.blocked),
            needConfirm: Boolean(err.needConfirm),
          }));
        });
      return;
    }

    // ── 评论助手：填入窗口状态 / 关闭窗口 ──
    if (reqUrl.split('?')[0] === '/api/comment/status' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      res.end(JSON.stringify(require('./commentPublisher').getStatus()));
      return;
    }

    if (reqUrl.split('?')[0] === '/api/comment/close' && req.method === 'POST') {
      require('./commentPublisher').closeCommentWindow()
        .then((result) => {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify(result));
        })
        .catch((err) => {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify({ error: err.message || '关闭窗口失败' }));
        });
      return;
    }

    // ── 头条本地频道（SSR 解析）──
    if (reqUrl.startsWith('/api/local-feed')) {
      const parsed = url.parse(reqUrl, true);
      const city = String(parsed.query.city || '').trim().slice(0, 20);
      fetchLocalFeed(city)
        .then((data) => {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify(data));
        })
        .catch((err) => {
          res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify({ error: err.message || '本地频道抓取失败' }));
        });
      return;
    }

    // ── API 代理：头条热搜 ──
    if (reqUrl.startsWith('/api/toutiao')) {
      const target = reqUrl.replace('/api/toutiao', '');
      proxyRequest('www.toutiao.com', target, { 'Referer': 'https://www.toutiao.com/' }, res);
      return;
    }

    // ── API 代理：微博热搜 ──
    if (reqUrl.startsWith('/api/weibo')) {
      const target = reqUrl.replace('/api/weibo', '');
      proxyRequest('weibo.com', target, { 'Referer': 'https://weibo.com/' }, res);
      return;
    }

    // ── API 代理：百度搜索联想 ──
    if (reqUrl.startsWith('/api/baidu')) {
      const target = reqUrl.replace('/api/baidu', '');
      proxyRequest('www.baidu.com', target, { 'Referer': 'https://www.baidu.com/' }, res);
      return;
    }

    // ── API 代理：B站搜索联想 ──
    if (reqUrl.startsWith('/api/bili-suggest')) {
      const target = reqUrl.replace('/api/bili-suggest', '');
      proxyRequest('s.search.bilibili.com', target, { 'Referer': 'https://search.bilibili.com/' }, res);
      return;
    }

    // ── 文档归档 ──
    if (reqUrl.startsWith('/api/documents/')) {
      const pathname = reqUrl.split('?')[0];
      const sendDocJson = (statusCode, payload) => {
        res.writeHead(statusCode, {
          'Content-Type': 'application/json; charset=utf-8',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-store',
        });
        res.end(JSON.stringify(payload));
      };
      let documents;
      try {
        documents = require('./documentModule');
      } catch (err) {
        sendDocJson(500, { error: err.message || '文档模块加载失败' });
        return;
      }
      if (pathname === '/api/documents/save' && req.method === 'POST') {
        readJsonBody(req)
          .then(body => documents.saveDocument(body))
          .then(result => sendDocJson(200, result))
          .catch(err => sendDocJson(400, { error: err.message || '保存文档失败' }));
        return;
      }
      if (pathname === '/api/documents/list' && req.method === 'GET') {
        const parsed = new URL(reqUrl, 'http://localhost');
        documents.listDocuments(parsed.searchParams.get('kind') || '')
          .then(result => sendDocJson(200, result))
          .catch(err => sendDocJson(500, { error: err.message || '读取文档列表失败' }));
        return;
      }
      sendDocJson(404, { error: '未知文档接口' });
      return;
    }

    // ── 剧本模块 ──
    if (reqUrl.startsWith('/api/script/')) {
      const pathname = reqUrl.split('?')[0];
      const sendScriptJson = (statusCode, payload) => {
        res.writeHead(statusCode, {
          'Content-Type': 'application/json; charset=utf-8',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-store',
        });
        res.end(JSON.stringify(payload));
      };
      let script;
      try {
        script = require('./scriptModule');
      } catch (err) {
        sendScriptJson(500, { error: err.message || '剧本模块加载失败' });
        return;
      }
      if (pathname === '/api/script/draft' && req.method === 'POST') {
        readJsonBody(req)
          .then(body => script.draftScript(body))
          .then(result => sendScriptJson(200, result))
          .catch(err => sendScriptJson(400, { error: err.message || '生成剧本初稿失败' }));
        return;
      }
      if (pathname === '/api/script/polish' && req.method === 'POST') {
        readJsonBody(req)
          .then(body => script.polishScript(body))
          .then(result => sendScriptJson(200, result))
          .catch(err => sendScriptJson(400, { error: err.message || '打磨剧本失败' }));
        return;
      }
      sendScriptJson(404, { error: '未知剧本接口' });
      return;
    }

    // ── 角色模块 ──
    if (reqUrl.startsWith('/api/characters')) {
      const pathname = reqUrl.split('?')[0];
      const sendCharacterJson = (statusCode, payload) => {
        res.writeHead(statusCode, {
          'Content-Type': 'application/json; charset=utf-8',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-store',
        });
        res.end(JSON.stringify(payload));
      };
      let characters;
      try {
        characters = require('./characterModule');
      } catch (err) {
        sendCharacterJson(500, { error: err.message || '角色模块加载失败' });
        return;
      }

      if (pathname.startsWith('/api/characters/file/') && req.method === 'GET') {
        const rest = pathname.replace('/api/characters/file/', '');
        const slash = rest.indexOf('/');
        if (slash <= 0) {
          sendCharacterJson(400, { error: '文件路径不合法' });
          return;
        }
        let id;
        let name;
        try {
          id = decodeURIComponent(rest.slice(0, slash));
          name = decodeURIComponent(rest.slice(slash + 1));
        } catch {
          sendCharacterJson(400, { error: '文件路径不合法' });
          return;
        }
        const filePath = characters.resolveImagePath(id, name);
        if (!filePath) {
          sendCharacterJson(400, { error: '文件路径不合法' });
          return;
        }
        fs.readFile(filePath, (err, data) => {
          if (err) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('参考图不存在');
            return;
          }
          res.writeHead(200, {
            'Content-Type': characters.contentTypeFor(name),
            'Cache-Control': 'no-cache',
          });
          res.end(data);
        });
        return;
      }

      if (pathname === '/api/characters' && req.method === 'GET') {
        characters.listCharacters()
          .then(result => sendCharacterJson(200, { characters: result }))
          .catch(err => sendCharacterJson(500, { error: err.message || '读取角色失败' }));
        return;
      }

      if (pathname === '/api/characters/create' && req.method === 'POST') {
        readJsonBody(req)
          .then(body => characters.createCharacter(body))
          .then(result => sendCharacterJson(200, { character: result }))
          .catch(err => sendCharacterJson(400, { error: err.message || '新建角色失败' }));
        return;
      }

      if (pathname === '/api/characters/save' && req.method === 'POST') {
        readJsonBody(req)
          .then(body => characters.saveCharacter(body))
          .then(result => sendCharacterJson(200, { character: result }))
          .catch(err => sendCharacterJson(400, { error: err.message || '保存角色失败' }));
        return;
      }

      if (pathname === '/api/characters/generate' && req.method === 'POST') {
        readJsonBody(req)
          .then(body => characters.generateCharacterImages(body))
          .then(result => sendCharacterJson(200, result))
          .catch(err => sendCharacterJson(400, { error: err.message || '生成定妆照失败' }));
        return;
      }

      sendCharacterJson(404, { error: '未知角色接口' });
      return;
    }

    // ── AI 视频模块 ──
    if (reqUrl.startsWith('/api/video/')) {
      const pathname = reqUrl.split('?')[0];
      const sendVideoJson = (statusCode, payload) => {
        res.writeHead(statusCode, {
          'Content-Type': 'application/json; charset=utf-8',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-store',
        });
        res.end(JSON.stringify(payload));
      };
      let video;
      try {
        video = require('./videoModule');
      } catch (err) {
        sendVideoJson(500, { error: err.message || '视频模块加载失败' });
        return;
      }

      if (pathname.startsWith('/api/video/files/') && req.method === 'GET') {
        const rest = pathname.replace('/api/video/files/', '');
        const slash = rest.indexOf('/');
        if (slash <= 0) {
          sendVideoJson(400, { error: '文件路径不合法' });
          return;
        }
        let jobId;
        let name;
        try {
          jobId = decodeURIComponent(rest.slice(0, slash));
          name = decodeURIComponent(rest.slice(slash + 1));
        } catch {
          sendVideoJson(400, { error: '文件路径不合法' });
          return;
        }
        video.sendVideoFile(req, res, jobId, name)
          .catch(err => sendVideoJson(500, { error: err.message || '读取视频文件失败' }));
        return;
      }

      if (pathname === '/api/video/plan' && req.method === 'POST') {
        readJsonBody(req)
          .then(body => video.generatePlan(body))
          .then(result => sendVideoJson(200, result))
          .catch(err => sendVideoJson(400, { error: err.message || '生成分镜失败' }));
        return;
      }

      if (pathname === '/api/video/plan-from-script' && req.method === 'POST') {
        readJsonBody(req)
          .then(body => video.generatePlanFromScript(body))
          .then(result => sendVideoJson(200, result))
          .catch(err => sendVideoJson(400, { error: err.message || '从剧本拆解分镜失败' }));
        return;
      }

      if (pathname === '/api/video/jobs' && req.method === 'POST') {
        readJsonBody(req)
          .then(body => video.createJob(body))
          .then(result => sendVideoJson(200, result))
          .catch(err => sendVideoJson(400, { error: err.message || '创建视频任务失败' }));
        return;
      }

      if (pathname === '/api/video/jobs' && req.method === 'GET') {
        video.listJobs()
          .then(result => sendVideoJson(200, result))
          .catch(err => sendVideoJson(500, { error: err.message || '读取任务列表失败' }));
        return;
      }

      const cancelMatch = pathname.match(/^\/api\/video\/jobs\/([^/]+)\/cancel$/);
      if (cancelMatch && req.method === 'POST') {
        video.cancelJob(decodeURIComponent(cancelMatch[1]))
          .then(result => result ? sendVideoJson(200, result) : sendVideoJson(404, { error: '任务不存在' }))
          .catch(err => sendVideoJson(400, { error: err.message || '取消任务失败' }));
        return;
      }

      const jobMatch = pathname.match(/^\/api\/video\/jobs\/([^/]+)$/);
      if (jobMatch && req.method === 'GET') {
        video.getJob(decodeURIComponent(jobMatch[1]))
          .then(result => result ? sendVideoJson(200, result) : sendVideoJson(404, { error: '任务不存在' }))
          .catch(err => sendVideoJson(500, { error: err.message || '读取任务失败' }));
        return;
      }

      sendVideoJson(404, { error: '未知视频接口' });
      return;
    }

    // ── API 代理：本地 magpie 网关（百炼 Token Plan）──
    if (reqUrl.startsWith('/api/llm')) {
      const target = reqUrl.replace('/api/llm', '');
      const reqChunks = [];
      req.on('data', (chunk) => reqChunks.push(chunk));
      req.on('end', () => {
        const body = Buffer.concat(reqChunks);
        const proxy = http.request({
          hostname: '127.0.0.1',
          port: 3425,
          path: '/v1' + target,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': req.headers['authorization'] || 'Bearer magpie',
            'Content-Length': body.length,
          },
        }, (pres) => {
          // 按 Buffer 拼接后统一解码，避免中文正好跨 TCP 包时出现 U+FFFD
          const outChunks = [];
          pres.on('data', (chunk) => outChunks.push(chunk));
          pres.on('end', () => {
            const out = Buffer.concat(outChunks);
            res.writeHead(pres.statusCode, {
              'Content-Type': 'application/json; charset=utf-8',
              'Content-Length': out.length,
              'Access-Control-Allow-Origin': '*',
            });
            res.end(out);
          });
        });
        proxy.on('error', (e) => {
          res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: { message: '本地网关未运行（' + e.code + '），请先启动 magpie' } }));
        });
        proxy.end(body);
      });
      return;
    }

    // ── API 代理：抖音热榜 ──
    if (reqUrl.startsWith('/api/douyin')) {
      const target = reqUrl.replace('/api/douyin', '');
      proxyRequest('www.iesdouyin.com', target, { 'Referer': 'https://www.douyin.com/' }, res);
      return;
    }

    // ── API 代理：知乎热榜 ──
    if (reqUrl.startsWith('/api/zhihu')) {
      const target = reqUrl.replace('/api/zhihu', '');
      proxyRequest('api.zhihu.com', target, { 'Referer': 'https://www.zhihu.com/hot' }, res);
      return;
    }

    // ── API 代理：B站热搜 ──
    if (reqUrl.startsWith('/api/bilibili')) {
      const target = reqUrl.replace('/api/bilibili', '');
      proxyRequest('app.bilibili.com', target, { 'Referer': 'https://www.bilibili.com/' }, res);
      return;
    }

    // ── 静态文件 ──
    let fp = path.join(DIST, reqUrl.split('?')[0]);
    if (fp.endsWith('/')) fp = path.join(fp, 'index.html');
    try {
      const data = fs.readFileSync(fp);
      res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'text/html; charset=utf-8' });
      res.end(data);
    } catch {
      const data = fs.readFileSync(path.join(DIST, 'index.html'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(data);
    }
  });

  let retried = false;
  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE' && !retried) {
      retried = true;
      console.log(`端口 ${PORT} 被占用，正在关闭旧实例...`);
      // 自动杀掉占端口的进程
      const { execSync } = require('child_process');
      try {
        const out = execSync(`netstat -ano | findstr :${PORT} | findstr LISTENING`, { encoding: 'utf8' });
        const pid = out.trim().split(/\s+/).pop();
        if (pid) {
          execSync(`taskkill /f /pid ${pid}`, { stdio: 'ignore' });
          console.log('旧实例已关闭，重新启动...');
          // 重试
          setTimeout(() => {
            server.listen(PORT, () => {
              console.log(`[2/3] 服务已启动: http://localhost:${PORT}`);
              startTray();
              if (!trayProcess) openEdge();
              printReady();
            });
          }, 1000);
          return;
        }
      } catch {}
    }
    console.error('启动失败:', e.message);
    process.exit(1);
  });

  server.listen(PORT, () => {
    console.log(`[2/3] 服务已启动: http://localhost:${PORT}`);
    startTray();
    if (!trayProcess) openEdge();
    printReady();
  });

  function openEdge() {
    const edges = [
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      path.join(process.env.LOCALAPPDATA || '', 'Microsoft\\Edge\\Application\\msedge.exe'),
    ];
    const edge = edges.find(fs.existsSync);

    if (edge) {
      console.log('[3/3] 正在打开桌面窗口...');
      spawn(edge, [`--app=http://localhost:${PORT}`, '--window-size=1400,900'], {
        detached: true,
        stdio: 'ignore',
      }).unref();
    } else {
      console.log(`\n  ⚠️  未找到 Edge 浏览器，请手动打开 http://localhost:${PORT}`);
    }
  }

  function printReady() {
    console.log('\n  ✅ AI 内容工厂已启动！');
    if (trayProcess) {
      console.log('  已挂到任务栏右下角托盘，双击图标打开');
      console.log('  右键托盘图标 → 退出，才会停止服务\n');
    } else {
      console.log('  关闭此窗口将停止服务\n');
    }
  }
}

// 保持进程运行
process.stdin.resume();