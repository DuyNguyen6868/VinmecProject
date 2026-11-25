// npm run ai  –  AI đọc hóa đơn chạy NGAY TRÊN MÁY (không gửi ảnh ra Internet, không cần khóa OpenAI).
// Dùng llama.cpp (bản CPU, ~25 MB, không cần cài đặt / quyền quản trị) + mô hình nhìn ảnh nhỏ định dạng GGUF.
//
//   npm run ai -- setup                 tải llama.cpp + mô hình khuyến nghị (lần đầu, cần Internet ~3,5 GB; máy RAM < 8 GB: bản 2B ~2 GB)
//   npm run ai -- setup qwen3-vl-2b     tải thêm mô hình khác (xem: npm run ai -- list)
//   npm run ai                          chạy máy chủ AI (giữ cửa sổ mở trong lúc dùng app). Dừng: Ctrl + C
//   npm run ai -- --model qwen3-vl-2b   chạy với mô hình khác
//   npm run ai -- --lan                 cho các máy khác trong mạng nội bộ dùng chung máy chủ AI này
//   npm run ai -- list                  mô hình có sẵn / đã tải, dung lượng, RAM cần
//
// App gọi tới máy chủ này qua LOCAL_AI_URL trong .env (mặc định http://127.0.0.1:8081/v1, xem .env.example).
// Thư mục chứa llama.cpp + mô hình: LOCAL_AI_DIR (mặc định ../AI-cuc-bo cạnh thư mục repo) – KHÔNG nằm trong git.
// Mang sang máy khác không có Internet: chép nguyên thư mục đó (llama/ + models/) rồi đặt LOCAL_AI_DIR.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { ROOT, loadEnv } from './_env.mjs';

loadEnv();
export const DIR = path.resolve(process.env.LOCAL_AI_DIR || path.join(ROOT, '..', 'AI-cuc-bo'));
const EXE = process.platform === 'win32' ? '.exe' : '';
const HF = 'https://huggingface.co';

// Mô hình nhìn ảnh đủ nhỏ để chạy bằng CPU văn phòng (lượng tử Q4_K_M). gb = dung lượng tải về, ram = RAM trống tối thiểu.
// note = kết quả đo 23/11/2026 trên 15 hóa đơn mẫu (docs/AI-cuc-bo.md, mục "Mô hình nhỏ chạy ngay trên máy").
export const MODELS = {
  'qwen3-vl-2b': { label: 'Qwen3-VL 2B', repo: 'Qwen/Qwen3-VL-2B-Instruct-GGUF', file: 'Qwen3VL-2B-Instruct-Q4_K_M.gguf', mmproj: 'mmproj-Qwen3VL-2B-Instruct-Q8_0.gguf', gb: 1.6, ram: 4, note: 'đúng 67% số ô, ~1,5 phút/HĐ – cho máy ít RAM' },
  'qwen3-vl-4b': { label: 'Qwen3-VL 4B', repo: 'Qwen/Qwen3-VL-4B-Instruct-GGUF', file: 'Qwen3VL-4B-Instruct-Q4_K_M.gguf', mmproj: 'mmproj-Qwen3VL-4B-Instruct-Q8_0.gguf', gb: 3.0, ram: 6, note: 'đúng 89% số ô, ~3 phút/HĐ' },
  'qwen3.5-2b': { label: 'Qwen3.5 2B', repo: 'unsloth/Qwen3.5-2B-GGUF', file: 'Qwen3.5-2B-Q4_K_M.gguf', mmproj: 'mmproj-F16.gguf', save: 'mmproj-Qwen3.5-2B-F16.gguf', gb: 2.0, ram: 4, think: true, note: 'đúng 61% – không khuyến nghị' },
  'gemma-3-4b': { label: 'Gemma 3 4B', repo: 'ggml-org/gemma-3-4b-it-GGUF', file: 'gemma-3-4b-it-Q4_K_M.gguf', mmproj: 'mmproj-model-f16.gguf', save: 'mmproj-gemma-3-4b-it-f16.gguf', gb: 3.3, ram: 6, note: 'đúng 32%, hay hỏng JSON – không khuyến nghị' },
};
// Mặc định: Qwen3-VL 4B (chính xác nhất khi chạy trên máy); máy tổng RAM < 8 GB dùng bản 2B cho khỏi treo máy.
export const DEFAULT_MODEL = os.totalmem() >= 7.5e9 ? 'qwen3-vl-4b' : 'qwen3-vl-2b';

