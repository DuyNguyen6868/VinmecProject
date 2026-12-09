// /api/sync – đồng bộ dữ liệu nghiệp vụ (đơn bán, sổ vay, hóa đơn, tồn kho, nhật ký, cài đặt chung) giữa các máy cùng cơ sở.
//   GET  ?r=<rev>&c=<coll>&i=<id>   → { rows:[{c,id,d}|{c,id,x:1}], cur:{r,c,i}, more, head }   bản ghi đổi sau con trỏ (r, c, i)
//   POST { dev, rows:[{c,id,d,sd}|{c,id,x:1}] } → { rows (bản đã gộp trên máy chủ), renamed:{mã cũ: mã mới}, dupCounter, head }
// Quy tắc gộp (máy gửi sau thắng theo từng bản ghi), trừ:
//   - products: tồn kho cộng dồn chênh lệch `sd` của từng máy (2 quầy cùng bán 1 thuốc không mất lượt trừ kho);
//   - loans.returns / loans.edits / invoices.history: nối thêm, không ghi đè (2 người gạch sổ cùng lúc không mất lần nào);
//   - seq: lấy số lớn nhất; audit: chỉ thêm, không sửa.
//   - Mã vay mới trùng mã vay do MÁY KHÁC tạo (2 máy cùng tạo VAY-…-001 trước khi kịp đồng bộ) → máy chủ cấp số tiếp theo.
// Kiểm tra trên máy chủ (30/11/2026, sau buổi thử tấn công – tools/attack-test.mjs, npm run attack):
//   - products: thông tin gốc (giá, tên, mã vạch, ĐVT…) luôn lấy từ danh mục chung (bảng drugs) theo drugId; người không có
//     catalog_edit chỉ đổi được tồn / lô / HSD / tồn tối thiểu, không tạo / xóa được mặt hàng ngoài danh mục;
//   - xóa đơn bán / sổ vay / hóa đơn: chỉ bản ghi mẫu (demo – "Xóa dữ liệu mẫu"); khôi phục / đặt lại app không gửi lệnh xóa; xóa luôn GIỮ nội dung (khôi phục được);
//   - sales: chỉ người bán (trong ngày) hoặc người có cancel_any sửa / hủy đơn; người khác chỉ đánh dấu đối soát; đơn mới mang tên người gửi;
//   - audit mới mang tên người gửi; seq không nhảy quá 1.000 số / lần; mã vay chỉ gồm ký tự an toàn; hạn mức dung lượng mỗi cơ sở;
//   - GET chỉ trả đơn bán / sổ vay / hóa đơn cho người có quyền đọc loại đó.
import { json, fail, check } from './_lib.js';
import { db, now } from './_db.js';
import { requireUser, can } from './_auth.js';
import { loadAll } from './drugs.js';

const ARR = ['sales', 'loans', 'invoices', 'settlements', 'loanCatalog', 'products', 'audit'];
const COLLS = new Set([...ARR, 'settings', 'seq']);
const ID = /^[A-Za-z0-9_.:-]{1,120}$/;
const DEV = /^[A-Za-z0-9_-]{6,64}$/;
const MAX_ROW = 300_000, MAX_ROWS = 400, PAGE_ROWS = 1000, PAGE_BYTES = 2_500_000;
const UNION = { loans: ['returns', 'edits'], invoices: ['history'] };
// Quyền theo loại dữ liệu (api/_perms.js). Mặt hàng / nhật ký / bộ đếm: mọi người đã đăng nhập (bán hàng làm đổi tồn kho).
const COLL_PERM = { sales: ['pos'], loans: ['loans'], invoices: ['invoices'], settlements: ['invoices'], loanCatalog: ['loans'] }; // settlements = file quyết toán (mỗi sheet một bản ghi); loanCatalog = danh mục thuốc vay (chia phần)
const SETTING_PERM = { bank: ['bank'], suppliers: ['invoices', 'settings'], transfer: ['loans', 'settings'] };
const allowed = (u, c, id) => (COLL_PERM[c] || (c === 'settings' ? SETTING_PERM[id] || ['settings'] : null) || [null]).some(p => !p || can(u, p));
// Quyền ĐỌC: như quyền ghi, thêm Tổng quan (dashboard đếm doanh thu / mã vay / hóa đơn). Cài đặt, mặt hàng, nhật ký, bộ đếm: ai cũng đọc
// (Bán hàng cần tài khoản ngân hàng để hiện QR, Sổ vay cần danh sách kho…).
const READ_PERM = { sales: ['pos', 'dashboard'], loans: ['loans', 'dashboard'], invoices: ['invoices', 'dashboard'], settlements: ['invoices'], loanCatalog: ['loans'] };
const readable = (u, c) => !READ_PERM[c] || READ_PERM[c].some(p => can(u, p));
const scopeOf = u => Object.keys(READ_PERM).filter(c => readable(u, c)).join(',');

