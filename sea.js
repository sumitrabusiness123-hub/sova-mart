'use strict';
// Support for the single-file Windows .exe (Node.js Single Executable Application).
// When packaged, the front-end files are embedded in the .exe as assets.
let sea = null;
try { sea = require('node:sea'); } catch { /* not available */ }
const isSea = !!(sea && sea.isSea());

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

function serveEmbedded(req, res, next) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  let name = decodeURIComponent(req.path);
  if (name === '/') name = '/index.html';
  const key = name.startsWith('/assets/') ? name.slice(1) : `public${name}`;
  let buf;
  try { buf = Buffer.from(sea.getAsset(key)); } catch { return next(); }
  const ext = name.slice(name.lastIndexOf('.'));
  res.set('Content-Type', TYPES[ext] || 'application/octet-stream');
  res.set('Cache-Control', 'no-cache');
  res.send(buf);
}

module.exports = { isSea, serveEmbedded };
