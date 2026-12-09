// npm run attack  –  chạy thử các kịch bản tấn công V-Pharma Hub NGAY TRÊN MÁY, không ảnh hưởng ai khác:
//   - KHÔNG đọc .env, xóa DATABASE_URL / POSTGRES_URL → luôn dùng SQLite tạm trong thư mục tạm của hệ điều hành (xóa khi xong);
//   - KHÔNG có khóa AI, fetch ra ngoài bị chặn → không gọi OpenAI / Gemini / Qwen / Neon / Vercel;
//   - gọi thẳng hàm GET / POST của api/*.js bằng new Request(…) (không mở cổng mạng), riêng C1 chạy tools/dev.mjs ở 127.0.0.1.
// Mỗi bước: "Tấn công" phải bị CHẶN; "Hợp lệ" (thao tác bình thường của khoa) phải vẫn CHẠY. Có bước LỌT / HỎNG → mã thoát 1.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-attack-'));

// ---------- chốt an toàn: không bao giờ chạm CSDL thật / dịch vụ ngoài ----------
for (const k of ['DATABASE_URL', 'POSTGRES_URL', 'VERCEL']) delete process.env[k];
for (const k of ['OPENAI_API_KEY', 'GEMINI_API_KEY', 'QWEN_API_KEY', 'LOCAL_AI_URL', 'LOCAL_AI_KEY', 'AI_OCR_PROVIDER', 'AI_STT_PROVIDER']) process.env[k] = '';
process.env.SQLITE_FILE = path.join(TMP, 'attack.db');
globalThis.fetch = async url => { throw new Error('attack-test: chặn kết nối ra ngoài tới ' + url); };
process.removeAllListeners('warning');
process.on('warning', w => { if (!(w.name === 'ExperimentalWarning' && /SQLite/i.test(w.message))) console.warn(`${w.name}: ${w.message}`); });

const imp = f => import(pathToFileURL(path.join(ROOT, 'api', f)).href);
const { db, now } = await imp('_db.js');
const d = await db();
if (d.kind !== 'sqlite' || path.resolve(d.file) !== path.resolve(process.env.SQLITE_FILE)) { console.error('✗ Không phải SQLite tạm – dừng.'); process.exit(2); }
const { hashPassword } = await imp('_auth.js');
const API = { auth: await imp('auth.js'), sync: await imp('sync.js'), drugs: await imp('drugs.js'), admin: await imp('admin.js'), ocr: await imp('ocr.js'), stt: await imp('stt.js'), health: await imp('health.js') };

// ---------- gọi API ----------
const HOST = 'app.test', BASE = `http://${HOST}`;
async function call(mod, method, { body, form, cookie, ip = '10.0.0.1', origin = BASE, ctype = 'application/json', qs = '' } = {}) {
  const headers = { host: HOST, 'x-real-ip': ip };
  if (origin) headers.origin = origin;
  if (cookie) headers.cookie = cookie;
  let b;
  if (form) b = form;
  else if (body !== undefined) { b = typeof body === 'string' ? body : JSON.stringify(body); if (ctype) headers['content-type'] = ctype; }
  const res = await API[mod][method](new Request(`${BASE}/api/${mod}${qs}`, { method, headers, body: b }));
  let data = null;
  try { data = JSON.parse(await res.text()); } catch { }
  return { status: res.status, data, res };
}
const PW = 'Thu-nghiem-2026';
async function login(user, ip = '10.0.0.1', password = PW) {
  const r = await call('auth', 'POST', { body: { action: 'login', facility: 'OCP2', username: user, password }, ip });
  return { ...r, cookie: (r.res.headers.get('set-cookie') || '').split(';')[0] };
}
const push = (cookie, rows, dev = 'attack-dev-01') => call('sync', 'POST', { cookie, body: { dev, rows } });
const srow = async (c, id) => (await d.all(`SELECT * FROM sync_rows WHERE facility = 'OCP2' AND coll = $1 AND id = $2`, [c, id]))[0];
const sdata = async (c, id) => { const r = await srow(c, id); return r ? JSON.parse(r.data || '{}') : null; };

// ---------- kết quả ----------
const out = [];
async function step(id, kind, name, fn) {
  let pass = false, note = '';
  try { const r = await fn(); pass = r === true || (r && r.pass); note = (r && r.note) || ''; }
  catch (e) { note = 'lỗi: ' + e.message; }
  out.push({ id, kind, name, pass, note });
}

// ---------- dựng dữ liệu thử ----------
const t = now();
const mkUser = async (id, username, role, name) => d.run(`INSERT INTO users (id, facility, username, name, role, title, store, pass_hash, must_change, active, created_at, updated_at)
  VALUES ($1, 'OCP2', $2, $3, $4, '', 'Y001', $5, 0, 1, $6, $6)`, [id, username, name, role, await hashPassword(PW), t]);
await mkUser('u_ad', 'ad01', 'admin', 'QT Thử');
await mkUser('u_tk', 'tk01', 'head', 'TK Thử');
await mkUser('u_d1', 'ds01', 'pharmacist', 'DS Một');
await mkUser('u_d2', 'ds02', 'pharmacist', 'DS Hai');
await mkUser('u_d3', 'ds03', 'pharmacist', 'DS Ba');
await mkUser('u_d4', 'ds04', 'pharmacist', 'DS Bốn');
const AD = (await login('ad01')).cookie, TK = (await login('tk01')).cookie, D1 = (await login('ds01')).cookie, D2 = (await login('ds02')).cookie;
await login('ds03', '10.0.0.33'); // máy quầy quen của DS03 (đã đăng nhập thành công từ IP này)
if (!AD || !TK || !D1 || !D2) { console.error('✗ Không đăng nhập được tài khoản thử.'); process.exit(2); }