const MASTER = ['code', 'sap', 'gtin', 'name', 'strength', 'ingredient', 'category', 'group', 'store', 'units', 'defaultUnit', 'active']; // = MASTER trong app/assets/js/core/drugs.js
const NO_DELETE = new Set(['sales', 'loans', 'invoices']); // "Hủy, không xóa" – chỉ xóa được bản ghi mẫu (Xóa dữ liệu mẫu) (khôi phục / đặt lại app không gửi lệnh xóa nên không cần ngoại lệ)
const RECON = new Set(['recon', 'reconAt', 'reconBy']);    // đối soát OH/SAP: ai có quyền Bán hàng cũng đánh dấu được cho đơn của người khác
const SAFE_CODE = /^[A-Za-z0-9_.\/:-]{1,80}$/;             // mã vay / mã dòng vay: không chứa HTML
const SEQ_STEP = 1000, SEQ_NEW_MAX = 100_000;
const QUOTA_BYTES = () => +process.env.SYNC_QUOTA_BYTES || 300e6; // Neon gói Free 0,5 GB
const vnDay = iso => { const t = new Date(iso); return isNaN(t) ? '' : t.toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }); };
const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
const parse = s => { try { return JSON.parse(s || '{}') || {}; } catch { return {}; } };

/** Dung lượng đang dùng của cơ sở: đếm chính xác ≤ 1 lần / 10 phút (app_meta), giữa các lần đó cộng dồn phần gửi lên (ước lượng dư, không thiếu). */
async function quotaOk(d, fac, incoming) {
  const k = 'quota:' + fac;
  let q = parse(((await d.all(`SELECT v FROM app_meta WHERE k = $1`, [k]))[0] || {}).v);
  if (!(q.at > Date.now() - 10 * 6e4) || !Number.isFinite(q.bytes)) {
    q = { bytes: +(((await d.all(`SELECT SUM(LENGTH(data)) AS n FROM sync_rows WHERE facility = $1`, [fac]))[0] || {}).n || 0), at: Date.now() };
  }
  if (q.bytes + incoming > QUOTA_BYTES()) return false;
  q.bytes += incoming;
  await d.run(`INSERT INTO app_meta (k, v) VALUES ($1, $2) ON CONFLICT (k) DO UPDATE SET v = excluded.v`, [k, JSON.stringify(q)]);
  return true;
}

// Đơn bán gửi lên có dòng hàng ngoài danh mục (special) mà bản trên máy chủ chưa có? (sửa / hủy đơn cũ đã có dòng đó thì không tính)
const specialKeys = s => (Array.isArray(s && s.items) ? s.items : []).filter(i => i && i.special).map(i => JSON.stringify([i.name, i.unit, i.qty, i.price]));
function addsSpecial(dd, live) {
  const had = specialKeys(live);
  return specialKeys(dd).some(k => { const j = had.indexOf(k); if (j < 0) return true; had.splice(j, 1); return false; });
}

// ---------- Sổ vay / Sổ hóa đơn: kiểm tra theo từng thao tác (09/12/2026) ----------
// Trước đó máy chủ chỉ hỏi "có quyền Sổ vay / Sổ hóa đơn không" rồi nhận nguyên bản ghi → gọi thẳng api/sync sửa được số lượng,
// gạch sổ quá số vay, bỏ hủy, ghi lịch sử giả tên người khác, sửa số HĐ / tổng tiền của hóa đơn đã bàn giao mà không để lại dấu vết.
const sv = v => v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
const short = v => { const s = sv(v); return s ? (s.length > 40 ? s.slice(0, 40) + '…' : s) : '(trống)'; };
const SKEW = 5 * 6e4;
// Giờ do máy gửi lên: máy có thể làm việc ngoại tuyến nên giữ giờ của máy, trừ khi sai dạng / ở tương lai → giờ máy chủ
const clampAt = v => { const x = Date.parse(v); return typeof v === 'string' && Number.isFinite(x) && x <= Date.now() + SKEW ? v : new Date().toISOString(); };
// Dòng mới = chưa có trên máy chủ. So theo khóa ổn định (id, hoặc giờ + nội dung) – không theo cả JSON, vì máy chủ đã đóng dấu thêm trường
// (by / acct…) nên bản cũ máy gửi lại sẽ khác JSON mà vẫn là cùng một dòng.
const newEntries = (arr, old, key) => { const have = new Set((Array.isArray(old) ? old : []).map(key)); return (Array.isArray(arr) ? arr : []).filter(e => !have.has(key(e))); };
const retKey = r => r && r.id ? 'i:' + r.id : 'r:' + sv(r && r.at) + '|' + sv(r && r.qty) + '|' + sv(r && r.ref);
const histKey = h => sv(h && h.at) + '|' + sv(h && h.action);
const okQty = n => Number.isInteger(n) && n >= 1 && n <= 9_999_999;

