/* File quyết toán → tự xác định hóa đơn thuộc sổ Ngoại trú (OPD) hay Nội trú (IPD).
   Góp ý của khoa (26/11/2026): dược sĩ không tự chọn sổ trước khi quét nữa – sổ dựa vào file quyết toán.
   Khoa có MỖI SỔ MỘT FILE (hoặc một sheet): file / sheet quyết toán Ngoại trú và Nội trú tách riêng.
   - Nhập file (.xlsx nhiều sheet hoặc .csv): mỗi sheet = 1 bản ghi state.settlements (sổ đoán theo tên sheet, rồi tên file;
     không đoán được thì dược sĩ chọn). Cột đọc theo tiêu đề (Khaosat §4.5): Ngày dự trù · Số PR · Mã OH · NCC · Tên thuốc · ĐVT ·
     SL dự trù · SL đã về · Hàng chưa về · Ngày hàng về · Số hóa đơn …
   - match(hóa đơn): khớp SỐ HÓA ĐƠN (bỏ số 0 đầu) trước; không có thì khớp từng DÒNG HÀNG (mã OH / tên thuốc, cùng NCC).
     Sổ có điểm cao rõ ràng → trả về { book, file, sheet, by, hits, of }. Không khớp / hai sổ ngang nhau → null (app hỏi dược sĩ).
   - Đồng bộ giữa các máy như hóa đơn (api/sync, cần quyền invoices). */
