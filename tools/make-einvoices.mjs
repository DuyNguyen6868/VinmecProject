// npm run samples:einvoices  –  sinh HÓA ĐƠN ĐIỆN TỬ (XML TT78) GIẢ LẬP từ các thuốc ĐANG CÓ trong danh mục của hệ thống,
// tên thuốc viết lại theo kiểu nhà cung cấp (in hoa không dấu, kèm quy cách / SĐK, đổi g ↔ mg…) nhưng GIỮ ĐÚNG HÀM LƯỢNG.
// Dùng để thử: Sổ hóa đơn → Quét hóa đơn (chọn file XML / Quét hàng loạt) → chip khớp tên thuốc NCC ↔ danh mục.
//
// Nguồn danh mục (chọn 1, theo thứ tự ưu tiên):
//   (không ghi gì)           file vinmec_danh_muc_chung_*.xlsx mới nhất trong thư mục Tải về – tải ở Khác → Danh mục chung → "Tải danh mục (Excel)"
//   "<file.xlsx|.csv>" hoặc --from <file>   file chỉ định (file hợp nhất / file mẫu 10 cột / file của khoa cũng được)
//   DATABASE_URL trong .env  danh mục chung trên Neon – CHỈ ĐỌC (SELECT), không tạo / sửa bảng
//   SQLITE_FILE hoặc data/vinmec.db  danh mục chung trên máy – chỉ đọc
// Tùy chọn: --n 10 (số hóa đơn) · --lines 4-8 (số dòng / HĐ) · --seed 20261209 · --out <thư mục>
//
// Kết quả (không lên git / Vercel – nằm trong eval/samples/):
//   eval/samples/hoa-don-dien-tu/01-….xml … → chọn cả thư mục khi "Quét hàng loạt"
//   eval/samples/hoa-don-dien-tu/DAP-AN.md  → mỗi dòng: tên trên HĐ ↔ thuốc trong danh mục, hàm lượng, app có gợi ý đúng không
// Nhà cung cấp hư cấu có chữ "(MẪU)", MST 999000xxxx, dòng "MẪU THỬ – KHÔNG CÓ GIÁ TRỊ" (CLAUDE.md §7).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { ROOT, loadEnv } from './_env.mjs';
import { findChrome, xmlToPdf, pdfPathFor } from './xml-to-pdf.mjs';

const argv = process.argv.slice(2);
// PowerShell bỏ mất dấu "--" trong `npm run … -- --from x --n 5` → npm coi --from / --n là tùy chọn của npm, chỉ chuyển giá trị
// "x" "5" sang đây (đo 09/12/2026, npm 10). Nên ngoài "--from x" còn nhận giá trị đứng trơn: file .xlsx / .csv = danh mục,
// số = số hóa đơn, "4-8" = số dòng mỗi hóa đơn. --out / --seed chỉ chạy khi gọi thẳng `node tools/make-einvoices.mjs …`.
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : d; };
const TABLE = /\.(xlsx|csv)$/i;
const bare = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--')));
const N = Math.max(1, Math.min(60, +opt('n', bare.find(a => /^\d+$/.test(a)) || 10) || 10));
const [LMIN, LMAX] = String(opt('lines', bare.find(a => /^\d+-\d+$/.test(a)) || '4-8')).split('-').map(Number).map((v, i, a) => v || a[0] || 5);
const OUT = path.resolve(opt('out', path.join(ROOT, 'eval', 'samples', 'hoa-don-dien-tu')));

// ---------- số ngẫu nhiên cố định: cùng danh mục + cùng seed → ra đúng bộ cũ ----------
let seed = (+opt('seed', 20261209) >>> 0) || 1;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const pick = a => a[Math.floor(rnd() * a.length)];
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const shuffle = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const pad = (n, k) => String(n).padStart(k, '0');
const vn = n => Number(n).toLocaleString('vi-VN');
const dmy = s => s.split('-').reverse().join('/');

