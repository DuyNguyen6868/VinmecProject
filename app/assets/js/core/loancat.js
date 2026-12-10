/* Danh mục thuốc vay (Sổ vay) – góp ý của khoa 28/11/2026.
   File danh mục đầy đủ các thuốc của kho, KHÁC danh mục hàng bán lẻ. File của khoa có 4 cột:
   Mã thuốc · Tên thuốc · Đơn vị tính · Đã có mã QR → app CHỈ LẤY 3 cột đầu (cột khác bị bỏ, không lưu ở đâu).
   - "Mã thuốc" = mã SAP = mã OH (cùng một mã, trùng mã hàng của Danh mục hàng) → khi tạo mã vay ghi vào cả Mã hàng và Mã SAP.
   - Lưu ở state.loanCatalog: mỗi file 1 hoặc vài bản ghi (chia phần ≤ ~180 KB vì máy chủ nhận ≤ 300 KB / bản ghi),
     mỗi bản ghi { id, file, sheet, part, at, by, rows: [[mã, tên, ĐVT], …] }. File mới THAY danh mục cũ.
   - Đồng bộ giữa các máy cùng cơ sở qua api/sync (quyền Sổ vay). Ai có quyền Sổ vay đều tải / thay được. */
(function (VM) {
  'use strict';
  const S = () => VM.store.state;
  const words = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim();
  const keyOf = c => String(c || '').trim().toLowerCase();

  // ---------- đọc file ----------
  // Cột "Mã SAP" (file hợp nhất ở Khác → Danh mục chung, 08/12/2026) phải xét TRƯỚC "Mã thuốc" vì mẫu tìm mã chung cũng khớp "mã sap".
  const COLS = [
    ['sap', /^ma sap|^material number in sap|^so sap\b/],
    ['code', /^ma thuoc|^ma hang|^ma sap|^ma oh|^ma vt|^ma vat tu|^item ?code|^material|^ma$/],
    ['name', /^ten thuoc|^ten hang|^ten vt|^ten vat tu|^item ?name|^ten$/],
    ['unit', /^dvt\b|^don vi|^d v t\b/],
  ];
  function header(rows) {
    for (let r = 0; r < Math.min(rows.length, 15); r++) {
      const map = {};
      (rows[r] || []).forEach((h, c) => { const w = words(h); const k = w && (COLS.find(([, re]) => re.test(w)) || [])[0]; if (k && map[k] === undefined) map[k] = c; });
      if (map.code === undefined && map.sap !== undefined) { map.code = map.sap; delete map.sap; } // file chỉ có Mã SAP
      if (map.code !== undefined && map.name !== undefined) return { r, map };
    }
    return null;
  }
  const cell = v => typeof v === 'number' ? String(v) : String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  /** 1 sheet → { rows: [[mã, tên, ĐVT]], errors: [{line, msg}], noUnit, ignored: [tiêu đề cột bị bỏ], error } */
  function parseSheet(rows) {
    const h = header(rows);
    if (!h) return { rows: [], errors: [], noUnit: 0, ignored: [], error: 'Không thấy dòng tiêu đề – cần có cột “Mã thuốc” và “Tên thuốc” (thêm “Đơn vị tính”).' };
    const used = new Set(Object.values(h.map));
    const ignored = (rows[h.r] || []).map((x, c) => used.has(c) ? '' : cell(x)).filter(Boolean);
    const out = [], errors = [], seen = new Map();
    let noUnit = 0;
    rows.slice(h.r + 1).forEach((row, k) => {
      const line = row.line || h.r + k + 2;
      const code = cell(row[h.map.code]).replace(/\.0+$/, ''), name = cell(row[h.map.name]), unit = h.map.unit === undefined ? '' : cell(row[h.map.unit]);
      const sap = h.map.sap === undefined ? '' : cell(row[h.map.sap]).replace(/\.0+$/, '');
      if (!code && !name && !unit) return; // dòng trống
      if (!code) return errors.push({ line, msg: `Thiếu mã thuốc (${name || '—'})` });
      if (!name) return errors.push({ line, msg: `Mã ${code}: thiếu tên thuốc` });
      if (code.length > 60 || name.length > 300) return errors.push({ line, msg: `Mã ${code}: mã / tên quá dài` });
      const kk = keyOf(code);
      if (seen.has(kk)) return errors.push({ line, msg: `Mã ${code} trùng dòng ${seen.get(kk)} – giữ dòng đầu` });
      seen.set(kk, line);
      if (!unit) noUnit++;
      out.push(sap && sap !== code ? [code, name, unit.slice(0, 30), sap.slice(0, 40)] : [code, name, unit.slice(0, 30)]);
    });
    return { rows: out, errors, noUnit, ignored, hasUnit: h.map.unit !== undefined, hasSap: h.map.sap !== undefined };
  }
  /** Đọc file → sheet đầu tiên có tiêu đề Mã thuốc / Tên thuốc: { file, sheet, rows, errors, noUnit, ignored, error } */
  async function readFile(file) {
    const base = { file: file.name, sheet: '', rows: [], errors: [], noUnit: 0, ignored: [] };
    if (!/\.(xlsx|csv)$/i.test(file.name)) return Object.assign(base, { error: 'Chỉ nhận file .xlsx hoặc .csv (file .xls cũ: mở bằng Excel → Lưu thành .xlsx)' });
    let sheets;
    try { sheets = await VM.xlsx.readSheets(file); } catch (e) { return Object.assign(base, { error: e.message || 'Không đọc được file' }); }
    let first = null;
    for (const sh of sheets) {
      const p = parseSheet(sh.rows);
      if (!p.error && p.rows.length) return Object.assign(base, p, { sheet: sh.name });
      if (!first) first = Object.assign(base, p, { sheet: sh.name, error: p.error || 'File không có dòng thuốc nào' });
    }
    return first || Object.assign(base, { error: 'File trống' });
  }

  // ---------- lưu ----------
  const PART_BYTES = 180000;
  // Ghi lại toàn bộ danh mục (bản ghi mới, chia phần) – dùng chung cho Thay file và Thêm vào danh mục hiện có
  function write(x) {
    const s = S(), at = VM.iso(), by = (VM.store.currentUser() || {}).name || '', stamp = 'lc_' + Date.now().toString(36);
    s.loanCatalog = [];
    let part = [], size = 0, p = 0;
    const flush = () => { if (!part.length) return; p++; s.loanCatalog.push({ id: stamp + '_' + p, file: x.file, sheet: x.sheet || '', part: p, at, by, rows: part }); part = []; size = 0; };
    x.rows.forEach(r => { const z = JSON.stringify(r).length + 1; if (size + z > PART_BYTES) flush(); part.push(r); size += z; });
    flush();
  }
  function save(x) {
    const old = info();
    write(x);
    VM.store.log(old ? 'Thay danh mục thuốc vay' : 'Tải danh mục thuốc vay', 'Sổ vay', `${x.file}${x.sheet ? ' / ' + x.sheet : ''} · ${x.rows.length} thuốc${old ? ` (thay ${old.file} · ${old.n} thuốc)` : ''}`);
    VM.store.save('loancat');
    return x.rows.length;
  }
  const rowOf = it => it.sap && it.sap !== it.code ? [it.code, it.name, it.unit, it.sap] : [it.code, it.name, it.unit];
  /** Thêm thuốc trong file VÀO danh mục đang dùng (10/12/2026, yêu cầu của khoa) thay vì thay cả danh mục:
      - mã chưa có → thêm (cuối danh mục);
      - mã đã có → lấy bản mới trong file (tên mới; ĐVT / mã SAP trong file trống thì giữ của bản cũ);
      - thuốc cũ không có trong file → giữ nguyên.
      → { rows: danh mục sau khi gộp, added: [dòng], renamed: [{code, from, to}], changed: n (đổi ĐVT / mã SAP, cùng tên), same: n } */
  function mergePlan(fileRows) {
    const old = items(), pos = new Map(), rows = old.map(rowOf);
    old.forEach((it, i) => pos.set(keyOf(it.code), i));
    const out = { rows, added: [], renamed: [], changed: 0, same: 0 };
    fileRows.forEach(r => {
      const k = keyOf(r[0]), i = pos.get(k);
      if (i === undefined) { pos.set(k, rows.length); rows.push(r); out.added.push(r); return; }
      const o = old[i], unit = r[2] || o.unit, sap = r[3] || (o.sap !== o.code ? o.sap : '');
      const nr = rowOf({ code: String(r[0]), name: r[1], unit, sap });
      if (r[1] !== o.name) out.renamed.push({ code: o.code, from: o.name, to: r[1] });
      else if (unit !== o.unit || (sap || o.code) !== o.sap) out.changed++;
      else { out.same++; return; }
      rows[i] = nr;
    });
    return out;
  }
  function merge(x) {
    const old = info(), plan = mergePlan(x.rows);
    if (!plan.added.length && !plan.renamed.length && !plan.changed) return plan;
    write({ file: old ? old.file : x.file, sheet: old ? old.sheet : x.sheet, rows: plan.rows });
    VM.store.log('Thêm thuốc vào danh mục thuốc vay từ file', 'Danh mục chung',
      `${x.file}${x.sheet ? ' / ' + x.sheet : ''}: ${plan.added.length} thuốc mới, ${plan.renamed.length} đổi tên, ${plan.changed} đổi ĐVT / mã SAP · còn ${plan.rows.length} thuốc`
      + (plan.renamed.length ? ' · ' + plan.renamed.slice(0, 10).map(x => `${x.code}: ${x.from} → ${x.to}`).join('; ') + (plan.renamed.length > 10 ? '…' : '') : ''));
    VM.store.save('loancat');
    return plan;
  }
  /** Thêm / sửa 1 thuốc lẻ (Khác → Danh mục chung, 08/12/2026) mà không cần tải lại cả file.
      Ghi vào phần cuối của danh mục đang dùng (cùng `at` để idx() vẫn coi là 1 file); phần đầy thì mở phần mới. Mã đã có → thay dòng đó.
      → 'added' | 'updated' */
  function addOne(r) {
    const s = S(), code = cell(r.code), name = cell(r.name), unit = cell(r.unit).slice(0, 30), sap = cell(r.sap).slice(0, 40);
    if (!code || !name) throw new Error('Cần mã thuốc và tên thuốc');
    const row = sap && sap !== code ? [code, name, unit, sap] : [code, name, unit];
    const by = (VM.store.currentUser() || {}).name || '';
    const recs = (s.loanCatalog || []).slice().sort((a, b) => String(b.at).localeCompare(String(a.at)) || (a.part || 0) - (b.part || 0));
    const at = recs.length ? recs[0].at : '';
    const mine = recs.filter(x => x.at === at).sort((a, b) => (a.part || 0) - (b.part || 0));
    let how = 'added';
    for (const rec of mine) { const i = (rec.rows || []).findIndex(x => Array.isArray(x) && keyOf(x[0]) === keyOf(code)); if (i >= 0) { rec.rows[i] = row; how = 'updated'; break; } }
    if (how === 'added') {
      const last = mine[mine.length - 1];
      if (last && JSON.stringify(last.rows).length + JSON.stringify(row).length < PART_BYTES) last.rows.push(row);
      else {
        const p = last ? (last.part || mine.length) + 1 : 1, stamp = last ? String(last.id).replace(/_\d+$/, '') : 'lc_' + Date.now().toString(36);
        s.loanCatalog = s.loanCatalog || [];
        s.loanCatalog.push({ id: `${stamp}_${p}`, file: last ? last.file : 'Thêm tay', sheet: last ? last.sheet : '', part: p, at: at || VM.iso(), by, rows: [row] });
      }
    }
    VM.store.log(how === 'added' ? 'Thêm thuốc vào danh mục thuốc vay' : 'Sửa thuốc trong danh mục thuốc vay', 'Danh mục chung', `${code} · ${name}${unit ? ' · ' + unit : ''}${sap && sap !== code ? ' · SAP ' + sap : ''}`, code);
    VM.store.save('loancat');
    return how;
  }
  function remove() {
    const old = info(); if (!old) return;
    S().loanCatalog = [];
    VM.store.log('Bỏ danh mục thuốc vay', 'Sổ vay', `${old.file} · ${old.n} thuốc`);
    VM.store.save('loancat');
  }

  // ---------- tra cứu (cache theo meta.rev) ----------
  let cache = { rev: -1, items: [], by: new Map(), info: null };
  function idx() {
    const rev = S().meta.rev;
    if (cache.rev === rev) return cache;
    const recs = (S().loanCatalog || []).slice().sort((a, b) => String(b.at).localeCompare(String(a.at)) || (a.part || 0) - (b.part || 0));
    const at = recs.length ? recs[0].at : '';
    const mine = recs.filter(r => r.at === at).sort((a, b) => (a.part || 0) - (b.part || 0)); // 2 máy cùng tải → lấy file mới nhất
    const items = [], by = new Map();
    mine.forEach(r => (r.rows || []).forEach(x => {
      if (!Array.isArray(x) || !x[0]) return;
      const k = keyOf(x[0]); if (by.has(k)) return;
      // x[3] = mã SAP khi khác mã OH (file hợp nhất); không có → mã SAP = mã thuốc như trước
      const it = { code: String(x[0]), name: String(x[1] || ''), unit: String(x[2] || ''), sap: String(x[3] || x[0]) };
      Object.defineProperty(it, '_n', { value: VM.normalize(it.name) }); // chữ đã chuẩn hóa để tìm nhanh (không lưu)
      Object.defineProperty(it, '_c', { value: VM.normalize(it.code) });
      Object.defineProperty(it, '_w', { value: words(it.name).split(' ') });
      by.set(k, it); items.push(it);
    }));
    cache = { rev, items, by, info: mine.length ? { file: mine[0].file, sheet: mine[0].sheet, at, by: mine[0].by, n: items.length } : null };
    return cache;
  }
  const info = () => idx().info;
  /** Nhóm của 1 thuốc vay (4 nhóm như Bán hàng): theo tiền tố mã OH, không thì theo mặt hàng bán lẻ cùng mã, không nữa thì Khác */
  // Nhớ kết quả trên chính đối tượng thuốc (đối tượng được dựng lại mỗi khi dữ liệu đổi – idx() theo meta.rev) → đếm 4.000 thuốc cho thanh phân loại không chậm
  const catOf = c => {
    if (!c) return 'other';
    if (c._k) return c._k;
    let k = VM.store.catFromCode(c.code);
    if (!k) { const p = productOf(c); k = p && VM.store.CATEGORIES[p.category] ? p.category : 'other'; }
    try { Object.defineProperty(c, '_k', { value: k }); } catch (_) { }
    return k;
  };
  const items = () => idx().items;
  const find = code => (code ? idx().by.get(keyOf(code)) : null) || null;
  /** Thuốc vay ứng với 1 mặt hàng bán lẻ (cùng mã hàng hoặc mã SAP) */
  const forProduct = p => p ? find(p.code) || find(p.sap) || (p.sap ? items().find(it => it.sap && keyOf(it.sap) === keyOf(p.sap)) || null : null) : null;
  /** Mặt hàng bán lẻ cùng mã (để biết tồn / quy đổi) */
  const productOf = c => c ? S().products.find(p => [p.code, p.sap].some(v => v && (keyOf(v) === keyOf(c.code) || (c.sap && keyOf(v) === keyOf(c.sap))))) || null : null;
  /** Mã quét được → thuốc vay: khớp đúng mã, không thì mã (≥ 5 ký tự) nằm trong chuỗi quét (mã QR có thêm chữ) – lấy mã dài nhất */
  function scan(raw) {
    const c = String(raw || '').trim(); if (!c) return null;
    const hit = find(c); if (hit) return hit;
    if (c.length < 5 || c.length > 300) return null;
    const lc = c.toLowerCase();
    let best = null;
    items().forEach(it => { const k = keyOf(it.code); if (k.length >= 5 && lc.includes(k) && (!best || k.length > keyOf(best.code).length)) best = it; });
    return best;
  }

  /** Tìm nhanh (danh mục kho có thể vài nghìn thuốc – VM.search đo ~0,5 giây / 4.000 thuốc, quá chậm khi gõ):
      khớp mã / đầu tên / chứa chuỗi / mọi từ trước, chỉ chạy tìm gần đúng (sai chính tả) trên nhóm nhỏ đã lọc.
      → [{ item, s }] xếp theo điểm (0..100, cùng thang với VM.fuzzyScore) */
  function search(q, limit = 7) {
    const qn = VM.normalize(q), qw = words(q).split(' ').filter(Boolean);
    if (!qn) return [];
    const out = [], seen = new Set();
    items().forEach(it => {
      let sc = 0;
      if (it._c === qn) sc = 100;
      else if (it._n === qn) sc = 99;
      else if (it._c.startsWith(qn) && qn.length >= 3) sc = 98;
      else if (it._n.startsWith(qn)) sc = 97;
      else if (it._n.includes(qn)) sc = 92;
      else if (qn.length >= 4 && it._c.includes(qn)) sc = 90;
      else if (qw.length > 1 && qw.every(w => it._w.some(x => x.startsWith(w)))) sc = 88;
      else if (qw.length > 1 && qw.every(w => it._n.includes(w))) sc = 80;
      if (sc) { out.push({ item: it, s: sc }); seen.add(it); }
    });
    if (out.length < limit && qn.length >= 3) {
      // gần đúng: chỉ xét thuốc có từ bắt đầu bằng 1–2 chữ đầu của từ đầu tiên (tối đa 400 thuốc)
      const head = (qw[0] || qn).slice(0, qn.length >= 4 ? 2 : 1);
      const pool = items().filter(it => !seen.has(it) && it._w.some(x => x.startsWith(head))).slice(0, 400);
      pool.forEach(it => { const sc = Math.max(VM.fuzzyScore(q, it.name), VM.fuzzyScore(q, it.code)); if (sc >= 60) out.push({ item: it, s: Math.min(sc, 85) }); });
    }
    return out.sort((a, b) => b.s - a.s || a.item.name.length - b.item.name.length).slice(0, limit);
  }

  // ---------- hộp "Danh mục thuốc vay" ----------
  const ACCEPT = '.xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv';
  const LIST_MAX = 60;
  /** Chưa có danh mục trên máy nhưng máy chưa tải xong dữ liệu từ máy chủ → đang về, đừng bắt tải file lại */
  const waiting = () => !info() && !!(VM.sync && VM.sync.pulling && VM.sync.pulling());

  // opts.view (08/12/2026): mở từ Sổ vay chỉ để XEM / tìm – việc tải / thay file chuyển sang Khác → Danh mục chung (1 file hợp nhất cho cả bán lẻ + sổ vay)
  function open(onDone, opts = {}) {
    const can = VM.store.can('loans') && !opts.view, E = VM.esc, I = VM.icon;
    // Danh mục tải 1 lần là lên máy chủ, mọi máy cùng cơ sở tự nhận → mở hộp thì hỏi máy chủ ngay để có bản mới nhất (máy khác vừa thay file)
    if (VM.sync && VM.sync.run) VM.sync.run();
    VM.ui.modal({
      title: 'Danh mục thuốc vay', ic: 'layers', size: 'lg',
      sub: 'Danh mục đầy đủ các thuốc dùng khi tạo mã vay – riêng với danh mục hàng bán lẻ. App lấy 3 cột: Mã thuốc · Tên thuốc · Đơn vị tính.',
      body: `${opts.view ? `<div class="alert info" style="margin-bottom:12px">${I('info', 's')}<span>Tải / thay danh mục ở <button type="button" class="linkbtn" data-master>Khác → Danh mục chung</button> (1 file cho cả Bán lẻ và Sổ vay).</span></div>` : ''}<div id="lcCur"></div><div id="lcPrev"></div>`,
      foot: `<button class="btn" data-x>Đóng</button><button class="btn hidden" data-cancel>Bỏ file vừa chọn</button><button class="btn primary hidden" data-save>${I('check', 's')} <span data-save-l>Lưu danh mục</span></button>`,
      onMount(el, close) {
        const q = s => el.querySelector(s);
        let prev = null, term = '';
        const upBtn = label => opts.view ? '' : `<label class="btn ${info() ? '' : 'primary'} lc-up ${can ? '' : 'disabled'}" ${can ? '' : 'aria-disabled="true" title="Cần quyền Sổ vay"'}>
            <input type="file" id="lcFile" accept="${ACCEPT}" hidden ${can ? '' : 'disabled'}>${I('upload', 's')} ${label}</label>`;
        const table = list => `<div class="table-wrap lc-tw"><table class="t lc-t"><thead><tr><th class="lc-c">Mã thuốc</th><th>Tên thuốc</th><th class="lc-u">ĐVT</th></tr></thead><tbody>
            ${list.map(x => `<tr><td class="mono lc-c" title="${E(x.code)}">${E(x.code)}</td><td title="${E(x.name)}">${x.k ? `<span class="tag ${x.k}">${E(VM.store.CATEGORIES[x.k].short)}</span> ` : ''}${E(x.name)}</td><td class="lc-u">${x.unit ? E(x.unit) : '<span class="ld-miss">—</span>'}</td></tr>`).join('')}</tbody></table></div>`;
        const paintList = () => {
          const box = q('#lcList'); if (!box) return;
          const all = items(), list = term.trim() ? search(term, 500).map(x => x.item) : all;
          box.innerHTML = list.length ? table(list.slice(0, LIST_MAX).map(x => Object.assign({ k: catOf(x) }, x))) + (list.length > LIST_MAX ? `<div class="muted small" style="margin-top:6px">Đang hiện ${LIST_MAX}/${VM.num(list.length)} thuốc – gõ tên / mã để tìm.</div>` : '')
            : `<div class="muted small" style="padding:10px 2px">Không có thuốc khớp “${E(term)}”.</div>`;
        };
        const paintCur = () => {
          const i = info(), box = q('#lcCur');
          if (!box) return;
          if (!i && waiting()) {
            box.innerHTML = `<div class="lc-empty">${I('refresh', 'l')}<b>Đang tải danh mục thuốc vay từ máy chủ…</b>
                <span>Danh mục đã tải lên ở máy khác sẽ tự về máy này sau vài giây – không cần tải file lại.</span></div>`;
          } else if (!i) {
            const st = VM.sync && VM.sync.status ? VM.sync.status() : null, off = st && (st.level === 'warn' || st.level === 'bad');
            box.innerHTML = `<div class="lc-empty">${I('layers', 'l')}<b>Chưa có danh mục thuốc vay</b>
                <span>Tải file Excel / CSV có các cột <b>Mã thuốc · Tên thuốc · Đơn vị tính</b>. Cột khác (VD “Đã có mã QR”) được bỏ qua.<br>Tải 1 lần là lưu lên hệ thống – mọi máy cùng cơ sở tự có, chỉ cần tải lại khi danh mục thay đổi.${off ? `<br><b>Chưa kết nối được máy chủ</b> (${E(st.title)}) – nếu đã tải ở máy khác, danh mục sẽ tự về khi có mạng.` : ''}</span>${upBtn('Tải file danh mục')}</div>`;
          } else {
            const linked = items().filter(c => productOf(c)).length;
            box.innerHTML = `<div class="lc-file">${I('sheet', 's')}<div class="lc-fn"><div class="t-title" title="${E(i.file)}">${E(i.file)}</div>
                <div class="t-sub">${i.sheet ? `sheet ${E(i.sheet)} · ` : ''}<b>${VM.num(i.n)}</b> thuốc · ${VM.num(linked)} trùng mã Danh mục hàng · ${VM.fmtDT(i.at)}${i.by ? ' · ' + E(i.by) : ''}</div>
                <div class="t-sub lc-shared">${I('check', 's')} Đã lưu trên hệ thống – mọi máy cùng cơ sở tự nhận. Chỉ tải file mới khi danh mục thay đổi.</div></div>
                ${can ? `<button class="btn ghost icon sm" id="lcDel" title="Bỏ danh mục thuốc vay" aria-label="Bỏ danh mục thuốc vay">${I('trash', 's')}</button>` : ''}</div>
              <div class="lc-bar"><div class="input-icon grow">${I('search')}<input class="input" id="lcQ" type="search" placeholder="Tìm tên / mã thuốc trong danh mục vay" value="${E(term)}"></div>${upBtn('Thay bằng file mới')}</div>
              <div id="lcList"></div>`;
            q('#lcQ').oninput = VM.debounce(() => { term = q('#lcQ').value; paintList(); }, 120);
            paintList();
            if (q('#lcDel')) q('#lcDel').onclick = async () => {
              if (!(await VM.ui.confirm({ title: 'Bỏ danh mục thuốc vay?', message: `${VM.num(i.n)} thuốc sẽ bị bỏ trên mọi máy cùng cơ sở. Mã vay đã ghi giữ nguyên tên / mã thuốc. Có thể tải lại file bất cứ lúc nào.`, ok: 'Bỏ danh mục', danger: true }))) return;
              await VM.backup.snapshot('Trước khi bỏ danh mục thuốc vay');
              remove(); term = ''; paintCur(); onDone && onDone();
              VM.ui.done('Đã bỏ danh mục thuốc vay');
            };
          }
          const f = q('#lcFile');
          if (f) f.onchange = async e => {
            const files = Array.from(e.target.files || []); // chép ra trước: FileList bị làm rỗng khi xóa value
            e.target.value = '';
            if (!files.length) return;
            prev = await readFile(files[0]); paintPrev();
            setTimeout(() => { const t = q('#lcPrev'); if (t && t.scrollIntoView) t.scrollIntoView({ block: 'nearest' }); }, 0);
          };
        };
        let lastN = info() ? info().n + '|' + info().at : '';
        if (VM.sync && VM.sync.onChange) VM.sync.onChange(() => {
          if (!el.isConnected) return;
          const i = info(), k = i ? i.n + '|' + i.at : '';
          if (k !== lastN || !i) { lastN = k; paintCur(); if (prev) paintPrev(); }
        });
        const paintPrev = () => {
          const box = q('#lcPrev'), ok = prev && prev.rows.length;
          q('[data-save]').classList.toggle('hidden', !ok);
          q('[data-cancel]').classList.toggle('hidden', !prev);
          q('[data-save-l]').textContent = info() ? `Lưu – thay danh mục cũ (${VM.num(info().n)} thuốc)` : 'Lưu danh mục';
          if (!prev) { box.innerHTML = ''; return; }
          if (!ok) { box.innerHTML = `<div class="alert bad" style="margin-top:14px">${I('alert', 's')}<span><b>${E(prev.file)}</b>: ${E(prev.error || 'không có thuốc nào')}</span></div>`; return; }
          const sample = prev.rows.slice(0, 6).map(r => ({ code: r[0], name: r[1], unit: r[2] }));
          const linked = prev.rows.filter(r => productOf({ code: r[0] })).length;
          box.innerHTML = `<div class="label-t" style="margin:16px 0 8px">Xem trước – ${E(prev.file)}${prev.sheet ? ` · sheet ${E(prev.sheet)}` : ''}</div>
            <div class="lc-stats"><span><b>${VM.num(prev.rows.length)}</b> thuốc đọc được</span><span><b>${VM.num(linked)}</b> trùng mã Danh mục hàng</span>${prev.errors.length ? `<span class="bad"><b>${VM.num(prev.errors.length)}</b> dòng bỏ qua</span>` : ''}${prev.noUnit ? `<span class="warn"><b>${VM.num(prev.noUnit)}</b> thiếu ĐVT</span>` : ''}</div>
            <div class="muted small" style="margin:6px 0 8px">Lấy cột: Mã thuốc · Tên thuốc${prev.hasUnit ? ' · Đơn vị tính' : ' <b>(không thấy cột Đơn vị tính)</b>'}${prev.ignored.length ? ` · <b>bỏ qua, không lưu:</b> ${prev.ignored.map(E).join(' · ')}` : ''}</div>
            ${table(sample)}${prev.rows.length > sample.length ? `<div class="muted small" style="margin-top:4px">… và ${VM.num(prev.rows.length - sample.length)} thuốc khác</div>` : ''}
            ${prev.errors.length ? `<div class="alert warn" style="margin-top:10px">${I('alert', 's')}<span>${prev.errors.slice(0, 6).map(x => `Dòng ${x.line}: ${E(x.msg)}`).join('<br>')}${prev.errors.length > 6 ? `<br>… và ${prev.errors.length - 6} dòng khác` : ''}</span></div>` : ''}
            ${prev.noUnit ? `<div class="muted small" style="margin-top:8px">${I('info', 's')} Thuốc thiếu ĐVT: khi tạo mã vay app sẽ hỏi ĐVT (mặc định Viên).</div>` : ''}
            ${info() ? `<div class="alert info" style="margin-top:10px">${I('info', 's')}<span>File mới sẽ <b>thay</b> danh mục đang dùng (${E(info().file)} · ${VM.num(info().n)} thuốc) trên mọi máy cùng cơ sở.</span></div>` : ''}`;
        };
        q('[data-x]').onclick = () => close();
        if (q('[data-master]')) q('[data-master]').onclick = () => { close(); VM.ui.go('master'); };
        q('[data-cancel]').onclick = () => { prev = null; paintPrev(); };
        q('[data-save]').onclick = async () => {
          if (!prev || !prev.rows.length) return;
          if (info()) await VM.backup.snapshot('Trước khi thay danh mục thuốc vay');
          const n = save(prev), file = prev.file; prev = null; term = '';
          paintPrev(); paintCur(); onDone && onDone();
          VM.ui.done('Đã lưu danh mục thuốc vay', `${file} · ${VM.num(n)} thuốc – quét / gõ tên khi tạo mã vay`);
        };
        paintCur(); paintPrev();
      },
    });
  }

  VM.loanCat = { readFile, parseSheet, save, mergePlan, merge, addOne, remove, info, items, find, forProduct, productOf, scan, search, open, waiting, catOf };
})(window.VM);