// Thuốc trong danh mục chung + mặt hàng trên máy chủ (Trưởng khoa đưa lên)
const mkDrug = async code => (await call('drugs', 'POST', { cookie: TK, body: { action: 'create', drug: { code, name: 'Thuốc thử ' + code, category: 'otc', gtin: '', units: [{ name: 'Viên', factor: 1, price: 5000 }], defaultUnit: 'Viên' } } })).data.drug;
const drugA = await mkDrug('ATK001'), drugB = await mkDrug('ATK002');
const prod = dr => ({ id: 'pd_' + dr.id, code: dr.code, sap: dr.sap, gtin: dr.gtin, name: dr.name, strength: '', ingredient: '', category: dr.category, group: '', store: dr.store,
  units: dr.units, defaultUnit: dr.defaultUnit, active: true, drugId: dr.id, drugVersion: dr.version, stock: 100, lot: 'L1', expiry: '2027-12-31', minStock: 10, image: '' });
const pA = prod(drugA), pB = prod(drugB);
await push(TK, [{ c: 'products', id: pA.id, d: pA, sd: 100 }, { c: 'products', id: pB.id, d: pB, sd: 100 }]);
const today = new Date().toISOString();
const sale = { id: 's_atk1', code: 'ORD-20261130-Q1-0001', createdAt: today, paidAt: today, sellerId: 'DS01', sellerName: 'DS Một', customer: '', pid: '', items: [{ productId: pA.id, name: pA.name, qty: 1, price: 5000, total: 5000 }], total: 5000, payment: 'cash', status: 'paid', recon: 'pending' };
const sale2 = Object.assign({}, sale, { id: 's_atk2', code: 'ORD-20261130-Q1-0002' });
await push(D1, [{ c: 'sales', id: sale.id, d: sale }, { c: 'sales', id: sale2.id, d: sale2 }]);
const loan = (id, g, demo) => ({ id, group: g, line: 1, code: g + '/1', createdAt: today, createdBy: 'DS01', from: 'Y003', to: 'Y001', itemCode: 'ATK001', sap: 'ATK001', name: 'Thuốc thử', unit: 'Viên', qty: 5, returns: [], edits: [], ...(demo ? { demo: true } : {}) });
await push(D1, [{ c: 'loans', id: 'l_real', d: loan('l_real', 'VAY-20261130-001') }, { c: 'loans', id: 'l_demo', d: loan('l_demo', 'VAY-20261130-002', true) }]);
await push(TK, [
  { c: 'invoices', id: 'i_atk', d: { id: 'i_atk', book: 'OPD', supplier: 'NCC thử', invoiceNo: '0001', status: 'received', history: [] } },
  { c: 'settlements', id: 'qt_atk', d: { id: 'qt_atk', book: 'OPD', file: 'qt.csv', sheet: 'S1', part: 1, rows: [] } },
  { c: 'settings', id: 'bank', d: { v: { bin: '970415', account: '000111', owner: 'THU NGHIEM' } } },
  { c: 'seq', id: 'VAY20261130', d: { v: 2 } },
]);

// ================= A. MỨC CAO =================
await step('A1', 'Tấn công', 'Dược sĩ đổi giá / tên / mã vạch / ngừng bán thuốc qua api/sync', async () => {
  const bad = Object.assign({}, pA, { units: [{ name: 'Viên', factor: 1, price: 1 }], name: 'ĐÃ BỊ ĐỔI', gtin: '8934567890128', active: false });
  await push(D1, [{ c: 'products', id: pA.id, d: bad, sd: 0 }]);
  const s = await sdata('products', pA.id);
  return { pass: s.units[0].price === 5000 && s.name === pA.name && s.gtin === '' && s.active === true, note: `giá trên máy chủ ${s.units[0].price}đ, tên "${s.name}"` };
});
await step('A1', 'Tấn công', 'Dược sĩ xóa mặt hàng của danh mục (không có quyền catalog_edit)', async () => {
  await push(D1, [{ c: 'products', id: pA.id, x: 1 }]);
  const r = await srow('products', pA.id);
  return { pass: r && !+r.deleted, note: r && +r.deleted ? 'mặt hàng đã bị xóa' : 'mặt hàng còn' };
});
await step('A1', 'Hợp lệ', 'Dược sĩ bán hàng (trừ tồn) + sửa lô / HSD vẫn lưu được', async () => {
  const cur = await sdata('products', pA.id);
  const r0 = await srow('products', pA.id);
  await push(D1, [{ c: 'products', id: pA.id, d: Object.assign({}, cur, { stock: +r0.num - 3, lot: 'L2', expiry: '2028-01-31' }), sd: -3 }]);
  const r = await srow('products', pA.id), s = JSON.parse(r.data);
  return { pass: +r.num === +r0.num - 3 && s.lot === 'L2' && s.expiry === '2028-01-31', note: `tồn ${r0.num} → ${r.num}, lô ${s.lot}` };
});
await step('A1', 'Hợp lệ', 'Thuốc bị Trưởng khoa xóa → máy dược sĩ gửi lệnh bỏ mặt hàng vẫn được nhận', async () => {
  await call('drugs', 'POST', { cookie: TK, body: { action: 'delete', ids: [drugB.id] } });
  await push(D1, [{ c: 'products', id: pB.id, x: 1 }]);
  const r = await srow('products', pB.id);
  return { pass: r && +r.deleted === 1, note: r && +r.deleted ? 'đã bỏ' : 'chưa bỏ' };
});

