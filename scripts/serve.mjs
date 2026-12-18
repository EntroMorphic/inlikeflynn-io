#!/usr/bin/env node
/* ============================================================================
   scripts/serve.mjs — local preview of site/, the way GitHub Pages serves it
   (gzip for text, the 404 page for missing paths). No dependencies.

       npm run serve            # http://localhost:8000
       node scripts/serve.mjs 8080
   ========================================================================== */
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
const PORT = Number(process.argv[2]) || 8000;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg',
};

createServer((req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.endsWith('/')) path += 'index.html';
  let file = normalize(join(SITE, path));
  let status = 200;
  if (!file.startsWith(SITE) || !existsSync(file) || statSync(file).isDirectory()) { file = join(SITE, '404.html'); status = 404; }
  const type = TYPES[extname(file).toLowerCase()] || 'application/octet-stream';
  let body = readFileSync(file);
  const headers = { 'content-type': type, 'cache-control': 'no-cache' };
  if (/text|javascript|json|xml|svg|manifest/.test(type) && /gzip/.test(req.headers['accept-encoding'] || '')) {
    body = gzipSync(body); headers['content-encoding'] = 'gzip';
  }
  res.writeHead(status, headers).end(body);
}).listen(PORT, () => console.log(`Serving site/ at http://localhost:${PORT}`));
