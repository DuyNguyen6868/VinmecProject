// npm run dev  –  chạy app + máy chủ AI (api/) trên máy, dùng khóa trong file .env.
// Giống bản Vercel nhưng ở http://127.0.0.1:8095 (localStorage riêng, không lẫn với serve.py cổng 8090).
// Micro dùng được vì 127.0.0.1 được trình duyệt coi là an toàn. Dừng: Ctrl + C.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { ROOT, loadEnv } from './_env.mjs';

loadEnv();
const APP = path.join(ROOT, 'app');
const args = process.argv.slice(2);
let port = +(args[args.indexOf('--port') + 1] || 0) || 8095;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

// Content-Security-Policy giống vercel.json, chỉ khác connect-src: bản chạy trên máy còn gọi máy chủ OCR / giọng nói trong mạng nội bộ
// (chế độ lan / local, core/ai.js guard()) và frame-ancestors 'self' để trang test nhúng app vào iframe 390px.
const CSP = ["default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://img.vietqr.io", "connect-src 'self' http: https:", "media-src 'self' blob:", "object-src 'none'", "base-uri 'self'",
  "frame-ancestors 'self'", "form-action 'self'"].join('; ');

const api = {};
for (const f of fs.readdirSync(path.join(ROOT, 'api'))) if (/^[^_].*\.js$/.test(f)) api[f.slice(0, -3)] = await import(pathToFileURL(path.join(ROOT, 'api', f)).href);

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  // Chỉ nhận đúng địa chỉ của máy này: trang web lạ dùng DNS rebinding (tên miền lạ trỏ về 127.0.0.1) không gọi được api/ đang dùng khóa AI trong .env
  if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(String(req.headers.host || '').toLowerCase())) { res.writeHead(421, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Sai địa chỉ máy chủ'); return; }
  try {
    if (u.pathname.startsWith('/api/')) {
      const m = api[u.pathname.slice(5).replace(/\/$/, '')], h = m && m[req.method];
      if (!h) { res.writeHead(404); res.end('{"error":"Không có API này"}'); return; }
      const chunks = []; for await (const c of req) chunks.push(c);
      const t = Date.now();
      // IP lấy từ kết nối thật (dùng để chặn dò mật khẩu) – bỏ header do trình duyệt tự gửi để không giả mạo được
      const headers = Object.assign({}, req.headers, { 'x-real-ip': req.socket.remoteAddress || 'local' });
      delete headers['x-forwarded-for']; delete headers['x-forwarded-proto'];
      const out = await h(new Request('http://' + req.headers.host + req.url, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) }));
      const buf = Buffer.from(await out.arrayBuffer());
      if (u.pathname !== '/api/health') console.log(`${new Date().toLocaleTimeString('vi-VN')}  ${req.method} ${u.pathname} → ${out.status}  ${Date.now() - t} ms${out.status >= 400 ? '  ' + buf.toString().slice(0, 200) : ''}`);
      res.writeHead(out.status, Object.fromEntries(out.headers)); res.end(buf); return;
    }
    let file = path.join(APP, decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname));
    if (!file.startsWith(APP + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('Not found'); return; }
    let data = fs.readFileSync(file);
    // Báo cho app biết có máy chủ AI cùng địa chỉ → mặc định dùng "AI của app" như bản Vercel (thẻ meta, không chèn <script> – CSP chặn script nội tuyến)
    if (file.endsWith('index.html')) data = Buffer.from(data.toString('utf8').replace('<head>', '<head><meta name="vm-app-api" content="1">'));
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Frame-Options': 'SAMEORIGIN', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': CSP, 'Referrer-Policy': 'same-origin' });
    res.end(data);
  } catch (e) { console.error(e); res.writeHead(500); res.end(String(e.message || e)); }
});

const { summary } = await import(pathToFileURL(path.join(ROOT, 'api', '_providers.js')).href);
const { db } = await import(pathToFileURL(path.join(ROOT, 'api', '_db.js')).href);
let dbInfo;
try { const d = await db(); dbInfo = d.kind === 'sqlite' ? 'SQLite ' + path.relative(ROOT, d.file) : 'Postgres (DATABASE_URL – dùng chung với bản Vercel)'; }
catch (e) { dbInfo = 'LỖI: ' + e.message; }
function listen() {
  server.once('error', e => { if (e.code === 'EADDRINUSE' && port < 8115) { console.log(`Cổng ${port} đang bận, thử ${port + 1}…`); port++; listen(); } else throw e; });
  server.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${port}/`, s = summary();
    console.log('='.repeat(64));
    console.log(' V-Pharma Hub + AI (chế độ dev, đọc khóa từ .env)');
    console.log('   Mở: ' + url);
    for (const [id, p] of Object.entries(s.providers)) console.log(`   ${p.ready ? '✓' : '·'} ${p.label.padEnd(28)} ${p.ready ? `OCR: ${p.ocr.join(', ') || '—'} · giọng nói: ${p.stt.join(', ') || '—'}` : 'chưa có khóa'}`);
    console.log(`   Mặc định: OCR → ${s.defaults.ocr || 'KHÔNG CÓ'}, giọng nói → ${s.defaults.stt || 'KHÔNG CÓ'}`);
    console.log(`   Cơ sở dữ liệu (tài khoản + danh mục thuốc): ${dbInfo}`);
    console.log('   Tạo tài khoản dược sĩ: npm run users -- help');
    console.log(' Dừng: Ctrl + C');
    console.log('='.repeat(64));
    if (!args.includes('--no-open')) exec((process.platform === 'win32' ? 'start "" ' : process.platform === 'darwin' ? 'open ' : 'xdg-open ') + url);
  });
}
listen();
