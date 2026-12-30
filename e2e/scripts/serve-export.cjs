#!/usr/bin/env node
/**
 * Serves the Expo web export the way the static host does: every path the export does not
 * have on disk answers with index.html, so the router owns the URL.
 *
 *   node e2e/scripts/serve-export.cjs [port] [dir]
 */
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const port = Number(process.argv[2] || process.env.E2E_WEB_PORT || 12001);
const root = path.resolve(process.argv[3] || path.join(__dirname, '../../admin-crm/dist'));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

if (!fs.existsSync(path.join(root, 'index.html'))) {
  console.error(`No export at ${root}; run "npm --prefix admin-crm run build" first.`);
  process.exit(1);
}

http
  .createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const candidate = path.join(root, path.normalize(decodeURIComponent(url.pathname)));
    const file = candidate.startsWith(root) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()
      ? candidate
      : path.join(root, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  })
  .listen(port, '127.0.0.1', () => console.log(`export on http://127.0.0.1:${port}`));