const llamaDir = () => path.join(DIR, 'llama');
const exe = name => path.join(llamaDir(), name + EXE);
// Mô hình có thể nằm ở DIR/models hoặc thư mục khác ghi trong LOCAL_AI_MODELS (nhiều thư mục cách nhau dấu ;)
const modelDirs = () => [path.join(DIR, 'models'), ...String(process.env.LOCAL_AI_MODELS || '').split(';').map(s => s.trim()).filter(Boolean)];
export function modelFiles(id) {
  const m = MODELS[id]; if (!m) return null;
  for (const d of modelDirs()) {
    const a = path.join(d, m.file), b = path.join(d, m.save || m.mmproj);
    if (fs.existsSync(a) && fs.existsSync(b)) return { model: a, mmproj: b };
  }
  return null;
}
const gb = n => (n / 1e9).toFixed(1).replace('.', ',') + ' GB';
const threads = () => Math.max(1, Math.min(8, Math.round((os.cpus().length || 4) / 2))); // số nhân thật: nhanh hơn dùng cả luồng ảo

async function download(url, dest) {
  if (fs.existsSync(dest)) { console.log('  đã có ' + path.basename(dest)); return; }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok || !res.body) throw new Error(`Tải ${url} lỗi ${res.status}`);
  const total = +res.headers.get('content-length') || 0, tmp = dest + '.part', out = fs.createWriteStream(tmp);
  let got = 0, last = 0;
  for await (const chunk of res.body) {
    got += chunk.length;
    if (!out.write(chunk)) await new Promise(r => out.once('drain', r));
    if (Date.now() - last > 1500) { last = Date.now(); process.stdout.write(`\r  ${path.basename(dest)}: ${gb(got)}${total ? ' / ' + gb(total) : ''}   `); }
  }
  await new Promise((ok, bad) => out.end(e => e ? bad(e) : ok()));
  fs.renameSync(tmp, dest);
  process.stdout.write(`\r  ✓ ${path.basename(dest)} (${gb(got)})              \n`);
}

async function setupLlama() {
  if (fs.existsSync(exe('llama-server'))) { console.log('✓ llama.cpp đã có ở ' + llamaDir()); return; }
  if (process.platform !== 'win32') {
    console.log('Máy không phải Windows: cài llama.cpp bằng  brew install llama.cpp  (macOS) hoặc tải bản build tại https://github.com/ggml-org/llama.cpp/releases,');
    console.log(`rồi chép llama-server + llama-mtmd-cli vào ${llamaDir()}`);
    process.exit(1);
  }
  console.log('Tải llama.cpp (bản CPU cho Windows x64)…');
  const rel = await (await fetch('https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=5', { headers: { 'User-Agent': 'vpharma-hub-setup' } })).json();
  const asset = (Array.isArray(rel) ? rel : []).flatMap(r => r.assets || []).find(a => /bin-win-cpu-x64\.zip$/.test(a.name));
  if (!asset) throw new Error('Không tìm thấy bản llama.cpp cho Windows trên GitHub – tải tay tại https://github.com/ggml-org/llama.cpp/releases (file …bin-win-cpu-x64.zip)');
  const zip = path.join(DIR, asset.name);
  await download(asset.browser_download_url, zip);
  fs.mkdirSync(llamaDir(), { recursive: true });
  execFileSync('tar', ['-xf', zip, '-C', llamaDir()]); // tar của Windows 10+ giải nén được .zip
  fs.rmSync(zip);
  console.log('✓ llama.cpp ' + asset.name.replace(/^llama-|-bin.*$/g, '') + ' → ' + llamaDir());
}
async function setupModel(id) {
  const m = MODELS[id];
  if (!m) throw new Error(`Không có mô hình "${id}". Chọn một trong: ${Object.keys(MODELS).join(', ')}`);
  if (modelFiles(id)) { console.log(`✓ ${m.label} đã có`); return; }
  console.log(`Tải ${m.label} (~${String(m.gb).replace('.', ',')} GB)…`);
  const d = path.join(DIR, 'models');
  fs.mkdirSync(d, { recursive: true });
  try { // ổ đầy thì báo trước, khỏi tải dở
    const st = fs.statfsSync(d), free = st.bavail * st.bsize;
    if (free < m.gb * 1e9 * 1.1) throw new Error(`Ổ chứa ${d} chỉ còn trống ${gb(free)}, cần ~${String(m.gb).replace('.', ',')} GB. Dọn ổ, hoặc đặt LOCAL_AI_DIR sang ổ khác trong .env.`);
  } catch (e) { if (!/statfs/i.test(e.message) && e.code !== 'ENOSYS') throw e; }
  await download(`${HF}/${m.repo}/resolve/main/${m.file}`, path.join(d, m.file));
  await download(`${HF}/${m.repo}/resolve/main/${m.mmproj}`, path.join(d, m.save || m.mmproj));
}