await step('A2', 'Tấn công', 'Người có quyền Sổ vay xóa vĩnh viễn mã vay thật trên mọi máy', async () => {
  await push(D2, [{ c: 'loans', id: 'l_real', x: 1 }]);
  const r = await srow('loans', 'l_real');
  return { pass: r && !+r.deleted, note: r && +r.deleted ? `đã xóa, data còn lại: ${r.data}` : 'mã vay còn' };
});
await step('A2', 'Hợp lệ', '"Xóa dữ liệu mẫu" vẫn xóa được mã vay mẫu – và máy chủ giữ lại nội dung', async () => {
  await push(D2, [{ c: 'loans', id: 'l_demo', x: 1 }]);
  const r = await srow('loans', 'l_demo');
  return { pass: r && +r.deleted === 1 && JSON.parse(r.data).id === 'l_demo', note: r ? `deleted=${r.deleted}, data ${r.data.length} ký tự` : 'không thấy' };
});
await step('A2', 'Hợp lệ', 'Bỏ file quyết toán (xóa settlements) vẫn chạy', async () => {
  await push(D2, [{ c: 'settlements', id: 'qt_atk', x: 1 }]);
  const r = await srow('settlements', 'qt_atk');
  return { pass: r && +r.deleted === 1 };
});

await step('A3', 'Tấn công', 'Dược sĩ hủy đơn bán của người khác (không có quyền cancel_any)', async () => {
  await push(D2, [{ c: 'sales', id: sale.id, d: Object.assign({}, sale, { status: 'cancelled', cancelledBy: 'DS Hai', cancelReason: 'thử' }) }]);
  const s = await sdata('sales', sale.id);
  return { pass: s.status === 'paid', note: 'trạng thái trên máy chủ: ' + s.status };
});
await step('A3', 'Tấn công', 'Dược sĩ sửa tổng tiền đơn của người khác', async () => {
  await push(D2, [{ c: 'sales', id: sale2.id, d: Object.assign({}, sale2, { total: 1 }) }]);
  const s = await sdata('sales', sale2.id);
  return { pass: s.total === 5000, note: 'tổng trên máy chủ: ' + s.total };
});
await step('A3', 'Hợp lệ', 'Dược sĩ khác đánh dấu "Đã nhập OH/SAP" cho đơn đó vẫn được', async () => {
  await push(D2, [{ c: 'sales', id: sale2.id, d: Object.assign({}, await sdata('sales', sale2.id), { recon: 'done', reconAt: today, reconBy: 'DS Hai' }) }]);
  return (await sdata('sales', sale2.id)).recon === 'done';
});
await step('A3', 'Hợp lệ', 'Người bán tự hủy đơn của mình trong ngày vẫn được', async () => {
  await push(D1, [{ c: 'sales', id: sale.id, d: Object.assign({}, await sdata('sales', sale.id), { status: 'cancelled', cancelledAt: today, cancelledBy: 'DS Một', cancelReason: 'khách đổi ý' }) }]);
  return (await sdata('sales', sale.id)).status === 'cancelled';
});
await step('A3', 'Tấn công', 'Tạo đơn bán ghi tên người bán là người khác', async () => {
  const s = Object.assign({}, sale, { id: 's_atk3', code: 'ORD-20261130-Q1-0003', sellerId: 'TK01', sellerName: 'TK Thử', status: 'paid' });
  await push(D2, [{ c: 'sales', id: s.id, d: s }]);
  const x = await sdata('sales', s.id);
  return { pass: x && x.sellerId === 'DS02', note: 'người bán ghi trên máy chủ: ' + (x && x.sellerId) };
});
await step('A3', 'Tấn công', 'Ghi nhật ký giả mạo tên Trưởng khoa', async () => {
  await push(D2, [{ c: 'audit', id: 'a_fake', d: { id: 'a_fake', at: today, userId: 'TK01', user: 'TK Thử', action: 'Xóa mã vay', entity: 'Sổ vay', ref: '', detail: 'giả' } }]);
  const a = await sdata('audit', 'a_fake');
  return { pass: a && a.userId === 'DS02', note: 'nhật ký ghi người: ' + (a && a.userId) };
});

