const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { getUsage } = require('./src/usageData');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': CONTENT_TYPES['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(payload));
}

function createServer() {
  return http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

    if (url.pathname === '/api/usage') {
      const payload = getUsage({
        service: url.searchParams.get('service'),
        region: url.searchParams.get('region'),
        from: url.searchParams.get('from'),
        to: url.searchParams.get('to'),
      });
      return sendJson(res, 200, payload);
    }

    let requestedPath;
    try {
      requestedPath = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    } catch {
      return sendJson(res, 400, { error: 'Invalid URL path.' });
    }

    const filePath = path.resolve(PUBLIC_DIR, `.${requestedPath}`);
    if (!filePath.startsWith(`${PUBLIC_DIR}${path.sep}`)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }

    fs.readFile(filePath, (error, content) => {
      if (error) {
        res.writeHead(404);
        return res.end('Not found');
      }
      const contentType = CONTENT_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content);
    });
  });
}

if (require.main === module) {
  createServer().listen(PORT, () => console.log(`Operations dashboard: http://localhost:${PORT}`));
}

module.exports = { createServer };