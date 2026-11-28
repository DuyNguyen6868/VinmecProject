// /api/sync – đồng bộ dữ liệu nghiệp vụ (đơn bán, sổ vay, hóa đơn, tồn kho, nhật ký, cài đặt chung) giữa các máy cùng cơ sở.
//   GET  ?r=<rev>&c=<coll>&i=<id>   → { rows:[{c,id,d}|{c,id,x:1}], cur:{r,c,i}, more, head }   bản ghi đổi sau con trỏ (r, c, i)
//   POST { dev, rows:[{c,id,d,sd}|{c,id,x:1}] } → { rows (bản đã gộp trên máy chủ), renamed:{mã cũ: mã mới}, dupCounter, head }
// Quy tắc gộp (máy gửi sau thắng theo từng bản ghi), trừ:
//   - products: tồn kho cộng dồn chênh lệch `sd` của từng máy (2 quầy cùng bán 1 thuốc không mất lượt trừ kho);
//   - loans.returns / loans.edits / invoices.history: nối thêm, không ghi đè (2 người gạch sổ cùng lúc không mất lần nào);
//   - seq: lấy số lớn nhất; audit: chỉ thêm, không sửa.
//   - Mã vay mới trùng mã vay do MÁY KHÁC tạo (2 máy cùng tạo VAY-…-001 trước khi kịp đồng bộ) → máy chủ cấp số tiếp theo.
import { json, fail, check } from './_lib.js';
import { db, now } from './_db.js';
import { requireUser, can } from './_auth.js';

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
    let bytes = 0, cur = { r: since, c: ac, i: ai };
    for (const row of rows.slice(0, PAGE_ROWS)) {
      bytes += String(row.data || '').length + 80;
      if (out.length && bytes > PAGE_BYTES) break;
      out.push(outRow(row));
      cur = { r: +row.rev, c: row.coll, i: row.id };
    }
    return json({ rows: out, cur, more: out.length < rows.length, head });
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
    const ok = [], rejected = [];
    rows.forEach(x => (allowed(user, x.c, x.id) ? ok : rejected).push(x));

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
      if (x.x) { // xóa (VD xóa dữ liệu mẫu): giữ dòng, đánh dấu đã xóa để máy khác biết
        if (live && x.c !== 'audit') ops.push([`UPDATE sync_rows SET deleted = 1, data = '{}', rev = ${REV}, updated_at = $4, updated_by = $5 WHERE facility = $1 AND coll = $2 AND id = $3`, [fac, x.c, x.id, t, by]]);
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