// Hàng ngoài danh mục ("Thêm hàng mới" ở Bán hàng): chỉ người có catalog_edit – Dược sĩ không còn nút, gọi thẳng api/sync cũng bị chặn
const spItem = { productId: '', code: 'DACBIET', sap: '', name: 'Hàng ngoài danh mục thử', lot: '', store: '', unit: 'Cái', factor: 1, qty: 1, price: 1000, listPrice: 1000, total: 1000, special: true, seller: '' };
await step('A5', 'Tấn công', 'Dược sĩ gọi thẳng api/sync tạo đơn bán có hàng ngoài danh mục', async () => {
  const s = Object.assign({}, sale, { id: 's_sp1', code: 'ORD-20261130-Q1-0011', sellerId: 'DS01', sellerName: 'DS Một', status: 'paid', items: [spItem], total: 1000 });
  const r = await push(D1, [{ c: 'sales', id: s.id, d: s }]);
  return { pass: !(await srow('sales', s.id)) && r.data.rejected === 1, note: 'máy chủ từ chối ' + r.data.rejected + ' bản ghi' };
});
await step('A5', 'Tấn công', 'Dược sĩ thêm dòng hàng ngoài danh mục vào đơn của chính mình', async () => {
  const s = Object.assign({}, sale, { id: 's_sp2', code: 'ORD-20261130-Q1-0012', status: 'paid' });
  await push(D1, [{ c: 'sales', id: s.id, d: s }]);
  await push(D1, [{ c: 'sales', id: s.id, d: Object.assign({}, s, { items: [...s.items, spItem], total: 6000 }) }]);
  const x = await sdata('sales', s.id);
  return { pass: x && x.items.length === 1 && x.total === 5000, note: 'số dòng trên máy chủ: ' + (x && x.items.length) };
});
await step('A5', 'Hợp lệ', 'Trưởng khoa bán hàng ngoài danh mục vẫn được', async () => {
  const s = Object.assign({}, sale, { id: 's_sp3', code: 'ORD-20261130-Q1-0013', status: 'paid', items: [spItem], total: 1000 });
  await push(TK, [{ c: 'sales', id: s.id, d: s }]);
  const x = await sdata('sales', s.id);
  return !!(x && x.items[0].special && x.sellerId === 'TK01');
});
await step('A5', 'Hợp lệ', 'Dược sĩ đánh dấu "Đã nhập OH/SAP" cho đơn có hàng ngoài danh mục của Trưởng khoa vẫn được', async () => {
  await push(D2, [{ c: 'sales', id: 's_sp3', d: Object.assign({}, await sdata('sales', 's_sp3'), { recon: 'done', reconAt: today, reconBy: 'DS Hai' }) }]);
  return (await sdata('sales', 's_sp3')).recon === 'done';
});

