// npm run samples:invoices  –  sinh bộ hóa đơn MẪU nhiều KIỂU TRÌNH BÀY để thử quét (từng đơn hoặc quét hàng loạt).
// Không có dữ liệu thật: nhà cung cấp hư cấu có chữ "(MẪU)", MST 999000xxxx, dòng "MẪU THỬ – KHÔNG CÓ GIÁ TRỊ".
//
// Kết quả (không lên git, nằm trong eval/samples/):
//   eval/samples/hoa-don-thu/01-….png … 10-….png, 11-….xml, 12-….xml   → chọn cả thư mục khi "Quét hàng loạt"
//   eval/samples/hoa-don-thu/DAP-AN.md                                     → đáp án từng file để đối chiếu kết quả quét
//   eval/samples/ocr/k01-<kiểu>.png + .json                                → để npm run eval chấm theo từng kiểu
//   eval/samples/hoa-don-thu/quyet-toan/QT-Ngoai-tru-….csv, QT-Noi-tru-….csv → file quyết toán mẫu (mỗi sổ một file):
//     Sổ hóa đơn → File quyết toán → nhập 2 file này, rồi quét → app tự xếp từng hóa đơn vào đúng sổ (cột "Sổ" trong DAP-AN.md)
// Mẹo kiểm tra thứ tự: 2 chữ số cuối của Số hóa đơn = số thứ tự file (file 07 → số HĐ …07).
// Tùy chọn: --chrome "<đường dẫn chrome.exe>"
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { ROOT } from './_env.mjs';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const OUT = path.join(ROOT, 'eval', 'samples', 'hoa-don-thu');
const EVAL = path.join(ROOT, 'eval', 'samples', 'ocr');
const RENDER = path.join(ROOT, 'eval', 'samples', '.render');
for (const d of [OUT, EVAL, RENDER]) fs.mkdirSync(d, { recursive: true });

// ---------- số ngẫu nhiên cố định: chạy lại ra đúng bộ cũ ----------
let seed = 20261122;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const pick = a => a[Math.floor(rnd() * a.length)];
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const shuffle = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const vn = n => n.toLocaleString('vi-VN');                 // 1.250.000
const en = n => n.toLocaleString('en-US');                 // 1,250,000 (nhiều phần mềm HĐĐT in kiểu này)
const dmy = s => s.split('-').reverse().join('/');         // 2027-03-15 → 15/03/2027
const dmy2 = s => { const [y, m, d] = s.split('-'); return `${d}/${m}/${y.slice(2)}`; };
const pad = (n, k) => String(n).padStart(k, '0');

const SUPPLIERS = [
  ['CÔNG TY TNHH DƯỢC PHẨM MINH TÂM (MẪU)', '9990001231', 'Số 12 đường Mẫu, Quận Thử, TP. Mẫu'],
  ['CÔNG TY CỔ PHẦN THIẾT BỊ Y TẾ HÒA AN (MẪU)', '9990004562', 'Lô B3 khu công nghiệp Mẫu, tỉnh Thử'],
  ['CÔNG TY TNHH PHÂN PHỐI DƯỢC SAO MAI (MẪU)', '9990007893', '45 phố Giả Định, phường Thử Nghiệm'],
  ['CÔNG TY CỔ PHẦN DƯỢC PHẨM BÌNH MINH (MẪU)', '9990002514', '88 đại lộ Giả Lập, TP. Thử'],
  ['SAMPLE PHARMA VIETNAM CO., LTD (MẪU)', '9990008840', 'Tầng 5 tòa nhà Mẫu, Quận Giả Định'],
  ['HỘ KINH DOANH NHÀ THUỐC AN KHANG (MẪU)', '9990003305', '7 ngõ Thử, phường Mẫu'],
];
const ITEMS = [ // tên, ĐVT, giá, thuế suất
  ['Paracetamol 500mg (H/10 vỉ x 10 viên)', 'Hộp', 45000, 5], ['Efferalgan 500mg sủi (H/4 vỉ x 4 viên)', 'Hộp', 52000, 5],
  ['Cetirizine 10mg (H/10 vỉ x 10 viên)', 'Hộp', 38000, 5], ['Omeprazole 20mg (H/2 vỉ x 7 viên)', 'Hộp', 61000, 5],
  ['Smecta 3g (H/30 gói)', 'Hộp', 118000, 5], ['Natri clorid 0,9% 10ml', 'Lọ', 3500, 5],
  ['Dextromethorphan siro 60ml', 'Chai', 27000, 5], ['Amoxicillin 500mg (H/10 vỉ x 10 viên)', 'Hộp', 76000, 5],
  ['Loratadin 10mg (H/1 vỉ x 10 viên)', 'Hộp', 21000, 5], ['Berberin 100mg (Lọ 100 viên)', 'Lọ', 15000, 5],
  ['Vitamin C 500mg (Lọ 100 viên)', 'Lọ', 85000, 8], ['Omega 3 Fish Oil 1000mg (Lọ 100 viên)', 'Lọ', 240000, 8],
  ['Kẽm Gluconat 10mg (H/3 vỉ x 10 viên)', 'Hộp', 69000, 8], ['Canxi D3 (H/6 vỉ x 10 viên)', 'Hộp', 132000, 8],
  ['Khẩu trang y tế 4 lớp (H/50 cái)', 'Hộp', 35000, 10], ['Bông gạc tiệt trùng 10x10cm (Gói 10 miếng)', 'Gói', 12000, 10],
  ['Nhiệt kế điện tử', 'Cái', 95000, 10], ['Băng cá nhân (H/100 miếng)', 'Hộp', 28000, 10],
];