// ---------- giống hệt app/assets/js/core/store.js (khớp tên thuốc NCC ↔ danh mục) – sửa bên đó thì sửa cả ở đây ----------
const fold = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
const STOP = new Set(['hop', 'vi', 'vien', 'chai', 'lo', 'tuyp', 'goi', 'ong', 'h', 'v', 'x', 'cai', 'tui', 'loai', 'cty', 'cong', 'ty', 'tnhh', 'cp', 'duoc', 'pham', 'sx', 'nsx', 'the', 'and', 'with', 'tab', 'tabs', 'tablet', 'tablets', 'cap', 'caps', 'film', 'coated', 'bao', 'phim', 'nen', 'uong', 'dang', 'so', 'han', 'dung', 'hsd', 'lot', 'exp']);
const UNIT_K = { mcg: 0.001, ug: 0.001, mg: 1, g: 1000, gam: 1000, ml: 1, l: 1000, iu: 1, ui: 1, '%': 1 };
const STR_RE = /(\d+(?:[.,]\d+)?)\s*(mcg|ug|mg|gam|g|ml|l|iu|ui|%)(?![a-z])/g;
function strengths(t) {
  const out = [];
  fold(t).replace(STR_RE, (m, n, u) => { const v = parseFloat(n.replace(',', '.')) * (UNIT_K[u] || 1); out.push((u === 'ml' || u === 'l' ? 'v' : u === '%' ? 'p' : u === 'iu' || u === 'ui' ? 'i' : 'm') + Math.round(v * 1000) / 1000); return m; });
  return out;
}
const mWords = t => fold(t).replace(STR_RE, ' ').split(/[^a-z0-9]+/).filter(w => w.length >= 2 && !STOP.has(w) && !/^\d+$/.test(w));
function nameScore(a, p) {
  const wa = mWords(a), nameW = mWords(p.name);
  if (!wa.length || !nameW.length) return 0;
  const near = (x, y) => x === y ? 1 : (x.length >= 4 && y.length >= 4 && x.slice(0, 4) === y.slice(0, 4)) ? 0.7 : 0;
  const weight = w => Math.min(w.length, 8);
  let hit = 0, tot = 0;
  nameW.forEach(w => { tot += weight(w); hit += weight(w) * Math.max(0, ...wa.map(x => near(w, x))); });
  let sc = tot ? hit / tot : 0;
  if (near(wa[0], nameW[0])) sc += 0.15;
  const sa = strengths(a), sb = strengths(`${p.name} ${p.strength || ''}`);
  if (sa.length && sb.length) sc += sb.every(x => sa.includes(x)) ? 0.25 : sb.some(x => sa.includes(x)) ? 0.08 : -0.6;
  return Math.max(0, Math.min(1, sc / 1.4));
}
const sameStrength = (a, b) => { const x = strengths(a).sort().join(), y = strengths(b).sort().join(); return x === y; };