// Trường nội dung của 1 dòng vay: ai có quyền Sổ vay cũng sửa được (khoa chọn 09/12/2026), nhưng mọi thay đổi do MÁY CHỦ ghi vào `edits`
const LOAN_FIELDS = { qty: 'số lượng', unit: 'ĐVT', name: 'tên thuốc', itemCode: 'mã hàng', sap: 'mã SAP', lot: 'số lô', expiry: 'hạn dùng', note: 'ghi chú', from: 'kho xuất', to: 'kho nhận', borrower: 'người vay', lender: 'người cho vay' };
const LOAN_FIXED = ['group', 'line', 'code', 'createdAt', 'createdBy', 'createdById', 'demo']; // không đổi sau khi tạo
const loanVal = (o, k) => k === 'expiry' ? sv(o[k]).slice(0, 10) : sv(o[k]);

function vetLoan(dd, live, user) {
  const me = String(user.username || '').toUpperCase(), t = new Date().toISOString();
  if (!okQty(dd.qty) && !(live && dd.qty === live.qty)) return false; // dữ liệu cũ lệch dạng: chỉ chặn khi đổi số lượng
  if (live && live.cancelled) return false;                        // đã hủy: khóa hẳn, không bỏ hủy
  if (live) LOAN_FIXED.forEach(k => { if (k in live) dd[k] = live[k]; else delete dd[k]; });
  else { dd.createdBy = user.name; dd.createdById = me; dd.createdAt = clampAt(dd.createdAt); }
  // Xác nhận giao: đã có thì giữ nguyên; mới ghi thì giờ không ở tương lai (tên người cho vay do dược sĩ gõ – giữ)
  if (live && live.confirmedAt) { dd.confirmedAt = live.confirmedAt; dd.confirmedBy = live.confirmedBy; }
  else if (dd.confirmedAt) { dd.confirmedAt = clampAt(dd.confirmedAt); dd.confirmedAcct = user.name; }
  // Gạch sổ: lần cũ giữ nguyên (không sửa / bớt được), lần mới phải có số lượng hợp lệ, máy chủ ghi tài khoản thực hiện
  const oldR = Array.isArray(live && live.returns) ? live.returns : [];
  const byId = new Map(oldR.filter(r => r && r.id).map(r => [r.id, r]));
  const sent = (Array.isArray(dd.returns) ? dd.returns : []).map(r => (r && r.id && byId.has(r.id) ? byId.get(r.id) : r));
  const fresh = newEntries(sent, oldR, retKey);
  for (const r of fresh) {
    if (!r || typeof r !== 'object' || !okQty(r.qty)) return false;
    r.at = clampAt(r.at); r.acct = user.name; r.acctId = me;
    if (!sv(r.by).trim()) r.by = user.name;
  }
  dd.returns = [...oldR, ...fresh];
  if (dd.returns.reduce((a, r) => a + (+r.qty || 0), 0) > dd.qty && (fresh.length || !live || dd.qty !== live.qty)) return false; // gạch quá số vay / sửa SL nhỏ hơn số đã gạch
  // Hủy: bắt buộc lý do, không hủy dòng đã gạch sổ; người + giờ hủy do máy chủ ghi
  if (dd.cancelled) {
    if (!sv(dd.cancelReason).trim() || dd.returns.length) return false;
    dd.cancelledBy = user.name; dd.cancelledById = me; dd.cancelledAt = live ? t : clampAt(dd.cancelledAt);
  }
  // Lịch sử sửa: dòng đã có trên máy chủ → bỏ dòng "sửa" do máy gửi (có thể ghi sai / giả tên), máy chủ tự ghi đúng cái đã đổi
  const oldE = Array.isArray(live && live.edits) ? live.edits : [];
  if (live) {
    const diff = Object.keys(LOAN_FIELDS).filter(k => loanVal(live, k) !== loanVal(dd, k));
    dd.edits = oldE.slice();
    if (diff.length) dd.edits.push({ at: t, by: user.name, byId: me, srv: 1, what: diff.map(k => `${LOAN_FIELDS[k]}: ${short(loanVal(live, k))} → ${short(loanVal(dd, k))}`).join(' · ') });
  } else {
    dd.edits = (Array.isArray(dd.edits) ? dd.edits : []).filter(e => e && typeof e === 'object').map(e => Object.assign({}, e, { at: clampAt(e.at), by: user.name, byId: me }));
  }
  return true;
}