function list() {
  console.log(`Thư mục AI cục bộ: ${DIR}\nllama.cpp: ${fs.existsSync(exe('llama-server')) ? '✓ có' : '✗ chưa có (npm run ai -- setup)'}`);
  console.log(`Máy này: ${os.cpus()[0]?.model?.trim()} · ${os.cpus().length} luồng · RAM ${gb(os.totalmem())} (trống ${gb(os.freemem())})\n`);
  for (const [id, m] of Object.entries(MODELS)) console.log(`  ${modelFiles(id) ? '✓' : '·'} ${id.padEnd(13)} ${m.label.padEnd(13)} tải ~${String(m.gb).replace('.', ',')} GB · cần RAM trống ≥ ${m.ram} GB · ${m.note}${id === DEFAULT_MODEL ? '  (khuyến nghị cho máy này)' : ''}`);
}

/** Tham số chung cho llama-server / llama-mtmd-cli. image-max-tokens: ảnh hóa đơn ~1000 token là đủ đọc, nhiều hơn chỉ chậm hơn. */
export const commonArgs = f => ['-m', f.model, '--mmproj', f.mmproj, '-t', String(threads()), '-c', '8192', '--temp', '0', '--image-max-tokens', process.env.LOCAL_AI_IMAGE_TOKENS || '1024'];

function serve(id, lan) {
  const f = modelFiles(id);
  if (!fs.existsSync(exe('llama-server'))) { console.log('Chưa có llama.cpp. Chạy:  npm run ai -- setup'); process.exit(1); }
  if (!f) { console.log(`Chưa tải mô hình ${id}. Chạy:  npm run ai -- setup ${id}`); process.exit(1); }
  const url = new URL((process.env.LOCAL_AI_URL || 'http://127.0.0.1:8081/v1').replace(/\/+$/, ''));
  const port = url.port || '8081', host = lan ? '0.0.0.0' : '127.0.0.1';
  const args = [...commonArgs(f), '--host', host, '--port', port, '-np', '1', '-a', id, '--no-webui'];
  if (MODELS[id].think) args.push('--reasoning', 'off');
  console.log('='.repeat(64));
  console.log(` Máy chủ AI cục bộ – ${MODELS[id].label} (llama.cpp, CPU ${threads()} luồng)`);
  console.log(`   Địa chỉ cho app (.env): LOCAL_AI_URL=http://127.0.0.1:${port}/v1`);
  if (lan) {
    const ips = Object.values(os.networkInterfaces()).flat().filter(x => x && x.family === 'IPv4' && !x.internal).map(x => x.address);
    console.log(`   Máy khác trong mạng: LOCAL_AI_URL=http://${ips[0] || '<IP máy này>'}:${port}/v1  (mở cổng ${port} trên tường lửa Windows nếu bị chặn)`);
  }
  console.log('   Mỗi hóa đơn mất khoảng 1–4 phút trên CPU văn phòng. Giữ cửa sổ này mở. Dừng: Ctrl + C');
  console.log('='.repeat(64));
  const p = spawn(exe('llama-server'), args, { stdio: ['ignore', 'inherit', 'inherit'] });
  p.on('exit', code => process.exit(code ?? 0));
  process.on('SIGINT', () => p.kill());
}