// ---------- A6. Sổ vay: gọi thẳng api/sync sửa nội dung (09/12/2026) ----------
// Khoa chọn: ai có quyền Sổ vay cũng sửa được nội dung mã vay (kể cả số lượng) – nhưng máy chủ ghi lại ai sửa gì, không gạch quá số vay,
// không sửa / bớt lần gạch sổ cũ, không đổi người tạo, không bỏ hủy, hủy phải có lý do.
const L = async id => sdata('loans', id);
await step('A6', 'Tấn công', 'Gạch sổ quá số lượng vay (vay 5, gạch 99)', async () => {
  const cur = await L('l_real');
  await push(D2, [{ c: 'loans', id: 'l_real', d: Object.assign({}, cur, { returns: [{ id: 'r_big', at: today, qty: 99, ref: '', by: 'DS Hai', note: '' }] }) }]);
  const s = await L('l_real');
  return { pass: (s.returns || []).length === 0, note: `số lần gạch trên máy chủ: ${(s.returns || []).length}` };
});
await step('A6', 'Hợp lệ', 'Gạch sổ một phần (2/5) vẫn lưu, máy chủ ghi tài khoản thực hiện', async () => {
  const cur = await L('l_real');
  await push(D1, [{ c: 'loans', id: 'l_real', d: Object.assign({}, cur, { confirmedAt: today, confirmedBy: 'Người cho vay', returns: [{ id: 'r_ok', at: today, qty: 2, ref: '4900001', by: 'DS Một', note: '' }] }) }]);
  const s = await L('l_real'), r = (s.returns || [])[0];
  return { pass: s.returns.length === 1 && r.qty === 2 && r.acctId === 'DS01', note: r ? `gạch ${r.qty}, tài khoản ${r.acctId}` : 'không có lần gạch' };
});
await step('A6', 'Tấn công', 'Sửa / bớt lần gạch sổ cũ (2 → 0) và xóa khỏi danh sách', async () => {
  const cur = await L('l_real');
  await push(D2, [{ c: 'loans', id: 'l_real', d: Object.assign({}, cur, { returns: [Object.assign({}, cur.returns[0], { qty: 0 })] }) }]);
  await push(D2, [{ c: 'loans', id: 'l_real', d: Object.assign({}, await L('l_real'), { returns: [] }) }]);
  const s = await L('l_real');
  return { pass: s.returns.length === 1 && s.returns[0].qty === 2, note: s.returns.map(r => r.qty).join(',') };
});
await step('A6', 'Tấn công', 'Sửa số lượng vay nhỏ hơn số đã gạch (5 → 1, đã gạch 2)', async () => {
  await push(D2, [{ c: 'loans', id: 'l_real', d: Object.assign({}, await L('l_real'), { qty: 1 }) }]);
  return { pass: (await L('l_real')).qty === 5, note: 'số lượng trên máy chủ: ' + (await L('l_real')).qty };
});
await step('A6', 'Hợp lệ', 'Dược sĩ khác sửa số lượng 5 → 6 vẫn được – máy chủ ghi tên người sửa + giá trị cũ → mới', async () => {
  await push(D2, [{ c: 'loans', id: 'l_real', d: Object.assign({}, await L('l_real'), { qty: 6 }) }]);
  const s = await L('l_real'), e = (s.edits || []).slice(-1)[0];
  return { pass: s.qty === 6 && e && e.byId === 'DS02' && /số lượng: 5 → 6/.test(e.what), note: e ? `${e.by}: ${e.what}` : 'không có dòng sửa' };
});
await step('A6', 'Tấn công', 'Sửa ghi chú nhưng ghi lịch sử giả tên Trưởng khoa (và không khai sửa gì)', async () => {
  const cur = await L('l_real');
  await push(D2, [{ c: 'loans', id: 'l_real', d: Object.assign({}, cur, { note: 'đổi lén', edits: [...cur.edits, { at: today, by: 'TK Thử', what: 'không có gì' }] }) }]);
  const s = await L('l_real'), fake = s.edits.some(e => e.by === 'TK Thử'), e = s.edits.slice(-1)[0];
  return { pass: s.note === 'đổi lén' && !fake && e.byId === 'DS02' && /ghi chú/.test(e.what), note: fake ? 'có dòng giả tên TK' : `${e.by}: ${e.what}` };
});
await step('A6', 'Tấn công', 'Đổi người tạo / giờ tạo mã vay', async () => {
  await push(D2, [{ c: 'loans', id: 'l_real', d: Object.assign({}, await L('l_real'), { createdBy: 'TK Thử', createdAt: '2020-01-01T00:00:00.000Z' }) }]);
  const s = await L('l_real');
  return { pass: s.createdBy !== 'TK Thử' && s.createdAt === today, note: `người tạo ${s.createdBy}, lúc ${s.createdAt}` };
});
await step('A6', 'Tấn công', 'Tạo mã vay mới ghi người tạo là người khác', async () => {
  await push(D2, [{ c: 'loans', id: 'l_who', d: loan('l_who', 'VAY-20261130-005') }]); // loan() ghi createdBy 'DS01'
  const s = await L('l_who');
  return { pass: s && s.createdById === 'DS02' && s.createdBy === 'DS Hai', note: s ? 'người tạo: ' + s.createdBy : 'không lưu được' };
});
await step('A6', 'Tấn công', 'Hủy thuốc trong mã vay không có lý do', async () => {
  await push(D2, [{ c: 'loans', id: 'l_who', d: Object.assign({}, await L('l_who'), { cancelled: true, cancelReason: '' }) }]);
  return { pass: !(await L('l_who')).cancelled };
});
await step('A6', 'Hợp lệ', 'Hủy có lý do vẫn được – người hủy do máy chủ ghi (không nhận tên máy gửi)', async () => {
  await push(D2, [{ c: 'loans', id: 'l_who', d: Object.assign({}, await L('l_who'), { cancelled: true, cancelReason: 'ghi nhầm', cancelledBy: 'TK Thử' }) }]);
  const s = await L('l_who');
  return { pass: s.cancelled && s.cancelledById === 'DS02', note: `hủy: ${s.cancelled}, người hủy ${s.cancelledBy}` };
});
await step('A6', 'Tấn công', 'Bỏ hủy / sửa thuốc đã hủy', async () => {
  await push(D1, [{ c: 'loans', id: 'l_who', d: Object.assign({}, await L('l_who'), { cancelled: false, qty: 50 }) }]);
  const s = await L('l_who');
  return { pass: s.cancelled === true && s.qty === 5, note: `hủy: ${s.cancelled}, SL ${s.qty}` };
});