// Hóa đơn: trạng thái chỉ đi tới (riêng "đã nhận HĐ" → "chưa có HĐ" được lùi như trên form); đã bàn giao NVD / đã nhập hệ thống thì khóa
// nội dung (số HĐ, NCC, tiền, dòng hàng…) – chỉ người có quyền cancel_any (mặc định Trưởng khoa) mở được, và máy chủ ghi lại đã đổi gì.
const INV_RANK = { no_invoice: 0, received: 1, handed: 2, entered: 3 };
const INV_LOCK = { book: 'sổ', receivedAt: 'ngày hàng về', supplier: 'NCC', sellerTax: 'MST', invoiceSymbol: 'ký hiệu', invoiceNo: 'số HĐ', invoiceDate: 'ngày HĐ',
  subtotal: 'tiền hàng', tax: 'thuế', total: 'tổng tiền', totalQty: 'SL tổng', itemCount: 'số mặt hàng', lines: 'dòng hàng' };
const LINE_KEYS = ['code', 'name', 'country', 'lot', 'expiry', 'unit', 'qty', 'price', 'discount', 'taxRate', 'amount']; // bỏ pid / pidBy (ghép tên thuốc – không phải số liệu hóa đơn)
const invVal = (o, k) => k === 'lines' ? JSON.stringify((Array.isArray(o.lines) ? o.lines : []).map(l => LINE_KEYS.map(f => sv(l && l[f])))) : sv(o[k]);

function vetInvoice(dd, live, user) {
  const me = String(user.username || '').toUpperCase(), t = new Date().toISOString(), boss = can(user, 'cancel_any');
  if (dd.status != null && dd.status !== 'cancelled' && !(dd.status in INV_RANK)) return false;
  // Lịch sử: dòng mới do máy gửi luôn mang tên người đang đăng nhập (không ghi giả tên người khác)
  const oldH = Array.isArray(live && live.history) ? live.history : [];
  const fresh = newEntries(dd.history, oldH, histKey).filter(h => h && typeof h === 'object').map(h => Object.assign({}, h, { at: clampAt(h.at), by: user.name, byId: me }));
  dd.history = [...oldH, ...fresh];
  if (!live) {
    dd.createdBy = user.name; dd.createdById = me; dd.createdAt = clampAt(dd.createdAt);
    if (dd.status === 'cancelled') { if (!sv(dd.cancelReason).trim()) return false; dd.cancelledBy = user.name; dd.cancelledAt = clampAt(dd.cancelledAt); }
    if (dd.status === 'entered') { dd.enteredBy = user.name; dd.enteredAt = clampAt(dd.enteredAt); }
    return true;
  }
  if (live.status === 'cancelled') return false;                   // đã hủy: khóa hẳn, không bỏ hủy
  ['createdAt', 'createdBy', 'createdById', 'demo'].forEach(k => { if (k in live) dd[k] = live[k]; else delete dd[k]; });
  const from = live.status in INV_RANK ? INV_RANK[live.status] : 1;
  if (dd.status === 'cancelled') {
    if (!sv(dd.cancelReason).trim()) return false;
    if (live.status === 'entered' && !boss) return false;           // đã nhập hệ thống: chỉ Trưởng khoa hủy được
    dd.cancelledBy = user.name; dd.cancelledById = me; dd.cancelledAt = t;
  } else if (dd.status != null) {
    const to = INV_RANK[dd.status];
    if (to < from && !(live.status === 'received' && dd.status === 'no_invoice') && !boss) return false; // không lùi trạng thái
    if (dd.status === 'entered' && live.status !== 'entered') { dd.enteredBy = user.name; dd.enteredAt = t; }
    if (dd.status === 'entered' && live.status === 'entered') { dd.enteredBy = live.enteredBy; dd.enteredAt = live.enteredAt; }
  }
  const diff = Object.keys(INV_LOCK).filter(k => invVal(live, k) !== invVal(dd, k));
  if (diff.length && from >= INV_RANK.handed && !boss) return false; // đã bàn giao NVD / đã nhập: khóa nội dung
  if (diff.length) dd.history.push({ at: t, by: user.name, byId: me, srv: 1, action: 'Thay đổi: ' + diff.map(k => k === 'lines' ? 'dòng hàng' : `${INV_LOCK[k]} ${short(live[k])} → ${short(dd[k])}`).join(' · ') });
  return true;
}