// ---------- đọc .xlsx (zip, nén hoặc không) / .csv – không cần thư viện ----------
function unzip(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('File không phải .xlsx hợp lệ.');
  const files = {};
  let p = buf.readUInt32LE(e + 16);
  for (let k = buf.readUInt16LE(e + 10); k > 0; k--) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl);
    const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28), raw = buf.subarray(start, start + size);
    files[name] = method === 8 ? zlib.inflateRawSync(raw) : raw;
    p += 46 + nl + xl + cl;
  }
  return files;
}
const unxml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
const texts = s => [...s.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(m => unxml(m[1])).join('');
function readXlsx(file) {
  const z = unzip(fs.readFileSync(file)), str = n => z[n] ? z[n].toString('utf8') : '';
  const shared = [...str('xl/sharedStrings.xml').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map(m => texts(m[1]));
  const rid = (/<sheet\b[^>]*\br:id="([^"]+)"/.exec(str('xl/workbook.xml')) || [])[1];
  const rel = rid && new RegExp(`<Relationship\\b[^>]*Id="${rid}"[^>]*Target="([^"]+)"`).exec(str('xl/_rels/workbook.xml.rels'));
  const target = rel ? (rel[1].startsWith('/') ? rel[1].slice(1) : 'xl/' + rel[1]) : 'xl/worksheets/sheet1.xml';
  const col = r => { let n = 0; for (const ch of (/^[A-Z]+/.exec(r) || [''])[0]) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  return [...str(target).matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map(m => {
    const row = []; let i = 0;
    for (const c of m[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const at = c[1], body = c[2] || '', r = /\br="([A-Z]+)\d+"/.exec(at);
      if (r) i = col(r[1]);
      const t = (/\bt="([^"]+)"/.exec(at) || [])[1], v = (/<v>([\s\S]*?)<\/v>/.exec(body) || [])[1];
      row[i++] = t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? texts(body) : v !== undefined ? unxml(v) : '';
    }
    return Array.from(row, x => x ?? '');
  });
}
function readCsv(file) {
  const t = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  const first = t.split(/\r?\n/, 1)[0], sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const catFromCode = c => ({ AA: 'otc', AC: 'supp', AE: 'device', AD: 'other', AG: 'other' })[(/^([A-Z]{2})\./i.exec(String(c || '').trim()) || [])[1]?.toUpperCase()] || '';
const catFromText = t => { const s = fold(t); return /tpcn|thuc pham/.test(s) ? 'supp' : /vat tu|vtyt/.test(s) ? 'device' : /^khac|other/.test(s) ? 'other' : /thuoc|otc/.test(s) ? 'otc' : ''; };
const num = v => { const s = String(v ?? '').trim(); if (!s) return 0; if (/^\d+(\.\d+)?$/.test(s)) return Math.round(+s); return +s.replace(/[^\d]/g, '') || 0; };

/** Bảng → [{code, sap, name, strength, unit, price, category, units[]}] – nhận cột theo tiêu đề (tìm trong 15 dòng đầu, tiêu đề song ngữ nhiều dòng được). */
function fromTable(rows) {
  const keyOf = h => fold(h).replace(/\s+/g, ' ').trim();
  let hi = -1, map = null;
  for (let r = 0; r < Math.min(15, rows.length) && !map; r++) {
    const hs = rows[r].map(keyOf), used = new Set(), m = {};
    const find = (k, test) => { const i = hs.findIndex((h, j) => h && !used.has(j) && test(h)); if (i >= 0) { m[k] = i; used.add(i); } };
    find('name', h => /ten thuoc|ten hang|^ten$/.test(h));
    find('sap', h => /ma sap|material number in sap/.test(h));
    find('code', h => /ma oh|old material|ma hang|ma thuoc/.test(h));
    find('strength', h => /ham luong/.test(h));
    find('unit', h => /don vi tinh|^dvt/.test(h));
    find('price', h => /gia/.test(h) && !/chua vat|noi tru/.test(h) && /gom vat|gia ban|ngoai tru/.test(h));
    find('cat', h => /nhom/.test(h));
    if (m.name !== undefined && (m.code !== undefined || m.unit !== undefined)) { map = m; hi = r; }
  }
  if (!map) throw new Error('Không tìm thấy dòng tiêu đề có cột "Tên thuốc" + "Mã OH" / "Đơn vị tính" trong 15 dòng đầu.');
  const get = (row, k) => map[k] === undefined ? '' : String(row[map[k]] ?? '').trim();
  return rows.slice(hi + 1).map(r => {
    const code = get(r, 'code'), name = get(r, 'name');
    if (!name) return null;
    return { code, sap: get(r, 'sap'), name, strength: get(r, 'strength'), unit: get(r, 'unit') || 'Viên', price: num(get(r, 'price')),
      category: catFromText(get(r, 'cat')) || catFromCode(code) || 'otc', units: [] };
  }).filter(Boolean);
}

async function fromDb() {
  const q = `SELECT d.id, d.code, d.sap, d.name, d.strength, d.category, d.default_unit, u.name AS uname, u.factor, u.price
             FROM drugs d LEFT JOIN drug_units u ON u.drug_id = d.id WHERE d.active = 1 ORDER BY d.code, u.factor`;
  let rows, where;
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (url) {
    const { neon } = await import('@neondatabase/serverless');
    rows = await neon(url).query(q); where = 'CSDL Postgres (Neon) – chỉ đọc';
  } else {
    const file = process.env.SQLITE_FILE || path.join(ROOT, 'data', 'vinmec.db');
    if (!fs.existsSync(file)) return null;
    const { DatabaseSync } = await import('node:sqlite');
    const s = new DatabaseSync(file, { readOnly: true });
    rows = s.prepare(q).all(); s.close(); where = `SQLite ${path.relative(ROOT, file) || file} – chỉ đọc`;
  }
  const by = new Map();
  for (const r of rows) {
    if (!by.has(r.id)) by.set(r.id, { code: r.code, sap: r.sap || '', name: r.name, strength: r.strength || '', unit: r.default_unit, price: 0, category: r.category, units: [] });
    if (r.uname) by.get(r.id).units.push({ name: r.uname, factor: +r.factor, price: +r.price });
  }
  const list = [...by.values()];
  list.forEach(d => { const base = d.units.find(u => u.factor === 1) || d.units[0]; if (base) { d.unit = base.name; d.price = base.price; } });
  return { list, where };
}

// ---------- viết lại tên kiểu nhà cung cấp, giữ nguyên hàm lượng ----------
const STR_SPAN = /(\d+(?:[.,]\d+)?)(\s*)(mcg|ug|mg|gam|g|ml|l|iu|ui|IU|UI|%)(?![a-zA-Zà-ỹÀ-Ỹđ])/gi;
const fmtNum = (v, dec) => { const s = String(Math.round(v * 1000) / 1000); return dec === ',' ? s.replace('.', ',') : s; };
/** Đổi cách viết từng hàm lượng: cách / liền, dấu thập phân, in hoa đơn vị, (tùy chọn) quy đổi g ↔ mg. Giá trị không đổi. */
function restyle(name, st) {
  return name.replace(STR_SPAN, (m, n, sp, u) => {
    if (u === 'G') return m; // "23G" của kim tiêm là cỡ kim (gauge), không phải gam – giữ nguyên
    let v = parseFloat(n.replace(',', '.')), unit = u.toLowerCase();
    if (st.convert) {
      if ((unit === 'g' || unit === 'gam') && v < 10) { v = v * 1000; unit = 'mg'; }
      else if (unit === 'mg' && v >= 1000 && v % 500 === 0) { v = v / 1000; unit = 'g'; }
    }
    if (unit === 'ui') unit = 'iu';
    const dec = /[.,]/.test(n) ? (st.dec || (n.includes(',') ? ',' : '.')) : st.dec || ',';
    const U = unit === 'iu' ? 'IU' : st.upper ? unit.toUpperCase() : unit;
    return fmtNum(v, dec) + (st.space ? ' ' : '') + U;
  });
}
const BIG = /^(hộp|hop|lọ|lo|chai|tuýp|tuyp|túi|tui|vỉ|vi)$/i;
/** Quy cách đóng gói chỉ khi biết chắc hệ số (từ ĐVT trong danh mục), không bịa. */
function packOf(d, unit) {
  const u = d.units.find(x => x.name === unit), base = (d.units.find(x => x.factor === 1) || {}).name || d.unit;
  if (!u || u.factor <= 1) return '';
  const f = u.factor, lu = unit.toLowerCase(), lb = base.toLowerCase();
  if (/^h/.test(fold(lu)) && /vien|v$/.test(fold(lb))) {
    const per = [10, 12, 14, 15, 7, 6, 4, 20].find(k => f % k === 0 && f / k <= 20);
    if (per && f / per > 1) return `${unit} ${f / per} vỉ x ${per} ${lb}`;
  }
  return `${unit} ${f} ${lb}`;
}
// Viết hoa chữ đầu mỗi từ; từ có chữ số (500mg, 23G, D3) giữ nguyên để không đổi nghĩa
const titleCase = s => s.split(/(\s+)/).map(w => /\d/.test(w) || !w.trim() ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join('');
const sdk = () => `${pick(['VD', 'VN', 'VD', 'QLĐB'])}-${int(10000, 39999)}-${pick(['19', '20', '21', '22', '23', '24', '25'])}`;
// Cách viết hoạt chất kiểu quốc tế / Pháp ↔ kiểu Việt: Omeprazol ↔ Omeprazole, Loratadin ↔ Loratadine, Cefuroxim ↔ Cefuroxime,
// Furosemid ↔ Furosemide, Gluconat ↔ Gluconate. Không đụng -ol khác (Paracetamol, Salbutamol, Propranolol giữ nguyên). Từ ≥ 5 chữ cái.
const inn = s => s.replace(/(^|[^A-Za-zÀ-ỹđĐ])([A-Za-z]{3,}?)(azol|in|id|im|at)(e?)(?![A-Za-zÀ-ỹđĐ])/gi,
  (m, pre, a, b, e) => pre + a + b + (e ? '' : (b === b.toUpperCase() ? 'E' : 'e')));
const MFR = ['Giả Lập Pharma', 'Mẫu Thử Pharma', 'Thử Nghiệm Pharma']; // nhà sản xuất hư cấu
const PREFIX = { otc: 'Thuốc', supp: 'TPBVSK', device: 'VTYT', other: '' };
const noParen = s => s.replace(/\s*\((?![^)]*\d\s*(?:mg|g|ml|mcg|iu|ui|%))[^)]*\)/gi, '');
const STYLES = {
  'in-hoa': { label: 'IN HOA không dấu, hoạt chất viết kiểu quốc tế (…OLE / …INE), hàm lượng viết liền, kèm quy cách / nhà SX', make: (d, unit) => {
    const pk = packOf(d, unit);
    const short = pk ? fold(pk).toUpperCase().replace(/(\d+) VI X (\d+) VIEN/, '$1VX$2V').replace(/^HOP /, 'H/').replace(/ VIEN$/, 'V') : fold(pick(MFR)).toUpperCase();
    return `${fold(inn(restyle(d.full, { space: false, upper: true, dec: '.' }))).toUpperCase()} ${short}`; } },
  'quy-cach': { label: 'Giữ tên, hàm lượng có dấu cách, thêm quy cách hoặc nhà SX trong ngoặc', make: (d, unit) => {
    const pk = packOf(d, unit), base = restyle(d.full, { space: true, dec: ',' });
    return pk ? `${noParen(base)} (${pk})` : /\)\s*$/.test(base) ? `${base} - ${pick(MFR)}` : `${base} (${pick(MFR)})`; } },
  'sdk': { label: 'Hoạt chất kiểu quốc tế, dấu thập phân là dấu chấm, thêm số đăng ký', make: d => `${inn(restyle(d.full, { space: false, dec: '.' }))} - SĐK: ${sdk()}` },
  'doi-don-vi': { label: 'Quy đổi g ↔ mg (1g = 1000mg; không có thì đổi cách viết hoạt chất), viết hoa chữ đầu, kèm nhà SX', make: d => {
    const conv = restyle(d.full, { convert: true, dec: ',' }), same = conv.replace(/\s+/g, '') === restyle(d.full, { dec: ',' }).replace(/\s+/g, '');
    return `${titleCase(same ? inn(conv) : conv)} - ${pick(MFR)}`; } },
  'tien-to': { label: 'Thêm tiền tố loại hàng (Thuốc / TPBVSK / VTYT), bỏ phần trong ngoặc, hoạt chất kiểu quốc tế', make: d =>
    [PREFIX[d.category], inn(restyle(noParen(d.full), { space: true }))].filter(Boolean).join(' ') },
};
const SUPPLIERS = [ // [tên, MST, địa chỉ, kiểu đặt tên chính]
  ['CÔNG TY CỔ PHẦN DƯỢC PHẨM TRƯỜNG AN (MẪU)', '9990011201', 'Số 21 đường Mẫu, phường Thử Nghiệm, TP. Mẫu', 'in-hoa'],
  ['CÔNG TY TNHH THƯƠNG MẠI DƯỢC PHÚC KHANG (MẪU)', '9990011342', 'Lô C7 khu công nghiệp Giả Lập, tỉnh Thử', 'quy-cach'],
  ['CÔNG TY CỔ PHẦN PHÂN PHỐI Y TẾ THIÊN PHÚ (MẪU)', '9990011483', '102 đại lộ Giả Định, TP. Thử', 'sdk'],
  ['CÔNG TY TNHH DƯỢC PHẨM HẢI ĐĂNG (MẪU)', '9990011524', '9 phố Mẫu Thử, phường Giả Định', 'doi-don-vi'],
  ['CÔNG TY CỔ PHẦN DƯỢC – VẬT TƯ Y TẾ NAM PHONG (MẪU)', '9990011665', 'Tầng 3 tòa nhà Mẫu, quận Thử', 'tien-to'],
];
const VAT = { otc: 5, device: 5, supp: 8, other: 8 };
const COUNTRY = ['Việt Nam', 'Việt Nam', 'Việt Nam', 'Ấn Độ', 'Hàn Quốc', 'Pháp', 'Đức', 'Ý'];

// ---------- chạy ----------
loadEnv();
let catalog, where;
/** Thư mục Tải về của Windows (có thể đã chuyển sang ổ khác, VD E:\…) + thư mục Downloads mặc định. */
function downloadDirs() {
  const dirs = [path.join(process.env.USERPROFILE || process.env.HOME || '', 'Downloads')];
  if (process.platform === 'win32') {
    const r = spawnSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders', '/v', '{374DE290-123F-4565-9164-39C4925E467B}'], { encoding: 'utf8' });
    const m = /REG_(?:EXPAND_)?SZ\s+(.+)/.exec(r.stdout || '');
    if (m) dirs.unshift(m[1].trim().replace(/%([^%]+)%/g, (_, k) => process.env[k] || ''));
  }
  return [...new Set(dirs)].filter(d => d && fs.existsSync(d));
}
/** File danh mục: --from → đường dẫn .xlsx / .csv đứng trơn → file "Tải danh mục (Excel)" mới nhất trong Tải về / thư mục repo. */
function findCatalog() {
  const given = opt('from') || bare.find(a => TABLE.test(a));
  if (given) return { file: path.resolve(given.replace(/^["']|["']$/g, '')), auto: false };
  const found = [...downloadDirs(), ROOT, path.dirname(ROOT)].flatMap(d => { try { return fs.readdirSync(d).filter(f => /^vinmec_danh_muc_chung.*\.xlsx$/i.test(f)).map(f => path.join(d, f)); } catch { return []; } })
    .map(f => ({ f, t: fs.statSync(f).mtimeMs })).sort((a, b) => b.t - a.t)[0];
  return found ? { file: found.f, auto: true } : null;
}
const src = findCatalog();
const dbUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (src && !(src.auto && dbUrl)) {
  if (!fs.existsSync(src.file)) { console.log(`Không thấy file: ${src.file}\nKiểm tra lại đường dẫn (bọc trong dấu "…" nếu có dấu cách).`); process.exit(1); }
  if (src.auto) console.log(`Dùng file danh mục mới nhất tìm thấy: ${src.file}`);
  try { catalog = fromTable(/\.csv$/i.test(src.file) ? readCsv(src.file) : readXlsx(src.file)); }
  catch (e) { console.log(`Không đọc được ${path.basename(src.file)}: ${e.message}`); process.exit(1); }
  where = `file ${path.basename(src.file)}`;
} else {
  const r = await fromDb().catch(e => { console.log('Không đọc được CSDL: ' + e.message); process.exit(1); });
  if (!r) {
    console.log(`Chưa có file danh mục. Cách làm:
  1. Mở app → Khác → Danh mục chung → bấm "Tải danh mục (Excel)" (file vinmec_danh_muc_chung_….xlsx vào thư mục Tải về)
  2. Chạy lại: npm run samples:einvoices
     (công cụ tự tìm file đó trong thư mục Tải về; file để chỗ khác thì: npm run samples:einvoices "<đường dẫn file .xlsx>")`);
    process.exit(1);
  }
  ({ list: catalog, where } = r);
}
catalog.forEach(d => { d.full = strengths(d.name).length || !d.strength ? d.name : `${d.name} ${d.strength}`; });
const withStr = catalog.filter(d => strengths(d.full).length);
console.log(`Danh mục: ${catalog.length} thuốc từ ${where}; ${withStr.length} thuốc có hàm lượng trong tên.`);
if (!withStr.length) { console.log('Không có thuốc nào ghi hàm lượng (VD 500mg, 0,9%) – không tạo được hóa đơn đúng hàm lượng.'); process.exit(1); }

/** Viết lại tên cho 1 thuốc; chỉ nhận khi (1) hàm lượng y hệt bản gốc, (2) app gợi ý đúng thuốc này đứng đầu. */
function variant(d, unit, prefer) {
  const order = [prefer, ...shuffle(Object.keys(STYLES).filter(k => k !== prefer))];
  for (const k of order) {
    const name = STYLES[k].make(d, unit).replace(/\s+/g, ' ').trim();
    if (!name || fold(name).replace(/\s+/g, '') === fold(d.full).replace(/\s+/g, '') || !sameStrength(name, d.full)) continue;
    const ranked = catalog.map(p => ({ p, s: nameScore(name, p) })).sort((a, b) => b.s - a.s);
    const top = ranked[0], self = ranked.find(x => x.p === d);
    if (self && top.p === d && self.s >= 0.35 && (!ranked[1] || ranked[1].s < self.s)) return { name, style: k, score: self.s };
  }
  return null;
}

fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (/^\d\d-.*\.xml$/.test(f)) fs.rmSync(path.join(OUT, f)); // xóa bộ cũ (chỉ file do script này sinh)
const PDFDIR = path.join(OUT, 'PDF');
if (fs.existsSync(PDFDIR)) for (const f of fs.readdirSync(PDFDIR)) if (/^\d\d-.*\.pdf$/.test(f)) fs.rmSync(path.join(PDFDIR, f));

const pool = shuffle(withStr), invoices = [];
let skipped = 0;
const today = new Date(), ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1, 2)}-${pad(d.getDate(), 2)}`;
for (let i = 0; i < N && pool.length; i++) {
  const [supplier, tax, addr, style] = SUPPLIERS[i % SUPPLIERS.length];
  const want = int(LMIN, Math.max(LMIN, LMAX)), lines = [];
  while (lines.length < want && pool.length) {
    const d = pool.shift();
    const big = d.units.filter(u => u.factor > 1).sort((a, b) => b.factor - a.factor)[0];
    const unit = big && rnd() < 0.8 ? big.name : d.unit, factor = big && unit === big.name ? big.factor : 1;
    const v = variant(d, unit, rnd() < 0.75 ? style : pick(Object.keys(STYLES)));
    if (!v) { skipped++; continue; }
    const taxRate = VAT[d.category] ?? 5;
    const retail = (big && unit === big.name ? big.price : 0) || d.price * factor;
    const price = retail ? Math.max(100, Math.round(retail * (0.7 + rnd() * 0.18) / (1 + taxRate / 100) / 10) * 10)
      : (BIG.test(unit) ? int(30, 900) * 100 : int(5, 300) * 100);
    const qty = BIG.test(unit) ? pick([2, 3, 5, 6, 10, 12, 20, 24, 30, 50]) : pick([10, 20, 30, 50, 100, 200, 300, 500]);
    const lotP = (fold(d.name).replace(/[^a-z]/g, '').slice(0, 2) || 'XX').toUpperCase();
    lines.push({ src: d, code: 'NCC' + pad(int(1, 99999), 5), name: v.name, style: v.style, score: v.score, unit, qty, price, taxRate, discount: 0,
      amount: qty * price, lot: lotP + int(2501, 2612) + pick(['A', 'B', '', '']), expiry: `${int(2027, 2029)}-${pad(int(1, 12), 2)}-${pad(int(1, 28), 2)}`,
      country: pick(COUNTRY), noPrice: !retail });
  }
  if (!lines.length) break;
  const subtotal = lines.reduce((s, l) => s + l.amount, 0), taxAmt = lines.reduce((s, l) => s + Math.round(l.amount * l.taxRate / 100), 0);
  const day = new Date(today); day.setDate(today.getDate() - int(0, 8));
  invoices.push({ no: pad(i + 1, 2), supplier, tax, addr, style, invoiceSymbol: pick(['1C26TTA', '1C26TPK', '1K26TTP', '1C26THD', '1C26TNP']),
    invoiceNo: pad(int(100, 9999) * 100 + i + 1, 8), invoiceDate: ymd(day), poNo: 'PO' + int(4500000, 4599999), lookup: pad(int(1, 999999999), 9),
    lines, subtotal, taxAmt, total: subtotal + taxAmt });
}

// ---------- XML hóa đơn điện tử (TT78 / QĐ 1450) – app đọc bằng VM.ai.parseXmlInvoice ----------
const x = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ttin = (k, v) => `<TTin><TTruong>${x(k)}</TTruong><KDLieu>string</KDLieu><DLieu>${x(v)}</DLieu></TTin>`;
const xml = inv => `<?xml version="1.0" encoding="UTF-8"?>
<!-- MẪU THỬ – KHÔNG CÓ GIÁ TRỊ. Nhà cung cấp hư cấu; tên thuốc viết lại từ danh mục để thử khớp tên. -->
<HDon><DLHDon Id="data"><TTChung><PBan>2.0.1</PBan><THDon>Hóa đơn giá trị gia tăng</THDon><KHMSHDon>${inv.invoiceSymbol[0]}</KHMSHDon><KHHDon>${inv.invoiceSymbol.slice(1)}</KHHDon>
<SHDon>${inv.invoiceNo}</SHDon><NLap>${inv.invoiceDate}</NLap><DVTTe>VND</DVTTe><TGia>1</TGia><HTTToan>Chuyển khoản</HTTToan><MSTTCGP>9990000000</MSTTCGP></TTChung>
<NDHDon><NBan><Ten>${x(inv.supplier)}</Ten><MST>${inv.tax}</MST><DChi>${x(inv.addr)}</DChi></NBan><NMua><Ten>Nhà thuốc bệnh viện (mẫu thử)</Ten></NMua>
<DSHHDVu>${inv.lines.map((l, k) => `<HHDVu><TChat>1</TChat><STT>${k + 1}</STT><MHHDVu>${l.code}</MHHDVu><THHDVu>${x(l.name)}</THHDVu><DVTinh>${x(l.unit)}</DVTinh><SLuong>${l.qty}</SLuong><DGia>${l.price}</DGia><TLCKhau>0</TLCKhau><ThTien>${l.amount}</ThTien><TSuat>${l.taxRate}%</TSuat>
<TTKhac>${ttin('Số lô', l.lot)}${ttin('Hạn dùng', dmy(l.expiry))}${ttin('Nước SX', l.country)}</TTKhac></HHDVu>`).join('\n')}
<HHDVu><TChat>4</TChat><STT>${inv.lines.length + 1}</STT><THHDVu>Ghi chú: giao hàng theo PO ${inv.poNo} – MẪU THỬ – KHÔNG CÓ GIÁ TRỊ</THHDVu></HHDVu></DSHHDVu>
<TToan><TgTCThue>${inv.subtotal}</TgTCThue><TgTThue>${inv.taxAmt}</TgTThue><TgTTTBSo>${inv.total}</TgTTTBSo><TgTTTBChu>(mẫu thử)</TgTTTBChu></TToan></NDHDon></DLHDon>
<MCCQT>00${inv.lookup}A1B2C3D4E5F6A7B8C9D0E1F2</MCCQT></HDon>
`;
const slug = s => fold(s).replace(/\(mau\)/, '').replace(/cong ty|co phan|tnhh|thuong mai|phan phoi/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
invoices.forEach(inv => { inv.file = `${inv.no}-${slug(inv.supplier)}.xml`; fs.writeFileSync(path.join(OUT, inv.file), xml(inv)); console.log(`✓ ${inv.file}  (${inv.lines.length} dòng)`); });

const pct = s => Math.round(s * 100) + '%';
const md = `# Hóa đơn điện tử giả lập (MẪU THỬ – KHÔNG CÓ GIÁ TRỊ)

Sinh bằng \`npm run samples:einvoices\` lúc ${new Date().toLocaleString('vi-VN')} từ danh mục: **${where}** (${catalog.length} thuốc).
Nhà cung cấp, MST, số lô, giá nhập đều hư cấu. **Tên thuốc** là tên trong danh mục viết lại theo kiểu nhà cung cấp, **hàm lượng giữ đúng**
(đã kiểm tra bằng cùng thuật toán tách hàm lượng của app). Cột "App gợi ý" = điểm khớp tên của app; mọi dòng đều đã được kiểm tra là app gợi ý đúng thuốc này đứng đầu.

**Dùng trong app:** Sổ hóa đơn → Quét hóa đơn → chọn 1 file XML, hoặc thẻ **Quét hàng loạt** → chọn cả thư mục này.
Trong form ghi hóa đơn, mỗi dòng hàng phải hiện chip ✓ / ≈ đúng thuốc ở cột "Thuốc trong danh mục".
Mã hàng trên HĐ (\`NCC…\`) là mã riêng của nhà cung cấp, cố ý không trùng mã OH để app phải khớp theo tên.

## Kiểu đặt tên của từng nhà cung cấp

${SUPPLIERS.map(s => `- **${s[0]}** (MST ${s[1]}) – ${STYLES[s[3]].label}`).join('\n')}
- Mỗi NCC dùng kiểu chính ~75% số dòng, còn lại lẫn kiểu khác.

| # | File | Nhà cung cấp | Số HĐ | Ngày HĐ | Số dòng | SL tổng | Tiền hàng | Thuế | Tổng thanh toán |
|---|---|---|---|---|---|---|---|---|---|
${invoices.map(v => `| ${v.no} | \`${v.file}\` | ${v.supplier} | \`${v.invoiceNo}\` | ${dmy(v.invoiceDate)} | ${v.lines.length} | ${vn(v.lines.reduce((s, l) => s + l.qty, 0))} | ${vn(v.subtotal)} | ${vn(v.taxAmt)} | **${vn(v.total)}** |`).join('\n')}

## Chi tiết dòng hàng

${invoices.map(v => `### ${v.no} · ${v.file}\n\n| # | Tên trên hóa đơn | Thuốc trong danh mục (mã OH – tên) | Kiểu | App gợi ý | ĐVT | SL | Đơn giá | Thuế | Thành tiền | Lô / HSD |\n|---|---|---|---|---|---|---|---|---|---|---|\n${v.lines.map((l, i) => `| ${i + 1} | ${l.name} | \`${l.src.code || '—'}\` ${l.src.full} | ${l.style} | ${pct(l.score)} | ${l.unit} | ${vn(l.qty)} | ${vn(l.price)}${l.noPrice ? '*' : ''} | ${l.taxRate}% | ${vn(l.amount)} | ${l.lot} · ${dmy(l.expiry)} |`).join('\n')}`).join('\n\n')}

${invoices.some(v => v.lines.some(l => l.noPrice)) ? '\\* Thuốc chưa có giá bán trong danh mục → giá nhập đặt ngẫu nhiên.\n' : ''}`;
fs.writeFileSync(path.join(OUT, 'DAP-AN.md'), md);
// Bản xem PDF của từng XML (thư mục con PDF\ – để Quét hàng loạt chọn cả thư mục không lẫn PDF với XML)
const chrome = findChrome();
let pdfs = 0;
if (chrome) for (const v of invoices) { try { xmlToPdf(path.join(OUT, v.file), pdfPathFor(path.join(OUT, v.file)), chrome); pdfs++; } catch (e) { console.log(`✗ PDF ${v.file}: ${e.message}`); } }
console.log(chrome ? `✓ ${pdfs} bản xem PDF → ${path.join(path.relative(ROOT, OUT) || OUT, 'PDF')}` : 'Không thấy Chrome / Edge – bỏ qua bản xem PDF (đặt CHROME_PATH nếu cài ở chỗ khác).');
const nLines = invoices.reduce((s, v) => s + v.lines.length, 0);
console.log(`\n${invoices.length} hóa đơn · ${nLines} dòng hàng → ${path.relative(ROOT, OUT) || OUT}  (đáp án: DAP-AN.md)` +
  (skipped ? `\nBỏ ${skipped} thuốc: viết lại tên thì app không chắc gợi ý đúng thuốc đó (trùng tên với thuốc khác, tên quá ngắn…).` : ''));