// ---------- A7. Sổ hóa đơn: gọi thẳng api/sync sửa nội dung (09/12/2026) ----------
const I = async id => sdata('invoices', id);
await step('A7', 'Hợp lệ', 'Dược sĩ sửa hóa đơn chưa bàn giao (tổng tiền) vẫn được – máy chủ ghi lại đã đổi gì', async () => {
  await push(D1, [{ c: 'invoices', id: 'i_atk', d: Object.assign({}, await I('i_atk'), { total: 1200000 }) }]);
  const s = await I('i_atk'), h = s.history.slice(-1)[0];
  return { pass: s.total === 1200000 && h && h.byId === 'DS01' && /tổng tiền/.test(h.action), note: h ? `${h.by}: ${h.action}` : '' };
});
await step('A7', 'Hợp lệ', 'Bàn giao NVD vẫn được – dòng lịch sử ghi giả tên bị đổi thành người gửi', async () => {
  const cur = await I('i_atk');
  await push(D1, [{ c: 'invoices', id: 'i_atk', d: Object.assign({}, cur, { status: 'handed', nvdReceiver: 'NVD thử', nvdAt: today, history: [...cur.history, { at: today, by: 'TK Thử', action: 'Bàn giao NVD – NVD thử' }] }) }]);
  const s = await I('i_atk'), h = s.history.find(x => /Bàn giao/.test(x.action));
  return { pass: s.status === 'handed' && h && h.by === 'DS Một', note: h ? 'lịch sử ghi: ' + h.by : 'không có dòng bàn giao' };
});
await step('A7', 'Tấn công', 'Dược sĩ sửa số HĐ / tổng tiền / dòng hàng của hóa đơn đã bàn giao', async () => {
  await push(D2, [{ c: 'invoices', id: 'i_atk', d: Object.assign({}, await I('i_atk'), { invoiceNo: '9999', total: 1, lines: [{ name: 'thêm', qty: 1, amount: 1 }] }) }]);
  const s = await I('i_atk');
  return { pass: s.invoiceNo === '0001' && s.total === 1200000 && !(s.lines || []).length, note: `số HĐ ${s.invoiceNo}, tổng ${s.total}` };
});
await step('A7', 'Tấn công', 'Lùi trạng thái hóa đơn (đã bàn giao → đã nhận) để mở khóa', async () => {
  await push(D2, [{ c: 'invoices', id: 'i_atk', d: Object.assign({}, await I('i_atk'), { status: 'received' }) }]);
  return { pass: (await I('i_atk')).status === 'handed', note: 'trạng thái: ' + (await I('i_atk')).status };
});
await step('A7', 'Hợp lệ', 'Trưởng khoa sửa số HĐ sau bàn giao vẫn được – lịch sử ghi "số HĐ 0001 → 0002"', async () => {
  await push(TK, [{ c: 'invoices', id: 'i_atk', d: Object.assign({}, await I('i_atk'), { invoiceNo: '0002' }) }]);
  const s = await I('i_atk'), h = s.history.slice(-1)[0];
  return { pass: s.invoiceNo === '0002' && /số HĐ 0001 → 0002/.test(h.action) && h.byId === 'TK01', note: `${h.by}: ${h.action}` };
});
await step('A7', 'Hợp lệ', 'Dược sĩ đánh dấu "Đã nhập hệ thống" – người nhập do máy chủ ghi', async () => {
  await push(D2, [{ c: 'invoices', id: 'i_atk', d: Object.assign({}, await I('i_atk'), { status: 'entered', enteredBy: 'TK Thử', grNo: '5000123' }) }]);
  const s = await I('i_atk');
  return { pass: s.status === 'entered' && s.enteredBy === 'DS Hai' && s.grNo === '5000123', note: `${s.status}, người nhập ${s.enteredBy}` };
});
await step('A7', 'Tấn công', 'Dược sĩ hủy hóa đơn đã nhập hệ thống', async () => {
  await push(D2, [{ c: 'invoices', id: 'i_atk', d: Object.assign({}, await I('i_atk'), { status: 'cancelled', cancelReason: 'thử' }) }]);
  return { pass: (await I('i_atk')).status === 'entered' };
});
await step('A7', 'Hợp lệ', 'Hủy hóa đơn chưa bàn giao (có lý do) vẫn được', async () => {
  const inv = { id: 'i_atk2', book: 'OPD', supplier: 'NCC thử', invoiceNo: '0003', status: 'received', history: [] };
  await push(D1, [{ c: 'invoices', id: inv.id, d: inv }]);
  await push(D1, [{ c: 'invoices', id: inv.id, d: Object.assign({}, await I(inv.id), { status: 'cancelled', cancelReason: 'trả hàng' }) }]);
  const s = await I(inv.id);
  return { pass: s.status === 'cancelled' && s.cancelledBy === 'DS Một', note: `${s.status} · ${s.cancelledBy}` };
});
await step('A7', 'Tấn công', 'Bỏ hủy hóa đơn đã hủy (kể cả Trưởng khoa)', async () => {
  await push(TK, [{ c: 'invoices', id: 'i_atk2', d: Object.assign({}, await I('i_atk2'), { status: 'received' }) }]);
  return { pass: (await I('i_atk2')).status === 'cancelled' };
});

// Đăng nhập sai: kẻ tấn công ở IP 203.0.113.x
const tries = async (user, ip, n) => { const r = []; for (let i = 0; i < n; i++) { const x = await login(user, ip, 'Sai-mat-khau-' + i); r.push(x.status + ' ' + String(x.data && x.data.error || '').replace(/\d+ phút/, 'N phút')); } return r; };
await step('A4', 'Tấn công', 'Người ngoài nhập sai 5 lần → khóa được dược sĩ đang làm ở quầy', async () => {
  await tries('ds01', '203.0.113.1', 6);
  const r = await login('ds01', '10.0.0.21');
  return { pass: r.status === 200, note: 'dược sĩ đăng nhập từ quầy: ' + r.status };
});
await step('A4', 'Tấn công', 'Dò tên đăng nhập: tài khoản có thật / không có trả lời khác nhau', async () => {
  const a = await tries('ds04', '203.0.113.2', 6), b = await tries('khongco99', '203.0.113.3', 6);
  return { pass: JSON.stringify(a) === JSON.stringify(b), note: a.join(' | ') === b.join(' | ') ? 'giống nhau' : `có thật: ${a.map(x => x.slice(0, 3)).join(',')} · không có: ${b.map(x => x.slice(0, 3)).join(',')}` };
});
await step('A4', 'Tấn công', 'Dò mật khẩu từ nhiều IP (52 lần) → tài khoản phải tạm khóa với máy lạ', async () => {
  for (let k = 0; k < 13; k++) await tries('ds03', `198.51.100.${k + 1}`, 4);
  const r = await login('ds03', '198.51.100.200');
  return { pass: r.status === 423, note: 'mật khẩu đúng từ máy lạ: ' + r.status };
});
await step('A4', 'Hợp lệ', '…nhưng máy quầy quen của chính dược sĩ đó vẫn đăng nhập được', async () => {
  const r = await login('ds03', '10.0.0.33');
  return { pass: r.status === 200, note: 'đăng nhập từ máy quen: ' + r.status };
});

