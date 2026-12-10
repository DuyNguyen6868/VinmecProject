/* Danh mục chung (Khác → Danh mục chung, 08/12/2026, yêu cầu của khoa)
   MỘT nơi duy nhất để tải / sửa danh mục thuốc, thay cho nút "Nhập Excel" ở Danh mục hàng (Bán lẻ) và "Danh mục vay" ở Sổ vay:
   - Tải 1 file hợp nhất (3 file của khoa gộp lại: bảng giá + danh mục đầy đủ + mã SAP ↔ OH, xem docs/HuongDan-HopNhat-DanhMuc.md)
     → cập nhật Danh mục thuốc vay (mọi thuốc: Mã OH · Tên · ĐVT · Mã SAP) và Danh mục hàng bán lẻ (chỉ thuốc có giá bán).
   - Thêm 1 thuốc lẻ (không cần tải lại cả file).
   - Tải danh mục về Excel (hợp nhất + bán lẻ + thuốc vay) và file mẫu hợp nhất.
   Ô thiếu thông tin để trống (không ghi 0 / "null"). */
(function (VM) {
  'use strict';
  const { $, esc, icon, num } = VM;
  const S = () => VM.store.state;
  const CAT = VM.store.CATEGORIES;
  const ACCEPT = '.xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv';
  // Cột của file hợp nhất – đúng thứ tự trong file mẫu và file tải về
  const MERGED = ['Mã OH', 'Mã SAP', 'Tên thuốc', 'Đơn vị tính', 'Nhóm hàng', 'Giá ngoại trú (gồm VAT)', 'Tỉ lệ VAT', 'Giá ngoại trú (chưa VAT)', 'Đã có mã QR', 'Ghi chú'];
  const SAMPLE = [
    ['AA.02.01.01.9001', '1000009001', 'Paracetamol 500mg (MẪU)', 'Viên', 'Thuốc', 1200, '5%', 1143, 'Có', 'Dòng mẫu – xóa trước khi nhập'],
    ['AE.01.02.03.9002', '1000009002', 'Bông gạc tiệt trùng 10x10 (MẪU)', 'Gói', '', '', '', '', '', 'Thuốc chưa có giá → chỉ vào Danh mục thuốc vay'],
  ];
  let q = '', cat = '';
  const keyOf = c => String(c || '').trim().toLowerCase();
  const isHead = () => VM.store.can('catalog_edit');
  const canLoan = () => VM.store.can('loans');
  const canAdd = () => isHead() || VM.store.can('catalog_add'); // Dược sĩ (09/12/2026): thêm thuốc MỚI vào danh mục bán lẻ, không sửa thuốc đã có

  /** Gộp 2 danh mục theo mã: { code, sap, name, unit, cat, price, retail: mặt hàng bán lẻ | null, loan: thuốc vay | null } */
  function merged() {
    const by = new Map();
    VM.loanCat.items().forEach(c => by.set(keyOf(c.code), { code: c.code, sap: c.sap && c.sap !== c.code ? c.sap : '', name: c.name, unit: c.unit, cat: VM.loanCat.catOf(c), price: null, retail: null, loan: c }));
    S().products.forEach(p => {
      const k = keyOf(p.code), u = VM.store.baseUnit(p), x = by.get(k);
      const price = u && u.price > 0 ? u.price : null;
      if (x) Object.assign(x, { retail: p, sap: x.sap || p.sap || '', price, unit: x.unit || (u ? u.name : ''), cat: CAT[p.category] ? p.category : x.cat });
      else by.set(k, { code: p.code, sap: p.sap || '', name: p.name, unit: u ? u.name : '', cat: CAT[p.category] ? p.category : 'other', price, retail: p, loan: null });
    });
    return [...by.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }

  function render(view, top) {
    top.innerHTML = `<button class="btn" id="mdTpl" title="File mẫu hợp nhất: tên cột đúng như app đọc">${icon('sheet')}<span class="label">File mẫu</span></button>
      <button class="btn" id="mdXls" title="Tải toàn bộ danh mục về Excel">${icon('download')}<span class="label">Tải danh mục (Excel)</span></button>
      <button class="btn" id="mdAdd">${icon('plus')}<span class="label">Thêm 1 thuốc</span></button>
      <label class="btn primary" id="mdUp" title="Tải file danh mục hợp nhất (.xlsx / .csv)"><input type="file" id="mdFile" accept="${ACCEPT}" hidden>${icon('upload')}<span class="label">Tải file danh mục</span></label>`;
    view.innerHTML = `<div class="kpis compact" id="mdKpis"></div>
      <div class="card">
        <div class="toolbar"><div class="input-icon grow">${icon('search')}<input class="input" id="mdQ" type="search" placeholder="Tìm tên / mã OH / mã SAP" value="${esc(q)}"></div></div>
        <div class="ct-bar" id="mdBar"></div>
        <div class="table-wrap" id="mdTable"></div>
      </div>`;
    $('#mdQ').oninput = VM.debounce(() => { q = $('#mdQ').value; draw(); }, 150);
    VM.ui.catBar($('#mdBar'), { cat, counts: () => { const c = { '': 0 }; merged().forEach(x => { c[''] += 1; c[x.cat] = (c[x.cat] || 0) + 1; }); return c; }, onCat: k => { cat = k; draw(); } });
    $('#mdTpl').onclick = () => VM.xlsx.exportXlsx({ 'Danh mục hợp nhất': [MERGED, ...SAMPLE] }, 'Vinmec_MauHopNhat_DanhMuc.xlsx');
    $('#mdXls').onclick = exportAll;
    $('#mdAdd').onclick = () => addOne();
    $('#mdFile').onchange = e => { const f = (e.target.files || [])[0]; e.target.value = ''; if (f) upload(f); };
    draw();
  }
  // Danh mục thuốc vay có thể đang về từ máy chủ (máy mới) → vẽ lại khi đồng bộ xong (đăng ký 1 lần, chỉ vẽ khi màn đang mở)
  let lastRev = -1;
  if (VM.sync && VM.sync.onChange) VM.sync.onChange(() => { if ($('#mdTable') && S().meta.rev !== lastRev) { lastRev = S().meta.rev; draw(); } });

  function draw() {
    const all = merged(), li = VM.loanCat.info();
    const nRetail = S().products.length, nLoan = li ? li.n : 0, both = all.filter(x => x.retail && x.loan).length, noPrice = all.filter(x => x.price == null).length;
    $('#mdKpis').innerHTML = [
      ['', 'cart', 'Danh mục bán lẻ', num(nRetail)],
      ['info', 'layers', 'Danh mục thuốc vay', li ? num(nLoan) : (VM.loanCat.waiting() ? '…' : '0')],
      ['', 'link', 'Có ở cả 2 danh mục', num(both)],
      ['warn', 'info', 'Chưa có giá bán', num(noPrice)],
    ].map(([c, ic, l, v]) => `<div class="card kpi"><div class="kpi-ic ${c}">${icon(ic)}</div><div><span>${l}</span><strong>${v}</strong></div></div>`).join('');
    let list = all.filter(x => !cat || x.cat === cat);
    if (q.trim()) list = VM.search(list, q, ['name', 'code', 'sap'], 60);
    const MAX = 200;
    const dash = '<span class="muted">—</span>';
    $('#mdTable').innerHTML = !all.length
      ? VM.ui.empty('layers', VM.loanCat.waiting() ? 'Đang tải danh mục từ máy chủ…' : 'Chưa có danh mục', 'Bấm <b>Tải file danh mục</b> (file hợp nhất – xem <b>File mẫu</b>) hoặc <b>Thêm 1 thuốc</b>.')
      : `<table class="t md-t"><thead><tr><th class="md-c">Mã OH</th><th class="md-c xd-m">Mã SAP</th><th>Tên thuốc</th><th class="md-u">ĐVT</th><th class="num md-p">Giá bán</th><th class="md-in">Có trong</th></tr></thead><tbody>
        ${list.slice(0, MAX).map(x => `<tr><td class="mono md-c" title="${esc(x.code)}">${esc(x.code)}</td><td class="mono md-c xd-m">${x.sap ? esc(x.sap) : dash}</td>
          <td title="${esc(x.name)}"><span class="tag ${x.cat}">${esc(CAT[x.cat].short)}</span> ${esc(x.name)}</td><td class="md-u">${x.unit ? esc(x.unit) : dash}</td>
          <td class="num md-p">${x.price != null ? num(x.price) : dash}</td>
          <td class="md-in">${x.retail ? VM.ui.pill('pri', 'Bán lẻ') : ''}${x.loan ? ' ' + VM.ui.pill('info', 'Vay') : ''}</td></tr>`).join('')}</tbody></table>
        ${list.length > MAX ? `<div class="muted small" style="padding:10px 18px">Đang hiện ${MAX}/${num(list.length)} thuốc – gõ tên / mã để tìm.</div>` : ''}
        ${!list.length ? `<div class="muted" style="padding:16px 18px">Không có thuốc khớp.</div>` : ''}`;
  }

  // ---------- Tải file hợp nhất ----------
  async function upload(file) {
    if (!/\.(xlsx|csv)$/i.test(file.name)) { VM.ui.toast('Chỉ nhận file .xlsx hoặc .csv (file .xls: mở bằng Excel → Lưu thành .xlsx)', 'bad', 6000); return; }
    let sheets;
    try { sheets = await VM.xlsx.readSheets(file); } catch (e) { VM.ui.toast(e.message || 'Không đọc được file', 'bad', 6000); return; }
    // Sheet đầu tiên có tiêu đề Mã + Tên
    let sh = null, lp = null;
    for (const x of sheets) { const p = VM.loanCat.parseSheet(x.rows); if (!p.error && p.rows.length) { sh = x; lp = p; break; } }
    if (!sh) { VM.ui.toast('Không thấy dòng tiêu đề có cột “Mã OH” (hoặc “Mã thuốc”) và “Tên thuốc” trong 15 dòng đầu. Xem File mẫu.', 'bad', 7000); return; }
    // Đếm trước số dòng có giá (đi vào Danh mục bán lẻ)
    let hi = -1, keys = [];
    for (let i = 0; i < Math.min(sh.rows.length, 15); i++) { const k = (sh.rows[i] || []).map(VM.catalog.headKey); if (k.includes('code') && k.includes('name')) { hi = i; keys = k; break; } }
    const pc = keys.indexOf('p1');
    const priced = hi < 0 || pc < 0 ? 0 : sh.rows.slice(hi + 1).filter(r => r && String(r[pc] ?? '').trim() && VM.parsePrice(r[pc]) > 0).length;
    const li = VM.loanCat.info(), head = isHead(), loanOk = canLoan();
    VM.ui.modal({
      title: 'Cập nhật danh mục từ file', ic: 'upload', size: 'lg', sub: `${esc(file.name)}${sh.name ? ' · sheet ' + esc(sh.name) : ''}`,
      body: `<div class="md-steps">
          <label class="md-opt ${loanOk ? '' : 'off'}"><input type="checkbox" id="mdLoan" ${loanOk ? 'checked' : 'disabled'}>
            <span><b>Danh mục thuốc vay</b> (Sổ vay) – <b>${num(lp.rows.length)}</b> thuốc: Mã OH · Tên · ĐVT${lp.hasSap ? ' · Mã SAP' : ''}
            <small>${li ? `Thay danh mục đang dùng (${esc(li.file)} · ${num(li.n)} thuốc) trên mọi máy cùng cơ sở.` : 'Lưu lên hệ thống – mọi máy cùng cơ sở tự nhận.'}${loanOk ? '' : ' <b>Cần quyền Sổ vay.</b>'}</small></span></label>
          <label class="md-opt"><input type="checkbox" id="mdRetail" checked>
            <span><b>Danh mục hàng bán lẻ</b> – ${pc < 0 ? '<b>file không có cột giá</b>: chỉ cập nhật thuốc đã có' : `<b>${num(priced)}</b> thuốc có giá bán`}
            <small>Thuốc chưa có giá chỉ vào Danh mục thuốc vay. Bước sau hiện bảng xem trước${head ? '' : ' (bạn không phải Trưởng khoa: chỉ cập nhật thuốc đã có)'}.</small></span></label>
        </div>
        ${lp.errors.length ? `<div class="alert warn" style="margin-top:12px">${icon('alert', 's')}<span>${lp.errors.slice(0, 5).map(x => `Dòng ${x.line}: ${esc(x.msg)}`).join('<br>')}${lp.errors.length > 5 ? `<br>… và ${lp.errors.length - 5} dòng khác` : ''}</span></div>` : ''}
        ${lp.ignored.length ? `<div class="muted small" style="margin-top:10px">${icon('info', 's')} Cột không lưu vào Danh mục thuốc vay: ${lp.ignored.map(h => '“' + esc(String(h).split(/\r?\n/)[0]) + '”').join(', ')}.</div>` : ''}`,
      foot: `<button class="btn" data-x>Hủy</button><button class="btn primary" data-ok>${icon('arrowr', 's')} Tiếp tục</button>`,
      onMount(el, close) {
        el.querySelector('[data-x]').onclick = () => close();
        el.querySelector('[data-ok]').onclick = async () => {
          const doLoan = el.querySelector('#mdLoan').checked, doRetail = el.querySelector('#mdRetail').checked;
          if (!doLoan && !doRetail) { VM.ui.toast('Chọn ít nhất 1 danh mục', 'warn'); return; }
          close();
          if (doLoan) {
            await VM.backup.snapshot('Trước khi thay danh mục thuốc vay (Danh mục chung)');
            const n = VM.loanCat.save({ file: file.name, sheet: sh.name, rows: lp.rows });
            VM.ui.done('Đã lưu danh mục thuốc vay', `${num(n)} thuốc – Sổ vay dùng ngay`);
            draw();
          }
          if (doRetail) await VM.catalog.importRows(sh.rows, file, { pricedOnly: true, onDone: () => { if ($('#mdTable')) draw(); } });
        };
      },
    });
  }

  // ---------- Thêm 1 thuốc lẻ ----------
  function addOne() {
    const loanOk = canLoan(), head = isHead(), addOk = canAdd();
    if (!loanOk && !addOk) { VM.ui.toast('Cần quyền Sổ vay hoặc thêm thuốc vào danh mục', 'warn'); return; }
    VM.ui.modal({
      title: 'Thêm 1 thuốc', ic: 'plus', size: 'lg', sub: 'Thêm / sửa 1 thuốc mà không cần tải lại cả file. Ô để trống sẽ hiện trống trên hệ thống.',
      body: `<div class="form-grid">
          <div class="field c4"><label>Mã OH <span class="req">*</span></label><input class="input mono" id="aoCode" placeholder="AA.02.01.01.0032" autocomplete="off"></div>
          <div class="field c4"><label>Mã SAP</label><input class="input mono" id="aoSap" placeholder="Trống = giống mã OH" autocomplete="off"></div>
          <div class="field c4"><label>Nhóm hàng</label><select class="select" id="aoCat">${Object.entries(CAT).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('')}</select><span class="hint" id="aoCatH"></span></div>
          <div class="field c8"><label>Tên thuốc, nồng độ, hàm lượng <span class="req">*</span></label><input class="input" id="aoName" autocomplete="off"></div>
          <div class="field c4"><label>Đơn vị tính</label>${VM.ui.unitPick('Viên', 'id="aoUnit"')}</div>
          <div class="field c4"><label>Giá bán gồm VAT (đ)</label><input class="input num" id="aoPrice" data-price inputmode="decimal" placeholder="Trống nếu chưa có"></div>
          <div class="c8 md-steps">
            <label class="md-opt ${loanOk ? '' : 'off'}"><input type="checkbox" id="aoLoan" ${loanOk ? 'checked' : 'disabled'}><span><b>Danh mục thuốc vay</b><small>Dùng ngay khi tạo mã vay${loanOk ? '' : ' – cần quyền Sổ vay'}</small></span></label>
            <label class="md-opt ${addOk ? '' : 'off'}"><input type="checkbox" id="aoRetail" ${addOk ? '' : 'disabled'}><span><b>Danh mục hàng bán lẻ</b><small>${head ? 'Mở form Danh mục điền sẵn để kiểm tra rồi lưu (cần giá bán)' : addOk ? 'Lưu lên hệ thống – mọi máy tự nhận (cần giá bán; thuốc đã có thì nhờ Trưởng khoa sửa)' : 'Chưa được cấp quyền thêm thuốc'}</small></span></label>
          </div>
        </div><div class="alert bad hidden" id="aoErr" style="margin-top:10px"></div>`,
      foot: `<button class="btn" data-x>Hủy</button><button class="btn primary" data-ok>${icon('check', 's')} Lưu</button>`,
      onMount(el, close) {
        const g = s => el.querySelector(s);
        let picked = false;
        g('#aoCat').onchange = () => { picked = true; };
        g('#aoCode').oninput = () => {
          const c = g('#aoCode').value.trim(), k = VM.store.catFromCode(c), ex = VM.loanCat.find(c) || S().products.find(p => keyOf(p.code) === keyOf(c));
          if (k && !picked) g('#aoCat').value = k;
          g('#aoCatH').textContent = k ? 'Tự chọn theo mã OH' : '';
          if (ex && !g('#aoName').value.trim()) { g('#aoName').value = ex.name; if (ex.sap && ex.sap !== ex.code) g('#aoSap').value = ex.sap; }
        };
        g('#aoPrice').oninput = () => { if (addOk && VM.priceIn(g('#aoPrice').value) > 0) g('#aoRetail').checked = true; };
        g('[data-x]').onclick = () => close();
        g('[data-ok]').onclick = () => {
          const r = { code: g('#aoCode').value.trim(), sap: g('#aoSap').value.trim(), name: g('#aoName').value.trim(), unit: g('#aoUnit').value.trim(), price: VM.priceIn(g('#aoPrice').value), category: g('#aoCat').value };
          const errs = [];
          if (!r.code) errs.push('Nhập mã OH');
          if (!r.name) errs.push('Nhập tên thuốc');
          const toLoan = g('#aoLoan').checked, toRetail = g('#aoRetail').checked;
          if (!toLoan && !toRetail) errs.push('Chọn ít nhất 1 danh mục');
          if (isNaN(r.price)) errs.push('Giá bán – ' + VM.ui.PRICE_BAD.charAt(0).toLowerCase() + VM.ui.PRICE_BAD.slice(1));
          else if (toRetail && !(r.price > 0)) errs.push('Danh mục bán lẻ cần giá bán');
          if (!(r.price > 0)) r.price = '';
          if (errs.length) { const e = g('#aoErr'); e.innerHTML = icon('alert', 's') + '<span>' + errs.map(esc).join(' · ') + '</span>'; e.classList.remove('hidden'); return; }
          const exR = S().products.find(p => keyOf(p.code) === keyOf(r.code));
          if (toRetail && !head && exR) { const e = g('#aoErr'); e.innerHTML = icon('alert', 's') + `<span>Mã ${esc(r.code)} đã có trong Danh mục hàng bán lẻ (${esc(exR.name)}) – nhờ Trưởng khoa sửa nếu cần. Bỏ tick “Danh mục hàng bán lẻ” để chỉ lưu vào danh mục vay.</span>`; e.classList.remove('hidden'); return; }
          let how = '';
          if (toLoan) { try { how = VM.loanCat.addOne(r); } catch (e) { const b = g('#aoErr'); b.innerHTML = icon('alert', 's') + '<span>' + esc(e.message) + '</span>'; b.classList.remove('hidden'); return; } }
          close(); draw();
          if (how) VM.ui.done(how === 'added' ? 'Đã thêm vào danh mục thuốc vay' : 'Đã sửa thuốc trong danh mục thuốc vay', `${r.code} · ${r.name}`);
          if (toRetail && head) {
            if (exR) VM.catalog.openEditor(exR.id); else VM.catalog.openEditor(null, r);
          } else if (toRetail) addRetail(r);
        };
        setTimeout(() => g('#aoCode').focus(), 30);
      },
    });
  }

  // Dược sĩ thêm thuốc mới thẳng lên danh mục chung (api/drugs action create – máy chủ chỉ cho tạo mới, không sửa)
  async function addRetail(r) {
    const unit = r.unit || 'Viên';
    const draft = { code: r.code, sap: r.sap || '', name: r.name, category: r.category, store: 'Y001', active: true,
      units: [{ name: unit, factor: 1, price: r.price }], defaultUnit: unit };
    const res = await VM.drugs.save(null, draft);
    if (!res.ok) { VM.ui.toast(res.error || 'Không thêm được vào danh mục bán lẻ', 'bad', 7000); return; }
    VM.store.log('Thêm mặt hàng', 'Danh mục', `${r.code} · ${r.name} (Danh mục chung)`, r.code);
    VM.store.save('catalog');
    VM.ui.done('Đã thêm vào danh mục bán lẻ', `${r.code} · ${r.name} – mọi máy tự nhận`);
    if ($('#mdTable')) draw();
  }

  // ---------- Tải về Excel ----------
  function exportAll() {
    const all = merged(), v = x => (x == null ? '' : x);
    VM.xlsx.exportXlsx({
      'Danh mục hợp nhất': [['Mã OH', 'Mã SAP', 'Tên thuốc', 'Đơn vị tính', 'Nhóm hàng', 'Giá ngoại trú (gồm VAT)', 'Có trong bán lẻ', 'Có trong DM vay'],
        ...all.map(x => [x.code, v(x.sap), x.name, v(x.unit), CAT[x.cat].label, v(x.price), x.retail ? 'Có' : '', x.loan ? 'Có' : ''])],
      'Danh mục bán lẻ': VM.catalog.exportRows(),
      'Danh mục thuốc vay': [['Mã OH', 'Mã SAP', 'Tên thuốc', 'Đơn vị tính', 'Nhóm hàng'], ...VM.loanCat.items().map(c => [c.code, c.sap && c.sap !== c.code ? c.sap : '', c.name, c.unit, CAT[VM.loanCat.catOf(c)].label])],
    }, `vinmec_danh_muc_chung_${VM.fileStamp()}.xlsx`);
  }

  VM.master = { merged, upload, addOne, exportAll };
  VM.ui.register({ id: 'master', title: 'Danh mục chung', group: 'system', icon: 'layers', perm: 'catalog', render,
    tour: () => [
      { el: '#mdUp', title: 'Tải 1 file cho cả app', text: 'File hợp nhất (bảng giá + danh mục đầy đủ + mã SAP ↔ OH) cập nhật cùng lúc <b>Danh mục thuốc vay</b> và <b>Danh mục hàng bán lẻ</b>. Thuốc chưa có giá chỉ vào danh mục vay.' },
      { el: '#mdAdd', title: 'Thêm 1 thuốc', text: 'Thêm từng thuốc mà không cần tải lại cả file. Dược sĩ thêm được thuốc mới; sửa thuốc đã có thì nhờ Trưởng khoa.' },
      { el: '#mdXls', title: 'Tải danh mục về', text: 'Xuất Excel 3 sheet: hợp nhất, bán lẻ, thuốc vay. Ô thiếu thông tin để trống.' },
    ] });
})(window.VM);