function makeInvoice(idx, o = {}) {
  const [supplier, taxCode, addr] = o.supplier || SUPPLIERS[idx % SUPPLIERS.length];
  const date = `2026-11-${pad(int(3, 21), 2)}`;
  const n = o.lines || int(3, 7);
  const lines = shuffle(ITEMS).slice(0, n).map(([name, unit, price, taxRate]) => {
    const qty = pick([2, 3, 5, 10, 12, 20, 24, 30, 50, 100]);
    const discount = o.discount ? pick([0, 0, 2, 5, 10]) : 0;
    const lot = pick(['PA', 'EF', 'CT', 'OM', 'SM', 'NC', 'VT', 'KZ', 'LR', 'BB']) + int(2401, 2612) + pick(['A', 'B', 'C', '']);
    const expiry = `${int(2027, 2029)}-${pad(int(1, 12), 2)}-${pad(int(1, 28), 2)}`;
    const amount = Math.round(qty * price * (1 - discount / 100));
    return { code: 'SP' + int(1000, 9999), name, unit, lot, expiry, qty, price, discount, taxRate: o.noVat ? 0 : (o.oneRate ?? taxRate), amount };
  });
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  const tax = lines.reduce((s, l) => s + Math.round(l.amount * l.taxRate / 100), 0);
  // 2 chữ số cuối số HĐ = số thứ tự file → nhìn kết quả là biết có bị lẫn thứ tự không
  const invoiceNo = pad(int(10, 999) * 100 + (idx + 1), 8);
  return {
    supplier, supplierTaxCode: taxCode, invoiceSymbol: o.noVat ? '2C26THK' : pick(['1C26TAA', '1C26TMH', '1K26TSM', '1C26TBM']), invoiceNo, invoiceDate: date,
    lookupCode: 'MAU' + int(100000, 999999) + pick(['XK', 'QT', 'BM']), poNo: 'PO' + int(4500000, 4599999), lines, subtotal, tax, total: subtotal + tax, _addr: addr,
  };
}

const PAGE = `body{margin:0;background:#fff;color:#111}.paper{position:relative;background:#fff;margin:24px auto}
  .wm{position:absolute;top:45%;left:5%;transform:rotate(-24deg);font-size:56px;color:rgba(200,0,0,.08);font-weight:bold;white-space:nowrap;pointer-events:none}
  table{width:100%;border-collapse:collapse}.c{text-align:center}.r{text-align:right}.b{font-weight:bold}`;
const nRates = inv => new Set(inv.lines.map(l => l.taxRate)).size;
const WM = '<div class="wm">MẪU THỬ – KHÔNG CÓ GIÁ TRỊ</div>';
const taxRows = (inv, f, cols) => [...new Set(inv.lines.map(l => l.taxRate))].sort().map(r => { const s = inv.lines.filter(l => l.taxRate === r).reduce((a, l) => a + l.amount, 0); return `<tr><td colspan="${cols}" class="r">Thuế GTGT ${r}% (trên ${f(s)})</td><td class="r">${f(Math.round(s * r / 100))}</td></tr>`; }).join('');
// Ô vuông giả mã QR (không chứa dữ liệu thật)
const fakeQr = k => { let s = ''; for (let i = 0; i < 441; i++) { const x = i % 21, y = (i / 21) | 0; const f = (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13); const on = f ? (x % 6 === 0 || y % 6 === 0 || (x % 21 > 1 && x % 21 < 5 && y % 21 > 1 && y % 21 < 5) || (x > 15 && x < 19 && y > 1 && y < 5) || (x > 1 && x < 5 && y > 15 && y < 19) || x === 20 || y === 20 || x === 14 || y === 14) : ((x * 7 + y * 13 + k) % 5 < 2); s += `<i style="background:${on ? '#111' : '#fff'}"></i>`; } return `<div style="flex:none;display:grid;grid-template-columns:repeat(21,4px);grid-auto-rows:4px;width:84px;border:4px solid #fff;outline:1px solid #ccc">${s}</div>`; };

