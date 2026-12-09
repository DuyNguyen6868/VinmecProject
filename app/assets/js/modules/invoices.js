/* Sổ hóa đơn – ngoại trú (OPD) & nội trú (IPD): hàng về → nhận HĐ → bàn giao NVD → nhập hệ thống */
'use strict';
(function (VM) {
  const { $, $$, esc, icon, num, money } = VM;
  const S = () => VM.store.state;
  const IS = VM.store.INVOICE_STATUS;
  const TAX = [0, 5, 8, 10];
  const BOOK = { OPD: 'Ngoại trú', IPD: 'Nội trú' };
  const NEXT = { no_invoice: { label: 'Đã có HĐ', ic: 'file' }, received: { label: 'Bàn giao NVD', ic: 'arrowr' }, handed: { label: 'Đã nhập', ic: 'check' } };
  const f = { q: '', book: '', tab: 'pending', sup: '', from: '', to: '' };
  let selected = new Set();
  const isPending = i => ['no_invoice', 'received', 'handed'].includes(i.status);
  const me = () => (VM.store.currentUser() || {}).name || '';
  // Đã bàn giao NVD / đã nhập hệ thống: khóa nội dung (số HĐ, NCC, tiền, dòng hàng) – chỉ người có quyền cancel_any (Trưởng khoa) sửa được; máy chủ cũng chặn (api/sync.js vetInvoice)
  const locked = i => i.status === 'handed' || i.status === 'entered';
  const histPush = (inv, action) => { inv.history = inv.history || []; inv.history.push({ at: VM.iso(), by: me(), action }); };

  // ---------- Sổ Ngoại trú / Nội trú theo FILE QUYẾT TOÁN (core/settle.js) ----------
  // Góp ý của khoa 26/11/2026: không bắt chọn sổ trước khi quét nữa – sổ dựa vào file quyết toán (mỗi sổ một file / sheet).
  // Không tìm thấy hóa đơn trong file thì dược sĩ chọn; dược sĩ vẫn chọn tay được (ghi đè, lưu bookSrc 'manual').
  function qtHint() {
    const q = VM.settle.summary();
    const miss = !q.opd ? 'Ngoại trú' : !q.ipd ? 'Nội trú' : '';
    return q.n ? `Sổ Ngoại trú / Nội trú <b>tự xác định theo file quyết toán</b> · ${q.opd} file Ngoại trú · ${q.ipd} file Nội trú${miss ? ` · <b>chưa có file ${miss}</b>` : ''}`
      : 'Chưa nhập file quyết toán – sau khi đọc hóa đơn, app sẽ hỏi sổ Ngoại trú / Nội trú';
  }
  const bookLine = i => i.bookSrc === 'qt' && i.qtRef ? `Sổ ${BOOK[i.book]} theo file quyết toán ${i.qtRef.file}${i.qtRef.sheet ? ' / ' + i.qtRef.sheet : ''}` : `Sổ ${BOOK[i.book]} – dược sĩ chọn`;
  const BOOK_OPTS = [['', 'layers', 'Tự động', '0'], ['OPD', 'cart', 'Ngoại trú', '1'], ['IPD', 'package', 'Nội trú', '2']];
  /** Ô chọn sổ ở hộp Quét hóa đơn / Quét hàng loạt: '' = tự động theo file quyết toán. Phím 0 / 1 / 2 khi hộp là lớp trên cùng. */
  const bookSegHtml = (id, cur) => `<div class="seg sm book-seg" id="${id}" role="radiogroup" aria-label="Sổ hóa đơn">${BOOK_OPTS.map(([b, ic, l, k]) => `<button type="button" role="radio" data-b="${b}" class="${cur === b ? 'active' : ''}" aria-checked="${cur === b}" title="${b ? 'Ghi vào sổ ' + l + ', không theo file quyết toán' : 'Theo file quyết toán'} (phím ${k})">${icon(ic, 's')} ${l}</button>`).join('')}</div>`;
  function bindBookSeg(root, id, onPick) {
    const box = root.querySelector('#' + id); if (!box) return;
    const pick = b => { box.querySelectorAll('[data-b]').forEach(x => { x.classList.toggle('active', x.dataset.b === b); x.setAttribute('aria-checked', String(x.dataset.b === b)); }); onPick(b); };
    box.querySelectorAll('[data-b]').forEach(x => x.onclick = () => pick(x.dataset.b));
    const onKey = e => {
      if (!box.isConnected) { document.removeEventListener('keydown', onKey); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      // chỉ hộp đang nằm trên cùng nhận phím (tiêu điểm có thể còn ở nút trên trang phía sau vừa mở hộp này)
      const ovs = document.querySelectorAll('#modalRoot .overlay'), mine = (root.closest && root.closest('.overlay')) || root;
      if (ovs.length && ovs[ovs.length - 1] !== mine) return;
      const o = BOOK_OPTS.find(x => x[3] === e.key);
      if (o) { e.preventDefault(); e.stopPropagation(); pick(o[0]); }
    };
    document.addEventListener('keydown', onKey);
  }

  // ---------- 3 trường nhập nhanh vào file quyết toán, ĐÚNG thứ tự cột của file quyết toán (góp ý của khoa 08/12/2026):
  //            SL hàng tổng đã về / Ngày hàng về / Số hóa đơn → dán 1 lần vào ô "SL hàng tổng đã về" là đủ 3 cột ----------
  const QT_LABELS = ['SL hàng tổng đã về', 'Ngày hàng về', 'Số hóa đơn'];
  const QT_QTY = 0, QT_DATE = 1;
  const invQty = i => (i.lines && i.lines.length) ? VM.sum(i.lines, l => Number(l.qty) || 0) : (Number(i.totalQty) || 0);
  // Ngày hàng về theo DDMMYY (VD 221126) – định dạng file quyết toán / tool của khoa nhận, không dùng dd/mm/yyyy
  const qtVals = i => [invQty(i) || '', VM.ddmmyy(i.receivedAt), i.invoiceNo || ''];
  // Kiểu ô khi dán vào Excel: ngày DDMMYY và số HĐ giữ dạng chữ (không mất số 0 đầu: 051126, 0001234)
  const qtCells = i => { const v = qtVals(i); return [v[QT_QTY] === '' ? '' : v[QT_QTY], { text: v[QT_DATE] }, { text: v[2] }]; };
  function qtHtml(vals, note) {
    return `<div class="qt-box"><div class="qt-h">${icon('copy', 's')}<b>Nhập nhanh file quyết toán</b><span class="muted small">${note || 'Bấm từng ô để copy, hoặc copy cả 3 rồi dán vào 3 ô liền nhau trong Excel'}</span>
        <button type="button" class="btn sm primary" data-qt-all>${icon('copy', 's')} Copy cả 3 ô</button></div>
      <div class="qt-cells">${QT_LABELS.map((l, k) => `<button type="button" class="qt-cell ${vals[k] === '' ? 'empty' : ''}" data-qt="${k}" title="Copy ${l}"><span>${l}${k === QT_DATE ? ' <small class="muted">DDMMYY</small>' : ''}</span><b class="mono">${vals[k] === '' ? '—' : esc(k === QT_QTY ? num(vals[k]) : vals[k])}</b>${icon('copy', 's')}</button>`).join('')}</div></div>`;
  }
  function bindQt(root, getInv) {
    const getVals = () => qtVals(getInv());
    const flash = (b, ok) => { b.classList.add(ok ? 'copied' : 'copy-fail'); setTimeout(() => b.classList.remove('copied', 'copy-fail'), 900); };
    root.querySelectorAll('[data-qt]').forEach(b => b.onclick = async () => {
      const v = getVals()[+b.dataset.qt]; if (v === '' || v == null) { VM.ui.toast(QT_LABELS[+b.dataset.qt] + ' đang trống', 'warn'); return; }
      const ok = await VM.copyCells([[qtCells(getInv())[+b.dataset.qt]]]); flash(b, ok);
      VM.ui.toast(ok ? `Đã copy ${QT_LABELS[+b.dataset.qt]}: ${v}` : 'Trình duyệt chặn sao chép', ok ? 'ok' : 'bad', 1800);
    });
    const all = root.querySelector('[data-qt-all]');
    if (all) all.onclick = async () => {
      const v = getVals(); const ok = await VM.copyCells([qtCells(getInv())]); flash(all, ok);
      VM.ui.toast(ok ? `Đã copy: ${v.join('  |  ')} – dán vào ô “SL hàng tổng đã về” của file quyết toán` : 'Trình duyệt chặn sao chép', ok ? 'ok' : 'bad', 3500);
    };
  }

  // ---------- 5 trường cho file tool sau khi quét hóa đơn: Số HĐ / Số lô / Hạn dùng / Ngày HĐ / Tổng tiền (08/12/2026) ----------
  // Mỗi dòng hàng (mỗi lô) là 1 dòng khi dán. Ngày dạng DDMMYY như mọi tool của khoa; số HĐ / lô giữ dạng chữ (không mất số 0 đầu).
  // Tổng tiền mặc định = tổng thanh toán của cả hóa đơn (lặp lại mỗi dòng); "Thành tiền từng dòng" nếu tool cần tiền theo lô. Lựa chọn nhớ ở vmhub.toolCopy.
  const TOOL_LABELS = ['Số hóa đơn', 'Số lô', 'Hạn dùng', 'Ngày hóa đơn', 'Tổng tiền'];
  const LS_TOOL = 'vmhub.toolCopy';
  const toolPref = () => Object.assign({ money: 'inv', head: false }, (() => { try { return JSON.parse(localStorage.getItem(LS_TOOL) || '{}'); } catch (_) { return {}; } })());
  function toolCells(inv, pref) {
    const lines = (inv.lines || []).filter(l => l.name || l.code || l.lot);
    const base = l => [{ text: inv.invoiceNo || '' }, { text: (l && l.lot) || '' }, { text: l && l.expiry ? VM.ddmmyy(l.expiry) : '' }, { text: inv.invoiceDate ? VM.ddmmyy(inv.invoiceDate) : '' }];
    const rows = lines.length ? lines.map(l => [...base(l), pref.money === 'line' ? Math.round((Number(l.amount) || 0) * (1 + (Number(l.taxRate) || 0) / 100)) : (Number(inv.total) || 0)]) : [[...base(null), Number(inv.total) || 0]];
    return pref.head ? [TOOL_LABELS, ...rows] : rows;
  }
  function toolHtml() {
    return `<div class="qt-box tool-box"><div class="qt-h">${icon('copy', 's')}<b>Copy cho file tool</b><span class="muted small">Số HĐ · Số lô · Hạn dùng · Ngày HĐ · Tổng tiền – mỗi lô 1 dòng, dán vào ô “Số hóa đơn” đầu tiên</span>
        <button type="button" class="btn sm primary" data-tool-copy>${icon('copy', 's')} Copy 5 cột</button></div>
      <div class="qd-bar tool-opts"><div class="seg" data-tool-money role="group" aria-label="Tổng tiền"><button type="button" data-v="inv" title="Tổng thanh toán của cả hóa đơn">Tổng tiền cả HĐ</button><button type="button" data-v="line" title="Thành tiền của từng dòng (đã gồm VAT)">Thành tiền từng dòng</button></div>
        <label class="check"><input type="checkbox" data-tool-head> Kèm tiêu đề</label></div>
      <div class="table-wrap qd-prev" data-tool-prev></div></div>`;
  }
  function bindTool(root, getInv) {
    const pref = toolPref();
    const keep = () => { try { localStorage.setItem(LS_TOOL, JSON.stringify(pref)); } catch (_) { } };
    const show = c => c && typeof c === 'object' ? c.text : (typeof c === 'number' ? num(c) : String(c ?? ''));
    const paint = () => {
      root.querySelectorAll('[data-tool-money] [data-v]').forEach(b => b.classList.toggle('active', b.dataset.v === pref.money));
      root.querySelector('[data-tool-head]').checked = pref.head;
      const rows = toolCells(getInv(), Object.assign({}, pref, { head: false }));
      root.querySelector('[data-tool-prev]').innerHTML = `<table class="t qd-grid"><thead><tr>${TOOL_LABELS.map((l, k) => `<th class="qd-colh">${l}${k === 2 || k === 3 ? ' <small>DDMMYY</small>' : ''}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, k) => { const v = show(c); return `<td class="${v === '' ? 'qd-miss' : ''} ${k === 4 ? 'num' : 'mono'}">${v === '' ? '—' : esc(v)}</td>`; }).join('')}</tr>`).join('')}</tbody></table>`;
    };
    root.querySelectorAll('[data-tool-money] [data-v]').forEach(b => b.onclick = () => { pref.money = b.dataset.v; keep(); paint(); });
    root.querySelector('[data-tool-head]').onchange = e => { pref.head = e.target.checked; keep(); paint(); };
    root.querySelector('[data-tool-copy]').onclick = async () => {
      const inv = getInv();
      if (!inv.invoiceNo) { VM.ui.toast('Chưa có số hóa đơn', 'warn'); return; }
      const cells = toolCells(inv, pref), n = cells.length - (pref.head ? 1 : 0);
      const ok = await VM.copyCells(cells);
      const miss = (inv.lines || []).filter(l => (l.name || l.code) && (!l.lot || !l.expiry)).length;
      if (ok) VM.ui.done(`Đã copy ${n} dòng cho file tool`, `HĐ ${inv.invoiceNo}${miss ? ` · ${miss} dòng thiếu lô / HSD` : ''} – dán vào ô “Số hóa đơn” đầu tiên`);
      else VM.ui.toast('Trình duyệt chặn sao chép', 'bad');
    };
    paint();
    return paint;
  }

  // ---------- Copy quyết toán cả ngày: 3 trường của mọi hóa đơn nhập trong 1 ngày ----------
  const LS_QT = 'vmhub.qtDay';
  function openDayCopy(day) {
    const pref = Object.assign({ by: 'recv', layout: 'rows', head: false, noInv: false }, (() => { try { return JSON.parse(localStorage.getItem(LS_QT) || '{}'); } catch (_) { return {}; } })());
    const o = Object.assign(pref, { day: day || VM.ymd(), book: f.book });
    const keepPref = () => { try { localStorage.setItem(LS_QT, JSON.stringify({ by: o.by, layout: o.layout, head: o.head, noInv: o.noInv })); } catch (_) { } };
    const shift = (d, k) => { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + k); return VM.ymd(x); };
    const pick = () => S().invoices.filter(i => i.status !== 'cancelled'
      && (o.by === 'recv' ? i.receivedAt === o.day : VM.ymd(new Date(i.createdAt)) === o.day)
      && (!o.book || i.book === o.book)).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
    const cellsOf = list => {
      const rows = list.map(qtCells);
      if (o.layout === 'rows') return o.head ? [QT_LABELS, ...rows] : rows;
      return QT_LABELS.map((l, k) => [...(o.head ? [l] : []), ...rows.map(r => r[k])]);
    };
    const show = c => c && typeof c === 'object' ? c.text : (typeof c === 'number' ? num(c) : String(c ?? ''));
    let cur = [];
    VM.ui.modal({
      title: 'Copy quyết toán trong ngày', ic: 'copy', size: 'lg',
      sub: 'SL hàng tổng đã về · Ngày hàng về · Số hóa đơn (đúng thứ tự cột file quyết toán) của mọi hóa đơn trong ngày – dán một lần',
      body: `<div class="qd-bar">
          <div class="qd-day"><button type="button" class="btn icon" id="qdPrev" aria-label="Ngày trước">${icon('chevl')}</button>
            <input class="input" type="date" id="qdDay" aria-label="Ngày">
            <button type="button" class="btn icon" id="qdNext" aria-label="Ngày sau">${icon('chevr')}</button>
            <button type="button" class="btn sm ghost" id="qdToday">Hôm nay</button></div>
          <div class="seg" id="qdBy" role="group" aria-label="Lọc theo"><button data-v="recv">Ngày hàng về</button><button data-v="created">Ngày ghi sổ</button></div>
          <div class="seg" id="qdBook" role="group" aria-label="Sổ"><button data-v="">Cả 2 sổ</button><button data-v="OPD">Ngoại trú</button><button data-v="IPD">Nội trú</button></div>
        </div>
        <div class="qd-bar">
          <div class="seg" id="qdLayout" role="group" aria-label="Cách dán"><button data-v="rows" title="Mỗi hóa đơn một dòng, 3 cột liền nhau">Mỗi HĐ một dòng</button><button data-v="cols" title="Mỗi hóa đơn một cột, 3 dòng liền nhau">Mỗi HĐ một cột</button></div>
          <label class="check"><input type="checkbox" id="qdHead"> Kèm tiêu đề</label>
          <label class="check"><input type="checkbox" id="qdNoInv"> Kèm hàng về chưa có HĐ</label>
        </div>
        <div id="qdSum" class="qd-sum"></div>
        <div class="table-wrap qd-prev" id="qdPrevT"></div>`,
      foot: `<button class="btn" data-x>Đóng</button><button class="btn primary" id="qdCopy" autofocus>${icon('copy', 's')} <span id="qdCopyL">Copy</span></button>`,
      onMount(el, close) {
        const q = s => el.querySelector(s);
        const segs = [['#qdBy', 'by'], ['#qdBook', 'book'], ['#qdLayout', 'layout']];
        const paint = () => {
          q('#qdDay').value = o.day; q('#qdHead').checked = o.head; q('#qdNoInv').checked = o.noInv;
          segs.forEach(([s, k]) => el.querySelectorAll(s + ' [data-v]').forEach(b => b.classList.toggle('active', b.dataset.v === o[k])));
          const all = pick(), noInv = all.filter(i => i.status === 'no_invoice' || !i.invoiceNo);
          cur = o.noInv ? all : all.filter(i => !noInv.includes(i));
          const missQty = cur.filter(i => !invQty(i));
          q('#qdSum').innerHTML = `<span><b>${cur.length}</b> hóa đơn · SL tổng <b>${num(VM.sum(cur, invQty))}</b>${VM.ymd() === o.day ? ' · hôm nay' : ''}</span>
            ${noInv.length && !o.noInv ? `<span class="pill">${icon('info')}${noInv.length} hàng về chưa có HĐ – không copy</span>` : ''}
            ${missQty.length ? `<span class="pill warn">${icon('alert')}${missQty.length} HĐ chưa có SL tổng</span>` : ''}`;
          q('#qdCopyL').textContent = cur.length ? `Copy ${cur.length} hóa đơn` : 'Copy';
          q('#qdCopy').disabled = !cur.length;
          if (!cur.length) {
            q('#qdPrevT').innerHTML = VM.ui.empty('file', `Không có hóa đơn ${o.by === 'recv' ? 'hàng về' : 'ghi sổ'} ngày ${VM.fmtDate(o.day)}`, all.length ? 'Chỉ có hàng về chưa có số hóa đơn. Tick “Kèm hàng về chưa có HĐ” nếu vẫn muốn copy.' : 'Chọn ngày khác bằng nút ‹ ›.');
            return;
          }
          const grid = cellsOf(cur);
          // Xem trước đúng như sẽ dán; cột / dòng NCC tô mờ để đối chiếu, không được copy
          const ncc = cur.map(i => `${i.supplier || ''}${i.book ? ' · ' + (BOOK[i.book] || i.book) : ''}`);
          const td = (c, r, k) => { const v = show(c), miss = v === ''; return `<td class="${miss ? 'qd-miss' : ''} ${o.head && (o.layout === 'rows' ? r === 0 : k === 0) ? 'qd-h' : ''} ${typeof c === 'number' ? 'num' : 'mono'}">${miss ? '—' : esc(v)}</td>`; };
          // Tên 3 cột luôn hiện trên bảng xem trước (chữ xám, không copy) để biết ô nào là gì; chỉ copy kèm tiêu đề khi tick "Kèm tiêu đề"
          q('#qdPrevT').innerHTML = `<div class="muted small qd-cap">${icon('eye', 's')} Sẽ dán ra như sau – thứ tự cột giống file quyết toán (tên cột xám và ô tô mờ chỉ để đối chiếu, không copy)</div><table class="t qd-grid">${o.layout === 'rows'
            ? `<thead><tr>${QT_LABELS.map((l, k) => `<th class="qd-colh">${l}${k === QT_DATE ? ' <small>DDMMYY</small>' : ''}</th>`).join('')}<th class="qd-colh qd-ref">Nhà cung cấp · Sổ</th></tr></thead><tbody>` + grid.map((r, ri) => `<tr>${r.map((c, k) => td(c, ri, k)).join('')}<td class="qd-ref">${o.head && ri === 0 ? 'NCC' : esc(ncc[ri - (o.head ? 1 : 0)])}</td></tr>`).join('')
            : `<tbody><tr class="qd-ref-r"><th class="qd-colh qd-ref"></th>${o.head ? '<td class="qd-ref"></td>' : ''}${ncc.map(n => `<td class="qd-ref">${esc(n)}</td>`).join('')}</tr>` + grid.map((r, ri) => `<tr><th class="qd-colh">${QT_LABELS[ri]}</th>${r.map((c, k) => td(c, ri, k)).join('')}</tr>`).join('')}</tbody></table>`;
        };
        segs.forEach(([s, k]) => el.querySelectorAll(s + ' [data-v]').forEach(b => b.onclick = () => { o[k] = b.dataset.v; if (k !== 'book') keepPref(); paint(); }));
        q('#qdDay').onchange = e => { if (e.target.value) { o.day = e.target.value; paint(); } };
        q('#qdPrev').onclick = () => { o.day = shift(o.day, -1); paint(); };
        q('#qdNext').onclick = () => { o.day = shift(o.day, 1); paint(); };
        q('#qdToday').onclick = () => { o.day = VM.ymd(); paint(); };
        q('#qdHead').onchange = e => { o.head = e.target.checked; keepPref(); paint(); };
        q('#qdNoInv').onchange = e => { o.noInv = e.target.checked; keepPref(); paint(); };
        q('[data-x]').onclick = () => close();
        q('#qdCopy').onclick = async () => {
          if (!cur.length) return;
          const ok = await VM.copyCells(cellsOf(cur));
          if (!ok) { VM.ui.toast('Trình duyệt chặn sao chép', 'bad'); return; }
          close();
          VM.ui.done(`Đã copy quyết toán ${cur.length} hóa đơn`, `${o.by === 'recv' ? 'Hàng về' : 'Ghi sổ'} ngày ${VM.fmtDate(o.day)} · dán vào ô “SL hàng tổng đã về” đầu tiên của file quyết toán`);
        };
        paint();
      },
    });
  }

  function filtered() {
    let l = S().invoices.filter(i => {
      if (f.tab === 'pending' && !isPending(i)) return false;
      if (!['pending', 'all'].includes(f.tab) && i.status !== f.tab) return false;
      if (f.book && i.book !== f.book) return false;
      if (f.sup && i.supplier !== f.sup) return false;
      if (f.from && i.receivedAt < f.from) return false;
      if (f.to && i.receivedAt > f.to) return false;
      return true;
    });
    if (f.q.trim()) { const q = VM.normalize(f.q); l = l.filter(i => [i.supplier, i.sellerTax, i.invoiceNo, i.refNo, i.prNo, i.poNo, i.grNo, i.note, i.nvdReceiver, ...(i.lines || []).map(x => x.name + ' ' + x.code + ' ' + x.lot)].some(v => VM.normalize(v).includes(q))); }
    return l.sort(newestFirst);
  }
  const newestFirst = (a, b) => String((b.receivedAt || '') + (b.createdAt || '')).localeCompare(String((a.receivedAt || '') + (a.createdAt || '')));

  function render(view, top, arg) {
    selected = new Set();
    if (arg === 'overdue') f.tab = 'pending'; // liên kết cũ tới tab "Quá … ngày" đã bỏ
    if (['pending', 'no_invoice', 'received', 'handed', 'entered', 'all'].includes(arg)) f.tab = arg;
    top.innerHTML = `<button class="btn" id="iQtf" title="File quyết toán Ngoại trú / Nội trú – app dựa vào đây để tự xếp hóa đơn vào đúng sổ"></button>
      <button class="btn" id="iDay" title="Copy 3 trường quyết toán của mọi hóa đơn trong ngày (phím Q)">${icon('copy')}<span class="label">Quyết toán ngày</span></button>
      <button class="btn icon hide-m" id="iPrint" title="In sổ hóa đơn" aria-label="In sổ">${icon('printer')}</button>
      <button class="btn icon" id="iXls" title="Xuất Excel sổ hóa đơn (sheet đầu: Quyết toán)" aria-label="Xuất Excel">${icon('download')}</button>
      <button class="btn" id="iNew">${icon('edit')}<span class="label">Ghi tay</span> <span class="kbd hide-m">N</span></button>
      <button class="btn primary" id="iScan">${icon('scan')}<span class="label">Quét hóa đơn</span> <span class="kbd hide-m">S</span></button>`;
    const sups = [...new Set([...S().settings.suppliers, ...S().invoices.map(i => i.supplier)].filter(Boolean))].sort();
    view.innerHTML = `<div class="kpis" id="iKpis"></div>
      <div class="card">
        <div class="toolbar">
          <div class="seg" id="iBook"><button data-b="">Tất cả</button><button data-b="OPD">Ngoại trú</button><button data-b="IPD">Nội trú</button></div>
          <div class="input-icon grow">${icon('search')}<input class="input" id="iQ" type="search" placeholder="Tìm kiếm" title="NCC, số HĐ, mã tra cứu, PR/PO, tên thuốc, số lô"></div>
          <select class="select xd" id="iSup" aria-label="Nhà cung cấp" style="max-width:260px"><option value="">Mọi nhà cung cấp</option>${sups.map(s => `<option ${s === f.sup ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
          <input class="input xd" type="date" id="iFrom" value="${f.from}" aria-label="Từ ngày" style="width:auto"><input class="input xd" type="date" id="iTo" value="${f.to}" aria-label="Đến ngày" style="width:auto">
        </div>
        <div class="toolbar i-tabs-bar"><div class="seg" id="iTabs"></div><div id="iBulk" class="i-bulk"></div></div>
        <div class="table-wrap it-wrap" id="iTable"></div>
      </div>`;
    $$('#iBook [data-b]').forEach(b => b.onclick = () => { f.book = b.dataset.b; draw(); });
    $('#iQ').oninput = VM.debounce(() => { f.q = $('#iQ').value; draw(); }, 150);
    $('#iSup').onchange = e => { f.sup = e.target.value; draw(); };
    $('#iFrom').onchange = e => { f.from = e.target.value; draw(); };
    $('#iTo').onchange = e => { f.to = e.target.value; draw(); };
    $('#iNew').onclick = () => openEditor();
    $('#iScan').onclick = openScan;
    $('#iXls').onclick = openExport;
    $('#iPrint').onclick = () => printBook(filtered());
    $('#iDay').onclick = () => openDayCopy();
    $('#iQtf').onclick = () => openSettle();
    const key = e => { if ((e.key === 'q' || e.key === 'Q') && !e.ctrlKey && !e.metaKey && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) && !$('#modalRoot').children.length) { e.preventDefault(); openDayCopy(); return; } if (e.key === 's' && !e.ctrlKey && !e.metaKey && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) && !$('#modalRoot').children.length) { e.preventDefault(); openScan(); return; } if (e.key === 'n' && !e.ctrlKey && !e.metaKey && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) && !$('#modalRoot').children.length) { e.preventDefault(); openEditor(); } };
    document.addEventListener('keydown', key);
    draw();
    if (arg === 'scan') setTimeout(openScan, 30);
    if (arg === 'batch') setTimeout(openBatch, 30);
    if (arg === 'new') setTimeout(() => openEditor(), 30);
    if (arg === 'qt') setTimeout(() => openDayCopy(), 30);
    if (arg === 'qtfile') setTimeout(() => openSettle(), 30);
    return () => document.removeEventListener('keydown', key);
  }

  // Nút "File quyết toán": số sheet đã nhập; chưa nhập thì viền vàng nhắc
  function paintQtf() {
    const b = $('#iQtf'); if (!b) return;
    const qs = VM.settle.summary();
    b.classList.toggle('qt-need', !qs.opd || !qs.ipd);
    b.title = !qs.n ? 'Chưa nhập file quyết toán Ngoại trú và Nội trú' : !qs.opd ? 'Chưa có file quyết toán Ngoại trú' : !qs.ipd ? 'Chưa có file quyết toán Nội trú' : 'File quyết toán Ngoại trú / Nội trú';
    b.innerHTML = `${icon('layers')}<span class="label">File quyết toán</span>${qs.n ? `<span class="cnt">${qs.n}</span>` : ''}`;
  }
  const openSettle = () => VM.settle.open(paintQtf);

  function draw() {
    paintQtf();
    const all = S().invoices;
    const c = st => all.filter(i => i.status === st).length;
    const monthTotal = VM.sum(all.filter(i => i.status !== 'cancelled' && (i.receivedAt || '').slice(0, 7) === VM.ymd().slice(0, 7)), i => i.total);
    $('#iKpis').innerHTML = [
      ['no_invoice', 'danger', 'alert', 'Hàng về chưa có HĐ', c('no_invoice')],
      ['received', 'warn', 'file', 'Chờ bàn giao NVD', c('received')],
      ['handed', 'info', 'hourglass', 'Chờ nhập hệ thống', c('handed')],
      ['all', '', 'trend', 'Giá trị nhận tháng này', money(monthTotal)],
    ].map(([t, cls, ic, label, val]) => `<div class="card kpi clickable" role="button" tabindex="0" data-kt="${t}"><div class="kpi-ic ${cls}">${icon(ic)}</div><div><span>${label}</span><strong ${t === 'no_invoice' && val ? 'style="color:var(--danger)"' : ''}>${val}</strong></div></div>`).join('');
    $$('#iKpis [data-kt]').forEach(k => k.onclick = k.onkeydown = e => { if (e.type === 'keydown' && e.key !== 'Enter') return; f.tab = k.dataset.kt; draw(); });
    $$('#iBook [data-b]').forEach(b => b.classList.toggle('active', b.dataset.b === f.book));
    const tabs = [['pending', 'Chưa xong', all.filter(isPending).length], ['no_invoice', 'Chưa có HĐ', c('no_invoice')], ['received', 'Đã nhận HĐ', c('received')], ['handed', 'Đã bàn giao', c('handed')], ['entered', 'Đã nhập', c('entered')], ['all', 'Tất cả', all.length]];
    $('#iTabs').innerHTML = tabs.map(([k, l, n]) => `<button data-t="${k}" class="${f.tab === k ? 'active' : ''}">${l} <span class="cnt">${n}</span></button>`).join('');
    $$('#iTabs [data-t]').forEach(b => b.onclick = () => { f.tab = b.dataset.t; draw(); });

    const list = filtered();
    selected.forEach(id => { if (!list.some(i => i.id === id)) selected.delete(id); });
    const sel = list.filter(i => selected.has(i.id));
    $('#iBulk').innerHTML = sel.length ? `<span class="muted small i-bulk-n">Đã chọn <b>${sel.length}</b></span>
      <button class="btn sm" id="bQt" title="Mỗi hóa đơn một dòng: SL tổng · ngày hàng về · số HĐ">${icon('copy', 's')} Copy quyết toán</button>
      <button class="btn sm" id="bPrint">${icon('printer', 's')} Phiếu bàn giao</button>
      ${sel.some(i => i.status === 'received') ? `<button class="btn primary sm" id="bHand">${icon('arrowr', 's')} Bàn giao NVD</button>` : ''}
      ${sel.some(i => i.status === 'handed') ? `<button class="btn tonal sm" id="bEnter">${icon('check', 's')} Đã nhập hệ thống</button>` : ''}` : '';
    if ($('#bPrint')) $('#bPrint').onclick = () => printHandover(sel);
    if ($('#bQt')) $('#bQt').onclick = async () => { const ok = await VM.copyCells(sel.map(qtCells)); VM.ui.toast(ok ? `Đã copy ${sel.length} dòng – dán vào file quyết toán` : 'Trình duyệt chặn sao chép', ok ? 'ok' : 'bad'); };
    if ($('#bHand')) $('#bHand').onclick = () => handOver(sel.filter(i => i.status === 'received'));
    if ($('#bEnter')) $('#bEnter').onclick = () => markEntered(sel.filter(i => i.status === 'handed'));

    if (!list.length) {
      $('#iTable').innerHTML = VM.ui.empty(f.tab === 'pending' ? 'checkc' : 'file', f.tab === 'pending' ? 'Không còn hóa đơn tồn đọng' : 'Không có hóa đơn', f.tab === 'pending' ? 'Mọi hóa đơn đã được nhập hệ thống.' : 'Thử đổi bộ lọc hoặc ghi hóa đơn mới.', `<button class="btn primary" id="iNew2">${icon('plus', 's')} Ghi hóa đơn</button>`);
      $('#iNew2').onclick = () => openEditor();
    } else {
      $('#iTable').innerHTML = `<table class="t it"><thead><tr><th class="i-c-chk"><input type="checkbox" id="iAll" aria-label="Chọn tất cả"></th><th class="i-c-date">Hàng về</th><th class="i-c-ncc">Nhà cung cấp · Số HĐ</th><th class="i-c-book">Sổ</th><th class="num i-c-items xd">Mặt hàng</th><th class="num i-c-tot">Tổng tiền</th><th class="i-c-nvd xd">Bàn giao</th><th class="i-c-st">Trạng thái</th><th class="i-c-act"><span class="sr-only">Thao tác</span></th></tr></thead><tbody>
        ${list.map(i => {
          const st = IS[i.status] || IS.received, nx = NEXT[i.status];
          return `<tr class="clickable ${i.status === 'entered' || i.status === 'cancelled' ? 'done' : ''}" data-id="${i.id}">
            <td data-stop><input type="checkbox" data-sel="${i.id}" ${selected.has(i.id) ? 'checked' : ''} aria-label="Chọn"></td>
            <td class="i-date i-c-date" title="Ghi sổ ${esc(VM.ago(i.createdAt))}"><b>${VM.fmtDate(i.receivedAt)}</b><div class="t-sub xd">${VM.ago(i.createdAt)}</div></td>
            <td class="i-ncc"><div class="t-title" title="${esc(i.supplier)}">${esc(i.supplier)}</div><div class="i-meta"><span>${VM.fmtDate(i.receivedAt)} · ${esc(BOOK[i.book] || i.book)}</span>${i.total ? `<b class="i-meta-tot">${money(i.total)}</b>` : ''}${VM.ui.pill(st.cls, st.label)}</div><div class="t-sub">${i.invoiceNo ? `HĐ <span class="mono">${esc(i.invoiceNo)}</span>${i.sellerTax ? ` · MST <span class="mono">${esc(i.sellerTax)}</span>` : ''}<span class="xd">${i.invoiceDate ? ' · ngày HĐ ' + VM.fmtDate(i.invoiceDate) : ''}${i.poNo ? ` · PO <span class="mono">${esc(i.poNo)}</span>` : ''}</span>` : '<span style="color:var(--danger)">Chưa có số HĐ</span>'}</div>${i.note ? `<div class="t-sub xd">“${esc(i.note)}”</div>` : ''}</td>
            <td class="i-c-book">${VM.ui.pill(i.book === 'IPD' ? 'info' : 'pri', BOOK[i.book] || i.book)}</td>
            <td class="num i-c-items xd">${num(i.itemCount || 0)}</td>
            <td class="num i-c-tot"><b>${i.total ? money(i.total) : '—'}</b>${i.tax ? `<div class="t-sub xd">VAT ${num(i.tax)}</div>` : ''}</td>
            <td class="i-c-nvd xd">${i.nvdReceiver ? `<div>${esc(i.nvdReceiver)}</div><div class="t-sub">${VM.fmtDT(i.nvdAt)}</div>` : '<span class="muted">—</span>'}</td>
            <td class="i-c-st">${VM.ui.pill(st.cls, st.label)}${st.step >= 0 ? `<div class="steps xd" style="margin-top:6px" title="Bước ${st.step}/3">${[1, 2, 3].map(k => `<i class="${st.step >= k ? 'on' : ''}"></i>`).join('')}</div>` : ''}</td>
            <td class="i-c-act" data-stop><div class="actions">${nx ? `<button class="btn ${i.status === 'no_invoice' ? '' : 'tonal'} sm i-next" data-next="${i.id}" title="${nx.label}" aria-label="${nx.label}">${icon(nx.ic, 's')}<span class="lbl">${nx.label}</span></button>` : ''}${i.status !== 'cancelled' ? `<button class="btn ghost icon sm" data-qtrow="${i.id}" title="Copy 3 ô cho file quyết toán: SL tổng · ngày hàng về · số HĐ" aria-label="Copy cho file quyết toán">${icon('copy', 's')}</button>` : ''}<button class="btn ghost icon sm xd" data-open="${i.id}" aria-label="Chi tiết">${icon('chevr', 's')}</button></div></td></tr>`;
        }).join('')}</tbody></table>`;
      $$('#iTable tr[data-id]').forEach(tr => tr.onclick = () => openDetail(tr.dataset.id));
      $$('#iTable [data-stop]').forEach(td => td.onclick = e => e.stopPropagation());
      $$('#iTable [data-open]').forEach(b => b.onclick = () => openDetail(b.dataset.open));
      $$('#iTable [data-next]').forEach(b => b.onclick = () => advance(b.dataset.next));
      $$('#iTable [data-qtrow]').forEach(b => b.onclick = async () => { const inv = find(b.dataset.qtrow), v = qtVals(inv); const ok = await VM.copyCells([qtCells(inv)]); VM.ui.toast(ok ? `Đã copy: ${v.join('  |  ')}` : 'Trình duyệt chặn sao chép', ok ? 'ok' : 'bad', 3000); });
      $$('#iTable [data-sel]').forEach(c => c.onchange = () => { c.checked ? selected.add(c.dataset.sel) : selected.delete(c.dataset.sel); draw(); });
      const a = $('#iAll'); a.checked = list.every(i => selected.has(i.id)); a.onchange = () => { list.forEach(i => a.checked ? selected.add(i.id) : selected.delete(i.id)); draw(); };
    }
    VM.ui.renderNav();
  }

  // ---------- workflow ----------
  const find = id => S().invoices.find(x => x.id === id);
  async function advance(id) {
    const inv = find(id);
    if (inv.status === 'no_invoice') return openEditor(id, { receiveInvoice: true });
    if (inv.status === 'received') return handOver([inv]);
    if (inv.status === 'handed') return markEntered([inv]);
  }
  async function handOver(list) {
    if (!list.length) return;
    const nvd = [...S().staff].sort((a, b) => (/nghiệp vụ/i.test(b.role) ? 1 : 0) - (/nghiệp vụ/i.test(a.role) ? 1 : 0)).map(s => s.name);
    const who = await VM.ui.confirm({ title: list.length > 1 ? `Bàn giao ${list.length} hóa đơn cho NVD` : 'Bàn giao hóa đơn cho Nghiệp vụ dược', message: list.map(i => `<div>• ${esc(i.supplier)} · HĐ <b class="mono">${esc(i.invoiceNo || '—')}</b> · ${money(i.total)}</div>`).join(''), ok: 'Đã bàn giao', ic: 'arrowr', input: { label: 'Người nhận (Nghiệp vụ dược)', required: true, options: nvd } });
    if (!who) return;
    const at = VM.iso();
    list.forEach(i => { i.status = 'handed'; i.nvdReceiver = who; i.nvdAt = at; histPush(i, 'Bàn giao NVD – ' + who); VM.store.log('Bàn giao hóa đơn', 'Sổ hóa đơn', `${i.supplier} · ${i.invoiceNo} → ${who}`, i.invoiceNo); });
    VM.store.save('invoice-hand'); selected.clear(); draw();
    VM.ui.done('Bàn giao thành công', `${list.length} hóa đơn cho ${who}`, { action: { label: 'In phiếu bàn giao', fn: () => printHandover(list) } });
  }
  async function markEntered(list) {
    if (!list.length) return;
    const ref = await VM.ui.confirm({ title: list.length > 1 ? `Đánh dấu ${list.length} hóa đơn đã nhập hệ thống` : 'Đã nhập hóa đơn vào hệ thống', message: 'NVD đã nhập hóa đơn lên SAP / hệ thống kế toán.', ok: 'Xác nhận', ic: 'check', input: { label: 'Số chứng từ nhập kho (GR / SAP) – nếu có', placeholder: 'VD: 5000123456' } });
    if (ref === false) return;
    list.forEach(i => { i.status = 'entered'; i.enteredAt = VM.iso(); i.enteredBy = me(); if (ref !== true) i.grNo = ref; histPush(i, 'Đã nhập hệ thống' + (ref && ref !== true ? ' · CT ' + ref : '')); VM.store.log('Nhập hóa đơn vào hệ thống', 'Sổ hóa đơn', `${i.supplier} · ${i.invoiceNo}`, i.invoiceNo); });
    VM.store.save('invoice-enter'); selected.clear(); draw(); VM.ui.done('Đã nhập hệ thống', `${list.length} hóa đơn`);
  }

  // ---------- checks ----------
  function lastPrice(code, unit, excludeId) {
    if (!code) return null;
    const c = code.toLowerCase();
    const inv = S().invoices.filter(i => i.id !== excludeId && i.status !== 'cancelled').sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
    for (const i of inv) for (const l of i.lines || []) if ((l.code || '').toLowerCase() === c && (!unit || l.unit === unit)) return { price: l.price * (1 - (l.discount || 0) / 100), at: i.receivedAt, sup: i.supplier };
    return null;
  }
  // Mã số thuế người bán (NCC): 10 số, hoặc 10 số-3 số (chi nhánh). Gõ liền 13 số cũng nhận, tự thêm dấu "-".
  const MST_RE = /^\d{10}(-\d{3})?$/;
  const cleanMst = v => { const t = String(v || '').replace(/[\s.]/g, '').trim(); return /^\d{13}$/.test(t) ? t.slice(0, 10) + '-' + t.slice(10) : t; };
  /** MST đã từng ghi cho NCC này (hóa đơn gần nhất) / NCC đã từng ghi với MST này */
  const mstOf = sup => { const k = VM.normalize(sup); if (!k) return ''; const x = S().invoices.slice().reverse().find(i => i.sellerTax && VM.normalize(i.supplier) === k); return x ? x.sellerTax : ''; };
  const supOf = mst => { if (!mst) return ''; const x = S().invoices.slice().reverse().find(i => i.sellerTax === mst && i.supplier); return x ? x.supplier : ''; };
  function warnings(d, noInv) {
    const w = [];
    const n = s => String(s || '').trim().replace(/^0+/, '');
    if (!noInv && d.invoiceNo && d.supplier) {
      const dup = S().invoices.find(x => x.id !== d.id && x.status !== 'cancelled' && n(x.invoiceNo) === n(d.invoiceNo) && (VM.normalize(x.supplier) === VM.normalize(d.supplier) || (d.sellerTax && x.sellerTax === d.sellerTax)));
      if (dup) w.push({ lvl: 'bad', text: `Trùng hóa đơn: ${esc(dup.supplier)} số ${esc(dup.invoiceNo)} đã ghi ngày ${VM.fmtDate(dup.receivedAt)} (${IS[dup.status].label}).` });
    }
    if (d.sellerTax && !MST_RE.test(d.sellerTax)) w.push({ lvl: 'warn', text: `Mã số thuế <b>${esc(d.sellerTax)}</b> không đúng dạng: MST có 10 chữ số, chi nhánh thêm "-" + 3 số (VD 0101234567-001).` });
    const pt = d._printed && d._printed.total;
    if (pt && (d.lines || []).some(l => l.name)) {
      const calc = VM.store.calcInvoice(Object.assign({}, d, { lines: d.lines.filter(l => l.name).map(l => Object.assign({}, l)) })).total;
      if (Math.abs(calc - pt) > Math.max(1000, pt * 0.002)) w.push({ lvl: 'bad', text: `Tổng tính từ các dòng hàng ${num(calc)} ≠ tổng in trên hóa đơn ${num(pt)} (lệch ${num(calc - pt)}). Đối chiếu lại số lượng / đơn giá / thuế suất.` });
    }
    (d.lines || []).forEach((l, k) => {
      if (!l.name) return;
      const days = VM.daysUntil(l.expiry);
      if (l.expiry && days < 180) w.push({ lvl: days < 0 ? 'bad' : 'warn', text: `Dòng ${k + 1} – ${esc(l.name)}: ${days < 0 ? 'đã hết hạn' : `hạn dùng còn ${days} ngày (< 6 tháng)`}. Kiểm tra trước khi nhận hàng.` });
      const lp = lastPrice(l.code, l.unit, d.id), p = (Number(l.price) || 0) * (1 - (Number(l.discount) || 0) / 100);
      if (lp && lp.price && p && Math.abs(p - lp.price) / lp.price * 100 > S().settings.priceDiffPct)
        w.push({ lvl: 'warn', text: `Dòng ${k + 1} – ${esc(l.name)}: giá ${num(Math.round(p))} khác lần nhập trước ${num(Math.round(lp.price))} (${VM.fmtDate(lp.at)}) ${Math.round((p - lp.price) / lp.price * 100)}% – hỏi Quản lý dược.` });
    });
    return w;
  }
  function taxSumHtml(inv) {
    const rates = Object.keys(inv.taxByRate || {}).sort((a, b) => a - b);
    const r = (a, b, c, d, cls = '') => `<span class="${cls}">${a}</span><span class="num ${cls}">${b}</span><span class="num ${cls}">${c}</span><span class="num ${cls}">${d}</span>`;
    return `<div class="tax-sum">${r('Thuế suất', 'Tiền hàng', 'Tiền thuế', 'Cộng', 'h')}
      ${rates.map(k => { const x = inv.taxByRate[k]; return r(k + '%', num(Math.round(x.net)), num(Math.round(x.tax)), num(Math.round(x.net + x.tax))); }).join('')}
      <span><b>Tổng cộng</b></span><span class="num"><b>${num(inv.subtotal)}</b></span><span class="num"><b>${num(inv.tax)}</b></span><span class="num tot">${money(inv.total)}</span></div>`;
  }

  // ---------- editor ----------
  // ---------- Khớp tên thuốc NCC ↔ thuốc trong hệ thống: khối dưới ô tên hàng (08/12/2026; tự nhận diện + mã OH 09/12/2026) ----------
  // Danh mục hệ thống = Danh mục hàng bán lẻ + Danh mục thuốc vay (VM.store.sysItems), khóa là mã OH.
  // Sau khi quét / đọc XML: dòng nào chắc chắn (đã nhớ cho NCC này, hoặc điểm cao + đúng hàm lượng + hơn hẳn thuốc thứ 2) được nhận diện luôn;
  // dòng chưa chắc hiện gợi ý để bấm xác nhận. Tên trên HĐ giữ nguyên (là chứng từ), tên + mã OH trong hệ thống lưu ở l.oh / l.ohName.
  const BY_TXT = { auto: 'tự nhận diện', mem: 'đã nhớ', user: '' };
  function matchChip(l, supplier) {
    if (!String(l.name || '').trim()) return '';
    const it = VM.store.lineSys(l);
    if (it) return `<span class="mchip ok" title="${l.pidBy === 'auto' ? 'Máy tự nhận diện theo tên + hàm lượng – kiểm tra lại, bấm Đổi nếu sai' : l.pidBy === 'mem' ? 'Nhớ từ hóa đơn trước của NCC này' : 'Đã khớp với thuốc trong hệ thống'}">${icon('check', 's')}<b>${esc(it.name)}${it.strength && !VM.normalize(it.name).includes(VM.normalize(it.strength)) ? ' ' + esc(it.strength) : ''}</b><span class="mono oh">OH ${esc(it.code)}</span>${BY_TXT[l.pidBy] ? `<em>${BY_TXT[l.pidBy]}</em>` : ''}<button type="button" data-mt-pick title="Đổi thuốc">Đổi</button><button type="button" data-mt-clear aria-label="Bỏ khớp" title="Bỏ khớp">×</button></span>`;
    const top = VM.store.matchName(l.name, supplier, 1).list[0];
    if (top) return `<span class="mchip sug ${top.diff ? 'diff' : ''}" title="${top.diff ? 'Khác hàm lượng – kiểm tra kỹ' : 'Chưa chắc chắn – bấm để xác nhận'}"><button type="button" data-mt-ok="${esc(top.p.code)}">${icon(top.diff ? 'alert' : 'link', 's')}≈ <b>${esc(top.p.name)}</b> <span class="mono">OH ${esc(top.p.code)}</span> <span>${Math.round(top.s * 100)}%</span>${top.diff ? ' · khác hàm lượng' : ''}</button><button type="button" data-mt-pick>Chọn khác</button></span>`;
    return `<span class="mchip none"><button type="button" data-mt-pick>${icon('search', 's')} Chưa có trong hệ thống – tìm</button></span>`;
  }
  function pickProduct(name, supplier, onPick) {
    VM.ui.modal({
      title: 'Chọn thuốc trong hệ thống', ic: 'link', size: 'lg', sub: `Tên trên hóa đơn: <b>${esc(name)}</b>`,
      body: `<div class="input-icon">${icon('search')}<input class="input" id="mpQ" placeholder="Tìm theo tên / mã OH / mã SAP" autocomplete="off"></div><div id="mpList" class="mp-list"></div>
        <div class="muted small" style="margin-top:8px">Tìm trong Danh mục hàng bán lẻ + Danh mục thuốc vay. Lựa chọn được <b>ghi nhớ</b> theo nhà cung cấp + tên trên hóa đơn: hóa đơn sau của cùng NCC tự nhận diện.</div>`,
      foot: `<button class="btn" data-x>Đóng</button>`,
      onMount(el, close) {
        const q = el.querySelector('#mpQ'), box = el.querySelector('#mpList'), CAT = VM.store.CATEGORIES;
        const draw = () => {
          const t = q.value.trim();
          const items = t ? VM.search(VM.store.sysItems().list, t, ['name', 'code', 'sap']).slice(0, 12).map(p => ({ p, s: VM.store.nameScore(name, p) }))
            : VM.store.matchName(name, supplier, 10).list;
          box.innerHTML = items.length ? items.map(({ p, s, diff }) => `<button type="button" class="mp-i" data-id="${esc(p.code)}"><span class="tag ${CAT[p.category] ? p.category : 'other'}">${esc((CAT[p.category] || CAT.other).short)}</span><b>${esc(p.name)}</b>${p.strength ? `<span class="muted">${esc(p.strength)}</span>` : ''}<span class="mono muted">OH ${esc(p.code)}</span><span class="mp-s ${diff ? 'diff' : ''}">${Math.round(s * 100)}%${diff ? ' · khác hàm lượng' : ''}</span></button>`).join('')
            : `<div class="muted" style="padding:14px">Không tìm thấy – gõ tên khác, hoặc thêm thuốc vào hệ thống trước (Khác → Danh mục chung → Thêm 1 thuốc).</div>`;
          box.querySelectorAll('[data-id]').forEach(b => b.onclick = () => { close(); onPick(b.dataset.id); });
        };
        q.oninput = VM.debounce(draw, 120);
        q.onkeydown = e => { if (e.key === 'Enter') { const b = box.querySelector('[data-id]'); if (b) b.click(); } };
        el.querySelector('[data-x]').onclick = () => close();
        draw(); setTimeout(() => q.focus(), 30);
      },
    });
  }

  const blankLine = () => ({ id: VM.uid('ln_'), code: '', name: '', country: '', lot: '', expiry: '', unit: '', qty: 1, price: 0, discount: 0, taxRate: 5 });
  function openEditor(id, opts = {}) {
    const src = id ? find(id) : null;
    if (src && locked(src) && !VM.store.can('cancel_any')) return VM.ui.toast('Hóa đơn đã bàn giao NVD / đã nhập hệ thống – chỉ Trưởng khoa sửa được', 'warn', 4000);
    const d = src ? JSON.parse(JSON.stringify(src)) : { id: '', book: f.book || 'OPD', receivedAt: VM.ymd(), supplier: '', invoiceNo: '', invoiceDate: VM.ymd(), refNo: '', prNo: '', poNo: '', itemCount: '', receivedBy: me(), pharmacyReceiver: '', subtotal: '', tax: '', total: '', lines: [], status: 'received', note: '' };
    const bt = opts.batch || null; // đang đối chiếu một đơn trong lô "Quét hàng loạt"
    if (bt) { d.book = bt.book || ''; d.receivedAt = bt.receivedAt; }
    // Sổ OPD / IPD (góp ý của khoa 26/11/2026): hóa đơn mới tự xếp sổ theo FILE QUYẾT TOÁN (VM.settle.match – số HĐ, rồi dòng hàng).
    // Không khớp → dược sĩ chọn. opts.book = dược sĩ đã chọn tay ở hộp Quét hóa đơn. Hóa đơn đã có giữ sổ cũ (chỉ nhắc nếu file ghi khác).
    if (!src && !bt) d.book = opts.book || '';
    let bookManual = !!src || !!opts.book || !!(bt && bt.bookManual);
    if (!src) d.bookSrc = opts.book || (bt && bt.bookManual) ? 'manual' : '';
    let handled = false;
    let ocrOrig = null, hdrOrig = {};
    if (opts.prefill) {
      const pf = opts.prefill;
      if (pf.sellerTax) pf.sellerTax = cleanMst(pf.sellerTax);
      ['supplier', 'sellerTax', 'invoiceNo', 'invoiceDate', 'refNo', 'poNo'].forEach(k => { if (pf[k]) { d[k] = pf[k]; hdrOrig[k] = pf[k]; } });
      if (pf.invoiceSymbol) d.invoiceSymbol = pf.invoiceSymbol;
      if (pf.lines && pf.lines.length) d.lines = pf.lines.map(l => Object.assign({}, l, { _o: Object.assign({}, l) }));
      d._printed = { subtotal: pf.printedSubtotal, tax: pf.printedTax, total: pf.printedTotal };
      if (!d.lines.length) Object.assign(d, { subtotal: pf.printedSubtotal || '', tax: pf.printedTax || '', total: pf.printedTotal || '' });
      ocrOrig = d.lines.map(l => l._o);
      if (src && src.status === 'no_invoice') opts.receiveInvoice = true;
    }
    const banner = opts.source === 'xml' ? `<div class="alert ok" style="margin-bottom:14px">${icon('checkc', 's')}<span><b>Nhập từ file XML hóa đơn điện tử</b> – dữ liệu gốc do nhà cung cấp phát hành, không qua OCR. Chỉ cần kiểm tra số lô / hạn dùng và bổ sung PR/PO.</span></div>`
      : opts.source === 'ocr' ? `<div class="ocr-banner">${opts.preview ? `<button type="button" class="ocr-thumb" id="ivPrev" title="Xem ảnh gốc"><img src="${opts.preview}" alt="Ảnh hóa đơn"></button>` : ''}
          <div><b>${icon('scan', 's')} Dữ liệu do OCR đọc – cần đối chiếu</b><br>Các ô <span class="ai-fill-demo">tô vàng</span> do máy đọc: kiểm tra với hóa đơn gốc; ô sẽ hết vàng khi bạn sửa. Tổng tiền được so với tổng in trên hóa đơn. Ảnh chỉ giữ tạm trong phiên này, không lưu vào sổ.</div></div>` : '';
    let noInv = d.status === 'no_invoice' && !opts.receiveInvoice;
    let detail = (d.lines || []).length > 0;
    const canToggleNoInv = !src || ['no_invoice', 'received'].includes(src.status);
    const sups = [...new Set([...S().settings.suppliers, ...S().invoices.map(i => i.supplier)].filter(Boolean))];
    const v = x => esc(x == null ? '' : x);
    // Ghi mới bằng tay: bước 1 là quét mã QR trên hóa đơn / gõ số HĐ, các ô khác chỉ mở sau đó
    const scanFirst = !src && !opts.prefill;
    let scanned = !scanFirst;
    const firstHtml = scanFirst ? `<div class="scan-first" id="ivFirst">
        <div class="step-l"><span class="stp">1</span> Quét mã hóa đơn <span class="req">*</span><span class="muted small" style="font-weight:400">– mã QR in trên hóa đơn, hoặc gõ số hóa đơn rồi Enter</span></div>
        <div class="scan-row">
          <div class="input-icon scan-in">${icon('scan')}<input class="input" id="ivCode" autocomplete="off" placeholder="Quét mã QR / gõ số hóa đơn" aria-label="Mã hoặc số hóa đơn" autofocus></div>
          <button type="button" class="btn icon" id="ivCam" title="Quét bằng camera" aria-label="Quét bằng camera">${icon('qr')}</button>
          <button type="button" class="btn primary" id="ivGo">Tiếp tục ${icon('arrowr', 's')}</button>
        </div>
        <div class="sf-alt">
          <label class="btn ghost sm" title="Đọc thẳng dữ liệu gốc – chính xác 100%"><input type="file" accept=".xml,text/xml,application/xml" id="ivXml" hidden>${icon('file', 's')} Có file XML hóa đơn điện tử</label>
          <button type="button" class="btn ghost sm" id="ivNoInvGo">${icon('truck', 's')} Hàng về – chưa có hóa đơn</button>
        </div>
        <div class="alert bad hidden" id="ivFirstErr"></div>
        <div class="muted small qt-hint">${icon('layers', 's')}<span>${qtHint()}</span></div>
      </div>` : '';

    VM.ui.modal({
      title: bt ? `Đối chiếu đơn ${bt.pos}/${bt.of}` : src ? (opts.receiveInvoice ? 'Cập nhật hóa đơn đã nhận' : 'Sửa hóa đơn') : 'Ghi hóa đơn / hàng về',
      sub: bt ? `Quét hàng loạt · file <b>${esc(bt.file)}</b> · kiểm tra rồi lưu${bt.more ? ', app tự mở đơn tiếp theo' : ''}` : 'Các trường có <span class="req">*</span> là bắt buộc. Chi tiết dòng hàng là tùy chọn.', ic: 'file', size: 'xl', dismissable: false,
      onClose: () => { if (bt && !handled) bt.onCancel(); },
      body: `${banner}${firstHtml}<div id="ivTool" class="hidden"></div><div id="ivQT" class="${scanned ? '' : 'hidden'}"></div><fieldset class="form-grid lock-area" id="ivForm" ${scanned ? '' : 'disabled'}>
          <div class="c12" style="display:flex;gap:14px;flex-wrap:wrap;align-items:center">
            <div class="seg" id="ivBook"><button type="button" data-b="OPD">${icon('cart', 's')} Ngoại trú (OPD)</button><button type="button" data-b="IPD">${icon('package', 's')} Nội trú (IPD)</button></div>
            <span class="book-note" id="ivBookNote" aria-live="polite"></span>
            <label class="check" ${canToggleNoInv ? '' : 'style="opacity:.5"'}><input type="checkbox" id="ivNoInv" ${noInv ? 'checked' : ''} ${canToggleNoInv ? '' : 'disabled'}><span>Hàng về nhưng <b>chưa có hóa đơn</b></span></label>
          </div>
          <div class="field c3"><label>Ngày hàng về <span class="req">*</span></label><input class="input" type="date" name="receivedAt" value="${v(d.receivedAt)}"></div>
          <div class="field c6"><label>Nhà cung cấp <span class="req">*</span></label><input class="input" name="supplier" id="ivSup" list="ivSups" value="${v(d.supplier)}" autocomplete="off"><datalist id="ivSups">${sups.map(s => `<option value="${esc(s)}">`).join('')}</datalist></div>
          <div class="field c3"><label>Mã số thuế NCC</label><input class="input mono" name="sellerTax" id="ivMst" inputmode="numeric" maxlength="16" value="${v(d.sellerTax)}" placeholder="10 số / 10 số-3 số" autocomplete="off"><span class="hint" id="ivMstHint"></span></div>
          <div class="field c3 inv-only"><label>Số hóa đơn <span class="req">*</span></label><input class="input mono" name="invoiceNo" id="ivNo" value="${v(d.invoiceNo)}" ${opts.receiveInvoice ? 'autofocus' : ''}></div>
          <div class="field c3 inv-only"><label>Ngày hóa đơn</label><input class="input" type="date" name="invoiceDate" value="${v(d.invoiceDate)}"></div>
          <div class="field c3 inv-only"><label>Mã tra cứu HĐĐT</label><input class="input mono" name="refNo" value="${v(d.refNo)}"></div>
          <div class="field c3"><label>Số PO</label><input class="input mono" name="poNo" value="${v(d.poNo)}"></div>
          <div class="field c3"><label>Số PR</label><input class="input mono" name="prNo" value="${v(d.prNo)}"></div>
          <div class="field c3"><label>Người nhận hàng (kho)</label><input class="input" name="receivedBy" list="ivStaff" value="${v(d.receivedBy)}"></div>
          <div class="field c3" id="ivPharm"><label>Nhà thuốc nhận</label><input class="input" name="pharmacyReceiver" list="ivStaff" value="${v(d.pharmacyReceiver)}"></div>
          <div class="field c3"><label>Ghi chú</label><input class="input" name="note" value="${v(d.note)}" placeholder="VD: NCC hẹn gửi HĐ sau"></div>
          <datalist id="ivStaff">${VM.ui.staffOptions()}</datalist>
          <div class="c12" id="ivManual"><div class="form-grid">
            <div class="field c3"><label>Số mặt hàng</label><input class="input num" name="itemCount" inputmode="numeric" value="${v(d.itemCount)}"></div>
            <div class="field c3"><label>SL hàng tổng đã về</label><input class="input num" name="totalQty" id="ivQty" inputmode="numeric" value="${d.totalQty ? num(d.totalQty) : ''}"><span class="hint">Tổng số lượng các dòng trên hóa đơn</span></div>
            <div class="field c6"><label>Tiền hàng (trước thuế)</label><input class="input num" name="subtotal" id="ivSub" inputmode="numeric" value="${d.subtotal ? num(d.subtotal) : ''}"></div>
            <div class="field c6"><label>Tiền thuế GTGT</label><input class="input num" name="tax" id="ivTax" inputmode="numeric" value="${d.tax ? num(d.tax) : ''}"></div>
            <div class="field c6"><label>Tổng thanh toán</label><input class="input num" name="total" id="ivTot" inputmode="numeric" value="${d.total ? num(d.total) : ''}"><span class="hint">Tự tính = tiền hàng + thuế</span></div>
          </div></div>
          <label class="check c12"><input type="checkbox" id="ivDetail" ${detail ? 'checked' : ''}> Nhập chi tiết từng dòng hàng (lô, hạn dùng, thuế suất) – kiểm tra hạn dùng &amp; chênh lệch giá tự động</label>
          <div class="c12 hidden" id="ivLines">
            <div class="table-wrap" style="border:1px solid var(--line);border-radius:12px"><table class="t lines-tbl"><thead><tr><th>#</th><th>Mã hàng</th><th style="min-width:190px">Tên hàng</th><th>Số lô</th><th>Hạn dùng</th><th>ĐVT</th><th class="num">SL</th><th class="num">Đơn giá</th><th class="num">CK %</th><th>VAT</th><th class="num">Thành tiền</th><th></th></tr></thead><tbody id="lnBody"></tbody></table></div>
            <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button type="button" class="btn sm" id="lnAdd">${icon('plus', 's')} Thêm dòng</button><button type="button" class="btn ghost sm" id="lnPaste">${icon('copy', 's')} Dán từ Excel</button></div>
            <div id="ivTaxSum"></div>
          </div>
          <div class="c12" id="ivWarn"></div>
          <div class="c12 alert bad hidden" id="ivErr"></div>
        </fieldset>
        <datalist id="ivCodes">${S().products.map(p => `<option value="${esc(p.code)}">${esc(p.name)}</option>`).join('')}</datalist>`,
      foot: bt ? `<button class="btn" data-x>${icon('chevl', 's')} Về danh sách</button><button class="btn ghost" data-skip title="Không ghi đơn này vào sổ">Bỏ qua đơn này</button><button class="btn primary" data-ok>${icon('check', 's')} ${bt.more ? 'Lưu &amp; sang đơn tiếp' : 'Lưu hóa đơn'}</button>`
        : `<button class="btn" data-x>Hủy</button>${src ? '' : `<button class="btn tonal" data-more ${scanned ? '' : 'disabled'}>Lưu &amp; ghi tiếp</button>`}<button class="btn primary" data-ok ${scanned ? '' : 'disabled'}>${icon('check', 's')} Lưu hóa đơn</button>`,
      onMount(el, close) {
        const q = s => el.querySelector(s);
        const setBook = b => { d.book = b; el.querySelectorAll('#ivBook [data-b]').forEach(x => x.classList.toggle('active', x.dataset.b === b)); q('#ivBook').classList.toggle('need', !b); q('#ivPharm').style.display = b === 'IPD' ? 'none' : ''; };
        el.querySelectorAll('#ivBook [data-b]').forEach(x => x.onclick = () => { bookManual = true; d.bookSrc = 'manual'; d.qtRef = null; setBook(x.dataset.b); autoBook(); });
        setBook(d.book);
        // ----- Sổ theo file quyết toán -----
        let qtMatch = null;
        const autoBook = () => {
          if (!el.isConnected) return;
          const lines = detail ? d.lines.filter(l => l.name || l.code) : [];
          qtMatch = VM.settle.match({ invoiceNo: noInv ? '' : q('#ivNo').value.trim(), supplier: q('#ivSup').value.trim(), sellerTax: cleanMst(q('#ivMst').value), lines });
          if (qtMatch && qtMatch.by === 'invoice' && !src) [['#ivSup', qtMatch.sup], ['[name="prNo"]', qtMatch.pr]].forEach(([sel, val]) => { const i = q(sel); if (i && val && !i.value.trim()) { i.value = val; i.classList.add('ai-fill'); i.addEventListener('input', () => i.classList.remove('ai-fill'), { once: true }); } });
          if (qtMatch && !bookManual) { d.bookSrc = 'qt'; d.qtRef = { file: qtMatch.file, sheet: qtMatch.sheet, by: qtMatch.by }; setBook(qtMatch.book); }
          else if (!qtMatch && !bookManual && d.bookSrc === 'qt') { d.bookSrc = ''; d.qtRef = null; setBook(''); }
          const n = q('#ivBookNote'), qs = VM.settle.summary();
          let cls = '', html = '';
          if (qtMatch && d.book === qtMatch.book) { cls = 'ok'; html = `${icon('checkc', 's')}<span>${VM.settle.why(qtMatch)}</span>`; }
          else if (qtMatch) { cls = 'warn'; html = `${icon('alert', 's')}<span>File quyết toán ghi sổ <b>${BOOK[qtMatch.book]}</b> (${esc(qtMatch.file)}) – kiểm tra lại</span>`; }
          else if (!d.book) { cls = 'warn'; html = `${icon('alert', 's')}<span>${qs.n ? 'Không tìm thấy hóa đơn này trong file quyết toán' : 'Chưa nhập file quyết toán'} – chọn sổ Ngoại trú / Nội trú</span>`; }
          else if (bookManual && !src) { html = `<span>Sổ do bạn chọn${qs.n ? ' – không thấy trong file quyết toán' : ''}</span>`; }
          n.className = 'book-note ' + cls; n.innerHTML = html;
        };
        const autoBookSoon = VM.debounce(autoBook, 200);
        const syncMode = () => {
          el.querySelectorAll('.inv-only').forEach(x => x.style.opacity = noInv ? .45 : 1);
          q('#ivNo').disabled = noInv;
          q('#ivLines').classList.toggle('hidden', !detail);
          q('#ivManual').classList.toggle('hidden', detail);
          if (detail && !d.lines.length) d.lines.push(blankLine());
          if (detail) drawLines();
          refresh();
        };
        q('#ivNoInv').onchange = e => { noInv = e.target.checked; syncMode(); };
        q('#ivDetail').onchange = e => { detail = e.target.checked; syncMode(); };
        const autoTot = () => { q('#ivTot').value = num(VM.parseNum(q('#ivSub').value) + VM.parseNum(q('#ivTax').value)); };
        q('#ivSub').oninput = autoTot; q('#ivTax').oninput = autoTot;
        const mstHint = () => { const t = cleanMst(q('#ivMst').value), k = supOf(t); q('#ivMstHint').textContent = t && !MST_RE.test(t) ? 'MST có 10 chữ số (chi nhánh: 10 số-3 số)' : k && VM.normalize(k) !== VM.normalize(q('#ivSup').value) ? 'MST này đã ghi cho: ' + k : ''; };
        q('#ivSup').onchange = () => { const m = mstOf(q('#ivSup').value); if (m && !q('#ivMst').value.trim()) { q('#ivMst').value = m; d.sellerTax = m; } mstHint(); if (detail) drawLines(); else refresh(); };
        q('#ivMst').onchange = () => { const t = cleanMst(q('#ivMst').value); q('#ivMst').value = t; d.sellerTax = t; const k = supOf(t); if (k && !q('#ivSup').value.trim()) q('#ivSup').value = k; mstHint(); refresh(); };
        q('#ivMst').oninput = () => { d.sellerTax = cleanMst(q('#ivMst').value); mstHint(); };
        mstHint();
        q('#ivNo').oninput = VM.debounce(refresh, 250);
        const curInv = () => ({ receivedAt: q('[name="receivedAt"]').value, invoiceNo: noInv ? '' : q('#ivNo').value.trim(), lines: detail ? d.lines.filter(l => l.name || l.code) : [], totalQty: VM.parseNum(q('#ivQty').value) });
        const curQt = () => qtVals(curInv());
        const drawQt = () => {
          const box = q('#ivQT');
          box.innerHTML = qtHtml(curQt(), opts.source ? `Đã đọc từ ${opts.source === 'xml' ? 'file XML' : 'OCR'} – kiểm tra rồi copy vào file quyết toán` : '');
          bindQt(box, curInv);
        };
        q('[name="receivedAt"]').onchange = drawQt; q('#ivQty').oninput = drawQt;
        // 5 trường cho file tool: hiện khi đã có số HĐ (quét XML / OCR / mã QR / gõ) – cập nhật theo từng thay đổi
        const curTool = () => ({ invoiceNo: noInv ? '' : q('#ivNo').value.trim(), invoiceDate: q('[name="invoiceDate"]').value, lines: detail ? d.lines : [], total: detail ? d.total : VM.parseNum(q('#ivTot').value) });
        let paintTool = null;
        const drawTool = () => {
          const box = q('#ivTool'); if (!box) return;
          const on = !noInv && !q('#ivForm').disabled && !!q('#ivNo').value.trim();
          box.classList.toggle('hidden', !on);
          if (!on) return;
          if (!paintTool) { box.innerHTML = toolHtml(); paintTool = bindTool(box, curTool); } else paintTool();
        };
        q('[name="invoiceDate"]').addEventListener('change', () => drawTool());
        q('#ivTot').addEventListener('input', () => drawTool());

        // Khớp tên thuốc: áp lựa chọn đã nhớ (cùng NCC + cùng tên trên HĐ) trước khi vẽ
        const autoMatch = () => VM.store.autoMatchLines(d.lines, q('#ivSup').value.trim());
        const bindChip = (tr, l) => {
          const box = tr.querySelector('[data-mt]'); if (!box) return;
          const sup = () => q('#ivSup').value.trim();
          const redraw = () => { box.innerHTML = matchChip(l, sup()); bindChip(tr, l); };
          const ok = box.querySelector('[data-mt-ok]'); if (ok) ok.onclick = () => { VM.store.setLineSys(l, VM.store.sysFind(ok.dataset.mtOk), 'user'); redraw(); };
          const pk = box.querySelector('[data-mt-pick]'); if (pk) pk.onclick = () => pickProduct(l.name, sup(), code => { VM.store.setLineSys(l, VM.store.sysFind(code), 'user'); redraw(); });
          const cl = box.querySelector('[data-mt-clear]'); if (cl) cl.onclick = () => { VM.store.setLineSys(l, null); redraw(); };
        };
        function drawLines() {
          autoMatch();
          q('#lnBody').innerHTML = d.lines.map((l, k) => `<tr data-i="${k}">
            <td class="muted">${k + 1}</td>
            <td><input class="input mono" data-k="code" list="ivCodes" value="${v(l.code)}" style="width:96px"></td>
            <td><input class="input" data-k="name" value="${v(l.name)}"><div class="mt" data-mt>${matchChip(l, q('#ivSup').value.trim())}</div></td>
            <td><input class="input mono" data-k="lot" value="${v(l.lot)}" style="width:92px"></td>
            <td><input class="input" type="date" data-k="expiry" value="${v(l.expiry)}" style="width:140px"></td>
            <td><input class="input" data-k="unit" value="${v(l.unit)}" style="width:70px"></td>
            <td><input class="input num" data-k="qty" inputmode="numeric" value="${v(l.qty)}" style="width:64px"></td>
            <td><input class="input num" data-k="price" inputmode="numeric" value="${l.price ? num(l.price) : ''}" style="width:100px"></td>
            <td><input class="input num" data-k="discount" inputmode="decimal" value="${v(l.discount || '')}" style="width:52px"></td>
            <td><select class="select" data-k="taxRate" style="min-height:36px;padding:0 6px;width:68px">${TAX.map(t => `<option value="${t}" ${Number(l.taxRate) === t ? 'selected' : ''}>${t}%</option>`).join('')}</select></td>
            <td class="num strong" data-amt>${num(l.amount || 0)}</td>
            <td><button type="button" class="btn ghost icon sm" data-del aria-label="Xóa dòng">${icon('trash', 's')}</button></td></tr>`).join('');
          el.querySelectorAll('#lnBody tr').forEach(tr => {
            const l = d.lines[+tr.dataset.i];
            tr.querySelectorAll('[data-k]').forEach(inp => {
              const k = inp.dataset.k;
              if (opts.source === 'ocr' && l._o && l._o[k] !== '' && l._o[k] != null && l._o[k] !== 0 && String(l._o[k]) === String(l[k])) inp.classList.add('ai-fill');
              inp.oninput = inp.onchange = e => {
                inp.classList.remove('ai-fill');
                l[k] = ['qty', 'price', 'discount', 'taxRate'].includes(k) ? VM.parseNum(inp.value) : inp.value.trim();
                if (k === 'code' && e.type === 'change') {
                  const p = S().products.find(x => x.code.toLowerCase() === l.code.toLowerCase() || x.sap === l.code);
                  if (p) { l.code = p.code; if (!l.name) l.name = p.name; if (!l.unit) l.unit = (p.units.find(u => u.name === p.defaultUnit) || p.units[0]).name; const lp = lastPrice(p.code, l.unit, d.id); if (!l.price && lp) l.price = Math.round(lp.price); drawLines(); tr.parentNode && el.querySelector(`#lnBody tr[data-i="${tr.dataset.i}"] [data-k="lot"]`).focus(); return; }
                }
                refresh();
              };
              inp.onkeydown = e => { if (e.key === 'Enter' && +tr.dataset.i === d.lines.length - 1 && k !== 'code') { e.preventDefault(); d.lines.push(blankLine()); drawLines(); el.querySelector(`#lnBody tr:last-child [data-k="code"]`).focus(); } };
            });
            bindChip(tr, l);
            tr.querySelector('[data-k="name"]').addEventListener('change', () => { if (l.pidBy !== 'user') { delete l.pid; delete l.oh; delete l.ohName; delete l.pidBy; VM.store.autoMatchLines([l], q('#ivSup').value.trim()); } const box = tr.querySelector('[data-mt]'); box.innerHTML = matchChip(l, q('#ivSup').value.trim()); bindChip(tr, l); });
            tr.querySelector('[data-del]').onclick = () => { d.lines.splice(+tr.dataset.i, 1); if (!d.lines.length) d.lines.push(blankLine()); drawLines(); };
          });
          refresh();
        }
        function refresh() {
          if (detail) {
            VM.store.calcInvoice(d);
            el.querySelectorAll('#lnBody tr').forEach(tr => { const a = tr.querySelector('[data-amt]'); if (a) a.textContent = num(d.lines[+tr.dataset.i].amount || 0); });
            q('#ivTaxSum').innerHTML = d.lines.some(l => l.name) ? taxSumHtml(d) : '';
          }
          drawQt(); drawTool();
          const probe = Object.assign({}, d, { supplier: q('#ivSup').value.trim(), sellerTax: cleanMst(q('#ivMst').value), invoiceNo: q('#ivNo').value.trim(), lines: detail ? d.lines : [] });
          autoBookSoon();
          q('#ivWarn').innerHTML = warnings(probe, noInv).map(w => `<div class="alert ${w.lvl}" style="margin-top:8px">${icon('alert', 's')}<span>${w.text}</span></div>`).join('');
        }
        q('#lnAdd').onclick = () => { d.lines.push(blankLine()); drawLines(); el.querySelector('#lnBody tr:last-child [data-k="code"]').focus(); };
        q('#lnPaste').onclick = () => pasteDialog(rows => { d.lines = d.lines.filter(l => l.name).concat(rows); if (!d.lines.length) d.lines.push(blankLine()); drawLines(); });
        syncMode();
        if (opts.source === 'ocr') Object.keys(hdrOrig).forEach(k => { const i = q(`#ivForm [name="${k}"]`); if (i) { i.classList.add('ai-fill'); i.addEventListener('input', () => i.classList.remove('ai-fill'), { once: true }); } });
        if (q('#ivPrev')) q('#ivPrev').onclick = () => VM.ui.modal({ title: 'Ảnh hóa đơn gốc', ic: 'eye', size: 'xl', body: `<img src="${opts.preview}" alt="Ảnh hóa đơn" style="width:100%;border-radius:10px">` });

        // ----- Bước 1: quét mã hóa đơn → mở các ô còn lại -----
        if (scanFirst) {
          const errBox = q('#ivFirstErr');
          const firstErr = m => { errBox.innerHTML = `${icon('alert', 's')}<span>${m}</span>`; errBox.classList.remove('hidden'); q('#ivCode').focus(); q('#ivCode').select(); };
          const fill = (name, val) => { const i = q(`#ivForm [name="${name}"]`); if (!i || val === '' || val == null) return; i.value = val; i.classList.add('ai-fill'); i.addEventListener('input', () => i.classList.remove('ai-fill'), { once: true }); };
          const unlock = (title, sub) => {
            scanned = true;
            q('#ivForm').disabled = false; q('#ivQT').classList.remove('hidden');
            el.querySelectorAll('[data-ok],[data-more]').forEach(b => { b.disabled = false; });
            const box = q('#ivFirst');
            box.className = 'scan-first done';
            box.innerHTML = `${icon('checkc')}<div style="flex:1;min-width:0"><b>${title}</b><small>${sub}</small></div><button type="button" class="btn ghost sm" id="ivRescan">${icon('refresh', 's')} Quét lại</button>`;
            q('#ivRescan').onclick = () => { close(); openEditor(null, d.bookSrc === 'manual' && d.book ? { book: d.book } : {}); };
            syncMode(); autoBook();
            const next = ['#ivSup', '#ivNo'].map(q).find(i => i && !i.disabled && !i.value.trim());
            setTimeout(() => (next || q('[name="poNo"]')).focus(), 30);
          };
          const applyCode = raw => {
            raw = String(raw || '').trim();
            if (!raw) { firstErr('Quét mã QR trên hóa đơn hoặc gõ số hóa đơn'); return; }
            const r = VM.ai.parseInvoiceCode(raw);
            if (!r || (!r.invoiceNo && !r.refNo)) { firstErr(r && r.url ? 'Mã QR này chỉ là đường dẫn tra cứu, không chứa số hóa đơn. Gõ số hóa đơn (in ở góc phải hóa đơn) rồi Enter.' : 'Không đọc được số hóa đơn từ mã này. Gõ số hóa đơn (tối đa 8 chữ số) rồi Enter.'); return; }
            const fromQr = r.invoiceNo !== raw;
            fill('invoiceNo', r.invoiceNo); fill('refNo', r.refNo); fill('invoiceDate', r.invoiceDate);
            if (r.sellerTax) {
              d.sellerTax = cleanMst(r.sellerTax); fill('sellerTax', d.sellerTax);
              const known = supOf(d.sellerTax);
              if (known && !q('#ivSup').value.trim()) fill('supplier', known);
            }
            if (r.total && !detail) fill('total', num(r.total));
            if (r.invoiceSymbol) d.invoiceSymbol = r.invoiceSymbol;
            const bits = [r.invoiceSymbol && `ký hiệu ${esc(r.invoiceSymbol)}`, r.sellerTax && `MST bán ${esc(r.sellerTax)}`, r.invoiceDate && `ngày ${VM.fmtDate(r.invoiceDate)}`, r.total && `tổng ${num(r.total)}`].filter(Boolean);
            unlock(r.invoiceNo ? `Hóa đơn số <span class="mono">${esc(r.invoiceNo)}</span>` : `Mã tra cứu <span class="mono">${esc(r.refNo)}</span>`,
              (fromQr ? 'Đọc từ mã QR' : 'Gõ tay') + (bits.length ? ' · ' + bits.join(' · ') : '') + (r.invoiceNo ? (fromQr ? ' · ô tô vàng do máy điền, hãy đối chiếu' : '') : ' · hãy gõ số hóa đơn'));
          };
          q('#ivCode').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); applyCode(q('#ivCode').value); } };
          q('#ivCode').oninput = () => errBox.classList.add('hidden');
          q('#ivGo').onclick = () => applyCode(q('#ivCode').value);
          q('#ivCam').onclick = () => VM.loans.openScanner(code => { q('#ivCode').value = code; applyCode(code); });
          q('#ivNoInvGo').onclick = () => { noInv = true; q('#ivNoInv').checked = true; unlock('Hàng về – chưa có hóa đơn', 'Ghi nhận hàng về trước; khi NCC gửi hóa đơn, bấm “Đã có HĐ” trên dòng này để cập nhật số hóa đơn'); };
          q('#ivXml').onchange = async e => {
            const file = e.target.files[0]; if (!file) return;
            try { const data = VM.ai.parseXmlInvoice(await file.text()); VM.store.log('Nhập XML hóa đơn điện tử', 'Sổ hóa đơn', `${data.supplier} · ${data.invoiceNo}`); close(); openEditor(null, { prefill: data, source: 'xml', book: d.bookSrc === 'manual' ? d.book : '' }); }
            catch (err) { firstErr(esc(err.message)); }
          };
        }

        const save = async (more) => {
          if (!scanned) return;
          const fd = VM.ui.formData(q('#ivForm'));
          const errs = [];
          autoBook();
          if (!d.book) errs.push('Chọn sổ Ngoại trú (OPD) hoặc Nội trú (IPD) – không tìm thấy hóa đơn này trong file quyết toán');
          if (!fd.receivedAt) errs.push('Chọn ngày hàng về');
          if (!fd.supplier) errs.push('Nhập nhà cung cấp');
          if (!noInv && !fd.invoiceNo) errs.push('Nhập số hóa đơn (hoặc tick “chưa có hóa đơn”)');
          const lines = detail ? d.lines.filter(l => l.name || l.code) : [];
          if (detail && !lines.length) errs.push('Nhập ít nhất 1 dòng hàng hoặc bỏ tick “chi tiết dòng hàng”');
          lines.forEach((l, k) => { if (!l.name) errs.push(`Dòng ${k + 1}: thiếu tên hàng`); if (!(l.qty > 0)) errs.push(`Dòng ${k + 1}: số lượng phải > 0`); });
          if (errs.length) { const e = q('#ivErr'); e.innerHTML = icon('alert', 's') + '<span>' + errs.map(esc).join(' · ') + '</span>'; e.classList.remove('hidden'); e.scrollIntoView({ block: 'nearest' }); return; }
          const probe = Object.assign({}, d, fd, { lines });
          if (warnings(probe, noInv).some(w => w.lvl === 'bad' && w.text.startsWith('Trùng'))) {
            if (!(await VM.ui.confirm({ title: 'Hóa đơn có thể bị trùng', message: 'Nhà cung cấp và số hóa đơn này đã có trong sổ. Vẫn lưu?', ok: 'Vẫn lưu', danger: true }))) return;
          }
          if (opts.source === 'ocr') {
            let n = 0, kept = 0;
            Object.entries(hdrOrig).forEach(([k, v]) => { n++; if (String(fd[k] || '') === String(v)) kept++; });
            const KEYS = ['code', 'name', 'unit', 'lot', 'expiry', 'qty', 'price', 'taxRate'];
            (ocrOrig || []).forEach(o => { const now = lines.find(l => l._o && l._o.id === o.id); KEYS.forEach(k => { if (o[k] === '' || o[k] == null || o[k] === 0) return; n++; if (now && String(now[k]) === String(o[k])) kept++; }); });
            VM.ai.track('ocr', n, kept);
          }
          const out = Object.assign(d, {
            book: d.book, receivedAt: fd.receivedAt, supplier: fd.supplier, sellerTax: cleanMst(fd.sellerTax), invoiceNo: noInv ? '' : fd.invoiceNo, invoiceDate: noInv ? '' : fd.invoiceDate, refNo: noInv ? '' : fd.refNo,
            prNo: fd.prNo, poNo: fd.poNo, receivedBy: fd.receivedBy, pharmacyReceiver: d.book === 'OPD' ? fd.pharmacyReceiver : '', note: fd.note, lines: lines.map(({ _o, ...l }) => l),
          });
          delete out._printed;
          if (opts.source) out.source = opts.source;
          if (detail) VM.store.calcInvoice(out);
          else { out.itemCount = Math.floor(VM.parseNum(fd.itemCount)); out.subtotal = VM.parseNum(fd.subtotal); out.tax = VM.parseNum(fd.tax); out.total = VM.parseNum(fd.total) || out.subtotal + out.tax; out.totalQty = VM.parseNum(fd.totalQty) || 0; delete out.taxByRate; }
          if (!S().settings.suppliers.includes(out.supplier)) S().settings.suppliers.push(out.supplier);
          if (!src) {
            Object.assign(out, { id: VM.uid('i_'), status: noInv ? 'no_invoice' : 'received', createdAt: VM.iso(), createdBy: me(), history: [] });
            histPush(out, noInv ? 'Hàng về – chưa có HĐ' : 'Ghi sổ hóa đơn');
            S().invoices.push(out);
            VM.store.log('Ghi hóa đơn', 'Sổ hóa đơn', `${out.supplier} · ${out.invoiceNo || 'chưa có HĐ'} · ${money(out.total)}`, out.invoiceNo);
          } else {
            if (src.status === 'no_invoice' && !noInv) { out.status = 'received'; histPush(out, 'Đã nhận hóa đơn số ' + out.invoiceNo); }
            else if (src.status === 'received' && noInv) { out.status = 'no_invoice'; histPush(out, 'Chuyển về: chưa có HĐ'); }
            else histPush(out, 'Sửa thông tin');
            Object.keys(src).forEach(k => delete src[k]); Object.assign(src, out);
            VM.store.log('Sửa hóa đơn', 'Sổ hóa đơn', `${out.supplier} · ${out.invoiceNo}`, out.invoiceNo);
          }
          if (opts.source) histPush(out, opts.source === 'xml' ? 'Nhập từ file XML hóa đơn điện tử' : 'Đọc bằng OCR – đã đối chiếu và lưu');
          if (bt) histPush(out, `Quét hàng loạt – đơn ${bt.pos}/${bt.of} (${bt.file})`);
          if (!out.qtRef) delete out.qtRef;
          if (!src || src.book !== out.book || (src.bookSrc || '') !== (out.bookSrc || '')) histPush(out, bookLine(out));
          handled = true;
          VM.store.save('invoice'); close();
          if ($('#iTable')) draw();
          if (src) VM.ui.done('Đã cập nhật hóa đơn'); else if (noInv) VM.ui.done('Đã ghi hàng về', 'Nhớ bổ sung hóa đơn khi NCC gửi'); else VM.ui.done('Đã ghi hóa đơn vào sổ');
          if (more) openEditor(null);
          if (bt) bt.onSaved(out);
        };
        q('[data-x]').onclick = () => close();
        if (bt) q('[data-skip]').onclick = () => { handled = true; close(); bt.onSkip(); };
        q('[data-ok]').onclick = () => save(false);
        if (q('[data-more]')) q('[data-more]').onclick = () => save(true);
      },
    });
  }

  function pasteDialog(onRows) {
    VM.ui.modal({
      title: 'Dán dòng hàng từ Excel', sub: 'Copy các cột theo thứ tự: <b>Mã hàng · Tên hàng · Số lô · Hạn dùng · ĐVT · SL · Đơn giá · CK% · VAT%</b> rồi dán vào ô dưới.', ic: 'copy', size: 'lg',
      body: `<textarea class="textarea mono" id="pTxt" style="min-height:200px" placeholder="OTC001&#9;Paracetamol 500mg H/100v&#9;PA2410Z&#9;31/12/2027&#9;Hộp&#9;20&#9;38000&#9;0&#9;5"></textarea><div class="muted small" id="pInfo" style="margin-top:6px"></div>`,
      foot: `<button class="btn" data-x>Hủy</button><button class="btn primary" data-ok>Thêm dòng</button>`,
      onMount(el, close) {
        const parse = () => el.querySelector('#pTxt').value.split(/\r?\n/).map(r => r.split('\t')).filter(c => c.some(x => x.trim()) && !/^(mã|ma|code)/i.test(c[0].trim()))
          .map(c => { const t = c.map(x => (x || '').trim()); const pd = VM.parseDate(t[3]); return Object.assign(blankLine(), { code: t[0], name: t[1], lot: t[2], expiry: pd ? VM.ymd(pd) : '', unit: t[4], qty: VM.parseNum(t[5]) || 1, price: VM.parseNum(t[6]), discount: VM.parseNum(t[7]), taxRate: t[8] !== undefined && t[8] !== '' ? VM.parseNum(String(t[8]).replace('%', '')) : 5 }); });
        el.querySelector('#pTxt').oninput = () => { el.querySelector('#pInfo').textContent = `Nhận diện ${parse().length} dòng`; };
        el.querySelector('[data-x]').onclick = () => close();
        el.querySelector('[data-ok]').onclick = () => { const rows = parse(); if (!rows.length) return VM.ui.toast('Chưa có dòng nào', 'warn'); close(); onRows(rows); VM.ui.toast(`Đã thêm ${rows.length} dòng`); };
      },
    });
  }

  // ---------- detail ----------
  function openDetail(id) {
    const i = find(id), st = IS[i.status], nx = NEXT[i.status];
    VM.ui.modal({
      title: `${i.supplier}`, sub: `${VM.ui.pill(st.cls, st.label)} · ${BOOK[i.book]} · HĐ <span class="mono">${esc(i.invoiceNo || '—')}</span>`, ic: 'file', size: 'xl',
      body: `${i.status !== 'cancelled' ? qtHtml(qtVals(i)) : ''}${i.status !== 'cancelled' && i.invoiceNo ? `<div id="dtTool">${toolHtml()}</div>` : ''}<div class="form-grid"><div class="c8">
          <dl class="kv"><dt>Sổ</dt><dd>${esc(BOOK[i.book] || i.book)}${i.bookSrc === 'qt' && i.qtRef ? ` <span class="muted small">· theo file quyết toán ${esc(i.qtRef.file)}${i.qtRef.sheet ? ' / ' + esc(i.qtRef.sheet) : ''}</span>` : i.bookSrc === 'manual' ? ' <span class="muted small">· dược sĩ chọn</span>' : ''}</dd><dt>Ngày hàng về</dt><dd>${VM.fmtDate(i.receivedAt)}</dd><dt>Mã số thuế NCC</dt><dd class="mono">${esc(i.sellerTax || '—')}</dd><dt>Số HĐ · Ngày HĐ</dt><dd><span class="mono">${esc(i.invoiceNo || '—')}</span> · ${VM.fmtDate(i.invoiceDate) || '—'}</dd>
          <dt>Mã tra cứu</dt><dd class="mono">${esc(i.refNo || '—')}</dd><dt>PR · PO</dt><dd class="mono">${esc(i.prNo || '—')} · ${esc(i.poNo || '—')}</dd>
          <dt>Người nhận hàng</dt><dd>${esc(i.receivedBy || '—')}${i.pharmacyReceiver ? ' · nhà thuốc: ' + esc(i.pharmacyReceiver) : ''}</dd>
          <dt>NVD nhận HĐ</dt><dd>${esc(i.nvdReceiver || '—')}${i.nvdAt ? ' · ' + VM.fmtDT(i.nvdAt) : ''}</dd>${i.grNo ? `<dt>Số CT nhập</dt><dd class="mono">${esc(i.grNo)}</dd>` : ''}
          <dt>Số mặt hàng · SL tổng</dt><dd>${num(i.itemCount || 0)} · ${num(invQty(i))}</dd><dt>Tổng thanh toán</dt><dd style="color:var(--primary-700);font-size:16px">${money(i.total)}</dd>${i.note ? `<dt>Ghi chú</dt><dd>${esc(i.note)}</dd>` : ''}</dl>
          ${(i.lines || []).length ? `<div class="table-wrap" style="margin-top:16px;border:1px solid var(--line);border-radius:12px"><table class="t"><thead><tr><th>#</th><th>Tên hàng</th><th>Lô · HSD</th><th>ĐVT</th><th class="num">SL</th><th class="num">Đơn giá</th><th class="num">VAT</th><th class="num">Thành tiền</th></tr></thead><tbody>
            ${i.lines.map((l, k) => `<tr><td>${k + 1}</td><td><div class="t-title">${esc(l.name)}</div><div class="t-sub mono">${esc(l.code)}</div>${(x => x ? `<div class="t-sub" style="color:var(--success)">${icon('check', 's')} ${esc(x.name)}${x.strength && !VM.normalize(x.name).includes(VM.normalize(x.strength)) ? ' ' + esc(x.strength) : ''} · <span class="mono">OH ${esc(x.code)}</span></div>` : '')(VM.store.lineSys(l))}</td><td><span class="mono">${esc(l.lot || '—')}</span><div class="t-sub">${VM.fmtDate(l.expiry)}</div></td><td>${esc(l.unit)}</td><td class="num">${num(l.qty)}</td><td class="num">${num(l.price)}${l.discount ? `<div class="t-sub">CK ${l.discount}%</div>` : ''}</td><td class="num">${l.taxRate}%</td><td class="num strong">${num(l.amount)}</td></tr>`).join('')}</tbody></table></div>${taxSumHtml(i)}` : ''}
        </div>
        <div class="c4"><div class="label-t" style="margin-bottom:10px">Lịch sử</div><ul class="timeline">${(i.history || []).map(h => `<li class="on"><span class="tdot">${icon('check')}</span><b>${esc(h.action)}</b><small>${esc(h.by)} · ${VM.fmtDT(h.at)}</small></li>`).join('')}
          ${nx ? `<li class="cur"><span class="tdot"></span><b>Tiếp theo: ${nx.label}</b></li>` : ''}</ul></div></div>`,
      foot: `${i.status !== 'entered' && i.status !== 'cancelled' ? `<button class="btn danger" data-cancel style="margin-right:auto">${icon('x', 's')} Hủy</button>` : '<span style="margin-right:auto"></span>'}
        <button class="btn" data-print>${icon('printer', 's')} Phiếu bàn giao</button>
        ${i.status !== 'cancelled' && (!locked(i) || VM.store.can('cancel_any')) ? `<button class="btn" data-edit>${icon('edit', 's')} Sửa</button>` : ''}
        ${nx ? `<button class="btn primary" data-next>${icon(nx.ic, 's')} ${nx.label}</button>` : ''}`,
      onMount(el, close) {
        const b = s => el.querySelector(s);
        b('[data-print]').onclick = () => printHandover([i]);
        bindQt(el, () => i);
        if (b('#dtTool')) bindTool(b('#dtTool'), () => i);
        if (b('[data-edit]')) b('[data-edit]').onclick = () => { close(); openEditor(i.id); };
        if (b('[data-next]')) b('[data-next]').onclick = () => { close(); advance(i.id); };
        if (b('[data-cancel]')) b('[data-cancel]').onclick = async () => {
          const r = await VM.ui.confirm({ title: 'Hủy hóa đơn này?', message: 'Chỉ hủy khi ghi nhầm / trả hàng. Bản ghi vẫn được giữ lại.', ok: 'Hủy hóa đơn', danger: true, input: { label: 'Lý do', required: true } });
          if (!r) return;
          i.status = 'cancelled'; i.cancelReason = r; i.cancelledBy = me(); i.cancelledAt = VM.iso(); histPush(i, 'Hủy – ' + r);
          VM.store.log('Hủy hóa đơn', 'Sổ hóa đơn', r, i.invoiceNo); VM.store.save('invoice-cancel'); close(); draw();
        };
      },
    });
  }

  // ---------- print & export ----------
  function printHandover(list) {
    if (!list.length) return;
    VM.ui.print(`<h2>BIÊN BẢN BÀN GIAO HÓA ĐƠN</h2><div>${esc(S().settings.pharmacyName)} → Nghiệp vụ dược · ${VM.fmtDT(new Date())}</div>
      <table><thead><tr><th>STT</th><th>Sổ</th><th>Ngày hàng về</th><th>Nhà cung cấp</th><th>MST</th><th>Số HĐ</th><th>Ngày HĐ</th><th>PO</th><th>Số MH</th><th>Tổng tiền</th><th>Ghi chú</th></tr></thead><tbody>
      ${list.map((i, k) => `<tr><td>${k + 1}</td><td>${i.book}</td><td>${VM.fmtDate(i.receivedAt)}</td><td>${esc(i.supplier)}</td><td>${esc(i.sellerTax || '')}</td><td>${esc(i.invoiceNo)}</td><td>${VM.fmtDate(i.invoiceDate)}</td><td>${esc(i.poNo || '')}</td><td>${i.itemCount || ''}</td><td style="text-align:right">${num(i.total)}</td><td>${esc(i.note || '')}</td></tr>`).join('')}
      <tr><td colspan="8"><b>Tổng cộng ${list.length} hóa đơn</b></td><td style="text-align:right"><b>${num(VM.sum(list, i => i.total))}</b></td><td></td></tr></tbody></table>
      <div class="sign"><div>Người giao<br><small>(ký, ghi rõ họ tên)</small></div><div>Người nhận – Nghiệp vụ dược<br><small>(ký, ghi rõ họ tên)</small></div></div>`);
  }
  function printBook(list) {
    VM.ui.print(`<h2>SỔ THEO DÕI HÓA ĐƠN${f.book ? ' – ' + BOOK[f.book].toUpperCase() : ''}</h2><div>In lúc ${VM.fmtDT(new Date())} · ${list.length} hóa đơn</div>
      <table><thead><tr><th>STT</th><th>Ngày về</th><th>Sổ</th><th>Nhà cung cấp</th><th>Số HĐ</th><th>Số MH</th><th>Tổng tiền</th><th>Người nhận</th><th>NVD nhận</th><th>Trạng thái</th></tr></thead><tbody>
      ${list.map((i, k) => `<tr><td>${k + 1}</td><td>${VM.fmtDate(i.receivedAt)}</td><td>${i.book}</td><td>${esc(i.supplier)}</td><td>${esc(i.invoiceNo || '—')}</td><td>${i.itemCount || ''}</td><td style="text-align:right">${num(i.total)}</td><td>${esc(i.receivedBy || '')}</td><td>${esc(i.nvdReceiver || '')}<br><small>${VM.fmtDT(i.nvdAt)}</small></td><td>${IS[i.status].label}</td></tr>`).join('')}</tbody></table>`);
  }
  // Hộp chọn thời gian (theo ngày hàng về): Ngày / Tuần / Tháng / Khoảng thời gian / Tất cả; tùy chọn chỉ lấy theo tab / sổ / NCC / ô tìm đang xem
  const TAB_L = { pending: 'Chưa xong', no_invoice: 'Chưa có HĐ', received: 'Đã nhận HĐ', handed: 'Đã bàn giao', entered: 'Đã nhập', all: 'Tất cả trạng thái' };
  function openExport() {
    VM.ui.exportRange({
      key: 'invoices', title: 'Xuất Excel sổ hóa đơn', unit: 'hóa đơn',
      sub: 'Chọn thời gian theo ngày hàng về. File gồm Quyết toán, Sổ hóa đơn và Chi tiết dòng hàng.',
      items: view => view ? filtered() : S().invoices.slice().sort(newestFirst),
      dateOf: i => i.receivedAt || i.createdAt,
      viewLabel: [TAB_L[f.tab], f.book && BOOK[f.book], f.sup, (f.from || f.to) && `hàng về ${f.from ? VM.fmtDate(f.from) : '…'} – ${f.to ? VM.fmtDate(f.to) : '…'}`, f.q.trim() && `tìm “${f.q.trim()}”`].filter(Boolean).join(' · '),
      summary: list => `tổng tiền <b>${money(VM.sum(list.filter(i => i.status !== 'cancelled'), i => i.total))}</b>`,
      onExport: (list, r) => exportXls(list, r),
    });
  }
  function exportXls(list = filtered(), r) {
    VM.xlsx.exportXlsx({
      'Quyết toán': [[...QT_LABELS, 'Nhà cung cấp', 'Mã số thuế', 'Sổ', 'Tổng tiền'], ...list.filter(i => i.status !== 'cancelled').map(i => { const v = qtVals(i); return [v[0], v[1], v[2], i.supplier, i.sellerTax || '', i.book, i.total || '']; })],
      'Sổ hóa đơn': [['Sổ', 'Ngày hàng về', 'Nhà cung cấp', 'Mã số thuế', 'Ký hiệu HĐ', 'Số HĐ', 'Ngày HĐ', 'Mã tra cứu', 'Số PR', 'Số PO', 'Số mặt hàng', 'SL hàng tổng đã về', 'Tiền hàng', 'Thuế GTGT', 'Tổng tiền', 'Người nhận hàng', 'Nhà thuốc nhận', 'NVD nhận', 'Thời gian bàn giao', 'Số CT nhập', 'Trạng thái', 'Ghi chú'],
        ...list.map(i => [BOOK[i.book], VM.fmtDate(i.receivedAt), i.supplier, i.sellerTax || '', i.invoiceSymbol || '', i.invoiceNo, VM.fmtDate(i.invoiceDate), i.refNo, i.prNo, i.poNo, i.itemCount, invQty(i) || '', i.subtotal, i.tax, i.total, i.receivedBy, i.pharmacyReceiver, i.nvdReceiver, VM.fmtDT(i.nvdAt), i.grNo || '', IS[i.status].label, i.note])],
      'Chi tiết dòng hàng': [['Nhà cung cấp', 'Số HĐ', 'Mã hàng (trên HĐ)', 'Tên hàng (trên HĐ)', 'Mã OH', 'Tên trong hệ thống', 'Số lô', 'Hạn dùng', 'ĐVT', 'Số lượng', 'Đơn giá', 'CK %', 'Thuế suất %', 'Thành tiền'],
        ...list.flatMap(i => (i.lines || []).map(l => { const x = VM.store.lineSys(l); return [i.supplier, i.invoiceNo, l.code, l.name, x ? x.code : '', x ? x.name + (x.strength && !VM.normalize(x.name).includes(VM.normalize(x.strength)) ? ' ' + x.strength : '') : '', l.lot, VM.fmtDate(l.expiry), l.unit, l.qty, l.price, l.discount, l.taxRate, l.amount]; }))],
    }, `so_hoa_don_${r ? r.tag + '_' : ''}${VM.fileStamp()}.xlsx`);
  }

  // ---------- Quét hóa đơn: ưu tiên XML hóa đơn điện tử (chính xác 100%), sau đó mới OCR ảnh ----------
  function openScan(forId) {
    const ai = S().settings.ai, app = ai.ocr === 'app', local = VM.isLocalUrl(ai.ocrUrl);
    const target = typeof forId === 'string' ? forId : null;
    const prov = ai.ocrProvider && ai.ocrProvider !== 'auto' ? VM.ai.PROVIDERS[ai.ocrProvider] : '';
    const onMachine = app && VM.ai.ocrIsLocal();
    const tag = onMachine ? ['ok', 'AI trên máy'] : app ? ['ok', `AI đọc ảnh${prov ? ` (${prov})` : ''}`] : local ? ['ok', 'OCR nội bộ'] : ['bad', 'Chưa cấu hình máy chủ nội bộ'];
    const where = onMachine ? 'Ảnh được đọc bằng <b>mô hình AI chạy trên máy</b>, không gửi ra Internet. Mỗi hóa đơn mất khoảng 1–4 phút.' : app ? `Ảnh được gửi qua máy chủ của app tới <b>${esc(prov || 'nhà cung cấp AI đã cấu hình')}</b> để đọc, không lưu lại trong app.`
      : `Ảnh được gửi tới mô hình OCR chạy trong bệnh viện: <span class="mono">${esc(ai.ocrUrl || '—')}</span> · mô hình <span class="mono">${esc(ai.ocrModel || '—')}</span>.`;
    VM.ui.modal({
      title: 'Quét / nhập hóa đơn', sub: app ? 'Chọn cách nhanh và chính xác nhất. File XML đọc ngay trên máy; ảnh chụp được gửi cho AI đọc.' : 'Chọn cách nhanh và chính xác nhất. Dữ liệu không rời khỏi mạng nội bộ bệnh viện.', ic: 'scan', size: 'lg',
      body: `${target ? '' : `<div class="qt-auto ${VM.settle.summary().n ? '' : 'warn'}" id="scQt">${icon('layers', 's')}<span id="scQtHint">${qtHint()}</span>
          <span class="qa-r">${bookSegHtml('scBook', '')}<button type="button" class="btn ghost sm" id="scQtf">File quyết toán</button></span></div>`}
        <div class="scan-opts" id="scOpts">
          <label class="scan-opt best"><input type="file" accept=".xml,text/xml,application/xml" id="scXml" hidden>
            <span class="so-ic">${icon('file', 'l')}</span><b>File XML hóa đơn điện tử</b><span class="so-tag">Khuyến nghị · chính xác 100%</span>
            <small>Hóa đơn điện tử (TT78) luôn có file .xml gửi kèm email / cổng tra cứu của NCC. Đọc thẳng dữ liệu gốc – không cần OCR, không cần mạng.</small></label>
          <label class="scan-opt"><input type="file" accept="image/*" capture="environment" id="scImg" hidden>
            <span class="so-ic">${icon('scan', 'l')}</span><b>Chụp / ảnh scan hóa đơn giấy</b><span class="so-tag ${tag[0]}">${tag[1]}</span>
            <small>${where} Kết quả luôn phải đối chiếu trước khi lưu.</small></label>
          ${target ? '' : `<div class="scan-opt wide" id="scBatchBox">
            <span class="so-ic">${icon('layers', 'l')}</span>
            <div class="sb-txt"><b>Quét hàng loạt</b><small>Chọn nhiều ảnh và / hoặc file XML (hoặc kéo thả vào đây) rồi chỉ cần chờ. App đọc lần lượt, kết quả xếp <b>đúng thứ tự tên file</b> (01, 02, … 10), sau đó đối chiếu từng đơn hoặc ghi thẳng vào sổ.</small></div>
            <div class="sb-btns"><label class="btn primary"><input type="file" multiple accept="image/*,.xml,text/xml,application/xml" id="scBatch" hidden>${icon('upload', 's')} Chọn nhiều file</label>
              <label class="btn hide-m"><input type="file" webkitdirectory id="scDir" hidden>${icon('folder', 's')} Chọn cả thư mục</label></div>
          </div>`}
        </div>
        ${!target && batch && batch.user === me() ? `<div class="alert info" style="margin-top:12px">${icon('layers', 's')}<span style="flex:1">Lần quét hàng loạt trước: <b>${batch.items.filter(x => x.status === 'ok').length}</b> đơn đã đọc chưa ghi${batch.running ? ' · đang quét' : ''}.</span><button class="btn sm" id="scResume">Mở lại kết quả</button></div>` : ''}
        <div id="scState" style="margin-top:14px"></div>`,
      foot: `<button class="btn" data-x>Đóng</button><button class="btn ghost" data-manual>${icon('edit', 's')} Nhập tay</button>`,
      onMount(el, close) {
        const st = el.querySelector('#scState');
        const fail = m => { st.innerHTML = `<div class="alert bad">${icon('alert', 's')}<span>${esc(m)}</span></div>`; };
        let book = ''; // '' = tự động theo file quyết toán; OPD / IPD = dược sĩ chọn tay cho hóa đơn này / cả lô
        bindBookSeg(el, 'scBook', b => { book = b; });
        if (el.querySelector('#scQtf')) el.querySelector('#scQtf').onclick = () => VM.settle.open(() => { el.querySelector('#scQtHint').innerHTML = qtHint(); el.querySelector('#scQt').classList.toggle('warn', !VM.settle.summary().n); paintQtf(); });
        const done = (data, source, preview) => { close(); openEditor(target, { prefill: data, source, preview, book }); };
        el.querySelector('[data-x]').onclick = () => close();
        el.querySelector('[data-manual]').onclick = () => { close(); openEditor(target, target ? { receiveInvoice: true } : (book ? { book } : {})); };
        el.querySelector('#scXml').onchange = async e => {
          const file = e.target.files[0]; if (!file) return;
          try { const data = VM.ai.parseXmlInvoice(await file.text()); VM.store.log('Nhập XML hóa đơn điện tử', 'Sổ hóa đơn', `${data.supplier} · ${data.invoiceNo}`); done(data, 'xml'); }
          catch (err) { fail(err.message); }
        };
        const multi = async files => {
          if (!files || !files.length) return;
          if (batch && batch.items.some(x => x.status === 'ok' || x.status === 'run' || x.status === 'wait')
            && !(await VM.ui.confirm({ title: 'Bắt đầu lô quét mới?', message: 'Kết quả quét hàng loạt trước còn đơn <b>chưa ghi vào sổ</b>. Quét lô mới sẽ bỏ các kết quả đó.', ok: 'Quét lô mới', danger: true }))) return;
          if (batch) batch.stop = true;
          close(); startBatch(files, book);
        };
        if (el.querySelector('#scBatch')) {
          el.querySelector('#scBatch').onchange = e => multi(e.target.files);
          el.querySelector('#scDir').onchange = e => multi(e.target.files);
          const box = el.querySelector('#scBatchBox');
          box.ondragover = e => { e.preventDefault(); box.classList.add('drag'); };
          box.ondragleave = () => box.classList.remove('drag');
          box.ondrop = e => { e.preventDefault(); box.classList.remove('drag'); multi(e.dataTransfer.files); };
        }
        if (el.querySelector('#scResume')) el.querySelector('#scResume').onclick = () => { close(); openBatch(); };
        el.querySelector('#scImg').onchange = async e => {
          const file = e.target.files[0]; if (!file) return;
          st.innerHTML = `<div class="alert info">${icon('hourglass', 's')}<span>${onMachine ? 'Mô hình trên máy đang đọc hóa đơn… (khoảng 1–4 phút, cứ để hộp này mở)' : app ? 'Đang gửi ảnh cho AI đọc… (thường 10–30 giây)' : 'Đang đọc hóa đơn bằng mô hình nội bộ… (thường 10–60 giây tùy máy chủ)'}</span></div>`;
          el.querySelectorAll('.scan-opt').forEach(x => x.classList.add('busy'));
          try { const r = await VM.ai.ocrInvoice(file); VM.store.log('OCR hóa đơn', 'Sổ hóa đơn', `${r.data.supplier} · ${r.data.invoiceNo} · ${r.data.lines.length} dòng`); done(r.data, 'ocr', r.image); }
          catch (err) { el.querySelectorAll('.scan-opt').forEach(x => x.classList.remove('busy')); fail(err.message); }
          e.target.value = '';
        };
      },
    });
  }

  // ---------- Quét hàng loạt: chọn nhiều ảnh / file XML → đọc tự động → kết quả giữ ĐÚNG thứ tự file ----------
  // Thứ tự = tên file (so số tự nhiên: 2 < 10). Mỗi file một ô kết quả cố định theo số thứ tự, đọc song song tối đa
  // 2 ảnh (AI của app) nhưng kết quả luôn ghi vào ô của chính file đó → không bao giờ lẫn đơn này sang đơn khác.
  // Ghi vào sổ cũng theo thứ tự file (giờ ghi sổ tăng dần) → "Quyết toán ngày" / Excel ra đúng thứ tự.
  const BATCH_MAX = 40;
  const IMG_EXT = /\.(jpe?g|png|webp|gif|bmp)$/i;
  let batch = null;
  const isXmlFile = f => /\.xml$/i.test(f.name) || /\bxml\b/.test(f.type);
  const isImgFile = f => /^image\//.test(f.type) || IMG_EXT.test(f.name);
  const noZero = s => String(s || '').trim().replace(/^0+/, '');
  const sameInv = (a, b) => !!(a.invoiceNo && b.invoiceNo && noZero(a.invoiceNo) === noZero(b.invoiceNo)
    && ((a.sellerTax && b.sellerTax && a.sellerTax === b.sellerTax) || (a.supplier && b.supplier && VM.normalize(a.supplier) === VM.normalize(b.supplier))));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // Lỗi do cấu hình / phiên đăng nhập: các file sau cũng sẽ lỗi y hệt → dừng cả lô thay vì thử từng file
  const FATAL = /đăng nhập|mật khẩu tạm|chỉ app|đã chặn|chưa cấu hình|chưa được cấu hình|chưa có khóa|không hợp lệ, đã bị thu hồi|không tồn tại với khóa|chỉ chạy trên bản vercel|máy chủ đã bật chưa|lỗi 40[134]/i;

  function batchIssues(it) {
    const out = [];
    if (!['ok', 'saved', 'skip'].includes(it.status) || !it.data) return out;
    const d = it.data;
    if (!d.supplier) out.push({ lvl: 'bad', t: 'Thiếu NCC' });
    if (!d.invoiceNo) out.push({ lvl: 'bad', t: 'Thiếu số HĐ' });
    if (it.status === 'saved') return out;
    if (!itemBook(it).book) out.push({ lvl: 'warn', t: 'Chưa rõ sổ – không thấy trong file quyết toán' });
    const inBook = S().invoices.find(x => x.status !== 'cancelled' && sameInv(x, d));
    const before = batch.items.find(x => x.n < it.n && ['ok', 'saved'].includes(x.status) && x.data && sameInv(x.data, d));
    if (inBook) out.push({ lvl: 'bad', t: `Trùng HĐ đã có trong sổ (${VM.fmtDate(inBook.receivedAt)})` });
    else if (before) out.push({ lvl: 'bad', t: `Trùng với đơn #${before.n}` });
    if (d.lines.length && d.printedTotal) {
      const calc = VM.store.calcInvoice({ lines: d.lines.map(l => Object.assign({}, l)) }).total;
      if (Math.abs(calc - d.printedTotal) > Math.max(1000, d.printedTotal * 0.002)) out.push({ lvl: 'warn', t: `Tổng các dòng lệch tổng in ${num(calc - d.printedTotal)}` });
    }
    return out;
  }
  // Sổ của từng đơn trong lô: dược sĩ chọn cho cả lô, nếu không thì theo file quyết toán (không thấy → chưa rõ, phải đối chiếu)
  const itemBook = it => batch.bookManual ? { book: batch.book, m: null } : (m => ({ book: m ? m.book : '', m }))(it.data ? VM.settle.match(it.data) : null);
  const canDirect = it => it.status === 'ok' && it.data && it.data.supplier && it.data.invoiceNo && !!itemBook(it).book;
  const picked = it => canDirect(it) && (it.pick != null ? it.pick : !batchIssues(it).length);
  const batchTotal = d => d.lines.length ? VM.store.calcInvoice({ lines: d.lines.map(l => Object.assign({}, l)) }).total : (d.printedTotal || 0);

  function startBatch(fileList, book) {
    const all = Array.from(fileList || []);
    const files = all.filter(f => isXmlFile(f) || isImgFile(f)).sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true, sensitivity: 'base' }));
    const ignored = all.length - files.length;
    if (!files.length) { VM.ui.toast(all.length ? 'Không có file ảnh hay XML hóa đơn nào trong số file đã chọn (PDF chưa hỗ trợ – chụp ảnh hoặc dùng file XML).' : 'Chưa chọn file nào', 'bad', 5000); return; }
    const cut = files.length > BATCH_MAX ? files.length - BATCH_MAX : 0;
    batch = {
      id: VM.uid('b_'), user: me(), at: VM.iso(), book: book || '', bookManual: !!book, receivedAt: VM.ymd(), running: false, stop: false, view: null,
      note: [ignored && `bỏ qua ${ignored} file không phải ảnh / XML`, cut && `chỉ lấy ${BATCH_MAX} file đầu (bỏ ${cut} file)`].filter(Boolean).join(' · '),
      items: files.slice(0, BATCH_MAX).map((file, k) => ({ n: k + 1, file, name: file.name, xml: isXmlFile(file), status: 'wait' })),
    };
    VM.store.log('Quét hàng loạt', 'Sổ hóa đơn', `${batch.items.length} file`);
    openBatch();
    runBatch();
  }

  async function runBatch() {
    const b = batch;
    if (!b || b.running || !b.items.some(it => it.status === 'wait')) return;
    b.running = true; b.stop = false; b.fatal = '';
    VM.auth.hold('batch', true); // đang quét: không khóa màn hình vì không thao tác (khóa sẽ xóa phiên → lô quét dừng)
    let lock = null;
    try { lock = navigator.wakeLock && await navigator.wakeLock.request('screen'); } catch (_) { } // điện thoại không tắt màn hình khi đang chờ
    const leave = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', leave);
    paintBatch();
    const conc = S().settings.ai.ocr === 'app' && !VM.ai.ocrIsLocal() ? 2 : 1; // mô hình trên máy: 1 ảnh một lúc
    const work = async () => {
      for (let it; batch === b && !b.stop && (it = b.items.find(x => x.status === 'wait'));) {
        it.status = 'run'; it.err = ''; const t0 = Date.now(); paintBatch();
        try {
          if (it.xml) { it.data = VM.ai.parseXmlInvoice(await it.file.text()); it.source = 'xml'; }
          else {
            let r;
            try { r = await VM.ai.ocrInvoice(it.file); }
            catch (e) { if (FATAL.test(e.message) || b.stop) throw e; await sleep(/hạn mức|quá nhanh/i.test(e.message) ? 15000 : 3000); r = await VM.ai.ocrInvoice(it.file); } // lỗi tạm (mạng chập chờn, 429…) → thử lại 1 lần
            it.data = r.data; it.image = r.image; it.source = 'ocr';
          }
          it.status = 'ok';
        } catch (e) {
          it.status = 'err'; it.err = e.message || String(e);
          if (FATAL.test(it.err)) { b.stop = true; b.fatal = it.err; }
        }
        it.ms = Date.now() - t0;
        paintBatch();
      }
    };
    await Promise.all(Array.from({ length: conc }, work));
    window.removeEventListener('beforeunload', leave);
    try { lock && lock.release(); } catch (_) { }
    b.running = false;
    VM.auth.hold('batch', false);
    if (batch !== b) return;
    paintBatch();
    const ok = b.items.filter(x => x.status === 'ok').length, err = b.items.filter(x => x.status === 'err').length;
    VM.store.log('Quét hàng loạt xong', 'Sổ hóa đơn', `${ok} đọc được · ${err} lỗi · ${b.items.length} file`);
    if (!b.stop || b.fatal) VM.ui.done(`Đã quét xong ${ok}/${b.items.length} hóa đơn`, err ? `${err} file lỗi – xem danh sách` : 'Kiểm tra rồi ghi vào sổ', b.view && b.view.isConnected ? {} : { action: { label: 'Xem kết quả', fn: openBatch } });
  }

  function batchRow(it) {
    const d = it.data, iss = batchIssues(it), dis = !canDirect(it), bk = d && it.status !== 'saved' ? itemBook(it) : null;
    const fileCell = `<div class="bt-file">${it.image ? `<img class="bt-th" src="${it.image}" alt="">` : `<span class="bt-th ic">${icon(it.xml ? 'file' : 'scan', 's')}</span>`}<span title="${esc(it.name)}">${esc(it.name)}</span></div>`;
    let st;
    if (it.status === 'wait') st = `<span class="muted small">Chờ</span>`;
    else if (it.status === 'run') st = `<span class="bt-spin" aria-hidden="true"></span><span class="small">${it.xml ? 'Đang đọc XML…' : 'AI đang đọc…'}</span>`;
    else if (it.status === 'err') st = `${VM.ui.pill('bad', 'Lỗi', 'alert')} <button class="btn ghost sm" data-retry="${it.n}">${icon('refresh', 's')} Thử lại</button><div class="t-sub bt-err" title="${esc(it.err)}">${esc(it.err)}</div>`;
    else if (it.status === 'saved') st = VM.ui.pill('ok', 'Đã ghi vào sổ', 'checkc');
    else if (it.status === 'skip') st = `${VM.ui.pill('', 'Bỏ qua')} <button class="btn ghost sm" data-unskip="${it.n}">Hoàn tác</button>`;
    else st = iss.length ? iss.map(x => VM.ui.pill(x.lvl, x.t, 'alert')).join(' ') : VM.ui.pill('ok', it.source === 'xml' ? 'XML – chính xác' : 'Đọc được', 'check');
    const qty = d ? (d.lines.length ? VM.sum(d.lines, l => Number(l.qty) || 0) : '') : '';
    return `<tr class="bt-${it.status}${d && ['ok', 'skip'].includes(it.status) ? ' clickable' : ''}" data-n="${it.n}">
      <td data-stop><input type="checkbox" data-pick="${it.n}" ${picked(it) ? 'checked' : ''} ${dis ? 'disabled' : ''} aria-label="Chọn ghi thẳng đơn ${it.n}"></td>
      <td class="bt-n">${it.n}</td><td class="bt-c-file">${fileCell}</td>
      <td class="bt-c-ncc">${d ? `<div class="t-title" title="${esc(d.supplier)}">${d.supplier ? esc(d.supplier) : '<span style="color:var(--danger)">Chưa đọc được NCC</span>'}</div><div class="t-sub">${d.invoiceNo ? `HĐ <span class="mono">${esc(d.invoiceNo)}</span>` : '<span style="color:var(--danger)">Chưa có số HĐ</span>'}${d.invoiceDate ? ' · ' + VM.fmtDate(d.invoiceDate) : ''}${d.sellerTax ? ` · MST <span class="mono">${esc(d.sellerTax)}</span>` : ''}</div>${bk && bk.book ? `<div class="t-sub bt-book">${VM.ui.pill(bk.book === 'IPD' ? 'info' : 'pri', BOOK[bk.book])} <span class="muted">${bk.m ? (bk.m.by === 'invoice' ? 'theo số HĐ trong file quyết toán' : 'theo dòng hàng trong file quyết toán') : 'chọn cho cả lô'}</span></div>` : ''}<div class="t-sub bt-meta">${batchTotal(d) ? money(batchTotal(d)) : ''}${d.lines.length ? ` · ${num(d.lines.length)} dòng` : ''}</div>` : '<span class="muted">—</span>'}</td>
      <td class="num bt-c-ln">${d ? num(d.lines.length) : ''}</td><td class="num bt-c-qty">${qty === '' ? '' : num(qty)}</td>
      <td class="num bt-c-tot"><b>${d ? (batchTotal(d) ? money(batchTotal(d)) : '—') : ''}</b></td>
      <td class="bt-c-st">${st}${it.ms && it.status !== 'run' ? `<div class="t-sub xd">${(it.ms / 1000).toFixed(1).replace('.', ',')} giây</div>` : ''}</td></tr>`;
  }

  function paintBatch() {
    const b = batch, el = b && b.view;
    if (!el || !el.isConnected) return;
    const q = s => el.querySelector(s);
    const n = b.items.length, c = s => b.items.filter(x => x.status === s).length;
    const doneN = n - c('wait') - c('run');
    const scroll = q('#btWrap') ? q('#btWrap').scrollTop : 0;
    q('#btProg').innerHTML = `<div class="bt-prog-t"><b>${b.running ? `Đang quét ${doneN}/${n}` : `Đã quét ${doneN}/${n} file`}</b>
        <span class="muted small">${[c('ok') + c('saved') + c('skip') && `${c('ok') + c('saved') + c('skip')} đọc được`, c('err') && `${c('err')} lỗi`, c('saved') && `${c('saved')} đã ghi`, b.note].filter(Boolean).join(' · ')}</span></div>
      <div class="bt-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${doneN}"><i style="width:${n ? doneN / n * 100 : 0}%"></i></div>
      ${b.fatal ? `<div class="alert bad" style="margin-top:10px">${icon('alert', 's')}<span>Đã dừng: ${esc(b.fatal)}</span></div>` : ''}
      ${b.running ? `<div class="muted small" style="margin-top:6px">Cứ để màn hình này mở và chờ – kết quả của mỗi file nằm đúng ở dòng có số thứ tự của file đó.</div>` : ''}`;
    q('#btTable').innerHTML = `<table class="t bt"><thead><tr><th class="bt-c-chk"><span class="sr-only">Chọn</span></th><th class="bt-n">#</th><th class="bt-c-file">File</th><th class="bt-c-ncc">Nhà cung cấp · Số HĐ</th><th class="num bt-c-ln">Dòng</th><th class="num bt-c-qty">SL tổng</th><th class="num bt-c-tot">Tổng tiền</th><th class="bt-c-st">Kết quả</th></tr></thead>
      <tbody>${b.items.map(batchRow).join('')}</tbody></table>`;
    if (q('#btWrap')) q('#btWrap').scrollTop = scroll;
    const toReview = b.items.filter(x => x.status === 'ok').length, nPick = b.items.filter(picked).length;
    q('#btFoot').innerHTML = b.running
      ? `<button class="btn" data-stop>${icon('x', 's')} Dừng sau file đang đọc</button>`
      : `<button class="btn ghost" data-drop title="Bỏ toàn bộ kết quả quét chưa ghi">${icon('trash', 's')} Bỏ kết quả</button><span class="grow"></span>
        ${c('wait') ? `<button class="btn" data-go>${icon('arrowr', 's')} Quét tiếp ${c('wait')} file</button>` : ''}
        ${nPick ? `<button class="btn tonal" data-direct title="Ghi các đơn đang tick vào sổ, không mở từng đơn">${icon('check', 's')} Ghi thẳng ${nPick} đơn</button>` : ''}
        ${toReview ? `<button class="btn primary" data-review>${icon('eye', 's')} Đối chiếu lần lượt (${toReview})</button>` : `<button class="btn primary" data-close>Xong</button>`}`;
    el.querySelectorAll('[data-pick]').forEach(x => x.onchange = () => { b.items[+x.dataset.pick - 1].pick = x.checked; paintBatch(); });
    el.querySelectorAll('[data-stop]').forEach(td => td.onclick = e => e.stopPropagation());
    el.querySelectorAll('[data-retry]').forEach(x => x.onclick = e => { e.stopPropagation(); const it = b.items[+x.dataset.retry - 1]; it.status = 'wait'; it.err = ''; b.fatal = ''; runBatch(); paintBatch(); });
    el.querySelectorAll('[data-unskip]').forEach(x => x.onclick = e => { e.stopPropagation(); b.items[+x.dataset.unskip - 1].status = 'ok'; paintBatch(); });
    el.querySelectorAll('#btTable tr.clickable').forEach(tr => tr.onclick = () => reviewItem(+tr.dataset.n - 1, false));
    const on = (s, fn) => { const x = q(s); if (x) x.onclick = fn; };
    on('[data-stop]', () => { b.stop = true; paintBatch(); VM.ui.toast('Sẽ dừng sau khi đọc xong file đang chạy'); });
    on('[data-go]', () => runBatch());
    on('[data-review]', () => reviewItem(b.items.findIndex(x => x.status === 'ok'), true));
    on('[data-direct]', () => directSave());
    on('[data-close]', () => { b.close(); if (!b.items.some(x => x.status === 'ok' || x.status === 'wait')) batch = null; });
    on('[data-drop]', async () => {
      const left = b.items.filter(x => x.status === 'ok').length;
      if (left && !(await VM.ui.confirm({ title: 'Bỏ kết quả quét?', message: `${left} hóa đơn đã đọc nhưng <b>chưa ghi vào sổ</b> sẽ bị bỏ. Các đơn đã ghi vẫn còn trong sổ.`, ok: 'Bỏ kết quả', danger: true }))) return;
      batch = null; b.close();
    });
  }

  function openBatch() {
    const b = batch;
    if (!b) { openScan(); return; }
    if (b.user !== me()) { batch = null; openScan(); return; } // kết quả của người ca trước – không mở cho người khác
    if (b.view && b.view.isConnected) return;
    const m = VM.ui.modal({
      title: 'Quét hàng loạt', ic: 'layers', size: 'xl',
      sub: 'Thứ tự theo tên file. Bấm một dòng để xem / sửa đơn đó; “Đối chiếu lần lượt” mở từng đơn từ đầu đến cuối.',
      body: `<div class="bt-opts">
          <label class="bt-date">Sổ ${bookSegHtml('btBook', b.bookManual ? b.book : '')}</label>
          <label class="bt-date">Ngày hàng về <input class="input" type="date" id="btRecv" value="${esc(b.receivedAt)}"></label>
        </div>
        <div id="btProg" class="bt-prog"></div>
        <div class="table-wrap bt-wrap" id="btWrap"><div id="btTable"></div></div>`,
      foot: `<div id="btFoot" class="bt-foot"></div>`,
      onClose: () => { b.view = null; },
      onMount(el, close) {
        b.view = el; b.close = close;
        bindBookSeg(el, 'btBook', v => { b.book = v; b.bookManual = !!v; b.items.forEach(x => { x.pick = null; }); paintBatch(); });
        el.querySelector('#btRecv').onchange = e => { b.receivedAt = e.target.value || VM.ymd(); };
        paintBatch();
      },
    });
    return m;
  }

  // Mở form đối chiếu cho đơn thứ k. chain = sau khi lưu / bỏ qua thì tự mở đơn kế tiếp (theo thứ tự file)
  function reviewItem(k, chain) {
    const b = batch;
    if (!b || k < 0 || !b.items[k]) { openBatch(); return; }
    const it = b.items[k];
    if (it.status !== 'ok' && it.status !== 'skip') { openBatch(); return; }
    if (b.view && b.close) b.close();
    const nextOk = () => b.items.findIndex((x, i) => i > k && x.status === 'ok');
    const after = () => { if (batch !== b) return; const nx = nextOk(); if (chain && nx >= 0) reviewItem(nx, true); else openBatch(); };
    it.status = 'ok';
    openEditor(null, { prefill: it.data, source: it.source, preview: it.image, batch: {
      pos: it.n, of: b.items.length, file: it.name, book: itemBook(it).book, bookManual: b.bookManual, receivedAt: b.receivedAt, more: chain && nextOk() >= 0,
      onSaved: inv => { it.status = 'saved'; it.savedId = inv.id; it.pick = false; after(); },
      onSkip: () => { it.status = 'skip'; after(); },
      onCancel: () => openBatch(),
    } });
  }

  // Ghi thẳng các đơn đang tick (không mở form) – theo đúng thứ tự file, giờ ghi sổ tăng dần
  async function directSave() {
    const b = batch, list = b.items.filter(picked);
    if (!list.length) return;
    const nOcr = list.filter(x => x.source === 'ocr').length, books = list.map(itemBook);
    const nb = k => books.filter(x => x.book === k).length;
    if (!(await VM.ui.confirm({ title: `Ghi thẳng ${list.length} hóa đơn vào sổ?`, ok: `Ghi ${list.length} đơn`,
      message: `Ghi theo thứ tự <b>#${list.map(x => x.n).join(', #')}</b> ${b.bookManual ? `vào sổ <b>${BOOK[b.book]}</b>` : `theo file quyết toán: <b>${nb('OPD')}</b> đơn Ngoại trú · <b>${nb('IPD')}</b> đơn Nội trú`}, ngày hàng về <b>${VM.fmtDate(b.receivedAt)}</b>.${nOcr ? `<br><br>${nOcr} đơn do AI đọc từ ảnh <b>chưa được đối chiếu</b> – số liệu có thể sai. Nên dùng “Đối chiếu lần lượt” nếu chưa kiểm tra.` : ''}` }))) return;
    const t0 = Date.now();
    list.forEach((it, k) => {
      const pf = it.data, lines = pf.lines.map(l => Object.assign({}, l));
      VM.store.autoMatchLines(lines, pf.supplier); // ghi thẳng: dòng chắc chắn cũng được nhận diện tên + mã OH trong hệ thống
      const bk = books[k];
      const inv = { id: VM.uid('i_'), book: bk.book, bookSrc: bk.m ? 'qt' : 'manual', ...(bk.m ? { qtRef: { file: bk.m.file, sheet: bk.m.sheet, by: bk.m.by } } : {}), receivedAt: b.receivedAt, supplier: pf.supplier, sellerTax: pf.sellerTax || '', invoiceSymbol: pf.invoiceSymbol || '', invoiceNo: pf.invoiceNo, invoiceDate: pf.invoiceDate || '', refNo: pf.refNo || '',
        prNo: '', poNo: pf.poNo || '', receivedBy: me(), pharmacyReceiver: '', note: '', lines, status: 'received', source: it.source, createdAt: VM.iso(t0 + k), createdBy: me(), history: [] };
      if (lines.length) VM.store.calcInvoice(inv);
      else Object.assign(inv, { itemCount: 0, totalQty: 0, subtotal: pf.printedSubtotal || 0, tax: pf.printedTax || 0, total: pf.printedTotal || (pf.printedSubtotal || 0) + (pf.printedTax || 0) });
      histPush(inv, 'Ghi sổ hóa đơn');
      histPush(inv, bookLine(inv));
      histPush(inv, `Quét hàng loạt – đơn ${it.n}/${b.items.length} (${it.name}) – ${it.source === 'xml' ? 'từ file XML hóa đơn điện tử' : 'AI đọc ảnh, ghi thẳng chưa đối chiếu'}`);
      S().invoices.push(inv);
      if (!S().settings.suppliers.includes(inv.supplier)) S().settings.suppliers.push(inv.supplier);
      VM.store.log('Ghi hóa đơn', 'Sổ hóa đơn', `Quét hàng loạt #${it.n} · ${inv.supplier} · ${inv.invoiceNo} · ${money(inv.total)}`, inv.invoiceNo);
      Object.assign(it, { status: 'saved', savedId: inv.id, pick: false });
    });
    VM.store.save('invoice');
    if ($('#iTable')) draw();
    paintBatch();
    VM.ui.done(`Đã ghi ${list.length} hóa đơn vào sổ`, `Theo thứ tự #${list[0].n} → #${list[list.length - 1].n}`);
  }

  VM.invoices = { openEditor, openScan, openBatch, startBatch };
  VM.ui.register({ id: 'invoices', title: 'Sổ hóa đơn', group: 'invoices', icon: 'file', perm: 'invoices', render, detail: true,
    keys: [['S', 'Quét hóa đơn'], ['N', 'Ghi tay'], ['Q', 'Copy quyết toán trong ngày'], ['Enter', 'Thêm dòng hàng']],
    tour: () => [
      { el: '#iScan', title: 'Quét hóa đơn', text: 'Phím <kbd>S</kbd>. Chọn file XML hóa đơn điện tử (chính xác 100%) hoặc chụp ảnh hóa đơn giấy để AI đọc. Ô do máy đọc được tô <b class="tour-hot">vàng</b>. Nhiều hóa đơn một lúc: chọn <b>Quét hàng loạt</b> rồi chờ, kết quả xếp đúng thứ tự file.' },
      { el: '#iQtf', title: 'File quyết toán', text: 'Hộp này có 2 ô riêng: nhập file quyết toán <b>Ngoại trú</b> vào ô Ngoại trú, file <b>Nội trú</b> vào ô Nội trú. Khi quét, app tìm số hóa đơn / thuốc trong các file này để <b>tự xếp hóa đơn vào đúng sổ</b> – không phải chọn tay.' },
      { el: '#iNew', title: 'Ghi tay', text: 'Phím <kbd>N</kbd>. Bước đầu luôn là <b>quét mã QR trên hóa đơn hoặc gõ số hóa đơn</b> – app kiểm tra trùng ngay, sau đó mới mở các ô khác.' },
      { el: '#iKpis', title: 'Việc cần làm', text: 'Hàng về chưa có HĐ · chờ bàn giao NVD · chờ nhập hệ thống. Bấm vào ô để lọc nhanh.' },
      { el: '#iTabs', title: 'Trạng thái hóa đơn', text: 'Hàng về → nhận HĐ → bàn giao NVD → nhập hệ thống.' },
      { el: '#iTable [data-next], #iTable', title: 'Chuyển bước tiếp theo', text: 'Nút trên mỗi dòng đưa hóa đơn sang bước kế tiếp. Nút copy bên cạnh copy 3 ô cho file quyết toán: SL tổng · ngày hàng về · số HĐ.' },
      { el: '#iDay', title: 'Copy quyết toán cả ngày', text: 'Phím <kbd>Q</kbd>. Copy một lần 3 trường <b>SL tổng · Ngày hàng về · Số HĐ</b> của mọi hóa đơn trong ngày, rồi dán vào file quyết toán. Có xem trước, đổi ngày bằng ‹ ›.' },
      { el: '#iXls', title: 'In & xuất Excel', text: 'In sổ, phiếu bàn giao hoặc xuất Excel (sheet đầu là “Quyết toán”).' },
    ],
    // Không có mục con trên rèm: Sổ hóa đơn không dùng rèm (bỏ theo yêu cầu khoa 19/11/2026). #/invoices/scan|new|qt|<tab> vẫn mở được.
    badge: () => { const p = S().invoices.filter(isPending), bad = p.some(i => i.status === 'no_invoice'); return { n: p.length, soft: !bad, title: `${p.length} hóa đơn chưa nhập hệ thống` }; } });
})(window.VM);
