// npm run xml2pdf "<file .xml | thư mục>"  –  xem hóa đơn điện tử XML (TT78 / QĐ 1450) dưới dạng PDF trình bày như hóa đơn GTGT.
// PDF ghi vào thư mục con PDF\ cạnh file XML (để "Quét hàng loạt" chọn cả thư mục không lẫn PDF với XML).
// Chuyển 1 file thì tự mở PDF. Dùng Chrome / Edge có sẵn trên máy (headless --print-to-pdf), không cần thư viện, không gửi gì ra ngoài.
// Đây là bản XEM tự dựng từ XML, KHÔNG phải bản thể hiện chính thức của nhà cung cấp phần mềm HĐĐT – chân trang PDF ghi rõ điều này.
// Không ghi gì: chuyển mọi XML trong eval/samples/hoa-don-dien-tu (kết quả của npm run samples:einvoices).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';

export function findChrome() {
  const c = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google/Chrome/Application/chrome.exe'),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  return c.find(p => p && fs.existsSync(p)) || null;
}

// ---------- đọc XML (thẻ có thể có tiền tố namespace, CDATA) ----------
const unxml = s => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
const re = name => new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, 'g');
const blocks = (s, name) => [...String(s || '').matchAll(re(name))].map(m => m[1]);
const block = (s, name) => blocks(s, name)[0] || '';
const val = (s, name) => unxml(block(s, name)).replace(/<[^>]+>/g, '').trim();
const xn = v => { const t = String(v ?? '').trim().replace(/,/g, ''); return t === '' || isNaN(+t) ? null : +t; }; // số trong XML: dấu chấm là thập phân
const fold = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/\s+/g, '');

export function parseInvoiceXml(text) {
  const root = block(text, 'DLHDon');
  if (!root) throw new Error('Không phải XML hóa đơn điện tử theo TT78 (thiếu thẻ DLHDon).');
  const ttc = block(root, 'TTChung'), nb = block(root, 'NBan'), nm = block(root, 'NMua'), tt = block(root, 'TToan');
  const lines = blocks(block(root, 'DSHHDVu'), 'HHDVu').map(h => {
    const extra = {};
    blocks(h, 'TTin').forEach(t => { extra[fold(val(t, 'TTruong'))] = val(t, 'DLieu'); });
    const ex = (...keys) => { for (const k of keys) { const e = Object.entries(extra).find(([kk, v]) => kk.includes(k) && v); if (e) return e[1]; } return ''; };
    return { kind: val(h, 'TChat') || '1', stt: val(h, 'STT'), code: val(h, 'MHHDVu'), name: val(h, 'THHDVu'), unit: val(h, 'DVTinh'), qty: xn(val(h, 'SLuong')),
      price: xn(val(h, 'DGia')), disc: xn(val(h, 'TLCKhau')), amount: xn(val(h, 'ThTien')), rate: val(h, 'TSuat'),
      lot: ex('solo', 'lot'), exp: ex('handung', 'hsd', 'hansudung', 'exp'), country: ex('nuocsx', 'xuatxu', 'country') };
  });
  const party = s => ({ name: val(s, 'Ten'), tax: val(s, 'MST'), addr: val(s, 'DChi'), phone: val(s, 'SDThoai'), bank: val(s, 'STKNHang'), bankName: val(s, 'TNHang'), buyer: val(s, 'HVTNMHang') });
  return {
    title: val(ttc, 'THDon') || 'Hóa đơn giá trị gia tăng', pattern: val(ttc, 'KHMSHDon'), symbol: val(ttc, 'KHHDon'), no: val(ttc, 'SHDon'), date: val(ttc, 'NLap'),
    currency: val(ttc, 'DVTTe') || 'VND', pay: val(ttc, 'HTTToan'), lookup: val(ttc, 'MTCuu'),
    seller: party(nb), buyer: party(nm), lines,
    subtotal: xn(val(tt, 'TgTCThue')), tax: xn(val(tt, 'TgTThue')), total: xn(val(tt, 'TgTTTBSo')), words: val(tt, 'TgTTTBChu'), cqt: val(text, 'MCCQT'),
    signed: /<(?:[\w-]+:)?(DSCKS|Signature)\b/.test(text), sample: /MẪU THỬ|\(MẪU\)/i.test(text),
  };
}