(function (VM) {
  'use strict';
  const S = () => VM.store.state;
  const BOOK = { OPD: 'Ngoại trú (OPD)', IPD: 'Nội trú (IPD)' };
  const words = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim();
  const noZero = s => String(s || '').trim().replace(/^0+/, '');

  // ---------- đọc file ----------
  // Tiêu đề cột (đã bỏ dấu, chữ thường) → khóa gọn trong bản ghi
  const COLS = [
    ['inv', /^(so )?(hoa don|hd)( so)?$|^so hd|^so hoa don|^invoice/],
    ['pr', /^(so )?pr\b|^pr ?no/],
    ['po', /^(so )?po\b|^po ?no/],
    ['oh', /^ma oh|^ma hang|^ma thuoc|^ma vt|^item ?code/],
    ['sap', /^ma sap/],
    ['sup', /^ncc$|^nha cung cap|^ten ncc|^vendor/],
    ['name', /^ten thuoc|^ten hang|^ten vt|^ten vat tu|^item ?name/],
    ['unit', /^dvt$|^don vi/],
    ['plan', /^sl du tru|^so luong du tru/],
    ['got', /^sl da ve|^so luong da ve/],
    ['left', /^hang chua ve|^sl chua ve|^so luong chua ve/],
    ['arr', /^ngay hang ve|^ngay ve/],
    ['date', /^ngay du tru/],
  ];
  function header(rows) {
    for (let r = 0; r < Math.min(rows.length, 12); r++) {
      const map = {};
      rows[r].forEach((h, c) => { const w = words(h); const k = w && (COLS.find(([, re]) => re.test(w)) || [])[0]; if (k && map[k] === undefined) map[k] = c; });
      if ((map.name !== undefined || map.inv !== undefined) && Object.keys(map).length >= 3) return { r, map };
    }
    return null;
  }
  const cell = v => typeof v === 'number' ? String(v) : String(v == null ? '' : v).trim();
  function parseSheet(rows) {
    const h = header(rows);
    if (!h) return { rows: [], cols: [], error: 'Không thấy dòng tiêu đề (cần ít nhất cột “Tên thuốc” hoặc “Số hóa đơn” và 2 cột khác như Số PR, Mã OH, NCC).' };
    const out = [];
    for (const row of rows.slice(h.r + 1)) {
      const o = {};
      Object.entries(h.map).forEach(([k, c]) => { const v = cell(row[c]); if (v) o[k] = k === 'inv' ? v.replace(/\.0+$/, '') : v; });
      if (o.name || o.inv) out.push(o);
    }
    return { rows: out, cols: Object.keys(h.map) };
  }
  /** Đoán sổ theo chữ trong tên sheet / tên file: ngoại trú · OPD · nhà thuốc · Y001 → OPD; nội trú · IPD · kho nội trú · Y003 → IPD */
  function guessBook(text) {
    const w = ' ' + words(text).replace(/(\d)/g, ' $1').replace(/\s+/g, ' ') + ' ';
    const o = /ngoai ?tru|\bopd\b|nha ?thuoc|\bngt\b|y ?0 ?0 ?1/.test(w), i = /noi ?tru|\bipd\b|kho noi|\bnt\b|y ?0 ?0 ?3/.test(w);
    return o && !i ? 'OPD' : i && !o ? 'IPD' : '';
  }
  /** Đọc các file người dùng chọn → danh sách sheet để xem trước: [{ file, sheet, book, rows, cols, error }] */
  async function readFiles(files) {
    const out = [];
    for (const file of Array.from(files || [])) {
      if (!/\.(xlsx|csv)$/i.test(file.name)) { out.push({ file: file.name, sheet: '', book: '', rows: [], cols: [], error: 'Chỉ nhận file .xlsx hoặc .csv' }); continue; }
      let sheets;
      try { sheets = await VM.xlsx.readSheets(file); } catch (e) { out.push({ file: file.name, sheet: '', book: '', rows: [], cols: [], error: e.message }); continue; }
      const fb = guessBook(file.name.replace(/\.[^.]+$/, ''));
      sheets.forEach(sh => {
        const p = parseSheet(sh.rows);
        if (!p.rows.length && sheets.length > 1 && !p.error) return; // sheet trống trong file nhiều sheet
        out.push({ file: file.name, sheet: sh.name, book: guessBook(sh.name) || fb, rows: p.rows, cols: p.cols, error: p.error || (p.rows.length ? '' : 'Sheet không có dòng dữ liệu') });
      });
    }
    return out;
  }

  // ---------- lưu ----------
  const keyOf = (file, sheet) => words(file) + '|' + words(sheet);
  function hash(str) { let h = 5381; for (let i = 0; i < str.length; i++) h = (Math.imul(h, 33) ^ str.charCodeAt(i)) >>> 0; return h.toString(36); }
  const PART_BYTES = 180000; // máy chủ nhận ≤ 300 KB / bản ghi → sheet lớn chia nhiều phần
  /** Ghi các sheet đã xem trước (có book) vào state.settlements, thay bản cũ cùng file + sheet. → số dòng đã ghi */
  function save(list) {
    const s = S(), at = VM.iso(), by = (VM.store.currentUser() || {}).name || '';
    let n = 0;
    list.filter(x => x.book && x.rows.length).forEach(x => {
      const k = keyOf(x.file, x.sheet), base = 'qt_' + hash(k);
      s.settlements = s.settlements.filter(r => keyOf(r.file, r.sheet) !== k);
      let part = [], size = 0, p = 0;
      const flush = () => { if (!part.length) return; p++; s.settlements.push({ id: base + (p > 1 ? '_' + p : ''), book: x.book, file: x.file, sheet: x.sheet, part: p, at, by, cols: x.cols, rows: part }); part = []; size = 0; };
      x.rows.forEach(r => { const z = JSON.stringify(r).length + 1; if (size + z > PART_BYTES) flush(); part.push(r); size += z; });
      flush();
      n += x.rows.length;
      VM.store.log('Nhập file quyết toán', 'Sổ hóa đơn', `${x.file}${x.sheet ? ' / ' + x.sheet : ''} → ${x.book} · ${x.rows.length} dòng`);
    });
    VM.store.save('settlement');
    return n;
  }
  /** Các sheet đã nhập (gộp các phần): [{ key, book, file, sheet, at, by, rows }] */
  function sheets() {
    const m = new Map();
    (S().settlements || []).forEach(r => {
      const k = keyOf(r.file, r.sheet);
      if (!m.has(k)) m.set(k, { key: k, book: r.book, file: r.file, sheet: r.sheet, at: r.at, by: r.by, rows: [] });
      m.get(k).rows.push(...(r.rows || []));
    });
    return [...m.values()].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  }
  function remove(key) {
    const s = S(), x = sheets().find(z => z.key === key);
    if (!x) return;
    s.settlements = s.settlements.filter(r => keyOf(r.file, r.sheet) !== key);
    VM.store.log('Bỏ file quyết toán', 'Sổ hóa đơn', `${x.file}${x.sheet ? ' / ' + x.sheet : ''} (${x.book})`);
    VM.store.save('settlement');
  }

  // ---------- khớp hóa đơn ----------
  const STOP = new Set('cty cp ctcp cong ty co phan tnhh mtv jsc ltd duoc pham thiet bi y te thuong mai dich vu mau va tm dv xnk chi nhanh cn the group'.split(' '));
  const toks = s => words(s).split(' ').filter(t => t && !STOP.has(t) && (t.length > 1 || /\d/.test(t)));
  // Tên thuốc: bỏ phần "số lô / HSD" hay dính trong tên dòng hàng của hóa đơn
  const drugToks = s => toks(String(s || '').split(/\s[-–]\s*(?:số\s*lô|so\s*lo|lô|lot|hsd|hạn)/i)[0]);
  function overlap(a, b) {
    if (!a.length || !b.length) return 0;
    const B = new Set(b); let n = 0;
    a.forEach(t => { if (B.has(t)) n++; });
    return n / Math.min(a.length, b.length);
  }
  const invNos = v => String(v || '').split(/[\s,;/+&]+|\bva\b/i).map(noZero).filter(Boolean);
  /**
   * inv: { invoiceNo, supplier, sellerTax, lines[{code,name}] } → { book, file, sheet, by: 'invoice'|'lines', hits, of, other } hoặc null
   * Quy tắc: số HĐ có trong đúng một sổ → sổ đó. Không thì đếm dòng hàng khớp (mã OH / tên thuốc ≥ 60% từ, NCC không khác hẳn);
   * sổ có nhiều dòng khớp hơn hẳn (≥ 1/2 số dòng và hơn sổ kia) → sổ đó.
   */
  function match(inv) {
    const all = sheets();
    if (!all.length || !inv) return null;
    const no = noZero(inv.invoiceNo), supT = toks(inv.supplier);
    const supOk = r => !r.sup || !supT.length || overlap(toks(r.sup), supT) >= 0.75; // "Bình Minh" ≠ "Minh Tâm"
    // 1. Số hóa đơn
    if (no) {
      const hit = {};
      all.forEach(x => x.rows.forEach(r => { if (r.inv && invNos(r.inv).includes(no) && supOk(r)) { const h = hit[x.book] || (hit[x.book] = { x, n: 0, r }); h.n++; } }));
      const books = Object.keys(hit);
      // sup / pr: NCC + số PR ghi trên dòng quyết toán → form điền sẵn nếu còn trống
      if (books.length === 1) { const h = hit[books[0]]; return { book: books[0], file: h.x.file, sheet: h.x.sheet, by: 'invoice', hits: h.n, of: h.n, sup: h.r.sup || '', pr: h.r.pr || '' }; }
    }
    // 2. Dòng hàng
    const lines = (inv.lines || []).filter(l => l && (l.name || l.code));
    if (!lines.length) return null;
    const score = {};
    lines.forEach(l => {
      const code = String(l.code || '').trim().toLowerCase(), nt = drugToks(l.name), seen = new Set();
      all.forEach(x => {
        if (seen.has(x.book)) return;
        const ok = x.rows.some(r => supOk(r) && ((code && r.oh && r.oh.toLowerCase() === code) || (nt.length && r.name && (() => { const rt = drugToks(r.name); return rt[0] === nt[0] && overlap(nt, rt) >= 0.6; })())));
        if (ok) { seen.add(x.book); const sc = score[x.book] || (score[x.book] = { x, n: 0 }); sc.n++; }
      });
    });
    const rank = Object.entries(score).sort((a, b) => b[1].n - a[1].n);
    if (!rank.length) return null;
    const [book, top] = rank[0], second = rank[1] ? rank[1][1].n : 0;
    if (top.n <= second || top.n < Math.ceil(lines.length / 2)) return null;
    return { book, file: top.x.file, sheet: top.x.sheet, by: 'lines', hits: top.n, of: lines.length, other: second };
  }
  /** Câu giải thích ngắn (HTML đã esc) */
  function why(m) {
    if (!m) return '';
    const src = `<b>${VM.esc(m.file)}</b>${m.sheet ? ` · sheet <b>${VM.esc(m.sheet)}</b>` : ''}`;
    return `Theo file quyết toán ${src} – ${m.by === 'invoice' ? 'có số hóa đơn này' : `khớp ${m.hits}/${m.of} dòng hàng`}`;
  }
  const summary = () => { const l = sheets(); return { n: l.length, opd: l.filter(x => x.book === 'OPD').length, ipd: l.filter(x => x.book === 'IPD').length }; };

  // ---------- hộp "File quyết toán" ----------
  function open(onDone) {
    const can = VM.store.can('invoices');
    VM.ui.modal({
      title: 'File quyết toán', ic: 'layers', size: 'xl',
      sub: 'Mỗi sổ một file hoặc một sheet (Ngoại trú / Nội trú). Khi quét hóa đơn, app tìm số hóa đơn / thuốc trong các file này để tự xếp vào đúng sổ.',
      body: `<div id="qfList"></div><div id="qfPrev"></div>`,
      foot: `<label class="btn ${can ? '' : 'disabled'}" style="margin-right:auto" ${can ? '' : 'aria-disabled="true"'}><input type="file" id="qfFile" multiple accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" hidden ${can ? '' : 'disabled'}>${VM.icon('upload', 's')} Nhập file quyết toán</label><button class="btn" data-x>Đóng</button><button class="btn primary hidden" data-save>${VM.icon('check', 's')} Lưu</button>`,
      onMount(el, close) {
        const q = s => el.querySelector(s);
        let prev = [];
        const pill = b => b ? VM.ui.pill(b === 'IPD' ? 'info' : 'pri', BOOK[b]) : VM.ui.pill('warn', 'Chưa rõ sổ', 'alert');
        const paintList = () => {
          const l = sheets();
          q('#qfList').innerHTML = l.length ? `<div class="table-wrap"><table class="t qf"><thead><tr><th>File · sheet</th><th>Sổ</th><th class="num">Số dòng</th><th class="num">Có số HĐ</th><th>Nhập lúc</th><th></th></tr></thead><tbody>
            ${l.map(x => `<tr><td><div class="t-title" title="${VM.esc(x.file)}">${VM.esc(x.file)}</div>${x.sheet ? `<div class="t-sub">sheet ${VM.esc(x.sheet)}</div>` : ''}</td><td>${pill(x.book)}</td><td class="num">${VM.num(x.rows.length)}</td><td class="num">${VM.num(x.rows.filter(r => r.inv).length)}</td><td><div>${VM.fmtDT(x.at)}</div><div class="t-sub">${VM.esc(x.by || '')}</div></td>
              <td>${can ? `<button class="btn ghost icon sm" data-del="${VM.esc(x.key)}" title="Bỏ file này" aria-label="Bỏ file">${VM.icon('trash', 's')}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
            : VM.ui.empty('layers', 'Chưa nhập file quyết toán', 'Nhập file quyết toán Ngoại trú và Nội trú (Excel / CSV) để app tự xếp hóa đơn vào đúng sổ. Chưa có file thì khi quét app sẽ hỏi sổ.');
          el.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
            if (!(await VM.ui.confirm({ title: 'Bỏ file quyết toán này?', message: 'Hóa đơn đã ghi vẫn giữ sổ cũ. Có thể nhập lại file bất cứ lúc nào.', ok: 'Bỏ file', danger: true }))) return;
            remove(b.dataset.del); paintList(); onDone && onDone();
          });
        };
        const paintPrev = () => {
          const box = q('#qfPrev'), ok = prev.filter(x => x.rows.length);
          q('[data-save]').classList.toggle('hidden', !ok.length);
          if (!prev.length) { box.innerHTML = ''; return; }
          box.innerHTML = `<div class="label-t" style="margin:16px 0 8px">Xem trước – kiểm tra sổ của từng sheet rồi bấm Lưu</div><div class="table-wrap"><table class="t qf"><thead><tr><th>File · sheet</th><th>Sổ</th><th class="num">Số dòng</th><th>Cột đọc được</th></tr></thead><tbody>
            ${prev.map((x, i) => `<tr><td><div class="t-title">${VM.esc(x.file)}</div>${x.sheet ? `<div class="t-sub">sheet ${VM.esc(x.sheet)}</div>` : ''}</td>
              <td>${x.rows.length ? `<div class="seg sm qf-book ${x.book ? '' : 'need'}" data-i="${i}"><button type="button" data-b="OPD" class="${x.book === 'OPD' ? 'active' : ''}">Ngoại trú</button><button type="button" data-b="IPD" class="${x.book === 'IPD' ? 'active' : ''}">Nội trú</button></div>` : ''}</td>
              <td class="num">${VM.num(x.rows.length)}</td><td>${x.error ? `<span style="color:var(--danger)">${VM.esc(x.error)}</span>` : `<span class="muted small">${x.cols.map(c => VM.esc(COL_L[c] || c)).join(' · ')}</span>`}</td></tr>`).join('')}</tbody></table></div>
            ${ok.some(x => !x.book) ? `<div class="alert warn" style="margin-top:10px">${VM.icon('alert', 's')}<span>Tên file / sheet không ghi rõ Ngoại trú hay Nội trú – chọn sổ cho các dòng tô vàng.</span></div>` : ''}`;
          box.querySelectorAll('.qf-book [data-b]').forEach(b => b.onclick = () => { prev[+b.parentNode.dataset.i].book = b.dataset.b; paintPrev(); });
        };
        q('#qfFile').onchange = async e => { prev = await readFiles(e.target.files); e.target.value = ''; paintPrev(); };
        q('[data-x]').onclick = () => close();
        q('[data-save]').onclick = () => {
          const ok = prev.filter(x => x.rows.length);
          if (ok.some(x => !x.book)) { VM.ui.toast('Chọn sổ Ngoại trú / Nội trú cho mọi sheet', 'bad'); return; }
          const n = save(ok); prev = []; paintPrev(); paintList();
          VM.ui.done('Đã nhập file quyết toán', `${ok.length} sheet · ${VM.num(n)} dòng – hóa đơn quét sau sẽ tự vào đúng sổ`);
          onDone && onDone();
        };
        paintList();
      },
    });
  }
  const COL_L = { inv: 'Số HĐ', pr: 'Số PR', po: 'Số PO', oh: 'Mã OH', sap: 'Mã SAP', sup: 'NCC', name: 'Tên thuốc', unit: 'ĐVT', plan: 'SL dự trù', got: 'SL đã về', left: 'Hàng chưa về', arr: 'Ngày hàng về', date: 'Ngày dự trù' };

  VM.settle = { readFiles, parseSheet, guessBook, save, sheets, remove, match, why, summary, open, BOOK };
})(window.VM);
