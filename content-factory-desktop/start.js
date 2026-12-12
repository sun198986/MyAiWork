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
    let body = '';
    pres.on('data', (chunk) => body += chunk);
    pres.on('end', () => {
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

    // ── API 代理：本地 magpie 网关（百炼 Token Plan）──
    if (reqUrl.startsWith('/api/llm')) {
      const target = reqUrl.replace('/api/llm', '');
      let body = '';
      req.on('data', (chunk) => body += chunk);
      req.on('end', () => {
        const proxy = http.request({
          hostname: '127.0.0.1',
          port: 3425,
          path: '/v1' + target,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': req.headers['authorization'] || 'Bearer magpie',
            'Content-Length': Buffer.byteLength(body),
          },
        }, (pres) => {
          let out = '';
          pres.on('data', (chunk) => out += chunk);
          pres.on('end', () => {
            res.writeHead(pres.statusCode, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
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
              openEdge();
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
    openEdge();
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
      console.log('\n  ✅ AI 内容工厂已启动！');
      console.log('  关闭此窗口将停止服务\n');
    } else {
      console.log(`\n  ⚠️  未找到 Edge 浏览器，请手动打开 http://localhost:${PORT}`);
    }
  }
}

// 保持进程运行
process.stdin.resume();