// ---------- dùng cho npm run eval -- --cli <mô hình,…>: chạy llama-mtmd-cli cho từng ảnh (không cần máy chủ) ----------
export function cliProvider(ids) {
  const want = ids.filter(id => modelFiles(id));
  return {
    id: 'cli', label: 'llama.cpp trên máy (chạy từng ảnh)', vendor: 'llama.cpp',
    ready: () => want.length > 0 && fs.existsSync(exe('llama-mtmd-cli')),
    models: kind => kind === 'ocr' ? want : [],
    async ocr({ image, model }) {
      const { OCR_PROMPT, OCR_USER } = await import(pathToFileURL(path.join(ROOT, 'api', '_prompt.js')).href);
      const m = /^data:image\/(\w+);base64,(.*)$/s.exec(image);
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-ocr-'));
      const img = path.join(tmp, 'hd.' + (m[1] === 'jpeg' ? 'jpg' : m[1])), pf = path.join(tmp, 'prompt.txt');
      fs.writeFileSync(img, Buffer.from(m[2], 'base64'));
      fs.writeFileSync(pf, OCR_PROMPT + '\n\n' + OCR_USER);
      try {
        const out = await new Promise((ok, bad) => {
          const p = spawn(exe('llama-mtmd-cli'), [...commonArgs(modelFiles(model)), '-n', '3000', '--image', img, '-f', pf], { stdio: ['ignore', 'pipe', 'pipe'] });
          let so = '';
          const t = setTimeout(() => { p.kill(); bad(Object.assign(new Error('llama.cpp quá 15 phút cho 1 ảnh'), { status: 504 })); }, 900000);
          p.stdout.on('data', d => { so += d; });
          p.stderr.on('data', () => { });
          p.on('exit', code => { clearTimeout(t); code === 0 ? ok(so) : bad(new Error('llama-mtmd-cli thoát với mã ' + code)); });
        });
        return { text: out.replace(/<think>[\s\S]*?<\/think>/g, ''), usage: {} };
      } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    },
  };
}

// ---------- dòng lệnh ----------
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2), cmd = argv[0] && !argv[0].startsWith('--') ? argv[0] : 'serve';
  const opt = k => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : ''; };
  const pick = () => opt('model') || String(process.env.LOCAL_OCR_MODEL || '').split(',').map(s => s.trim()).find(id => modelFiles(id)) || Object.keys(MODELS).find(id => modelFiles(id)) || DEFAULT_MODEL;
  try {
    if (cmd === 'setup') { await setupLlama(); await setupModel(argv[1] || DEFAULT_MODEL); console.log('\nXong. Chạy máy chủ AI:  npm run ai'); }
    else if (cmd === 'list') list();
    else if (cmd === 'serve') {
      // --setup (chay-ai.bat): thiếu llama.cpp / mô hình thì tự tải rồi chạy luôn
      if (argv.includes('--setup')) {
        if (!fs.existsSync(exe('llama-server'))) await setupLlama();
        if (!modelFiles(pick())) await setupModel(opt('model') || DEFAULT_MODEL);
      }
      serve(pick(), argv.includes('--lan'));
    }
    else { console.log('Lệnh: npm run ai [-- setup [mô hình] | list | --model <id> | --lan]'); process.exit(1); }
  } catch (e) { console.error('\n✗ ' + e.message); process.exit(1); }
}