// ---------- các kiểu trình bày ----------
const LAYOUTS = {
  // 1. Mẫu TT78 phổ biến: bảng đủ cột, số lô / HSD cột riêng
  'chuan': { w: 960, h: inv => 380 + 27 * (inv.lines.length + nRates(inv) + 3), desc: 'Mẫu GTGT phổ biến (TT78): bảng đủ cột, số lô / hạn dùng ở cột riêng', make: i => makeInvoice(i), html: inv => {
    const d = inv.invoiceDate.split('-');
    return `<style>${PAGE}.paper{width:880px;padding:34px 40px;font:15px "Times New Roman",serif}h1{text-align:center;color:#b0161d;font-size:24px;margin:6px 0 2px}td,th{border:1px solid #555;padding:5px 6px;font-size:13.5px}th{background:#f2f2f2}.kv{margin:3px 0}</style>
    <div class="paper">${WM}<div class="r">Ký hiệu: <b>${inv.invoiceSymbol}</b><br>Số: <b style="color:#b0161d">${inv.invoiceNo}</b></div>
    <h1>HÓA ĐƠN GIÁ TRỊ GIA TĂNG</h1><div class="c"><i>Ngày ${d[2]} tháng ${d[1]} năm ${d[0]}</i></div><div class="c" style="font-size:13px">Mã tra cứu: ${inv.lookupCode}</div>
    <div class="kv" style="margin-top:14px">Đơn vị bán hàng: <b>${esc(inv.supplier)}</b></div><div class="kv">Mã số thuế: <b>${inv.supplierTaxCode}</b></div><div class="kv">Địa chỉ: ${esc(inv._addr)}</div>
    <div class="kv" style="margin-top:10px">Đơn vị mua hàng: Nhà thuốc bệnh viện (mẫu thử)</div><div class="kv">Số đơn đặt hàng (PO): ${inv.poNo}</div>
    <table style="margin-top:12px"><tr><th>STT</th><th>Mã hàng</th><th>Tên hàng hóa, dịch vụ</th><th>Số lô</th><th>Hạn dùng</th><th>ĐVT</th><th>SL</th><th>Đơn giá</th><th>Thuế suất</th><th>Thành tiền</th></tr>
    ${inv.lines.map((l, k) => `<tr><td class="c">${k + 1}</td><td>${l.code}</td><td>${esc(l.name)}</td><td>${l.lot}</td><td>${dmy(l.expiry)}</td><td>${l.unit}</td><td class="r">${vn(l.qty)}</td><td class="r">${vn(l.price)}</td><td class="c">${l.taxRate}%</td><td class="r">${vn(l.amount)}</td></tr>`).join('')}
    <tr><td colspan="9" class="r b">Cộng tiền hàng</td><td class="r b">${vn(inv.subtotal)}</td></tr>${taxRows(inv, vn, 9)}
    <tr><td colspan="9" class="r b">Tiền thuế GTGT</td><td class="r b">${vn(inv.tax)}</td></tr><tr><td colspan="9" class="r b">Tổng tiền thanh toán</td><td class="r b">${vn(inv.total)}</td></tr></table></div>`; } },

  // 2. Số lô / HSD nằm TRONG tên hàng, không có cột mã hàng, thuế suất chung ở cuối
  'lo-trong-ten': { w: 960, h: inv => 400 + 48 * inv.lines.length, desc: 'Số lô và hạn dùng ghi lẫn trong tên hàng, không có cột mã hàng, một thuế suất chung ở cuối', make: i => { const v = makeInvoice(i, { oneRate: 5 }); v.lines.forEach(l => { l.code = ''; }); return v; }, html: inv => {
    const d = inv.invoiceDate.split('-');
    return `<style>${PAGE}.paper{width:880px;padding:30px 38px;font:15px Arial,sans-serif}h1{text-align:center;font-size:22px;margin:4px 0}td,th{border:1px solid #333;padding:6px;font-size:13.5px}th{background:#dfe9f5}</style>
    <div class="paper">${WM}<table style="border:0"><tr><td style="border:0;width:60%"><b style="font-size:16px">${esc(inv.supplier)}</b><br>MST: ${inv.supplierTaxCode}<br>${esc(inv._addr)}</td>
    <td style="border:0" class="r">Mẫu số: 1<br>Ký hiệu: ${inv.invoiceSymbol}<br>Số HĐ: <b>${inv.invoiceNo}</b></td></tr></table>
    <h1>HÓA ĐƠN GTGT</h1><div class="c">Ngày ${d[2]}/${d[1]}/${d[0]}</div>
    <p>Người mua: Nhà thuốc bệnh viện (mẫu thử) · Đơn đặt hàng: ${inv.poNo} · Mã tra cứu: ${inv.lookupCode}</p>
    <table><tr><th>STT</th><th>Tên hàng hóa, dịch vụ</th><th>ĐVT</th><th>Số lượng</th><th>Đơn giá</th><th>Thành tiền</th></tr>
    ${inv.lines.map((l, k) => `<tr><td class="c">${k + 1}</td><td>${esc(l.name)}<br><small>Số lô: ${l.lot} - HSD: ${dmy(l.expiry)}</small></td><td class="c">${l.unit}</td><td class="r">${vn(l.qty)}</td><td class="r">${vn(l.price)}</td><td class="r">${vn(l.amount)}</td></tr>`).join('')}
    <tr><td colspan="5" class="r">Cộng tiền hàng:</td><td class="r b">${vn(inv.subtotal)}</td></tr>
    <tr><td colspan="5" class="r">Thuế suất GTGT: 5% &nbsp;&nbsp; Tiền thuế GTGT:</td><td class="r b">${vn(inv.tax)}</td></tr>
    <tr><td colspan="5" class="r b">Tổng cộng tiền thanh toán:</td><td class="r b">${vn(inv.total)}</td></tr></table>
    <p><i>Số tiền viết bằng chữ: (mẫu thử – không ghi)</i></p></div>`; } },

  // 3. Có chiết khấu từng dòng, số tiền dùng dấu phẩy phân cách nghìn (1,250,000)
  'chiet-khau': { w: 1000, h: inv => 400 + 30 * (inv.lines.length + nRates(inv) + 3), desc: 'Có cột chiết khấu % từng dòng, số tiền in kiểu 1,250,000 (dấu phẩy), nhiều thuế suất', make: i => makeInvoice(i, { discount: true, lines: int(4, 7) }), html: inv => {
    return `<style>${PAGE}.paper{width:920px;padding:30px 36px;font:14px Tahoma,sans-serif}h1{text-align:center;color:#0b5e8e;font-size:22px;margin:0}td,th{border:1px solid #7a8a99;padding:5px;font-size:13px}th{background:#0b5e8e;color:#fff}</style>
    <div class="paper">${WM}<h1>HÓA ĐƠN GIÁ TRỊ GIA TĂNG</h1><div class="c">(Bản thể hiện của hóa đơn điện tử)</div>
    <div class="c" style="margin:6px 0">Ngày lập: <b>${dmy(inv.invoiceDate)}</b> &nbsp; Ký hiệu: <b>${inv.invoiceSymbol}</b> &nbsp; Số: <b>${inv.invoiceNo}</b></div>
    <p style="border-top:2px solid #0b5e8e;padding-top:8px">Tên người bán: <b>${esc(inv.supplier)}</b><br>Mã số thuế: ${inv.supplierTaxCode} &nbsp; Địa chỉ: ${esc(inv._addr)}</p>
    <p>Tên người mua: Nhà thuốc bệnh viện (mẫu thử) &nbsp; PO: ${inv.poNo}</p>
    <table><tr><th>STT</th><th>Mã hàng</th><th>Tên hàng</th><th>ĐVT</th><th>Lô</th><th>HSD</th><th>SL</th><th>Đơn giá</th><th>CK (%)</th><th>Thuế suất</th><th>Thành tiền</th></tr>
    ${inv.lines.map((l, k) => `<tr><td class="c">${k + 1}</td><td>${l.code}</td><td>${esc(l.name)}</td><td>${l.unit}</td><td>${l.lot}</td><td>${dmy(l.expiry)}</td><td class="r">${en(l.qty)}</td><td class="r">${en(l.price)}</td><td class="c">${l.discount}</td><td class="c">${l.taxRate}%</td><td class="r">${en(l.amount)}</td></tr>`).join('')}
    <tr><td colspan="10" class="r b">Tổng tiền hàng (sau chiết khấu)</td><td class="r b">${en(inv.subtotal)}</td></tr>${taxRows(inv, en, 10)}
    <tr><td colspan="10" class="r b">Tổng tiền thuế</td><td class="r b">${en(inv.tax)}</td></tr><tr><td colspan="10" class="r b">Tổng thanh toán</td><td class="r b">${en(inv.total)}</td></tr></table>
    <p class="c" style="font-size:12px">Tra cứu hóa đơn tại: https://tracuu.vi-du.invalid · Mã tra cứu: ${inv.lookupCode}</p></div>`; } },

  // 4. Khổ ngang, chữ nhỏ, nhiều dòng, HSD dạng dd/mm/yy, cột tiền thuế từng dòng
  'kho-ngang': { w: 1460, h: inv => 300 + 19 * inv.lines.length, desc: 'Khổ ngang chữ nhỏ, nhiều dòng hàng (10–12), hạn dùng dạng dd/mm/yy, có cột tiền thuế từng dòng', make: i => makeInvoice(i, { lines: int(10, 12) }), html: inv => {
    return `<style>${PAGE}.paper{width:1380px;padding:22px 30px;font:12px Arial,sans-serif}h1{font-size:19px;margin:0}td,th{border:1px solid #444;padding:3px 4px;font-size:11.5px}th{background:#eee}</style>
    <div class="paper">${WM}<table style="border:0"><tr><td style="border:0"><b style="font-size:14px">${esc(inv.supplier)}</b> · MST ${inv.supplierTaxCode} · ${esc(inv._addr)}</td><td style="border:0" class="r"><h1>HÓA ĐƠN GIÁ TRỊ GIA TĂNG</h1>Ký hiệu ${inv.invoiceSymbol} · Số <b>${inv.invoiceNo}</b> · Ngày ${dmy(inv.invoiceDate)}</td></tr></table>
    <p>Khách hàng: Nhà thuốc bệnh viện (mẫu thử) · Số PO: ${inv.poNo} · Mã tra cứu: ${inv.lookupCode}</p>
    <table><tr><th>#</th><th>Mã hàng</th><th>Tên hàng hóa</th><th>Nước SX</th><th>ĐVT</th><th>Số lô</th><th>HSD</th><th>SL</th><th>Đơn giá</th><th>Thành tiền chưa thuế</th><th>TS</th><th>Tiền thuế</th><th>Thành tiền có thuế</th></tr>
    ${inv.lines.map((l, k) => { const t = Math.round(l.amount * l.taxRate / 100); return `<tr><td class="c">${k + 1}</td><td>${l.code}</td><td>${esc(l.name)}</td><td>Việt Nam</td><td>${l.unit}</td><td>${l.lot}</td><td>${dmy2(l.expiry)}</td><td class="r">${vn(l.qty)}</td><td class="r">${vn(l.price)}</td><td class="r">${vn(l.amount)}</td><td class="c">${l.taxRate}%</td><td class="r">${vn(t)}</td><td class="r">${vn(l.amount + t)}</td></tr>`; }).join('')}
    <tr><td colspan="9" class="r b">Cộng</td><td class="r b">${vn(inv.subtotal)}</td><td></td><td class="r b">${vn(inv.tax)}</td><td class="r b">${vn(inv.total)}</td></tr></table>
    <p class="r b" style="font-size:13px">Tổng tiền thanh toán: ${vn(inv.total)} đồng</p></div>`; } },

  // 5. Hóa đơn bán hàng (không VAT) dạng phiếu hẹp, chữ máy in nhiệt
  'phieu-hep': { w: 560, h: inv => 380 + 70 * inv.lines.length, desc: 'Hóa đơn bán hàng (không thuế GTGT) dạng phiếu hẹp, chữ đơn cách như máy in nhiệt, không kẻ bảng', make: i => makeInvoice(i, { noVat: true, supplier: SUPPLIERS[5], lines: int(3, 5) }), html: inv => {
    return `<style>${PAGE}.paper{width:480px;padding:22px 24px;font:14px "Courier New",monospace;box-shadow:0 0 0 1px #ddd}.ln{border-top:1px dashed #555;margin:8px 0}.row{display:flex;justify-content:space-between}</style>
    <div class="paper">${WM}<div class="c b">${esc(inv.supplier)}</div><div class="c">MST: ${inv.supplierTaxCode}</div><div class="c" style="font-size:12px">${esc(inv._addr)}</div>
    <div class="ln"></div><div class="c b" style="font-size:16px">HÓA ĐƠN BÁN HÀNG</div><div class="c">Ký hiệu: ${inv.invoiceSymbol} - Số: ${inv.invoiceNo}</div><div class="c">Ngày: ${dmy(inv.invoiceDate)}</div><div class="ln"></div>
    ${inv.lines.map((l, k) => `<div>${k + 1}. ${esc(l.name)}</div><div style="font-size:12px">&nbsp;&nbsp; Lô ${l.lot} · HSD ${dmy(l.expiry)}</div><div class="row"><span>&nbsp;&nbsp; ${vn(l.qty)} ${l.unit} x ${vn(l.price)}</span><span>${vn(l.amount)}</span></div>`).join('')}
    <div class="ln"></div><div class="row b"><span>TỔNG CỘNG:</span><span>${vn(inv.total)}</span></div><div style="font-size:12px">(Không chịu thuế GTGT – hộ kinh doanh)</div>
    <div class="ln"></div><div style="font-size:12px">Mã tra cứu: ${inv.lookupCode}<br>PO: ${inv.poNo}</div></div>`; } },

  // 6. Song ngữ Việt – Anh, đầu hóa đơn 2 cột có ô mã QR, màu xanh (kiểu nhà phân phối nước ngoài)
  'song-ngu': { w: 1000, h: inv => 400 + 26 * inv.lines.length, desc: 'Song ngữ Việt – Anh (VAT INVOICE), đầu hóa đơn 2 cột có ô mã QR, chữ “No.” thay cho “Số”', make: i => makeInvoice(i, { supplier: SUPPLIERS[4] }), html: inv => {
    const d = inv.invoiceDate.split('-');
    return `<style>${PAGE}.paper{width:920px;padding:28px 34px;font:14px Calibri,Arial,sans-serif;border-top:10px solid #1d4f91}td,th{border:1px solid #9fb3cc;padding:5px;font-size:12.5px}th{background:#eaf1fb;font-weight:600}.en{color:#557;font-style:italic;font-size:11.5px}.box{border:1.5px solid #1d4f91;border-radius:8px;padding:10px}</style>
    <div class="paper">${WM}<table style="border:0"><tr><td style="border:0;vertical-align:top;width:58%"><div style="font-size:20px;color:#1d4f91;font-weight:bold">${esc(inv.supplier)}</div>
    Mã số thuế <span class="en">(Tax code)</span>: <b>${inv.supplierTaxCode}</b><br>Địa chỉ <span class="en">(Address)</span>: ${esc(inv._addr)}</td>
    <td style="border:0;vertical-align:top"><div class="box"><div style="display:flex;gap:10px;align-items:center">${fakeQr(+inv.invoiceNo)}<div><b style="color:#1d4f91;font-size:17px">HÓA ĐƠN GTGT</b><div class="en">VAT INVOICE</div>
    Ký hiệu <span class="en">(Serial)</span>: <b>${inv.invoiceSymbol}</b><br>Số <span class="en">(No.)</span>: <b style="color:#c00">${inv.invoiceNo}</b><br>Ngày <span class="en">(Date)</span>: ${d[2]}/${d[1]}/${d[0]}</div></div></div></td></tr></table>
    <p>Người mua <span class="en">(Buyer)</span>: Nhà thuốc bệnh viện (mẫu thử) · Số PO <span class="en">(PO No.)</span>: ${inv.poNo}<br>Mã tra cứu <span class="en">(Lookup code)</span>: ${inv.lookupCode}</p>
    <table><tr><th>STT<div class="en">No.</div></th><th>Mã hàng<div class="en">Code</div></th><th>Tên hàng<div class="en">Description</div></th><th>Số lô<div class="en">Batch</div></th><th>Hạn dùng<div class="en">Expiry</div></th><th>ĐVT<div class="en">Unit</div></th><th>SL<div class="en">Qty</div></th><th>Đơn giá<div class="en">Unit price</div></th><th>Thuế suất<div class="en">VAT rate</div></th><th>Thành tiền<div class="en">Amount</div></th></tr>
    ${inv.lines.map((l, k) => `<tr><td class="c">${k + 1}</td><td>${l.code}</td><td>${esc(l.name)}</td><td>${l.lot}</td><td>${dmy(l.expiry)}</td><td>${l.unit}</td><td class="r">${vn(l.qty)}</td><td class="r">${vn(l.price)}</td><td class="c">${l.taxRate}%</td><td class="r">${vn(l.amount)}</td></tr>`).join('')}
    <tr><td colspan="9" class="r">Cộng tiền hàng <span class="en">(Sub total)</span></td><td class="r b">${vn(inv.subtotal)}</td></tr>
    <tr><td colspan="9" class="r">Tiền thuế GTGT <span class="en">(VAT amount)</span></td><td class="r b">${vn(inv.tax)}</td></tr>
    <tr><td colspan="9" class="r b">Tổng cộng thanh toán <span class="en">(Total payment)</span></td><td class="r b">${vn(inv.total)}</td></tr></table></div>`; } },

  // 7. Bản scan đen trắng, có dấu đỏ đè lên tổng tiền + chữ viết tay "Đã nhận hàng"
  'scan-dong-dau': { w: 960, h: inv => 520 + 28 * inv.lines.length, desc: 'Bản scan xám, có con dấu đỏ đè lên phần tổng tiền và chữ viết tay “Đã nhận đủ hàng” trên bảng', make: i => makeInvoice(i), html: inv => {
    const d = inv.invoiceDate.split('-');
    return `<style>${PAGE}body{background:#d8d6d0}.paper{width:860px;padding:34px 40px;font:15px "Times New Roman",serif;filter:grayscale(1) contrast(1.15) brightness(.97);transform:rotate(-.8deg)}
    td,th{border:1px solid #333;padding:5px;font-size:13.5px}.seal{position:absolute;right:60px;bottom:150px;width:150px;height:150px;border:4px solid rgba(210,20,20,.75);border-radius:50%;color:rgba(210,20,20,.8);display:grid;place-items:center;text-align:center;font:bold 13px Arial;transform:rotate(-14deg)}
    .hand{position:absolute;left:300px;top:470px;font:italic 30px "Segoe Script","Brush Script MT",cursive;color:#1a3fa0;transform:rotate(-7deg)}</style>
    <div style="position:relative"><div class="paper">${WM}<div class="r">Ký hiệu: ${inv.invoiceSymbol}<br>Số: <b>${inv.invoiceNo}</b></div><h2 class="c" style="margin:4px 0">HÓA ĐƠN GIÁ TRỊ GIA TĂNG</h2>
    <div class="c">Ngày ${d[2]} tháng ${d[1]} năm ${d[0]}</div><p>Đơn vị bán hàng: <b>${esc(inv.supplier)}</b><br>Mã số thuế: ${inv.supplierTaxCode}<br>Người mua: Nhà thuốc bệnh viện (mẫu thử) · PO: ${inv.poNo} · Mã tra cứu: ${inv.lookupCode}</p>
    <table><tr><th>STT</th><th>Mã hàng</th><th>Tên hàng</th><th>Số lô</th><th>Hạn dùng</th><th>ĐVT</th><th>SL</th><th>Đơn giá</th><th>TS</th><th>Thành tiền</th></tr>
    ${inv.lines.map((l, k) => `<tr><td class="c">${k + 1}</td><td>${l.code}</td><td>${esc(l.name)}</td><td>${l.lot}</td><td>${dmy(l.expiry)}</td><td>${l.unit}</td><td class="r">${vn(l.qty)}</td><td class="r">${vn(l.price)}</td><td class="c">${l.taxRate}%</td><td class="r">${vn(l.amount)}</td></tr>`).join('')}
    <tr><td colspan="9" class="r b">Cộng tiền hàng</td><td class="r b">${vn(inv.subtotal)}</td></tr><tr><td colspan="9" class="r b">Tiền thuế GTGT</td><td class="r b">${vn(inv.tax)}</td></tr><tr><td colspan="9" class="r b">Tổng tiền thanh toán</td><td class="r b">${vn(inv.total)}</td></tr></table>
    <div style="height:150px"></div></div><div class="seal">CÔNG TY<br>(MẪU)<br>★ ĐÃ KÝ ★</div><div class="hand">Đã nhận đủ hàng</div></div>`; } },

  // 8. Chụp bằng điện thoại: nghiêng, bóng đổ, nền bàn (dùng lại kiểu chuẩn)
  'chup-nghieng': { w: 960, h: inv => 440 + 27 * (inv.lines.length + nRates(inv) + 3), desc: 'Ảnh chụp điện thoại: giấy nghiêng trên bàn, có bóng, hơi ngả vàng', make: i => makeInvoice(i), html: inv => LAYOUTS.chuan.html(inv).replace('</style>', 'body{background:#7b7468}.paper{transform:perspective(1400px) rotateX(10deg) rotateZ(2.5deg) scale(.9);box-shadow:0 30px 60px rgba(0,0,0,.45);filter:sepia(.2) brightness(.92)}</style>') },

  // 9. Ảnh mờ + tối (dùng lại kiểu chuẩn)
  'mo-toi': { w: 960, h: inv => LAYOUTS.chuan.h(inv), desc: 'Ảnh mờ và thiếu sáng (chụp vội dưới đèn yếu)', make: i => makeInvoice(i), html: inv => LAYOUTS.chuan.html(inv).replace('</style>', '.paper{filter:blur(1.1px) brightness(.62) contrast(.85)}</style>') },

  // 10. Nhiều thuế suất + dòng hàng khuyến mại giá 0
  'khuyen-mai': { w: 960, h: inv => LAYOUTS.chuan.h(inv), desc: 'Có dòng hàng khuyến mại (đơn giá 0, ghi “Hàng khuyến mại không thu tiền”) và 3 mức thuế 5% / 8% / 10%', make: i => {
    const v = makeInvoice(i, { lines: 5 });
    const rates = [5, 8, 10]; v.lines.forEach((l, k) => { if (k < 3) l.taxRate = rates[k]; });
    const g = v.lines[v.lines.length - 1]; g.name = g.name + ' – Hàng khuyến mại không thu tiền'; g.price = 0; g.amount = 0;
    v.subtotal = v.lines.reduce((s, l) => s + l.amount, 0); v.tax = v.lines.reduce((s, l) => s + Math.round(l.amount * l.taxRate / 100), 0); v.total = v.subtotal + v.tax;
    return v; }, html: inv => LAYOUTS.chuan.html(inv) },
};

