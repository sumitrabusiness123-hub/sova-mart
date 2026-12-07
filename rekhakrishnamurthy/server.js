// Static server for the mirrored site.
// Serves clean URLs (/about-us -> about-us.html) and falls back to index.html.
// Usage: node server.js [port]   (default 8080)
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, 'site');
const PORT = Number(process.argv[2] || process.env.PORT || 8080);

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.gif': 'image/gif',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.map': 'application/json',
};

function resolve(urlPath) {
  const clean = path.normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, '');
  const candidates = [clean, clean + '.html', path.join(clean, 'index.html')];
  for (const c of candidates) {
    const full = path.join(ROOT, c);
    if (!full.startsWith(ROOT)) continue;
    try { if (fs.statSync(full).isFile()) return full; } catch {}
  }
  return null;
}

http.createServer((req, res) => {
  const urlPath = req.url.split('?')[0];
  // Saved API responses: /api/content/pricing -> site/api/content/pricing.json
  if (urlPath.startsWith('/api/') && !urlPath.startsWith('/api/files/')) {
    const json = path.join(ROOT, path.normalize(urlPath).replace(/\/$/, '') + '.json');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    if (req.method === 'GET' && json.startsWith(ROOT) && fs.existsSync(json)) return fs.createReadStream(json).pipe(res);
    // Form submissions, analytics and anything not saved: accept quietly so the UI doesn't break.
    if (req.method !== 'GET') { res.writeHead(200); return res.end('{"ok":true}'); }
    res.writeHead(404); return res.end('{"error":"not found"}');
  }
  let file = resolve(urlPath === '/' ? '/index.html' : urlPath.replace(/\/$/, ''));
  let status = 200;
  if (!file) {
    // Unknown asset -> 404; unknown page -> let the React app route it.
    if (path.extname(urlPath) || urlPath.startsWith('/api/')) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('Not found');
    }
    file = path.join(ROOT, 'index.html');
  }
  res.writeHead(status, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`Serving ${ROOT} at http://localhost:${PORT}`));