/**
 * Kiểm tra + chuẩn hóa 1 bản ghi gửi lên theo quyền của người gửi. Sửa x.d tại chỗ (đóng dấu người gửi, lấy thông tin thuốc gốc).
 * → true (nhận) / false (từ chối: trả về bản trên máy chủ, máy gửi tự lấy lại).
 */
function vet(x, user, prev, drugs) {
  if (!allowed(user, x.c, x.id)) return false;
  const live = prev && !+prev.deleted ? parse(prev.data) : null, me = String(user.username || '').toUpperCase();
  const editor = can(user, 'catalog_edit');
  if (x.x) {
    if (!live || x.c === 'audit') return true; // không có gì để xóa (nhật ký không bao giờ bị xóa – bỏ qua ở dưới)
    if (x.c === 'products') return editor || !!live.demo || !!(live.drugId && !drugs.has(live.drugId)); // thuốc đã bị xóa khỏi danh mục chung → máy dược sĩ bỏ theo
    if (NO_DELETE.has(x.c)) return !!live.demo;
    return true;
  }
  const dd = x.d;
  if (x.c === 'products') {
    if (!editor && live && live.drugId) dd.drugId = live.drugId; // dược sĩ không đổi được mặt hàng sang thuốc khác
    const dr = dd.drugId && drugs.get(dd.drugId);
    if (dr) { MASTER.forEach(k => { dd[k] = k === 'units' ? dr.units.map(u => ({ ...u })) : dr[k]; }); dd.drugVersion = dr.version; return true; }
    if (editor) return true;
    if (dd.drugId || !live) return false; // thuốc không có / đã xóa trong danh mục chung, hoặc mặt hàng mới ngoài danh mục → cần catalog_edit
    MASTER.forEach(k => { if (k in live) dd[k] = live[k]; else delete dd[k]; }); // mặt hàng cũ chỉ có trên máy chủ: giữ thông tin gốc
    return true;
  }
  if (x.c === 'sales') {
    if (!editor && addsSpecial(dd, live)) return false; // hàng ngoài danh mục ("Thêm hàng mới") chỉ người có catalog_edit được bán (30/11/2026)
    if (!live) { dd.sellerId = me; dd.sellerName = user.name; return true; } // đơn mới: người bán = người đang đăng nhập
    if (can(user, 'cancel_any')) return true;
    dd.sellerId = live.sellerId; dd.sellerName = live.sellerName;
    if (live.sellerId === me) return !(dd.status === 'cancelled' && live.status !== 'cancelled' && vnDay(live.paidAt || live.createdAt) !== vnDay(new Date().toISOString()));
    const keys = new Set([...Object.keys(live), ...Object.keys(dd)]);
    return [...keys].every(k => RECON.has(k) || same(live[k], dd[k])); // đơn của người khác: chỉ được đánh dấu đối soát
  }
  if (x.c === 'loans') return SAFE_CODE.test(String(dd.group || dd.code || '')) && (!dd.code || SAFE_CODE.test(String(dd.code))) && vetLoan(dd, live, user);
  if (x.c === 'invoices') return vetInvoice(dd, live, user);
  if (x.c === 'audit') { dd.userId = me; dd.user = user.name; return true; }
  if (x.c === 'seq') return prev ? dd.v <= +prev.num + SEQ_STEP : dd.v <= SEQ_NEW_MAX;
  return true;
}

const keyOf = x => x && typeof x === 'object' && x.id ? 'i:' + x.id : 'j:' + JSON.stringify(x);
function union(client, server) {
  const out = Array.isArray(client) ? client.slice() : [], have = new Set(out.map(keyOf));
  (Array.isArray(server) ? server : []).forEach(x => { const k = keyOf(x); if (!have.has(k)) { have.add(k); out.push(x); } });
  if (out.every(x => x && typeof x.at === 'string')) out.sort((a, b) => a.at.localeCompare(b.at));
  return out;
}
const loanGroup = d => String(d.group || d.code || '');

function outRow(r) {
  if (+r.deleted) return { c: r.coll, id: r.id, x: 1 };
  let d;
  try { d = JSON.parse(r.data); } catch { d = {}; }
  if (r.coll === 'products') d.stock = +r.num;
  if (r.coll === 'seq') d = { v: +r.num };
  return { c: r.coll, id: r.id, d };
}