// ---------- đọc số thành chữ (tiếng Việt) ----------
const U = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
function read3(n, full) {
  const h = Math.floor(n / 100), t = Math.floor(n / 10) % 10, u = n % 10, p = [];
  if (full || h) p.push(U[h] + ' trăm');
  if (t > 1) { p.push(U[t] + ' mươi'); if (u === 1) p.push('mốt'); else if (u === 4) p.push('tư'); else if (u === 5) p.push('lăm'); else if (u) p.push(U[u]); }
  else if (t === 1) { p.push('mười'); if (u === 5) p.push('lăm'); else if (u) p.push(U[u]); }
  else if (u) { if (full || h) p.push('linh'); p.push(U[u]); }
  return p.join(' ');
}
export function moneyWords(v, cur = 'VND') {
  let n = Math.round(Math.abs(v || 0));
  const unit = cur === 'VND' ? 'đồng' : cur;
  if (!n) return `Không ${unit}.`;
  const scale = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'], g = [];
  while (n > 0) { g.push(n % 1000); n = Math.floor(n / 1000); }
  const out = [];
  for (let i = g.length - 1; i >= 0; i--) if (g[i]) out.push(read3(g[i], i < g.length - 1) + (scale[i] ? ' ' + scale[i] : ''));
  const s = out.join(' ');
  return (v < 0 ? 'Âm ' : '') + s.charAt(0).toUpperCase() + s.slice(1) + ' ' + unit + '.';
}

// ---------- HTML bản xem ----------
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nf = v => v === null || v === undefined ? '' : Number(v).toLocaleString('vi-VN', { maximumFractionDigits: 3 });
const rateNum = r => { const m = /(\d+(?:[.,]\d+)?)\s*%/.exec(r || ''); return m ? +m[1].replace(',', '.') : null; };
const dateVN = d => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || ''); return m ? `Ngày ${m[3]} tháng ${m[2]} năm ${m[1]}` : esc(d); };
const KIND = { 2: 'Khuyến mại', 3: 'Chiết khấu thương mại' };