// ================= B. MỨC TRUNG BÌNH =================
await step('B1', 'Tấn công', 'Có Content-Security-Policy chặn script lạ (vercel.json + dev.mjs)', async () => {
  const v = fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'), dv = fs.readFileSync(path.join(ROOT, 'tools', 'dev.mjs'), 'utf8');
  const ok = /Content-Security-Policy/.test(v) && /script-src 'self'/.test(v) && /Content-Security-Policy/.test(dv);
  return { pass: ok, note: ok ? '' : 'chưa có CSP' };
});
await step('B1', 'Tấn công', 'Không còn script nội tuyến (onclick="…", <script> chèn vào trang) – điều kiện để CSP chặn được', async () => {
  const hits = [];
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).forEach(e => { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p); else if (/\.(js|html)$/.test(e.name)) { const s = fs.readFileSync(p, 'utf8'); const m = s.match(/\son[a-z]+="[^"]*"/g); if (m) hits.push(`${path.relative(ROOT, p)} ×${m.length}`); if (/<script>(?!<\/script>)/.test(s)) hits.push(path.relative(ROOT, p) + ' <script>'); } });
  walk(path.join(ROOT, 'app'));
  if (/<script>window\.VM_APP_API/.test(fs.readFileSync(path.join(ROOT, 'tools', 'dev.mjs'), 'utf8'))) hits.push('tools/dev.mjs chèn <script>');
  return { pass: !hits.length, note: hits.join(', ') };
});
await step('B1', 'Tấn công', 'Mã vay chứa HTML độc (<img onerror>) bị máy chủ từ chối', async () => {
  const g = '"><img src=x onerror=alert(1)>';
  await push(D1, [{ c: 'loans', id: 'l_xss', d: loan('l_xss', g) }]);
  const s = await sdata('loans', 'l_xss');
  return { pass: !s || s.group !== g, note: s ? 'đã lưu group độc' : 'bị từ chối' };
});

await step('B2', 'Tấn công', 'Đẩy bộ đếm mã chứng từ lên 999.999.999', async () => {
  await push(D1, [{ c: 'seq', id: 'VAY20261130', d: { v: 999999999 } }]);
  const r = await srow('seq', 'VAY20261130');
  return { pass: +r.num < 10000, note: 'bộ đếm trên máy chủ: ' + r.num };
});
await step('B2', 'Hợp lệ', 'Bộ đếm tăng bình thường (2 → 3) vẫn nhận', async () => {
  await push(D1, [{ c: 'seq', id: 'VAY20261130', d: { v: 3 } }]);
  const r = await srow('seq', 'VAY20261130');
  return { pass: +r.num === 3, note: 'bộ đếm: ' + r.num };
});
await step('B2', 'Tấn công', 'Gửi dữ liệu rác làm đầy CSDL (vượt hạn mức của cơ sở)', async () => {
  const used = +((await d.all(`SELECT SUM(LENGTH(data)) AS n FROM sync_rows WHERE facility = 'OCP2'`))[0].n || 0);
  await d.run(`DELETE FROM app_meta WHERE k LIKE 'quota:%'`); // bỏ số đã nhớ → máy chủ đếm lại ngay
  process.env.SYNC_QUOTA_BYTES = String(used + 100_000);
  const junk = n => ({ c: 'invoices', id: 'i_junk' + n, d: { id: 'i_junk' + n, note: 'x'.repeat(90_000) } });
  const r1 = await push(TK, [junk(1)]), r2 = await push(TK, [junk(2), junk(3)]);
  delete process.env.SYNC_QUOTA_BYTES;
  return { pass: r1.status === 200 && r2.status === 507, note: `lần 1: ${r1.status}, lần 2 (vượt): ${r2.status}` };
});

process.env.AI_OCR_PER_HOUR = '3'; process.env.AI_STT_PER_HOUR = '3';
await step('B3', 'Tấn công', 'Gọi AI đọc hóa đơn liên tục để đốt tiền khóa AI', async () => {
  const st = [];
  for (let i = 0; i < 5; i++) st.push((await call('ocr', 'POST', { cookie: D1, body: { image: 'data:image/png;base64,AAAA' } })).status);
  return { pass: st.includes(429), note: 'mã trả về: ' + st.join(',') };
});
await step('B3', 'Tấn công', 'Gọi AI giọng nói liên tục', async () => {
  const st = [];
  for (let i = 0; i < 5; i++) { const f = new FormData(); f.append('file', new Blob([new Uint8Array(100)], { type: 'audio/wav' }), 'a.wav'); st.push((await call('stt', 'POST', { cookie: D1, form: f })).status); }
  return { pass: st.includes(429), note: 'mã trả về: ' + st.join(',') };
});
await step('B3', 'Tấn công', 'api/ocr nhận dữ liệu không khai báo JSON', async () => {
  const r = await call('ocr', 'POST', { cookie: D2, body: JSON.stringify({ image: 'data:image/png;base64,AAAA' }), ctype: 'text/plain' });
  return { pass: r.status === 415, note: 'mã trả về: ' + r.status };
});
delete process.env.AI_OCR_PER_HOUR; delete process.env.AI_STT_PER_HOUR;

await step('B4', 'Tấn công', 'Đặt lại mật khẩu người khác mà không để lại dấu vết trong Nhật ký', async () => {
  const r = await call('admin', 'POST', { cookie: TK, body: { action: 'reset', id: 'u_d4' } });
  const rows = await d.all(`SELECT data FROM sync_rows WHERE facility = 'OCP2' AND coll = 'audit' AND id LIKE 'srv_%'`);
  const hit = rows.map(x => JSON.parse(x.data)).find(a => /ds04/i.test(a.detail + a.ref) && /mật khẩu/i.test(a.action));
  return { pass: r.status === 200 && !!hit, note: hit ? `"${hit.action}" – ${hit.user}` : 'không có dòng nhật ký' };
});

await step('B5', 'Tấn công', 'Tài khoản bị cắt quyền Sổ hóa đơn vẫn tải được toàn bộ hóa đơn qua api/sync', async () => {
  const p = await call('admin', 'POST', { cookie: AD, body: { action: 'perms', perms: { head: ['pos', 'loans', 'invoices', 'catalog', 'catalog_edit', 'dashboard', 'cancel_any', 'bank', 'settings', 'backup', 'users'], pharmacist: ['pos', 'loans', 'catalog'] } } });
  if (p.status !== 200) return { pass: false, note: 'không đổi được bảng quyền: ' + p.status };
  const r = await call('sync', 'GET', { cookie: D2, qs: '?r=0&c=&i=' });
  await call('admin', 'POST', { cookie: AD, body: { action: 'perms', perms: { head: ['pos', 'loans', 'invoices', 'catalog', 'catalog_edit', 'dashboard', 'cancel_any', 'bank', 'settings', 'backup', 'users'], pharmacist: ['pos', 'loans', 'invoices', 'catalog', 'dashboard', 'backup'] } } });
  const rows = (r.data && r.data.rows) || [];
  const inv = rows.filter(x => x.c === 'invoices' || x.c === 'settlements').length, bank = rows.some(x => x.c === 'settings' && x.id === 'bank');
  return { pass: r.status === 200 && inv === 0 && bank, note: `${inv} hóa đơn / file QT tải về được, TK ngân hàng ${bank ? 'có' : 'KHÔNG có'} (cần cho QR)` };
});

// ================= C. MỨC THẤP =================
await step('C1', 'Tấn công', 'Trang web lạ gọi máy chủ dev (DNS rebinding, Host lạ)', async () => {
  const child = spawn(process.execPath, [path.join(ROOT, 'tools', 'dev.mjs'), '--port', '8197', '--no-open'], {
    env: { ...process.env, DATABASE_URL: '', POSTGRES_URL: '', SQLITE_FILE: path.join(TMP, 'dev.db') }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    const port = await new Promise((ok, no) => {
      let buf = ''; const to = setTimeout(() => no(new Error('dev.mjs không chạy')), 20000);
      child.stdout.on('data', c => { buf += c; const m = /127\.0\.0\.1:(\d+)\//.exec(buf); if (m) { clearTimeout(to); ok(+m[1]); } });
      child.on('exit', () => no(new Error('dev.mjs thoát')));
    });
    const get = (p, host) => new Promise((ok, no) => http.get({ host: '127.0.0.1', port, path: p, headers: { host } }, r => { r.resume(); ok(r.statusCode); }).on('error', no));
    const evil = await get('/', 'evil.example:' + port), good = await get('/', '127.0.0.1:' + port);
    return { pass: evil >= 400 && good === 200, note: `Host lạ → ${evil}, Host đúng → ${good}` };
  } finally { child.kill(); }
});
await step('C1', 'Tấn công', 'dev.mjs so đường dẫn có dấu phân cách (thư mục "app-…" cạnh app/ không bị lộ)', async () => {
  const s = fs.readFileSync(path.join(ROOT, 'tools', 'dev.mjs'), 'utf8');
  return { pass: /startsWith\(APP \+ path\.sep\)/.test(s), note: '' };
});
await step('C2', 'Tấn công', 'api/health lộ nhà cung cấp / mô hình AI cho người chưa đăng nhập', async () => {
  const anon = await call('health', 'GET', {}), me = await call('health', 'GET', { cookie: D1 });
  return { pass: anon.status === 200 && !('providers' in (anon.data || {})) && me.data && 'providers' in me.data, note: anon.data && 'providers' in anon.data ? 'người lạ thấy danh sách nhà cung cấp' : '' };
});

// ---------- in kết quả ----------
const bad = out.filter(x => !x.pass);
console.log('\nV-Pharma Hub – kiểm thử tấn công trên máy (SQLite tạm, không gọi dịch vụ ngoài)\n');
for (const x of out) {
  const tag = x.pass ? (x.kind === 'Tấn công' ? 'CHẶN ✓' : 'CHẠY ✓') : (x.kind === 'Tấn công' ? 'LỌT  ✗' : 'HỎNG ✗');
  console.log(`${tag}  ${x.id}  [${x.kind}] ${x.name}${x.note ? `\n              → ${x.note}` : ''}`);
}
console.log(`\n${out.length - bad.length}/${out.length} bước đạt. ${bad.length ? bad.length + ' bước LỌT / HỎNG.' : 'Không bước nào lọt.'}`);
try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { }
process.exit(bad.length ? 1 : 0);