// Đọc nhiều bản ghi theo (coll, id) – mỗi loại một câu IN (…)
async function load(d, fac, pairs) {
  const by = new Map();
  pairs.forEach(([c, id]) => { if (!by.has(c)) by.set(c, new Set()); by.get(c).add(id); });
  const out = new Map();
  for (const [c, ids] of by) {
    const list = [...ids];
    for (let k = 0; k < list.length; k += 200) {
      const part = list.slice(k, k + 200);
      const rows = await d.all(`SELECT coll, id, data, num, deleted, rev, dev, grp FROM sync_rows WHERE facility = $1 AND coll = $2 AND id IN (${part.map((_, i) => '$' + (i + 3)).join(', ')})`, [fac, c, ...part]);
      rows.forEach(r => out.set(r.coll + '/' + r.id, r));
    }
  }
  return out;
}

export async function GET(req) {
  const r = await requireUser(req);
  if (r.res) return r.res;
  try {
    const u = new URL(req.url), d = await db(), fac = r.user.facility;
    const since = Math.max(0, parseInt(u.searchParams.get('r'), 10) || 0);
    const ac = String(u.searchParams.get('c') || '').slice(0, 40), ai = String(u.searchParams.get('i') || '').slice(0, 120);
    const head = +(((await d.all(`SELECT rev FROM sync_head WHERE facility = $1`, [fac]))[0] || {}).rev || 0);
    // Máy chủ bị làm lại cơ sở dữ liệu (rev nhỏ hơn con trỏ của máy) → máy phải tải lại từ đầu
    if (since > head) return json({ reset: true, rows: [], cur: { r: 0, c: '', i: '' }, more: false, head });
    const rows = await d.all(`SELECT coll, id, data, num, deleted, rev FROM sync_rows WHERE facility = $1
        AND (rev > $2 OR (rev = $2 AND (coll > $3 OR (coll = $3 AND id > $4)))) ORDER BY rev, coll, id LIMIT ${PAGE_ROWS + 1}`, [fac, since, ac, ai]);
    const out = [];
    let bytes = 0, n = 0, cur = { r: since, c: ac, i: ai };
    for (const row of rows.slice(0, PAGE_ROWS)) {
      const show = readable(r.user, row.coll); // loại không có quyền đọc: bỏ qua nhưng con trỏ vẫn đi tiếp
      const size = show ? String(row.data || '').length + 80 : 0;
      if (out.length && bytes + size > PAGE_BYTES) break;
      bytes += size; n++;
      if (show) out.push(outRow(row));
      cur = { r: +row.rev, c: row.coll, i: row.id };
    }
    // scope: các loại được đọc – đổi (VD vừa được cấp quyền Sổ hóa đơn) thì máy tải lại từ đầu để nhận phần trước đây bị bỏ qua
    return json({ rows: out, cur, more: n < rows.length, head, scope: scopeOf(r.user) });
  } catch (e) {
    console.error('sync', e);
    return fail(e.status || 500, e.status ? e.message : 'Không tải được dữ liệu đồng bộ. Thử lại sau ít phút.');
  }
}