export function invoiceHtml(inv, source = '') {
  const goods = inv.lines.filter(l => l.kind !== '4'), notes = inv.lines.filter(l => l.kind === '4' && l.name);
  const byRate = {};
  goods.forEach(l => { const k = l.rate || 'KCT'; const sign = l.kind === '3' ? -1 : 1; byRate[k] = (byRate[k] || 0) + sign * (l.amount || 0); });
  const rates = Object.entries(byRate).map(([r, a]) => ({ r, a, t: rateNum(r) === null ? null : Math.round(a * rateNum(r) / 100) }));
  const sub = inv.subtotal ?? rates.reduce((s, x) => s + x.a, 0), tax = inv.tax ?? rates.reduce((s, x) => s + (x.t || 0), 0), total = inv.total ?? sub + tax;
  const words = inv.words && !/mẫu thử|^\(.*\)$/i.test(inv.words) ? inv.words : moneyWords(total, inv.currency);
  const p = (label, v, cls = '') => v ? `<div class="kv ${cls}"><span>${label}:</span> <b>${esc(v)}</b></div>` : '';
  const rows = goods.map((l, i) => `<tr>
    <td class="c">${esc(l.stt || i + 1)}</td>
    <td>${esc(l.name)}${KIND[l.kind] ? ` <i>(${KIND[l.kind]})</i>` : ''}${l.lot || l.exp || l.country ? `<div class="sub">${[l.lot && 'Số lô: ' + esc(l.lot), l.exp && 'HSD: ' + esc(l.exp), l.country && 'Nước SX: ' + esc(l.country)].filter(Boolean).join(' · ')}</div>` : ''}</td>
    <td class="c">${esc(l.unit)}</td><td class="r">${nf(l.qty)}</td><td class="r">${nf(l.price)}</td>
    <td class="c">${l.disc ? nf(l.disc) + '%' : ''}</td><td class="c">${esc(l.rate)}</td><td class="r">${l.kind === '3' ? '-' : ''}${nf(l.amount)}</td></tr>`).join('');
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>HĐ ${esc(inv.pattern + inv.symbol)} số ${esc(inv.no)}</title><style>
  @page{size:A4;margin:12mm 11mm 14mm}
  *{box-sizing:border-box} body{margin:0;font:12.5px/1.45 Arial,'Segoe UI',sans-serif;color:#111}
  .page{position:relative;border:2px solid #1f4e8c;padding:14px 16px 10px}
  .wm{position:fixed;top:42%;left:0;right:0;text-align:center;font:800 54px Arial;color:rgba(200,30,30,.10);transform:rotate(-24deg);pointer-events:none;letter-spacing:2px}
  .hd{display:grid;grid-template-columns:1fr auto;gap:12px;align-items:start;border-bottom:1px solid #1f4e8c;padding-bottom:8px}
  .ttl{text-align:center} .ttl h1{margin:0;font-size:21px;color:#1f4e8c;text-transform:uppercase;letter-spacing:.5px}
  .ttl .s{font-style:italic;color:#444} .ttl .d{margin-top:4px;font-style:italic}
  .meta{border:1px solid #9fb3cf;padding:6px 10px;min-width:190px;font-size:12px} .meta b{color:#c62828}
  .cqt{text-align:center;margin:4px 0 6px;font-size:11.5px}
  .party{padding:6px 0;border-bottom:1px dashed #9fb3cf} .kv{margin:1px 0} .kv span{color:#333} .kv.big b{font-size:13.5px;text-transform:uppercase}
  table{width:100%;border-collapse:collapse;margin-top:8px} th,td{border:1px solid #6f86a8;padding:4px 5px;vertical-align:top}
  th{background:#e8eef7;font-size:11.5px} td.c{text-align:center} td.r{text-align:right;white-space:nowrap} .sub{font-size:10.5px;color:#555;margin-top:1px}
  .no th{background:#f5f7fb;font-weight:400;font-style:italic;font-size:10.5px;padding:1px}
  .sum td{border:none;padding:2px 5px} .sum .l{text-align:right} .sum .r{width:150px} .sum tr.tot td{font-weight:700;font-size:13.5px;border-top:1px solid #6f86a8}
  .words{margin:4px 0 8px}.note{font-style:italic;color:#333;margin-top:4px}
  .sign{display:grid;grid-template-columns:1fr 1fr;text-align:center;margin-top:14px;min-height:90px} .sign i{color:#555}
  .stamp{display:inline-block;margin-top:8px;border:1.5px solid #15803d;color:#15803d;padding:4px 10px;font-size:11px;text-align:left}
  .foot{margin-top:10px;font-size:10px;color:#666;text-align:center;border-top:1px solid #ccd;padding-top:4px}
  </style></head><body>${inv.sample ? '<div class="wm">MẪU THỬ – KHÔNG CÓ GIÁ TRỊ</div>' : ''}<div class="page">
  <div class="hd"><div class="ttl"><h1>${esc(inv.title)}</h1><div class="s">(Bản thể hiện của hóa đơn điện tử)</div><div class="d">${dateVN(inv.date)}</div></div>
    <div class="meta"><div>Ký hiệu: <b>${esc(inv.pattern + inv.symbol)}</b></div><div>Số: <b>${esc(inv.no)}</b></div>${inv.lookup ? `<div>Mã tra cứu: ${esc(inv.lookup)}</div>` : ''}</div></div>
  ${inv.cqt ? `<div class="cqt">Mã của cơ quan thuế: <b>${esc(inv.cqt)}</b></div>` : ''}
  <div class="party">${p('Đơn vị bán hàng', inv.seller.name, 'big')}${p('Mã số thuế', inv.seller.tax)}${p('Địa chỉ', inv.seller.addr)}${p('Điện thoại', inv.seller.phone)}${p('Số tài khoản', [inv.seller.bank, inv.seller.bankName].filter(Boolean).join(' – '))}</div>
  <div class="party">${p('Họ tên người mua hàng', inv.buyer.buyer)}${p('Tên đơn vị', inv.buyer.name)}${p('Mã số thuế', inv.buyer.tax)}${p('Địa chỉ', inv.buyer.addr)}${p('Hình thức thanh toán', inv.pay)}${p('Đồng tiền thanh toán', inv.currency)}</div>
  <table><thead><tr><th style="width:34px">STT</th><th>Tên hàng hóa, dịch vụ</th><th style="width:52px">ĐVT</th><th style="width:62px">Số lượng</th><th style="width:78px">Đơn giá</th><th style="width:38px">CK</th><th style="width:48px">Thuế suất</th><th style="width:96px">Thành tiền chưa thuế</th></tr>
    <tr class="no"><th>1</th><th>2</th><th>3</th><th>4</th><th>5</th><th>6</th><th>7</th><th>8 = 4 × 5 − 6</th></tr></thead><tbody>${rows}</tbody></table>
  ${notes.map(n => `<div class="note">${esc(n.name)}</div>`).join('')}
  <table class="sum"><tbody>
    ${rates.length > 1 ? rates.map(x => `<tr><td class="l">Tiền hàng chịu thuế ${esc(x.r)}: ${nf(x.a)} · Tiền thuế:</td><td class="r">${x.t === null ? '—' : nf(x.t)}</td></tr>`).join('') : ''}
    <tr><td class="l">Cộng tiền hàng (chưa thuế):</td><td class="r">${nf(sub)}</td></tr>
    <tr><td class="l">Thuế suất GTGT: ${esc(rates.length === 1 ? rates[0].r : 'nhiều mức')} · Tiền thuế GTGT:</td><td class="r">${nf(tax)}</td></tr>
    <tr class="tot"><td class="l">Tổng tiền thanh toán:</td><td class="r">${nf(total)}</td></tr></tbody></table>
  <div class="words">Số tiền viết bằng chữ: <b><i>${esc(words)}</i></b></div>
  <div class="sign"><div><b>Người mua hàng</b><br><i>(Ký, ghi rõ họ tên)</i></div>
    <div><b>Người bán hàng</b><br><i>(Ký, ghi rõ họ tên)</i><br>${inv.signed ? `<span class="stamp">Có chữ ký số trong file XML<br>Ký bởi: ${esc(inv.seller.name)}</span>` : '<span class="stamp" style="border-color:#999;color:#777">File XML không có chữ ký số</span>'}</div></div>
  <div class="foot">Bản xem dựng từ file XML${source ? ` <b>${esc(source)}</b>` : ''} bằng V-Pharma Hub – không phải bản thể hiện chính thức của nhà cung cấp dịch vụ hóa đơn điện tử. Tra cứu bản gốc trên hoadondientu.gdt.gov.vn.</div>
  </div></body></html>`;
}

/** XML → PDF bằng Chrome headless. Trả về đường dẫn PDF; lỗi thì ném Error. */
export function xmlToPdf(xmlFile, pdfFile, chrome = findChrome()) {
  if (!chrome) throw new Error('Không thấy Chrome / Edge trên máy để in PDF (đặt biến CHROME_PATH nếu cài ở chỗ khác).');
  const inv = parseInvoiceXml(fs.readFileSync(xmlFile, 'utf8'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-xml2pdf-')), html = path.join(tmp, 'hd.html');
  try {
    fs.writeFileSync(html, invoiceHtml(inv, path.basename(xmlFile)));
    fs.mkdirSync(path.dirname(pdfFile), { recursive: true });
    if (fs.existsSync(pdfFile)) fs.rmSync(pdfFile);
    const r = spawnSync(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${path.join(tmp, 'p')}`, '--no-pdf-header-footer', '--print-to-pdf-no-header',
      `--print-to-pdf=${pdfFile}`, pathToFileURL(html).href], { encoding: 'utf8', timeout: 60000 });
    if (!fs.existsSync(pdfFile)) throw new Error('Chrome không tạo được PDF: ' + String(r.stderr || r.error || '').split('\n').find(Boolean));
    return { pdf: pdfFile, inv };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
export const pdfPathFor = xmlFile => path.join(path.dirname(xmlFile), 'PDF', path.basename(xmlFile).replace(/\.xml$/i, '') + '.pdf');

// ---------- chạy trực tiếp ----------
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const arg = process.argv.slice(2).find(a => !a.startsWith('--'));
  const target = path.resolve(arg ? arg.replace(/^["']|["']$/g, '') : path.join(ROOT, 'eval', 'samples', 'hoa-don-dien-tu'));
  if (!fs.existsSync(target)) { console.log(`Không thấy: ${target}\nCách dùng: npm run xml2pdf "<file .xml hoặc thư mục chứa XML>"`); process.exit(1); }
  const files = fs.statSync(target).isDirectory() ? fs.readdirSync(target).filter(f => /\.xml$/i.test(f)).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true })).map(f => path.join(target, f)) : [target];
  if (!files.length) { console.log(`Không có file .xml trong ${target}`); process.exit(1); }
  const chrome = findChrome();
  if (!chrome) { console.log('Không thấy Chrome / Edge trên máy để in PDF (đặt biến CHROME_PATH nếu cài ở chỗ khác).'); process.exit(1); }
  let ok = 0, last = '';
  for (const f of files) {
    try { const { pdf, inv } = xmlToPdf(f, pdfPathFor(f), chrome); ok++; last = pdf; console.log(`✓ ${path.basename(pdf)}  (HĐ ${inv.pattern}${inv.symbol} số ${inv.no}, ${inv.lines.filter(l => l.kind !== '4').length} dòng)`); }
    catch (e) { console.log(`✗ ${path.basename(f)}: ${e.message}`); }
  }
  console.log(`\n${ok}/${files.length} PDF → ${path.dirname(pdfPathFor(files[0]))}`);
  if (ok === 1 && files.length === 1 && process.platform === 'win32' && !process.argv.includes('--no-open') && process.env.npm_config_open !== 'false') spawnSync('cmd', ['/c', 'start', '', last], { stdio: 'ignore' });
  process.exit(ok ? 0 : 1);
}
