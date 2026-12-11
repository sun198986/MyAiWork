// AI 内容工厂 - 简易静态服务器
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 3456;
const DIST = path.join(__dirname, 'dist');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript',
  '.css':  'text/css',
  '.png':  'image/png',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
  '.json': 'application/json',
};

const server = http.createServer((req, res) => {
  let filePath = path.join(DIST, req.url.split('?')[0]);
  if (filePath.endsWith('/')) filePath = path.join(filePath, 'index.html');

  // SPA fallback: return index.html for unknown routes
  const ext = path.extname(filePath);
  if (!ext) {
    filePath = path.join(DIST, 'index.html');
  }

  try {
    const data = fs.readFileSync(filePath);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'text/html; charset=utf-8' });
    res.end(data);
  } catch {
    // SPA fallback for React Router
    const indexHtml = fs.readFileSync(path.join(DIST, 'index.html'));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(indexHtml);
  }
});

server.listen(PORT, () => {
  console.log(`AI Content Factory running at http://localhost:${PORT}`);
});