export async function POST(req) {
  const badReq = check(req, 4_400_000);
  if (badReq) return badReq;
  if (!/^application\/json/i.test(req.headers.get('content-type') || '')) return fail(415, 'Dữ liệu phải là JSON.');
  const r = await requireUser(req);
  if (r.res) return r.res;
  let body;
  try { body = await req.json(); } catch { return fail(400, 'Dữ liệu gửi lên không phải JSON.'); }
  const dev = String((body && body.dev) || '');
  if (!DEV.test(dev)) return fail(400, 'Thiếu mã máy.');
  const list = Array.isArray(body.rows) ? body.rows : [];
  if (list.length > MAX_ROWS) return fail(413, `Tối đa ${MAX_ROWS} bản ghi mỗi lần.`);
  // Kiểm tra từng bản ghi
  const rows = [], seen = new Set();
  for (const x of list) {
    const c = x && x.c, id = x && String(x.id || '');
    if (!COLLS.has(c) || !ID.test(id)) return fail(400, 'Bản ghi không hợp lệ.');
    const k = c + '/' + id;
    if (seen.has(k)) continue;
    seen.add(k);
    if (x.x) { rows.push({ c, id, x: true }); continue; }
    const d = x.d;
    if (!d || typeof d !== 'object' || Array.isArray(d)) return fail(400, `Bản ghi ${k} không hợp lệ.`);
    if (ARR.includes(c) && String(d.id) !== id) return fail(400, `Bản ghi ${k} không khớp mã.`);
    if ((c === 'settings' || c === 'seq') && !('v' in d)) return fail(400, `Bản ghi ${k} thiếu giá trị.`);
    if (c === 'seq' && !(Number.isInteger(d.v) && d.v >= 0 && d.v < 1e9)) return fail(400, `Bộ đếm ${id} không hợp lệ.`);
    const text = JSON.stringify(d);
    if (text.length > MAX_ROW) return fail(413, `Bản ghi ${k} quá lớn.`);
    const sd = Math.round(Number(x.sd) || 0);
    if (Math.abs(sd) > 1e9) return fail(400, `Chênh lệch tồn kho của ${id} không hợp lệ.`);
    rows.push({ c, id, d, sd });
  }
  if (!rows.length) return json({ rows: [], renamed: {}, dupCounter: false });
  try {
    const d = await db(), user = r.user, fac = user.facility, t = now(), by = String(user.username || '').slice(0, 64);
    const old = await load(d, fac, rows.map(x => [x.c, x.id]));
    // Thuốc trong danh mục chung mà các mặt hàng gửi lên (hoặc bản trên máy chủ) nối tới
    const ids = [...new Set(rows.filter(x => x.c === 'products').flatMap(x => [x.d && x.d.drugId, parse((old.get('products/' + x.id) || {}).data).drugId])
      .filter(v => typeof v === 'string' && /^d_[A-Za-z0-9_-]{1,40}$/.test(v)))];
    const drugs = new Map();
    for (let k = 0; k < ids.length; k += 200) {
      const part = ids.slice(k, k + 200);
      (await loadAll(d, `WHERE id IN (${part.map((_, i) => '$' + (i + 1)).join(', ')})`, part)).forEach(x => drugs.set(x.id, x));
    }
    const ok = [], rejected = [];
    rows.forEach(x => (vet(x, user, old.get(x.c + '/' + x.id), drugs) ? ok : rejected).push(x));
    const incoming = ok.reduce((a, x) => a + (x.x ? 0 : JSON.stringify(x.d).length), 0);
    if (incoming && !(await quotaOk(d, fac, incoming))) return fail(507, 'Dữ liệu của cơ sở đã chạm hạn mức lưu trữ trên máy chủ. Báo Quản trị kiểm tra (có thể có người gửi dữ liệu rác).');

    // Mã vay mới trùng với mã vay của máy khác → cấp số tiếp theo trong ngày (mọi dòng thuốc cùng mã vay đổi theo)
    const renamed = {};
    const newLoans = ok.filter(x => x.c === 'loans' && !x.x && !old.has('loans/' + x.id));
    const groups = [...new Set(newLoans.map(x => loanGroup(x.d)).filter(g => /^VAY-\d{8}-\d+$/.test(g)))];
    if (groups.length) {
      const clash = new Set();
      for (let k = 0; k < groups.length; k += 200) {
        const part = groups.slice(k, k + 200);
        (await d.all(`SELECT DISTINCT grp FROM sync_rows WHERE facility = $1 AND coll = 'loans' AND dev <> $2 AND grp IN (${part.map((_, i) => '$' + (i + 3)).join(', ')})`, [fac, dev, ...part]))
          .forEach(g => clash.add(g.grp));
      }
      for (const g of clash) {
        const day = g.slice(0, 13); // VAY-yyyymmdd-
        const used = (await d.all(`SELECT DISTINCT grp FROM sync_rows WHERE facility = $1 AND coll = 'loans' AND grp LIKE $2`, [fac, day + '%'])).map(x => x.grp);
        const nums = [...used, ...groups, ...Object.values(renamed)].filter(x => x.startsWith(day)).map(x => parseInt(x.slice(13), 10) || 0);
        renamed[g] = day + String(Math.max(0, ...nums) + 1).padStart(3, '0');
      }
      newLoans.forEach(x => {
        const g = loanGroup(x.d), to = renamed[g];
        if (!to) return;
        x.d = Object.assign({}, x.d, { group: to, code: `${to}/${x.d.line || 1}` });
      });
    }
    // Đơn bán mới trùng mã với đơn của máy khác: 2 máy đang đặt cùng mã quầy → chỉ báo, không đổi mã (mã đã in / nằm trong nội dung chuyển khoản)
    let dupCounter = false;
    const newSales = ok.filter(x => x.c === 'sales' && !x.x && !old.has('sales/' + x.id) && x.d.code);
    for (let k = 0; k < newSales.length && !dupCounter; k += 200) {
      const part = newSales.slice(k, k + 200).map(x => String(x.d.code));
      dupCounter = (await d.all(`SELECT 1 FROM sync_rows WHERE facility = $1 AND coll = 'sales' AND dev <> $2 AND grp IN (${part.map((_, i) => '$' + (i + 3)).join(', ')}) LIMIT 1`, [fac, dev, ...part])).length > 0;
    }

    const REV = `(SELECT rev FROM sync_head WHERE facility = $1)`;
    const COLS = `(facility, coll, id, data, num, deleted, rev, dev, grp, updated_at, updated_by)`;
    const VALS = `($1, $2, $3, $4, $5, $6, ${REV}, $7, $8, $9, $10)`;
    const SET = `data = excluded.data, deleted = excluded.deleted, rev = excluded.rev, grp = excluded.grp, updated_at = excluded.updated_at, updated_by = excluded.updated_by`;
    const ops = [
      [`INSERT INTO sync_head (facility, rev) VALUES ($1, 0) ON CONFLICT (facility) DO NOTHING`, [fac]],
      [`UPDATE sync_head SET rev = rev + 1 WHERE facility = $1`, [fac]], // khóa dòng tới khi xong → các lần gửi của cùng cơ sở xếp hàng, rev đúng thứ tự
    ];
    for (const x of ok) {
      const k = x.c + '/' + x.id, prev = old.get(k), live = prev && !+prev.deleted;
      if (x.x) { // xóa (VD xóa dữ liệu mẫu): giữ dòng VÀ nội dung (khôi phục được), đánh dấu đã xóa để máy khác biết
        if (live && x.c !== 'audit') ops.push([`UPDATE sync_rows SET deleted = 1, rev = ${REV}, updated_at = $4, updated_by = $5 WHERE facility = $1 AND coll = $2 AND id = $3`, [fac, x.c, x.id, t, by]]);
        continue;
      }
      // Mặt hàng đã bị xóa trên máy chủ (Xóa mặt hàng / dọn hàng mẫu) không được máy cũ gửi ngược lên làm sống lại –
      // trừ khi là thuốc của danh mục chung (có drugId: thêm lại thuốc cùng mã). Phản hồi trả bản đã xóa → máy đó bỏ theo.
      if (x.c === 'products' && prev && +prev.deleted && !x.d.drugId) continue;
      if (x.c === 'audit') {
        if (!prev) ops.push([`INSERT INTO sync_rows ${COLS} VALUES ${VALS} ON CONFLICT (facility, coll, id) DO NOTHING`, [fac, x.c, x.id, JSON.stringify(x.d), 0, 0, dev, '', t, by]]);
        continue;
      }
      let data = x.d, num = 0, grp = '';
      if (live && UNION[x.c]) {
        let pd = {};
        try { pd = JSON.parse(prev.data); } catch { }
        data = Object.assign({}, data);
        UNION[x.c].forEach(f => { if (Array.isArray(data[f]) || Array.isArray(pd[f])) data[f] = union(data[f], pd[f]); });
      }
      if (x.c === 'loans') grp = loanGroup(data);
      if (x.c === 'sales') grp = String(data.code || '');
      if (x.c === 'seq') { num = data.v; data = {}; }
      if (x.c === 'products') {
        num = Math.round(Number(data.stock) || 0);
        data = Object.assign({}, data);
        delete data.stock;
      }
      const text = JSON.stringify(data);
      const numExpr = x.c === 'products' ? `sync_rows.num + $11` : x.c === 'seq' ? `CASE WHEN sync_rows.num > excluded.num THEN sync_rows.num ELSE excluded.num END` : `excluded.num`;
      const p = [fac, x.c, x.id, text, num, 0, dev, grp, t, by];
      if (x.c === 'products') p.push(x.sd || 0);
      ops.push([`INSERT INTO sync_rows ${COLS} VALUES ${VALS} ON CONFLICT (facility, coll, id) DO UPDATE SET num = ${numExpr}, ${SET}`, p]);
    }
    if (ops.length > 2) await d.tx(ops);
    const after = await load(d, fac, rows.map(x => [x.c, x.id]));
    const head = +(((await d.all(`SELECT rev FROM sync_head WHERE facility = $1`, [fac]))[0] || {}).rev || 0);
    const out = rows.map(x => {
      const row = after.get(x.c + '/' + x.id);
      const o = row ? outRow(row) : { c: x.c, id: x.id, x: 1, gone: 1 };
      if (rejected.includes(x)) o.rej = 1;
      return o;
    });
    return json({ rows: out, renamed, dupCounter, rejected: rejected.length, head });
  } catch (e) {
    console.error('sync', e);
    return fail(e.status || 500, e.status ? e.message : 'Không lưu được dữ liệu đồng bộ. Thử lại sau ít phút.');
  }
}