// ---------- XML hóa đơn điện tử (TT78 / QĐ 1450) ----------
function xml(inv) {
  const x = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const ttin = (k, v) => `<TTin><TTruong>${x(k)}</TTruong><KDLieu>string</KDLieu><DLieu>${x(v)}</DLieu></TTin>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- MẪU THỬ – KHÔNG CÓ GIÁ TRỊ. Nhà cung cấp hư cấu. -->
<HDon><DLHDon Id="data"><TTChung><PBan>2.0.1</PBan><THDon>Hóa đơn giá trị gia tăng</THDon><KHMSHDon>${inv.invoiceSymbol[0]}</KHMSHDon><KHHDon>${inv.invoiceSymbol.slice(1)}</KHHDon>
<SHDon>${inv.invoiceNo}</SHDon><NLap>${inv.invoiceDate}</NLap><DVTTe>VND</DVTTe><TGia>1</TGia><HTTToan>Chuyển khoản</HTTToan><MSTTCGP>9990000000</MSTTCGP></TTChung>
<NDHDon><NBan><Ten>${x(inv.supplier)}</Ten><MST>${inv.supplierTaxCode}</MST><DChi>${x(inv._addr)}</DChi></NBan><NMua><Ten>Nhà thuốc bệnh viện (mẫu thử)</Ten></NMua>
<DSHHDVu>${inv.lines.map((l, k) => `<HHDVu><TChat>1</TChat><STT>${k + 1}</STT><MHHDVu>${l.code}</MHHDVu><THHDVu>${x(l.name)}</THHDVu><DVTinh>${x(l.unit)}</DVTinh><SLuong>${l.qty}</SLuong><DGia>${l.price}</DGia><TLCKhau>${l.discount}</TLCKhau><ThTien>${l.amount}</ThTien><TSuat>${l.taxRate}%</TSuat>
<TTKhac>${ttin('Số lô', l.lot)}${ttin('Hạn dùng', dmy(l.expiry))}${ttin('Nước SX', 'Việt Nam')}</TTKhac></HHDVu>`).join('\n')}
<HHDVu><TChat>4</TChat><STT>${inv.lines.length + 1}</STT><THHDVu>Ghi chú: giao hàng theo PO ${inv.poNo}</THHDVu></HHDVu></DSHHDVu>
<TToan><TgTCThue>${inv.subtotal}</TgTCThue><TgTThue>${inv.tax}</TgTThue><TgTTTBSo>${inv.total}</TgTTTBSo><TgTTTBChu>(mẫu thử)</TgTTTBChu></TToan></NDHDon></DLHDon>
<MCCQT>${'00' + inv.lookupCode.replace(/\D/g, '') + 'A1B2C3D4E5F6A7B8C9D0E1F2'}</MCCQT></HDon>
`;
}

