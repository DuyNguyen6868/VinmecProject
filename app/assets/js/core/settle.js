/* File quyết toán → tự xác định hóa đơn thuộc sổ Ngoại trú (OPD) hay Nội trú (IPD).
   Góp ý của khoa (26/11/2026): dược sĩ không tự chọn sổ trước khi quét nữa – sổ dựa vào file quyết toán.
   Khoa có MỖI SỔ MỘT FILE (hoặc một sheet): file / sheet quyết toán Ngoại trú và Nội trú tách riêng.
   - Hộp "File quyết toán" có 2 ô riêng: Sổ Ngoại trú (OPD) và Sổ Nội trú (IPD) (góp ý của khoa 28/11/2026). Nhập file vào ô nào
     thì file mang sổ đó (tên file / sheet ghi sổ kia → nhắc kiểm tra lại). File mới thay file cũ cùng sổ, trừ khi tick "giữ cả file cũ".
     Mỗi sheet (.xlsx nhiều sheet hoặc .csv) = 1 bản ghi state.settlements. Cột đọc theo tiêu đề (Khaosat §4.5): Ngày dự trù · Số PR · Mã OH · NCC · Tên thuốc · ĐVT ·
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
  /** Ghi các sheet đã xem trước (có book) vào state.settlements, thay bản cũ cùng file + sheet.
      opt.replaceBook: bỏ luôn các file cũ khác của sổ đó (mỗi sổ một file quyết toán). → số dòng đã ghi */
  function save(list, opt = {}) {
    const s = S(), at = VM.iso(), by = (VM.store.currentUser() || {}).name || '';
    let n = 0;
    if (opt.replaceBook) {
      const keep = new Set(list.map(x => keyOf(x.file, x.sheet)));
      const old = sheets().filter(x => x.book === opt.replaceBook && !keep.has(x.key));
      if (old.length) {
        const gone = new Set(old.map(x => x.key));
        s.settlements = s.settlements.filter(r => !gone.has(keyOf(r.file, r.sheet)));
        VM.store.log('Thay file quyết toán', 'Sổ hóa đơn', `${BOOK[opt.replaceBook]}: bỏ ${old.map(x => x.file + (x.sheet ? ' / ' + x.sheet : '')).join(', ')}`);
      }
    }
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

  // ---------- hộp "File quyết toán": 2 ô riêng Ngoại trú / Nội trú ----------
  const SHORT = { OPD: 'Ngoại trú', IPD: 'Nội trú' };
  const ACCEPT = '.xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv';
  const pill = b => VM.ui.pill(b === 'IPD' ? 'info' : 'pri', BOOK[b]);
  function open(onDone) {
    const can = VM.store.can('invoices');
    const card = b => `<section class="qf-card ${b}" data-book="${b}">
        <div class="qf-ch">${pill(b)}<span class="muted small">${b === 'OPD' ? 'Nhà thuốc · Y001' : 'Kho nội trú · Y003'}</span></div>
        <div data-list="${b}"></div>
        <label class="btn tonal block qf-up ${can ? '' : 'disabled'}" ${can ? '' : 'aria-disabled="true" title="Cần quyền Sổ hóa đơn"'}>
          <input type="file" data-file="${b}" accept="${ACCEPT}" hidden ${can ? '' : 'disabled'}>${VM.icon('upload', 's')} <span data-up="${b}">Nhập file ${SHORT[b]}</span></label>
      </section>`;
    VM.ui.modal({
      title: 'File quyết toán', ic: 'layers', size: 'xl',
      sub: 'Nhập riêng file quyết toán của từng sổ. Khi quét hóa đơn, app tìm số hóa đơn / thuốc trong 2 file này để tự xếp vào đúng sổ.',
      body: `<div class="qf-books">${card('OPD')}${card('IPD')}</div><div id="qfPrev"></div>`,
      foot: `<button class="btn" data-x>Đóng</button><button class="btn hidden" data-cancel>Bỏ file vừa chọn</button><button class="btn primary hidden" data-save>${VM.icon('check', 's')} Lưu</button>`,
      onMount(el, close) {
        const q = s => el.querySelector(s);
        let prev = null; // { book, list: [{ file, sheet, book, rows, cols, error, guess }] }
        const paintList = () => {
          const l = sheets();
          ['OPD', 'IPD'].forEach(b => {
            const mine = l.filter(x => x.book === b), box = q(`[data-list="${b}"]`);
            q(`[data-up="${b}"]`).textContent = mine.length ? `Nhập file ${SHORT[b]} mới` : `Nhập file ${SHORT[b]}`;
            q(`.qf-card.${b}`).classList.toggle('empty', !mine.length);
            box.innerHTML = mine.length ? mine.map(x => `<div class="qf-file">${VM.icon('sheet', 's')}<div class="qf-fn"><div class="t-title" title="${VM.esc(x.file)}">${VM.esc(x.file)}</div>
                <div class="t-sub">${x.sheet ? `sheet ${VM.esc(x.sheet)} · ` : ''}${VM.num(x.rows.length)} dòng · ${VM.num(x.rows.filter(r => r.inv).length)} có số HĐ · ${VM.fmtDT(x.at)}${x.by ? ' · ' + VM.esc(x.by) : ''}</div></div>
                ${can ? `<button class="btn ghost icon sm" data-del="${VM.esc(x.key)}" title="Bỏ file này" aria-label="Bỏ file ${VM.esc(x.file)}">${VM.icon('trash', 's')}</button>` : ''}</div>`).join('')
              : `<div class="qf-none">${VM.icon('alert', 's')}<span>Chưa có file quyết toán ${SHORT[b]}. Hóa đơn ${SHORT[b].toLowerCase()} chưa tự xếp sổ được – app sẽ hỏi khi quét.</span></div>`;
          });
          el.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
            if (!(await VM.ui.confirm({ title: 'Bỏ file quyết toán này?', message: 'Hóa đơn đã ghi vẫn giữ sổ cũ. Có thể nhập lại file bất cứ lúc nào.', ok: 'Bỏ file', danger: true }))) return;
            remove(b.dataset.del); paintList(); onDone && onDone();
          });
        };
        const paintPrev = () => {
          const box = q('#qfPrev'), ok = prev ? prev.list.filter(x => x.rows.length) : [];
          q('[data-save]').classList.toggle('hidden', !ok.length);
          q('[data-cancel]').classList.toggle('hidden', !prev);
          el.querySelectorAll('.qf-card').forEach(c => c.classList.toggle('pick', !!prev && c.dataset.book === prev.book));
          if (!prev) { box.innerHTML = ''; return; }
          const b = prev.book, keys = new Set(prev.list.map(x => keyOf(x.file, x.sheet)));
          const old = sheets().filter(x => x.book === b && !keys.has(x.key));
          const wrong = ok.filter(x => x.guess && x.guess !== b);
          box.innerHTML = `<div class="label-t" style="margin:16px 0 8px">Xem trước – file quyết toán <b>${SHORT[b]}</b></div><div class="table-wrap"><table class="t qf"><thead><tr><th>File · sheet</th><th>Sổ</th><th class="num">Số dòng</th><th>Cột đọc được</th></tr></thead><tbody>
            ${prev.list.map(x => `<tr><td><div class="t-title">${VM.esc(x.file)}</div>${x.sheet ? `<div class="t-sub">sheet ${VM.esc(x.sheet)}</div>` : ''}</td>
              <td>${x.rows.length ? pill(b) : ''}</td>
              <td class="num">${VM.num(x.rows.length)}</td><td>${x.error ? `<span style="color:var(--danger)">${VM.esc(x.error)}</span>` : `<span class="muted small">${x.cols.map(c => VM.esc(COL_L[c] || c)).join(' · ')}</span>`}</td></tr>`).join('')}</tbody></table></div>
            ${wrong.length ? `<div class="alert warn" id="qfWrong" style="margin-top:10px">${VM.icon('alert', 's')}<span>Tên file / sheet <b>${wrong.map(x => VM.esc(x.sheet || x.file)).join(', ')}</b> ghi là <b>${SHORT[wrong[0].guess]}</b>, nhưng đang nhập vào sổ <b>${SHORT[b]}</b> – kiểm tra lại đã chọn đúng ô chưa.</span></div>` : ''}
            ${old.length && ok.length ? `<label class="check" style="margin-top:10px"><input type="checkbox" id="qfKeep"> Giữ cả file ${SHORT[b]} đã nhập trước (${old.map(x => VM.esc(x.file + (x.sheet ? ' / ' + x.sheet : ''))).join(', ')}) – bỏ chọn thì file mới <b>thay</b> file cũ</label>` : ''}`;
        };
        el.querySelectorAll('[data-file]').forEach(inp => inp.onchange = async e => {
          const b = inp.dataset.file, files = Array.from(e.target.files || []); // chép ra trước: FileList bị làm rỗng khi xóa value
          e.target.value = '';
          if (!files.length) return;
          const list = await readFiles(files);
          list.forEach(x => { x.guess = guessBook(x.sheet) || guessBook(x.file.replace(/\.[^.]+$/, '')); x.book = b; });
          prev = { book: b, list }; paintPrev();
          setTimeout(() => { const t = q('#qfPrev'); if (t && t.scrollIntoView) t.scrollIntoView({ block: 'nearest' }); }, 0);
        });
        q('[data-x]').onclick = () => close();
        q('[data-cancel]').onclick = () => { prev = null; paintPrev(); };
        q('[data-save]').onclick = () => {
          if (!prev) return;
          const ok = prev.list.filter(x => x.rows.length), b = prev.book, keep = q('#qfKeep') && q('#qfKeep').checked;
          const n = save(ok, keep ? {} : { replaceBook: b }); prev = null; paintPrev(); paintList();
          VM.ui.done(`Đã nhập file quyết toán ${SHORT[b]}`, `${ok.length} sheet · ${VM.num(n)} dòng – hóa đơn quét sau sẽ tự vào đúng sổ`);
          onDone && onDone();
        };
        paintList();
      },
    });
  }
  const COL_L = { inv: 'Số HĐ', pr: 'Số PR', po: 'Số PO', oh: 'Mã OH', sap: 'Mã SAP', sup: 'NCC', name: 'Tên thuốc', unit: 'ĐVT', plan: 'SL dự trù', got: 'SL đã về', left: 'Hàng chưa về', arr: 'Ngày hàng về', date: 'Ngày dự trù' };

  VM.settle = { readFiles, parseSheet, guessBook, save, sheets, remove, match, why, summary, open, BOOK };
})(window.VM);