function chromePath() {
  const c = [opt('chrome'), process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  return c.find(p => p && fs.existsSync(p));
}

// ---------- chạy ----------
const chrome = chromePath();
if (!chrome) { console.log('Không thấy Chrome / Edge để chụp ảnh hóa đơn – thêm --chrome "<đường dẫn chrome.exe>".'); process.exit(1); }
for (const f of fs.readdirSync(OUT)) if (/^\d\d-.*\.(png|xml)$/.test(f)) fs.rmSync(path.join(OUT, f)); // xóa bộ cũ (chỉ file do script này sinh)

const key = [];
let idx = 0;
for (const [name, L] of Object.entries(LAYOUTS)) {
  const inv = L.make(idx), no = pad(idx + 1, 2), file = `${no}-${name}.png`;
  const page = path.join(RENDER, `${no}-${name}.html`), png = path.join(OUT, file);
  fs.writeFileSync(page, `<!doctype html><html><head><meta charset="utf-8"></head><body>${L.html(inv)}</body></html>`);
  const r = spawnSync(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', `--window-size=${L.w},${L.h(inv)}`, `--screenshot=${png}`, pathToFileURL(page).href], { encoding: 'utf8', timeout: 60000 });
  if (!fs.existsSync(png)) { console.log(`✗ ${file}: ${(r.stderr || r.error || '').toString().split('\n')[0]}`); idx++; continue; }
  const truth = { ...inv }; delete truth._addr;
  fs.copyFileSync(png, path.join(EVAL, `k${no}-${name}.png`));
  fs.writeFileSync(path.join(EVAL, `k${no}-${name}.json`), JSON.stringify(truth, null, 2));
  key.push({ no, file, desc: L.desc, inv });
  console.log(`✓ ${file}`);
  idx++;
}
// 2 file XML: 1 hóa đơn mới + 1 hóa đơn TRÙNG với file 01 (thử cảnh báo trùng khi quét hàng loạt)
const xmlNew = makeInvoice(idx, { supplier: SUPPLIERS[3] });
const n1 = pad(idx + 1, 2);
fs.writeFileSync(path.join(OUT, `${n1}-xml-dien-tu.xml`), xml(xmlNew));
key.push({ no: n1, file: `${n1}-xml-dien-tu.xml`, desc: 'File XML hóa đơn điện tử (TT78) – đọc thẳng trên máy, không qua AI', inv: xmlNew });
idx++;
if (key[0]) {
  const n2 = pad(idx + 1, 2);
  fs.writeFileSync(path.join(OUT, `${n2}-xml-trung-voi-01.xml`), xml({ ...key[0].inv, _addr: SUPPLIERS[0][2] }));
  key.push({ no: n2, file: `${n2}-xml-trung-voi-01.xml`, desc: 'XML của CHÍNH hóa đơn file 01 → app phải báo “trùng” và mặc định không ghi lại', inv: key[0].inv, dup: true });
}

const qty = inv => inv.lines.reduce((s, l) => s + l.qty, 0);

// ---------- file quyết toán mẫu: mỗi sổ một file (cột như file quyết toán của khoa, Khaosat §4.5) ----------
// File lẻ (01, 03, …) → Ngoại trú, file chẵn → Nội trú; file trùng với 01 cùng sổ với 01. Kèm vài dòng "hàng chưa về" (chưa có số HĐ).
const QT = path.join(OUT, 'quyet-toan');
fs.mkdirSync(QT, { recursive: true });
key.forEach(k => { k.book = k.dup ? key[0].book : (+k.no % 2 ? 'OPD' : 'IPD'); });
const csv = rows => '\ufeff' + rows.map(r => r.map(v => { const t = String(v ?? ''); return /[",;\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; }).join(',')).join('\r\n') + '\r\n';
const QT_HEAD = ['STT', 'Ngày dự trù', 'Số PR', 'Mã OH', 'NCC', 'Tên thuốc', 'ĐVT', 'SL dự trù', 'SL đã về', 'Hàng chưa về', 'Ngày hàng về', 'Số hóa đơn', 'Ghi chú'];
for (const [book, label] of [['OPD', 'Ngoai-tru'], ['IPD', 'Noi-tru']]) {
  const rows = [];
  key.filter(k => k.book === book && !k.dup).forEach(k => {
    const pr = 'PR' + int(1000000, 1999999), arr = k.inv.invoiceDate;
    k.inv.lines.forEach(l => rows.push([rows.length + 1, dmy(`2026-11-${pad(Math.max(1, +arr.slice(8) - 2), 2)}`), pr, l.code, k.inv.supplier, l.name, l.unit, l.qty, l.qty, 0, dmy(arr), k.inv.invoiceNo, '']));
  });
  // hàng đã dự trù nhưng chưa về – chưa có số hóa đơn
  shuffle(ITEMS).slice(0, 3).forEach(([name, unit]) => { const n = pick([10, 20, 50]); rows.push([rows.length + 1, dmy('2026-11-20'), 'PR' + int(1000000, 1999999), 'SP' + int(1000, 9999), pick(SUPPLIERS)[0], name, unit, n, 0, n, '', '', 'Chờ NCC giao']); });
  fs.writeFileSync(path.join(QT, `QT-${label}-11-2026.csv`), csv([[`FILE QUYẾT TOÁN ${book === 'OPD' ? 'NGOẠI TRÚ' : 'NỘI TRÚ'} – THÁNG 11/2026 (MẪU THỬ – KHÔNG CÓ GIÁ TRỊ)`], QT_HEAD, ...rows]));
  console.log(`✓ quyet-toan/QT-${label}-11-2026.csv (${rows.length} dòng)`);
}
fs.writeFileSync(path.join(OUT, 'DAP-AN.md'), `# Đáp án bộ hóa đơn mẫu (MẪU THỬ – KHÔNG CÓ GIÁ TRỊ)

Sinh bằng \`npm run samples:invoices\`. Nhà cung cấp, MST, thuốc, số lô đều hư cấu.

**Kiểm tra thứ tự:** 2 chữ số cuối của Số hóa đơn = số thứ tự file (file 07 → số HĐ kết thúc bằng 07; riêng file ${key.length ? key[key.length - 1].no : '12'} trùng với file 01).
Trong app: Sổ hóa đơn → Quét hóa đơn → **Quét hàng loạt** → chọn tất cả file trong thư mục này.

**Sổ Ngoại trú / Nội trú:** nhập 2 file trong \`quyet-toan/\` (Sổ hóa đơn → File quyết toán) trước khi quét – app tự xếp từng hóa đơn vào sổ ở cột "Sổ".

| # | File | Kiểu trình bày | Sổ | Nhà cung cấp | Số HĐ | Ngày HĐ | Số dòng | SL tổng | Tiền hàng | Thuế | Tổng thanh toán |
|---|---|---|---|---|---|---|---|---|---|---|---|
${key.map(k => `| ${k.no} | \`${k.file}\` | ${k.desc} | ${k.book === 'OPD' ? 'Ngoại trú' : 'Nội trú'} | ${k.inv.supplier} | \`${k.inv.invoiceNo}\` | ${dmy(k.inv.invoiceDate)} | ${k.inv.lines.length} | ${vn(qty(k.inv))} | ${vn(k.inv.subtotal)} | ${vn(k.inv.tax)} | **${vn(k.inv.total)}** |`).join('\n')}

## Chi tiết dòng hàng

${key.filter(k => !k.dup).map(k => `### ${k.no} · ${k.file}\n\n| # | Mã | Tên hàng | Lô | HSD | ĐVT | SL | Đơn giá | CK % | Thuế | Thành tiền |\n|---|---|---|---|---|---|---|---|---|---|---|\n${k.inv.lines.map((l, i) => `| ${i + 1} | ${l.code || '—'} | ${l.name} | ${l.lot} | ${dmy(l.expiry)} | ${l.unit} | ${vn(l.qty)} | ${vn(l.price)} | ${l.discount || 0} | ${l.taxRate}% | ${vn(l.amount)} |`).join('\n')}`).join('\n\n')}
`);
console.log(`\n${key.length} file → ${path.relative(ROOT, OUT)}  (đáp án: DAP-AN.md)\nẢnh + đáp án JSON cũng chép vào eval/samples/ocr/k*.png để npm run eval chấm theo kiểu.`);
