/* Danh mục hàng – thêm/sửa/ngừng bán/xóa, quy đổi ĐVT, điều chỉnh tồn, nhập/xuất Excel.
   Thông tin gốc của thuốc (mã, tên, nhóm, ĐVT, giá, mã SAP…) nằm ở danh mục hệ thống (VM.drugs, máy chủ): chỉ Trưởng khoa thêm / sửa.
   Mọi dược sĩ vẫn điều chỉnh được tồn kho, số lô, HSD, tồn tối thiểu của nhà thuốc mình. */
'use strict';
(function (VM) {
  const { $, $$, esc, icon, money, num } = VM;
  const S = () => VM.store.state;
  const CAT = VM.store.CATEGORIES;
  const f = { q: '', cat: '', state: 'active' };
  let bar = null;
  const sel = new Set(); // mặt hàng đang chọn (Trưởng khoa: xóa / đưa lên hệ thống)
  const head = () => VM.drugs.isHead();
  const ONLY_HEAD = 'Chỉ Trưởng khoa được thêm thuốc mới vào danh mục hệ thống';
  const T = () => VM.store.TRACK_STOCK; // false = tạm bỏ qua tồn / lô / HSD (xem store.js)
  const LOCAL_NAMES = ['expiry', 'lot', 'minStock']; // dược sĩ sửa được (riêng nhà thuốc này)

  // File mẫu: đúng 10 cột theo mẫu của khoa. Số lượng tồn tính theo "Đơn vị tính" của dòng.
  const HEAD = ['Mã hàng', 'Tên hàng', 'Nhóm hàng', 'Hàm lượng', 'Kho', 'Đơn vị tính', 'Giá bán', 'Số lượng tồn', 'Hạn sử dụng', 'Số lô'];
  const SAMPLE = [
    ['SAP011', 'Paracetamol 500mg viên nén', 'Thuốc OTC', '500mg', 'Kho Nhà thuốc', 'Hộp', 42000, 100, '20/12/2028', 'LOT-SAMPLE-1'],
    ['TPCN05', 'Canxi Nano D3', 'Thực phẩm chức năng', 'Hộp 60 viên', 'Kho Nhà thuốc', 'Hộp', 135000, 50, '15/08/2028', 'LOT-SAMPLE-2'],
    ['VTYT05', 'Bông băng gạc y tế tiệt trùng', 'Vật tư y tế', 'Gói 10 miếng', 'Kho Nhà thuốc', 'Gói', 18000, 200, '30/11/2029', 'LOT-SAMPLE-3'],
  ];
  // Xuất Excel: 10 cột như file mẫu (ĐVT = ĐVT nhỏ nhất) + các cột phụ để nhập lại không mất quy đổi / mã SAP / mã vạch
  const EXTRA = ['Mã SAP', 'Mã vạch (GTIN)', 'Hoạt chất', 'Tồn tối thiểu', 'ĐVT 2', 'Hệ số 2', 'Giá 2', 'ĐVT 3', 'Hệ số 3', 'Giá 3', 'ĐVT bán mặc định', 'Trạng thái'];
  const MAP = {
    mahang: 'code', ma: 'code', code: 'code', tenhang: 'name', ten: 'name', tenthuoc: 'name', name: 'name',
    nhomhang: 'category', nhom: 'category', nhomotctpcnvtyt: 'category', category: 'category', hamluong: 'strength', kho: 'store',
    donvitinh: 'u1', dvt: 'u1', dvtnhonhat: 'u1', giaban: 'p1', gia: 'p1', giadvtnhonhat: 'p1',
    soluongton: 'qtyU', soluong: 'qtyU', tondvtnhonhat: 'stock', ton: 'stock', tonkho: 'stock',
    hansudung: 'expiry', handung: 'expiry', hsd: 'expiry', handungddmmyyyy: 'expiry', solo: 'lot', lo: 'lot',
    masap: 'sap', sap: 'sap', mavachgtin: 'gtin', mavach: 'gtin', gtin: 'gtin', barcode: 'gtin', ean: 'gtin', hoatchat: 'ingredient', nhomduocly: 'group',
    tontoithieu: 'minStock', dvt2: 'u2', heso2: 'f2', gia2: 'p2', dvt3: 'u3', heso3: 'f3', gia3: 'p3', dvtbanmacdinh: 'defaultUnit', dvtmacdinh: 'defaultUnit', trangthai: 'status',
  };
  /* Tiêu đề cột → trường. Ngoài file mẫu còn nhận file danh mục + bảng giá của khoa (tiêu đề song ngữ, nhiều dòng trong 1 ô):
     "Mã OH / OH Code" → mã hàng, "Tên thuốc, nồng độ, hàm lượng / Name of product" → tên, "Đơn vị tính / UOM" → ĐVT,
     "Giá ngoại trú (gồm VAT)" → giá bán. Tỉ lệ VAT, giá chưa VAT, giá nội trú, Ghi chú, cột "UOM" tiếng Anh: bỏ qua, không lưu ở đâu. */
  function headKey(h) {
    const n = VM.normalize(h);
    if (!n) return null;
    if (MAP[n]) return MAP[n];
    if (/chuavat|chuathue|withoutvat|truocthue|noitru|inpatient|tilevat|tylevat|thuesuat|vatrate|ghichu|^note/.test(n)) return null;
    if (/^(materialnumberinsap|masap)/.test(n)) return 'sap';   // file hợp nhất: cột Mã SAP (từ file mã SAP ↔ OH)
    if (/^(maoh|ohcode|mathuoc|mahang|oldmaterialnumberoh)/.test(n)) return 'code';
    if (/^(tenthuoc|tenhang|nameofproduct|productname)/.test(n)) return 'name';
    if (/^(donvitinh|dvt)/.test(n)) return 'u1';
    if (/^(gia|price)/.test(n) && /gomvat|cavat|cothue|sauthue|withvat|inclvat|ngoaitru|outpatient|giaban/.test(n)) return 'p1';
    return null;
  }
  const headLabel = h => String(h ?? '').split(/\r?\n/)[0].replace(/\s+/g, ' ').trim();
  // Giá: số trong ô Excel, hoặc chữ "12.500" / "12,500" / "12 500 đ" / "96377.125" – tới 3 chữ số thập phân (VM.parsePrice)
  const priceNum = v => VM.parsePrice(v);
  function catFrom(v) {
    const n = VM.normalize(v).replace(/\s+/g, '');
    if (!n) return '';
    if (/tpcn|thucpham|chucnang|supp/.test(n)) return 'supp';
    if (/vattu|vtyt|device|thietbi/.test(n)) return 'device';
    if (/thuoc|otc/.test(n)) return 'otc';
    return 'other';
  }
  // Nhóm theo tiền tố mã OH của khoa (VD AA.02.01.01.0032): AA thuốc, AC TPCN, AE vật tư, AD dược mỹ phẩm + AG hàng khác → Khác.
  // Tiền tố lạ / mã không theo dạng này → '' (dùng nhóm chọn trong hộp nhập).
  const catFromCode = code => VM.store.catFromCode(code);
  const storeLabel = code => code === 'Y001' ? 'Kho Nhà thuốc' : code === 'Y003' ? 'Kho nội trú' : VM.store.storeName(code);
  function storeFrom(v) {
    const raw = String(v || '').trim(), n = VM.normalize(raw).replace(/\s+/g, '');
    if (!n) return '';
    const st = S().settings.stores;
    const hit = st.find(x => VM.normalize(x.code) === n) || (/nhathuoc|ngoaitru/.test(n) && st.find(x => x.code === 'Y001')) || (/noitru/.test(n) && st.find(x => x.code === 'Y003'))
      || st.find(x => { const m = VM.normalize(x.name).replace(/\s+/g, ''); return m && (n.includes(m) || m.includes(n.replace(/^kho/, ''))); });
    return hit ? hit.code : raw;
  }
  const sortUnits = us => us.slice().sort((a, b) => a.factor - b.factor);
  const defUnit = p => p.units.find(u => u.name === p.defaultUnit) || p.units[0];
  // Tồn quy theo 1 ĐVT: "120" hoặc "120 +5 viên"
  function stockIn(p, u) {
    const base = VM.store.baseUnit(p), w = Math.floor(p.stock / u.factor), r = p.stock % u.factor;
    if (!w && r) return `${num(r)} ${esc(base.name.toLowerCase())}`;
    return num(w) + (r ? ` <small>+${num(r)} ${esc(base.name.toLowerCase())}</small>` : '');
  }

  function base() { return S().products.filter(p => f.state === 'all' || (f.state === 'active' ? p.active : f.state === 'inactive' ? !p.active : VM.store.productIssue(p))); }
  function list() {
    const l = base().filter(p => !f.cat || p.category === f.cat);
    return f.q.trim() ? VM.search(l, f.q, ['name', 'code', 'sap', 'ingredient', 'gtin', 'strength']) : l.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }

  function render(view, top, arg) {
    // #/catalog/alert (từ cảnh báo tồn thấp ở màn Bán hàng) → mở sẵn bộ lọc "Cần chú ý", mọi nhóm
    if (arg === 'alert') { f.state = 'alert'; f.cat = ''; f.q = ''; }
    if (!T() && f.state === 'alert') f.state = 'active';
    // Ẩn nút File mẫu + Xuất Excel (30/11/2026, yêu cầu của khoa: định dạng file danh mục sẽ khác). Hàm exportXls / HEAD / SAMPLE vẫn giữ để bật lại.
    // 08/12/2026: nút Nhập Excel chuyển sang Khác → Danh mục chung (1 file hợp nhất cho Bán lẻ + Sổ vay)
    top.innerHTML = `<button class="btn ghost hide-m" id="impBtn" title="Nhập / tải danh mục: Khác → Danh mục chung">${icon('layers')}<span class="label">Danh mục chung</span></button>
      <button class="btn primary" id="addBtn" ${head() ? '' : `disabled title="${esc(ONLY_HEAD)}"`}>${icon('plus')}<span class="label">Thêm mặt hàng</span></button>`;
    view.innerHTML = `<div class="card ct-card">
        <div class="toolbar">
          <div class="input-icon grow">${icon('search')}<input class="input" id="cQ" type="search" placeholder="Tên, hàm lượng, mã hàng, mã SAP, mã vạch…" value="${esc(f.q)}"></div>
          <div class="seg" id="cState"><button data-s="active">Đang bán</button>${T() ? `<button data-s="alert">${icon('alert', 's')}Cần chú ý</button>` : ''}<button data-s="inactive">Ngừng bán</button><button data-s="all">Tất cả</button></div>
        </div>
        <div class="ct-bar" id="cBar"></div>
        <div class="ct-bulk" id="cBulk"></div>
        <div class="table-wrap" id="cTable"></div></div>`;
    $('#cQ').oninput = VM.debounce(() => { f.q = $('#cQ').value; draw(); }, 150);
    $$('#cState [data-s]').forEach(b => b.onclick = () => { f.state = b.dataset.s; draw(); });
    bar = VM.ui.catBar($('#cBar'), {
      cat: f.cat,
      counts: () => { const c = { '': 0 }; base().forEach(p => { c[''] += 1; c[p.category] = (c[p.category] || 0) + 1; }); return c; },
      onCat: k => { f.cat = k; draw(); },
    });
    $('#addBtn').onclick = () => openEditor();
    $('#impBtn').onclick = () => VM.ui.go('master');
    draw();
  }

  // Thanh "Đã chọn N" (chỉ Trưởng khoa): xóa mặt hàng, đưa mặt hàng chỉ có trên máy này lên danh mục hệ thống
  function drawBulk() {
    const box = $('#cBulk');
    if (!box) return;
    const picked = S().products.filter(p => sel.has(p.id));
    if (!head() || !picked.length) { box.innerHTML = ''; return; }
    const local = picked.filter(p => !p.drugId).length;
    box.innerHTML = `<span class="muted small">Đã chọn <b>${num(picked.length)}</b> mặt hàng</span>
      ${local ? `<button class="btn sm" id="cPush" title="Mặt hàng chỉ có trên máy này, chưa có trong danh mục thuốc chung">${icon('upload', 's')} Đưa ${num(local)} lên hệ thống</button>` : ''}
      <button class="btn danger sm" id="cDel">${icon('trash', 's')} Xóa ${num(picked.length)} mặt hàng</button>
      <button class="btn ghost sm" id="cUnsel">Bỏ chọn</button>`;
    $('#cDel').onclick = () => removeProducts(picked);
    $('#cUnsel').onclick = () => { sel.clear(); draw(); };
    const pb = $('#cPush');
    if (pb) pb.onclick = () => pushLocal(picked.filter(p => !p.drugId));
  }
  async function pushLocal(picked) {
    const b = $('#cPush');
    if (b) b.disabled = true;
    await VM.drugs.sync(); // khớp trước theo mã với danh mục đã có trên máy chủ, tránh ghi đè bản mới hơn bằng dữ liệu cũ trên máy
    const list = picked.filter(p => !p.drugId && S().products.includes(p));
    if (!list.length) { draw(); return; }
    const ok = await VM.ui.confirm({ title: 'Đưa lên danh mục hệ thống', message: `Thêm ${list.length} mặt hàng trên máy này vào danh mục thuốc chung. Mọi cơ sở, mọi dược sĩ sẽ thấy các thuốc này.`, ok: 'Đưa lên' });
    if (!ok) { if (b) b.disabled = false; return; }
    const r = await VM.drugs.bulk(list);
    if (r.created || r.updated) { VM.store.log('Đưa danh mục lên hệ thống', 'Danh mục', `${r.created} thuốc mới, ${r.updated} cập nhật`); VM.store.save('drugs'); }
    if (!r.ok) { VM.ui.toast(r.error + (r.errors ? ' ' + r.errors.slice(0, 3).map(x => x.error).join(' · ') : ''), 'bad', 8000); }
    else VM.ui.done('Đã đưa lên danh mục hệ thống', `${r.created} thuốc mới, ${r.updated} cập nhật`);
    draw();
  }

  // Xóa hẳn mặt hàng (chỉ Trưởng khoa). Thao tác nguy hiểm: gõ XOA + tạo bản sao lưu trước.
  // Đơn bán / sổ vay / hóa đơn đã ghi vẫn giữ tên, mã, ĐVT của thuốc (chép sẵn trong từng bản ghi).
  async function removeProducts(list) {
    if (!head()) { VM.ui.toast('Chỉ Trưởng khoa được xóa mặt hàng khỏi danh mục', 'warn'); return; }
    list = list.filter(p => S().products.includes(p));
    if (!list.length) return;
    const onSys = list.filter(p => p.drugId).length, stock = T() ? list.filter(p => p.stock > 0).length : 0;
    const names = list.slice(0, 5).map(p => '<li>' + esc(p.name) + '</li>').join('') + (list.length > 5 ? `<li>… và ${num(list.length - 5)} mặt hàng khác</li>` : '');
    const v = await VM.ui.confirm({
      title: `Xóa ${num(list.length)} mặt hàng?`, danger: true, ok: 'Xóa mặt hàng', ic: 'trash',
      message: `<ul style="margin:0 0 10px;padding-left:20px">${names}</ul>
        ${onSys ? `<b>${num(onSys)}</b> thuốc thuộc <b>danh mục hệ thống</b>: xóa là mọi cơ sở, mọi máy đều mất thuốc này (kể cả giá, ĐVT, mã SAP).<br>` : ''}
        ${stock ? `<b>${num(stock)}</b> mặt hàng <b>đang còn tồn</b> ở nhà thuốc này.<br>` : ''}
        Đơn bán, sổ vay, hóa đơn đã ghi vẫn giữ nguyên tên thuốc. Muốn dùng lại thì thêm / nhập Excel lại.`,
    });
    if (!v) return;
    await VM.backup.snapshot('Trước khi xóa mặt hàng');
    const r = await VM.drugs.remove(list);
    list.forEach(p => sel.delete(p.id));
    if (r.removed) {
      VM.store.log('Xóa mặt hàng', 'Danh mục', `${r.removed} mặt hàng: ` + list.slice(0, 20).map(p => p.code).join(', ') + (list.length > 20 ? '…' : ''));
      VM.store.save('product');
    }
    draw();
    if (!r.ok) VM.ui.toast(r.error + (r.removed ? ` Đã xóa trước đó ${r.removed} mặt hàng.` : ''), 'bad', 8000);
    else VM.ui.done('Đã xóa khỏi danh mục', `${num(r.removed)} mặt hàng`);
  }

  function draw() {
    $$('#cState [data-s]').forEach(b => b.classList.toggle('active', b.dataset.s === f.state));
    if (bar) bar.refresh();
    [...sel].forEach(id => { if (!VM.store.product(id)) sel.delete(id); });
    drawBulk();
    const l = list(), canSel = head();
    if (!l.length) { $('#cTable').innerHTML = VM.ui.empty('package', 'Không có mặt hàng', f.cat ? `Nhóm “${esc(CAT[f.cat].label)}” chưa có mặt hàng phù hợp.` : head() ? 'Thêm mặt hàng mới hoặc nhập từ file Excel.' : 'Danh mục thuốc do Trưởng khoa thêm.', head() ? `<button class="btn primary" id="cEmptyAdd">${icon('plus', 's')} Thêm mặt hàng</button>` : ''); if ($('#cEmptyAdd')) $('#cEmptyAdd').onclick = () => openEditor(); return; }
    const warnDays = S().settings.expiryWarnDays;
    $('#cTable').innerHTML = `<table class="t ct${canSel ? ' sel' : ''}"><thead><tr>
        ${canSel ? '<th class="ct-sel"><input type="checkbox" id="cAll" aria-label="Chọn tất cả"></th>' : ''}<th class="ct-code">Mã hàng</th><th class="ct-name">Tên hàng</th><th class="ct-cat">Nhóm</th><th class="ct-str xd">Hàm lượng</th><th class="ct-kho xd">Kho</th>
        <th class="ct-unit">ĐVT</th><th class="ct-price num">Giá bán</th>${T() ? '<th class="ct-stock num">Tồn</th><th class="ct-exp">Hạn dùng</th><th class="ct-lot xd">Số lô</th>' : ''}<th class="ct-act"><span class="sr-only">Thao tác</span></th></tr></thead><tbody>
      ${l.map(p => {
        const iss = VM.store.productIssue(p), u = defUnit(p), d = VM.daysUntil(p.expiry), base = VM.store.baseUnit(p);
        const out = p.stock <= 0, low = !out && p.stock <= (p.minStock || 0);
        const expBad = d < 0, expWarn = !expBad && d <= warnDays;
        const conv = sortUnits(p.units).map(x => `${x.name}${x.factor > 1 ? ' = ' + num(x.factor) + ' ' + base.name.toLowerCase() : ''}: ${VM.priceText(x.price)}`).join(' · ');
        const tip = [p.name, p.strength, p.ingredient && 'Hoạt chất: ' + p.ingredient, p.sap && 'SAP ' + p.sap, p.gtin && 'Mã vạch ' + p.gtin, iss && iss.text].filter(Boolean).join(' · ');
        const stockHtml = out ? `<span class="qchip bad">${icon('x', 's')}Hết hàng</span>` : low ? `<span class="qchip warn">${icon('alert', 's')}${stockIn(p, u)}</span>` : `<b>${stockIn(p, u)}</b>`;
        const expHtml = expBad ? `<span class="qchip bad">${icon('x', 's')}${VM.fmtDate(p.expiry)}</span>` : expWarn ? `<span class="qchip warn">${icon('clock', 's')}${VM.fmtDate(p.expiry)}</span>` : VM.fmtDate(p.expiry);
        return `<tr class="${!p.active ? 'off' : iss ? 'iss-' + iss.level : ''}${sel.has(p.id) ? ' ct-on' : ''}" data-id="${p.id}">
          ${canSel ? `<td class="ct-sel"><input type="checkbox" data-sel="${p.id}" ${sel.has(p.id) ? 'checked' : ''} aria-label="Chọn ${esc(p.name)}"></td>` : ''}
          <td class="ct-code mono" title="${esc(p.sap ? 'Mã SAP ' + p.sap : '')}">${esc(p.code)}</td>
          <td class="ct-name" title="${esc(tip)}">${p.active ? '' : '<span class="tag mute">Ngừng bán</span>'}<b>${esc(p.name)}</b></td>
          <td class="ct-cat"><span class="tag ${p.category}" title="${esc(VM.store.catOf(p).label)}">${esc(VM.store.catOf(p).short)}</span></td>
          <td class="ct-str xd" title="${esc(p.strength || '')}">${esc(p.strength || '—')}</td>
          <td class="ct-kho xd" title="${esc(storeLabel(p.store) + ' (' + p.store + ')')}">${esc(storeLabel(p.store).replace(/^Kho /, ''))}</td>
          <td class="ct-unit" title="${esc(conv)}">${esc(u.name)}${p.units.length > 1 ? `<sup>+${p.units.length - 1}</sup>` : ''}</td>
          <td class="ct-price num" title="${esc(conv)}"><b>${VM.priceText(u.price)}</b></td>
          ${T() ? `<td class="ct-stock num" title="${esc(`${VM.store.stockText(p)} · ${num(p.stock)} ${base.name.toLowerCase()}${low ? ' · dưới mức tối thiểu ' + num(p.minStock) : ''}`)}">${stockHtml}</td>
          <td class="ct-exp" title="${esc(isFinite(d) ? (d < 0 ? 'Đã hết hạn ' + -d + ' ngày' : 'Còn ' + d + ' ngày') : '')}">${expHtml}</td>
          <td class="ct-lot mono xd" title="${esc(p.lot || '')}">${esc(p.lot || '—')}</td>` : ''}
          <td class="ct-act"><div class="actions">${T() ? `<button class="btn sm icon" data-adj="${p.id}" title="Điều chỉnh tồn" aria-label="Điều chỉnh tồn ${esc(p.name)}">${icon('refresh', 's')}</button>` : ''}<button class="btn sm icon" data-edit="${p.id}" title="Sửa" aria-label="Sửa ${esc(p.name)}">${icon('edit', 's')}</button></div></td></tr>`;
      }).join('')}
      </tbody></table>`;
    $$('#cTable [data-edit]').forEach(b => b.onclick = e => { e.stopPropagation(); openEditor(b.dataset.edit); });
    $$('#cTable [data-adj]').forEach(b => b.onclick = e => { e.stopPropagation(); adjustStock(b.dataset.adj); });
    $$('#cTable tr[data-id]').forEach(tr => tr.ondblclick = () => openEditor(tr.dataset.id));
    $$('#cTable [data-sel]').forEach(c => { c.ondblclick = e => e.stopPropagation(); c.onchange = () => { c.checked ? sel.add(c.dataset.sel) : sel.delete(c.dataset.sel); draw(); }; });
    // Ô "chọn tất cả": chọn mọi mặt hàng đang hiện (theo bộ lọc / nhóm / ô tìm); bấm lại thì bỏ chọn hết
    const all = $('#cAll'), on = l.filter(p => sel.has(p.id)).length;
    if (all) {
      all.checked = on === l.length;
      all.indeterminate = on > 0 && on < l.length;
      all.title = all.checked ? 'Bỏ chọn tất cả' : `Chọn ${l.length} mặt hàng đang hiện (chọn “Tất cả” ở trên để gồm cả hàng ngừng bán)`;
      all.onchange = () => { const pick = on < l.length; l.forEach(p => pick ? sel.add(p.id) : sel.delete(p.id)); draw(); };
    }
  }

  function unitRow(u = { name: '', factor: '', price: '' }) {
    return `<tr><td>${VM.ui.unitPick(u.name, 'data-un', { label: 'Đơn vị lớn hơn' })}</td><td><input class="input num" data-uf inputmode="numeric" value="${esc(u.factor)}" placeholder="10"></td><td><input class="input num" data-up data-price inputmode="decimal" value="${u.price === '' ? '' : num(u.price)}" placeholder="0"></td><td><button class="btn ghost icon sm" data-urm aria-label="Xóa đơn vị">${icon('trash', 's')}</button></td></tr>`;
  }

  // Form thêm / sửa: 10 trường như file mẫu; mã SAP, mã vạch, quy đổi ĐVT… gom trong "Thông tin thêm"
  // pre (08/12/2026, Khác → Danh mục chung → Thêm 1 thuốc): điền sẵn { code, sap, name, unit, price, category } cho thuốc mới
  function preset(pre) {
    if (!pre) return null;
    return { code: pre.code || '', sap: pre.sap || '', gtin: '', name: pre.name || '', strength: '', ingredient: '', category: pre.category || catFromCode(pre.code) || 'otc', group: '', store: 'Y001',
      units: [{ name: pre.unit || 'Viên', factor: 1, price: pre.price || '' }], defaultUnit: '', stock: '', minStock: 10, lot: '', expiry: '', active: true, image: '' };
  }
  function openEditor(id, pre) {
    const p = id ? VM.store.product(id) : null, lock = !head();
    if (!p && lock) { VM.ui.toast(ONLY_HEAD, 'warn'); return; }
    const d = p || preset(pre) || { code: '', sap: '', gtin: '', name: '', strength: '', ingredient: '', category: f.cat || 'otc', group: '', store: 'Y001', units: [{ name: 'Viên', factor: 1, price: '' }], defaultUnit: '', stock: '', minStock: 10, lot: '', expiry: '', active: true, image: '' };
    const us = sortUnits(d.units), main = us[0], extra = us.slice(1);
    VM.ui.modal({
      title: p ? 'Sửa mặt hàng' : 'Thêm mặt hàng', sub: p ? `<span class="mono">${esc(p.code)}</span> · cập nhật lần cuối ${VM.fmtDT(p.updatedAt)}` : 'Điền 10 thông tin giống file Excel mẫu. Dấu <span class="req">*</span> là bắt buộc.', ic: 'package', size: 'lg',
      body: `${lock ? `<div class="alert info" style="margin-bottom:12px">${icon('shield', 's')}<span>Tên, mã, nhóm, ĐVT, giá… thuộc <b>danh mục hệ thống</b>, chỉ Trưởng khoa sửa được. ${T() ? 'Bạn cập nhật được <b>hạn sử dụng, số lô, tồn tối thiểu</b> và điều chỉnh tồn của nhà thuốc này.' : ''}</span></div>` : ''}<div class="form-grid pe-grid">
        <div class="field c8"><label>Tên hàng <span class="req">*</span></label><input class="input" name="name" value="${esc(d.name)}" placeholder="VD: Paracetamol 500mg viên nén"></div>
        <div class="field c4"><label>Mã hàng <span class="req">*</span></label><input class="input mono" name="code" value="${esc(d.code)}" placeholder="VD: SAP011"></div>
        <div class="field c4 half"><label>Nhóm hàng <span class="req">*</span></label><select class="select" name="category">${Object.entries(CAT).map(([k, v]) => `<option value="${k}" ${d.category === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></div>
        <div class="field c4 half"><label>Kho</label><select class="select" name="store">${S().settings.stores.map(x => `<option value="${esc(x.code)}" ${x.code === d.store ? 'selected' : ''}>${esc(storeLabel(x.code))}</option>`).join('')}${S().settings.stores.some(x => x.code === d.store) ? '' : `<option value="${esc(d.store)}" selected>${esc(d.store)}</option>`}</select></div>
        <div class="field c4"><label>Hàm lượng</label><input class="input" name="strength" value="${esc(d.strength || '')}" placeholder="500mg · Hộp 60 viên"></div>
        <div class="field c4"><label>Đơn vị tính <span class="req">*</span></label>${VM.ui.unitPick(main.name, 'name="unit" id="pUnit"', { label: 'Đơn vị tính nhỏ nhất' })}</div>
        <div class="field c4 half"><label>Giá bán (đ) <span class="req">*</span></label><input class="input num" name="price" data-price inputmode="decimal" value="${main.price === '' ? '' : num(main.price)}" placeholder="0"></div>
        ${T() ? `        <div class="field c4 half"><label>Số lượng tồn</label><input class="input num" name="stock" inputmode="numeric" value="${d.stock === '' ? '' : d.stock}" placeholder="0" ${p ? 'readonly title="Dùng nút Điều chỉnh tồn để thay đổi"' : ''}>${p ? '<button type="button" class="linkbtn hint" id="pAdj">' + icon('refresh', 's') + ' Điều chỉnh tồn (có lý do)</button>' : '<span class="hint">Tính theo đơn vị tính đã chọn</span>'}</div>
        <div class="field c6 half"><label>Hạn sử dụng <span class="req">*</span></label><input class="input" type="date" name="expiry" value="${esc(d.expiry)}"></div>
        <div class="field c6 half"><label>Số lô</label><input class="input mono" name="lot" value="${esc(d.lot)}"></div>` : ''}
        <details class="c12 pe-more"><summary>${icon('chevr', 's')}<b>Thông tin thêm</b><span class="muted">không bắt buộc · mã SAP, mã vạch, quy đổi Vỉ/Hộp${T() ? ', tồn tối thiểu' : ''}${p ? ', ngừng bán' : ''}</span></summary>
          <div class="form-grid" style="margin-top:12px">
            <div class="field c4"><label>Mã SAP</label><input class="input mono" name="sap" value="${esc(d.sap || '')}"><span class="hint">Cần cho file điều chuyển SAP</span></div>
            <div class="field c4"><label>Mã vạch (GTIN)</label><input class="input mono" name="gtin" value="${esc(d.gtin || '')}" placeholder="Quét mã trên hộp" inputmode="numeric"><span class="hint">Quét được mã 2D (DataMatrix)</span></div>
            <div class="field c4"><label>Hoạt chất</label><input class="input" name="ingredient" value="${esc(d.ingredient || '')}"></div>
            <div class="c12"><div class="label-t" style="margin-bottom:6px">Đơn vị lớn hơn <span class="muted small">— hệ số = số <b id="pBaseN">${esc(main.name || 'ĐVT')}</b> trong 1 đơn vị (VD: 1 hộp = 10 vỉ)</span></div>
              <table class="t lines-tbl"><thead><tr><th>Đơn vị</th><th style="width:120px">Hệ số</th><th style="width:160px">Giá bán (đ)</th><th style="width:44px"></th></tr></thead><tbody id="uRows">${extra.map(unitRow).join('')}</tbody></table>
              <button class="btn ghost sm" id="uAdd" style="margin-top:6px">${icon('plus', 's')} Thêm đơn vị</button></div>
            <div class="field c4"><label>ĐVT bán mặc định</label><select class="select" name="defaultUnit" id="defUnit"></select></div>
            ${T() ? `<div class="field c4"><label>Tồn tối thiểu (cảnh báo)</label><input class="input num" name="minStock" inputmode="numeric" value="${d.minStock}"></div>` : ''}
            <label class="check c4"><input type="checkbox" name="active" ${d.active ? 'checked' : ''}> Đang bán (hiện ở màn Bán hàng)</label>
          </div></details>
      </div><div class="alert bad hidden" id="pErr" style="margin-top:12px"></div>`,
      foot: `${p && !lock ? `<button class="btn danger" data-del style="margin-right:auto">${icon('trash', 's')} Xóa mặt hàng</button>` : ''}${lock && !T() ? '<button class="btn" data-x>Đóng</button>' : `<button class="btn" data-x>Hủy</button><button class="btn primary" data-ok>${icon('check', 's')} Lưu mặt hàng</button>`}`,
      onMount(el, close) {
        const delB = el.querySelector('[data-del]');
        if (delB) delB.onclick = () => { close(); setTimeout(() => removeProducts([p]), 0); };
        const adjB = el.querySelector('#pAdj');
        if (adjB) adjB.onclick = () => { close(); setTimeout(() => adjustStock(p.id), 0); };
        // Thêm mới: gõ mã OH (AA. / AC. / AE. / AD. / AG.) → tự chọn nhóm, trừ khi người nhập đã tự chọn nhóm
        const codeIn = el.querySelector('[name="code"]'), catIn = el.querySelector('[name="category"]');
        if (!p && codeIn && catIn) {
          let picked = false;
          catIn.addEventListener('change', () => { picked = true; });
          codeIn.addEventListener('input', () => { const c = catFromCode(codeIn.value); if (c && !picked) catIn.value = c; });
        }
        const rows = el.querySelector('#uRows'), defSel = el.querySelector('#defUnit'), unitIn = el.querySelector('#pUnit');
        const extras = () => $$('tr', rows).map(tr => ({ name: tr.querySelector('[data-un]').value.trim(), factor: Math.floor(VM.parseNum(tr.querySelector('[data-uf]').value)) || 0, price: VM.priceIn(tr.querySelector('[data-up]').value), raw: tr.querySelector('[data-up]').value.trim() })).filter(u => u.name || u.raw);
        const syncDef = () => {
          const cur = defSel.value || d.defaultUnit, names = [unitIn.value.trim(), ...extras().map(u => u.name)].filter(Boolean);
          defSel.innerHTML = names.map(n => `<option ${n === cur ? 'selected' : ''}>${esc(n)}</option>`).join('');
          el.querySelector('#pBaseN').textContent = unitIn.value.trim() || 'ĐVT';
        };
        const bindRows = () => { $$('[data-urm]', rows).forEach(b => b.onclick = e => { e.preventDefault(); b.closest('tr').remove(); syncDef(); }); $$('[data-un]', rows).forEach(i => i.onchange = syncDef); };
        el.querySelector('#uAdd').onclick = e => { e.preventDefault(); rows.insertAdjacentHTML('beforeend', unitRow()); VM.ui.bindUnitPick(rows); VM.ui.bindPrice(rows); bindRows(); rows.lastElementChild.querySelector('select').focus(); };
        unitIn.oninput = syncDef;
        bindRows(); syncDef();
        if (!p) setTimeout(() => el.querySelector('[name=name]').focus(), 30);
        const errBox = el.querySelector('#pErr');
        const showErr = list => { errBox.innerHTML = icon('alert', 's') + '<span>' + list.map(esc).join(' · ') + '</span>'; errBox.classList.remove('hidden'); };
        if (lock) {
          // Khóa thông tin gốc: chỉ để lại HSD, số lô, tồn tối thiểu (+ nút Điều chỉnh tồn)
          $$('.pe-grid input, .pe-grid select, .pe-grid button', el).forEach(x => { if (!LOCAL_NAMES.includes(x.name) && x.id !== 'pAdj') { x.disabled = true; x.title = 'Chỉ Trưởng khoa sửa được'; } });
          setTimeout(() => { const x = el.querySelector('[name=expiry]'); if (x) x.focus(); }, 30);
        }
        el.querySelector('[data-x]').onclick = () => close();
        if (lock && !T()) return; // tạm bỏ tồn / lô / HSD → dược sĩ không còn trường nào để sửa
        const okBtn = el.querySelector('[data-ok]');
        // Lưu phần riêng của nhà thuốc này (không qua máy chủ)
        const saveLocal = (obj, v, isNew) => {
          if (!T()) { obj.updatedAt = VM.iso(); return; } // tạm bỏ tồn / lô / HSD: giữ nguyên giá trị cũ
          Object.assign(obj, { minStock: Math.max(0, Math.floor(VM.parseNum(v.minStock))), lot: v.lot, expiry: v.expiry, updatedAt: VM.iso() });
          if (isNew) obj.stock = Math.max(0, Math.floor(VM.parseNum(v.stock)));
        };
        if (lock) {
          okBtn.onclick = () => {
            const v = VM.ui.formData(el);
            if (!v.expiry) return showErr(['Nhập hạn sử dụng']);
            const before = `HSD ${VM.fmtDate(p.expiry)} · lô ${p.lot || '—'} · tối thiểu ${p.minStock}`;
            saveLocal(p, v, false);
            VM.store.log('Sửa HSD / lô / tồn tối thiểu', 'Danh mục', `${p.name}: ${before} → HSD ${VM.fmtDate(p.expiry)} · lô ${p.lot || '—'} · tối thiểu ${p.minStock}`, p.code);
            VM.store.save('product'); close(); draw(); VM.ui.done('Đã lưu mặt hàng', p.name);
          };
          return;
        }
        okBtn.onclick = async () => {
          const v = VM.ui.formData(el), errs = [];
          const mainU = { name: String(v.unit || '').trim(), factor: 1, price: VM.priceIn(v.price) };
          const ex = extras().map(({ raw, ...u }) => u), units = [mainU, ...ex];
          if (!v.code) errs.push('Nhập mã hàng');
          else if (S().products.some(x => x.code.toLowerCase() === v.code.toLowerCase() && x !== p)) errs.push('Mã hàng đã tồn tại');
          if (!v.name) errs.push('Nhập tên hàng');
          if (!mainU.name) errs.push('Nhập đơn vị tính');
          if (isNaN(mainU.price)) errs.push('Giá bán – ' + VM.ui.PRICE_BAD.charAt(0).toLowerCase() + VM.ui.PRICE_BAD.slice(1));
          else if (!(mainU.price > 0)) errs.push('Nhập giá bán');
          if (ex.some(u => !u.name)) errs.push('Đơn vị lớn hơn: thiếu tên');
          if (ex.some(u => u.factor < 2)) errs.push('Hệ số quy đổi của đơn vị lớn hơn phải ≥ 2');
          if (ex.some(u => isNaN(u.price))) errs.push('Giá đơn vị lớn hơn – ' + VM.ui.PRICE_BAD.charAt(0).toLowerCase() + VM.ui.PRICE_BAD.slice(1));
          else if (ex.some(u => !(u.price > 0))) errs.push('Nhập giá cho mọi đơn vị');
          if (new Set(units.map(u => u.name.toLowerCase())).size !== units.length) errs.push('Tên đơn vị bị trùng');
          if (T() && !v.expiry) errs.push('Nhập hạn sử dụng');
          v.gtin = String(v.gtin || '').trim();
          if (v.gtin) {
            const g = VM.gs1(v.gtin);
            v.gtin = (g && g.gtin) || v.gtin.replace(/\D/g, '');
            if (!/^\d{8,14}$/.test(v.gtin) || VM.gtinCheck(v.gtin.slice(0, -1)) !== v.gtin.slice(-1)) errs.push('Mã vạch (GTIN) không hợp lệ – kiểm tra lại số cuối');
            else if (S().products.some(x => x !== p && x.gtin && VM.gtinKey(x.gtin) === VM.gtinKey(v.gtin))) errs.push('Mã vạch đã gắn cho mặt hàng khác');
          }
          if (errs.length) {
            showErr(errs);
            if (errs.some(x => /SAP|vạch|đơn vị lớn|Hệ số|mọi đơn vị|trùng/.test(x))) el.querySelector('.pe-more').open = true;
            return;
          }
          const sorted = sortUnits(units);
          const priceChanged = p && JSON.stringify(sortUnits(p.units).map(u => [u.name, u.price])) !== JSON.stringify(sorted.map(u => [u.name, u.price]));
          const draft = { code: v.code, sap: v.sap || '', gtin: v.gtin, name: v.name, strength: v.strength || '', ingredient: v.ingredient || '', category: v.category, group: p ? p.group || '' : '', store: v.store, units: sorted, defaultUnit: sorted.some(u => u.name === v.defaultUnit) ? v.defaultUnit : mainU.name, active: p ? v.active : true };
          // Thông tin gốc đổi (hoặc thuốc mới / chưa có trên hệ thống) → ghi lên danh mục hệ thống trước; mọi máy sẽ nhận bản mới
          let obj = p;
          if (!p || !p.drugId || JSON.stringify(VM.drugs.payload(p)) !== JSON.stringify(VM.drugs.payload(draft))) {
            okBtn.disabled = true;
            const r = await VM.drugs.save(p, draft);
            okBtn.disabled = false;
            if (!r.ok) {
              showErr([r.status === 409 && p ? r.error + ' Đóng hộp này và mở lại để sửa trên bản mới nhất.' : r.error]);
              return;
            }
            obj = r.product;
          }
          saveLocal(obj, v, !p);
          if (!p) VM.store.log('Thêm mặt hàng', 'Danh mục', obj.name + ' (danh mục hệ thống)', obj.code);
          else VM.store.log(priceChanged ? 'Sửa mặt hàng (đổi giá)' : 'Sửa mặt hàng', 'Danh mục', priceChanged ? sorted.map(u => `${u.name}: ${VM.priceText(u.price)}`).join(', ') : obj.name, obj.code);
          VM.store.save('product'); close(); draw(); VM.ui.done(p ? 'Đã lưu mặt hàng' : 'Đã thêm vào danh mục hệ thống', obj.name);
        };
      },
    });
  }

  function adjustStock(id) {
    const p = VM.store.product(id), base = VM.store.baseUnit(p);
    VM.ui.modal({
      title: 'Điều chỉnh tồn kho', sub: `${esc(p.name)} · hiện tại <b>${num(p.stock)} ${esc(base.name.toLowerCase())}</b> (${esc(VM.store.stockText(p))})`, ic: 'refresh',
      body: `<div class="seg" style="margin-bottom:14px"><button data-m="set" class="active">Đặt số tồn thực tế</button><button data-m="add">Nhập thêm</button><button data-m="sub">Giảm</button></div>
        <div class="form-grid"><div class="field c6 half"><label>Số lượng</label><input class="input num" id="aQty" inputmode="numeric" placeholder="0"></div>
        <div class="field c6 half"><label>Đơn vị</label><select class="select" id="aUnit">${p.units.map(u => `<option value="${u.factor}">${esc(u.name)}</option>`).join('')}</select></div>
        <div class="field c12"><label>Lý do <span class="req">*</span></label><input class="input" id="aWhy" list="whyList" placeholder="VD: Kiểm kê 17/11, hàng về theo HĐ 0001523…"><datalist id="whyList"><option>Kiểm kê thực tế</option><option>Nhập hàng theo hóa đơn</option><option>Nhận điều chuyển từ kho</option><option>Hàng hỏng / vỡ</option><option>Trả nhà cung cấp</option></datalist></div></div>
        <div class="alert info" style="margin-top:12px" id="aPrev">${icon('info', 's')}<span>Nhập số lượng để xem trước.</span></div>`,
      foot: `<button class="btn" data-x>Hủy</button><button class="btn primary" data-ok>${icon('check', 's')} Lưu điều chỉnh</button>`,
      onMount(el, close) {
        let mode = 'set';
        const calc = () => { const q = Math.floor(VM.parseNum(el.querySelector('#aQty').value)) * +el.querySelector('#aUnit').value; return mode === 'set' ? q : mode === 'add' ? p.stock + q : p.stock - q; };
        const prev = () => { const n = calc(); el.querySelector('#aPrev').innerHTML = `${icon('info', 's')}<span>Tồn mới: <b>${num(n)} ${esc(base.name.toLowerCase())}</b> (chênh lệch ${n - p.stock >= 0 ? '+' : ''}${num(n - p.stock)})</span>`; };
        el.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { mode = b.dataset.m; el.querySelectorAll('[data-m]').forEach(x => x.classList.toggle('active', x === b)); prev(); });
        el.querySelector('#aQty').oninput = prev; el.querySelector('#aUnit').onchange = prev;
        el.querySelector('[data-x]').onclick = () => close();
        el.querySelector('[data-ok]').onclick = () => {
          const why = el.querySelector('#aWhy').value.trim(), n = calc();
          if (!el.querySelector('#aQty').value.trim()) return VM.ui.toast('Nhập số lượng', 'warn');
          if (!why) return VM.ui.toast('Nhập lý do điều chỉnh', 'warn');
          if (n < 0) return VM.ui.toast('Tồn không thể âm', 'bad');
          VM.store.log('Điều chỉnh tồn', 'Danh mục', `${p.name}: ${p.stock} → ${n} ${base.name} · ${why}`, p.code);
          p.stock = n; p.updatedAt = VM.iso();
          VM.store.save('stock'); close(); draw(); VM.ui.done('Đã cập nhật tồn kho');
        };
      },
    });
  }

  function toRow(p) {
    const u = sortUnits(p.units);
    return [p.code, p.name, VM.store.catOf(p).label, p.strength || '', storeLabel(p.store), u[0]?.name, u[0]?.price, p.stock, VM.fmtDate(p.expiry), p.lot || '',
      p.sap || '', p.gtin || '', p.ingredient || '', p.minStock, u[1]?.name || '', u[1]?.factor || '', u[1]?.price || '', u[2]?.name || '', u[2]?.factor || '', u[2]?.price || '', p.defaultUnit, p.active ? 'Đang bán' : 'Ngừng bán'];
  }
  function exportXls() { VM.xlsx.exportXlsx({ 'Danh mục': [[...HEAD, ...EXTRA], ...S().products.map(toRow)] }, `vinmec_danh_muc_${VM.fileStamp()}.xlsx`); }

  // Đọc 1 dòng Excel → { o, units, stock, expiry, errs, exists }
  // opt.noExpiry: file không có cột HSD (VD danh mục + bảng giá của khoa) → thuốc mới để HSD trống, nhập sau
  function parseRow(o, line, opt = {}) {
    const errs = [], exists = S().products.find(p => p.code.toLowerCase() === String(o.code || '').trim().toLowerCase());
    const str = k => (o[k] === undefined || o[k] === null ? '' : String(o[k]).trim());
    if (!str('code')) errs.push('thiếu mã');
    if (!str('name')) errs.push('thiếu tên');
    const main = str('u1') ? { name: str('u1'), factor: 1, price: priceNum(o.p1) } : null;
    const extra = [[o.u2, o.f2, o.p2], [o.u3, o.f3, o.p3]].filter(([n]) => n && String(n).trim()).map(([name, factor, price]) => ({ name: String(name).trim(), factor: Math.floor(VM.parseNum(factor)) || 0, price: priceNum(price) }));
    let units = null, rowFactor = 1;
    if (!main) errs.push('thiếu ĐVT');
    else if (extra.length || !exists) {
      units = [main, ...extra];
      if (!(main.price > 0)) errs.push('thiếu giá');
      if (extra.some(u => u.factor < 2 || !(u.price > 0))) errs.push('ĐVT 2/3 thiếu hệ số hoặc giá');
    } else {
      // Mặt hàng đã có, file chỉ có 1 ĐVT: khớp với ĐVT sẵn có để cập nhật giá + quy đổi số tồn
      const hit = exists.units.find(x => VM.normalize(x.name) === VM.normalize(main.name));
      if (hit) { units = exists.units.map(x => Object.assign({}, x, x === hit && main.price > 0 ? { price: main.price } : {})); rowFactor = hit.factor; }
      else if (exists.units.length === 1) { units = [{ name: main.name, factor: 1, price: main.price > 0 ? main.price : exists.units[0].price }]; }
      else errs.push(`ĐVT “${main.name}” không có trong mặt hàng (${exists.units.map(x => x.name).join(' / ')})`);
    }
    if (units && new Set(units.map(u => u.name.toLowerCase())).size !== units.length) errs.push('ĐVT trùng');
    const expiry = VM.parseDate(o.expiry) || (exists && !str('expiry') ? exists.expiry : '');
    if (!expiry && (str('expiry') || !opt.noExpiry)) errs.push(str('expiry') ? 'HSD không hợp lệ' : 'thiếu HSD');
    let stock;
    if (str('stock') !== '') stock = Math.max(0, Math.floor(VM.parseNum(o.stock)));
    else if (str('qtyU') !== '') stock = Math.max(0, Math.round(VM.parseNum(o.qtyU) * rowFactor));
    return { line, o, units, stock, expiry, errs, exists, cat: catFrom(o.category), codeCat: catFromCode(o.code) };
  }

  async function importFile(file) {
    let rows;
    try { rows = await VM.xlsx.readTable(file); } catch (e) { VM.ui.toast(e.message, 'bad', 6000); return; }
    return importRows(rows, file, {});
  }
  /** Nhập bảng (đã đọc) vào Danh mục hàng – dùng chung cho Khác → Danh mục chung.
      opt.pricedOnly: thuốc MỚI không có giá thì bỏ qua (không báo lỗi) – file hợp nhất có cả thuốc chỉ dùng cho Sổ vay. opt.onDone(n) sau khi nhập xong. */
  async function importRows(rows, file, opt0 = {}) {
    if (rows.length < 2) { VM.ui.toast('File không có dữ liệu', 'warn'); return; }
    // Dòng tiêu đề: dòng đầu tiên (trong 15 dòng đầu) có cả cột mã và cột tên – file của khoa có thể có dòng tên bảng phía trên
    let hi = -1, keys = [];
    for (let i = 0; i < Math.min(rows.length, 15); i++) {
      const k = (rows[i] || []).map(headKey);
      if (k.includes('code') && k.includes('name')) { hi = i; keys = k; break; }
    }
    if (hi < 0) { VM.ui.toast('Không thấy dòng tiêu đề có cột “Mã hàng” (hoặc “Mã OH”) và “Tên hàng” (hoặc “Tên thuốc”) trong 15 dòng đầu. Kiểm tra lại file danh mục.', 'bad', 7000); return; }
    const opt = { noExpiry: !T() || !keys.includes('expiry') }, noCat = !keys.includes('category');
    // Cột có tiêu đề nhưng app không lấy (VD Tỉ lệ VAT, Giá chưa VAT, Ghi chú) – liệt kê cho người nhập biết là không lưu
    const skipped = [...new Set(rows[hi].map((h, j) => (keys[j] || !headLabel(h)) ? '' : headLabel(h)).filter(Boolean))];
    const dupCol = keys.map((k, j) => k && keys.indexOf(k) !== j ? headLabel(rows[hi][j]) : '').filter(Boolean);
    const parsed = rows.slice(hi + 1).map((r, i) => [r || [], (r && r.line) || hi + 2 + i]).filter(([r]) => r.some(c => String(c ?? '').trim())).map(([r, line]) => {
      const o = {}; keys.forEach((k, j) => { if (k && o[k] === undefined) o[k] = typeof r[j] === 'string' ? r[j].trim() : r[j]; });
      return parseRow(o, line, opt);
    });
    // Mã lặp lại trong file: máy chủ từ chối cả nhóm 500 dòng → chặn trước, chỉ giữ lần xuất hiện đầu
    const seenCode = new Map();
    parsed.forEach(x => {
      const k = String(x.o.code ?? '').trim().toLowerCase();
      if (!k) return;
      if (seenCode.has(k)) x.errs.push(`mã lặp lại (đã có ở dòng ${seenCode.get(k)})`); else seenCode.set(k, x.line);
    });
    // File hợp nhất: thuốc mới chưa có giá = thuốc chỉ dùng ở Sổ vay → không đưa vào Danh mục hàng bán lẻ, không coi là lỗi
    const noPrice = opt0.pricedOnly ? parsed.filter(x => !x.exists && x.errs.length && x.errs.every(e => e === 'thiếu giá' || e === 'thiếu ĐVT')) : [];
    if (noPrice.length) { const np = new Set(noPrice); for (let i = parsed.length - 1; i >= 0; i--) if (np.has(parsed[i])) parsed.splice(i, 1); }
    if (!head()) parsed.forEach(x => { if (!x.exists) x.errs.unshift('mã mới – chỉ Trưởng khoa được thêm thuốc mới'); });
    const ok = parsed.filter(x => !x.errs.length), bad = parsed.filter(x => x.errs.length);
    // Thuốc mới không có ô Nhóm: lấy nhóm theo mã OH; mã không theo dạng đó mới dùng ô chọn nhóm. Thuốc đã có giữ nhóm cũ.
    const fixedCat = x => x.cat || (x.exists && x.exists.category) || (!x.exists && x.codeCat) || '';
    const newNoCat = noCat && ok.some(x => !fixedCat(x)), byCode = ok.filter(x => !x.cat && !x.exists && x.codeCat);
    const catTag = (x, c) => fixedCat(x) ? `<span class="tag ${c}">${esc(CAT[c].short)}</span>` : `<span class="tag ${c}" data-defcat>${esc(CAT[c].short)}</span>`;
    VM.ui.modal({
      title: 'Xem trước dữ liệu nhập', sub: esc(file.name) + (opt0.pricedOnly ? ' · Danh mục hàng bán lẻ' : ''), ic: 'upload', size: 'xl',
      body: `${noPrice.length ? `<div class="alert info" style="margin-bottom:12px">${icon('info', 's')}<span><b>${VM.num(noPrice.length)}</b> thuốc mới chưa có giá bán – không đưa vào Danh mục hàng bán lẻ (vẫn có trong Danh mục thuốc vay).</span></div>` : ''}<div class="kpis" style="grid-template-columns:repeat(3,1fr)"><div class="card kpi"><div class="kpi-ic">${icon('plus')}</div><div><span>Thêm mới</span><strong>${ok.filter(x => !x.exists).length}</strong></div></div><div class="card kpi"><div class="kpi-ic info">${icon('refresh')}</div><div><span>Cập nhật theo mã</span><strong>${ok.filter(x => x.exists).length}</strong></div></div><div class="card kpi"><div class="kpi-ic ${bad.length ? 'danger' : ''}">${icon('alert')}</div><div><span>Lỗi – bỏ qua</span><strong style="color:${bad.length ? 'var(--danger)' : 'inherit'}">${bad.length}</strong></div></div></div>
        ${bad.length ? `<div class="alert bad" style="margin-bottom:12px">${icon('alert', 's')}<div>${bad.slice(0, 8).map(x => `Dòng ${x.line}: ${esc(x.errs.join(', '))}`).join('<br>')}${bad.length > 8 ? '<br>…' : ''}</div></div>` : ''}
        ${ok.length ? `<div class="table-wrap imp-prev"><table class="t"><thead><tr><th></th><th>Mã hàng</th><th>Tên hàng</th><th>Nhóm</th><th>Hàm lượng</th><th>Kho</th><th>ĐVT</th><th class="num">Giá bán</th><th class="num">Tồn</th><th>HSD</th><th>Số lô</th></tr></thead><tbody>
          ${ok.slice(0, 12).map(x => { const c = fixedCat(x) || (noCat ? 'otc' : 'other'), u = x.units[0]; return `<tr><td>${x.exists ? VM.ui.pill('info', 'Cập nhật', 'refresh') : VM.ui.pill('ok', 'Mới', 'plus')}</td><td class="mono">${esc(x.o.code)}</td><td><b>${esc(x.o.name)}</b></td><td>${catTag(x, c)}</td><td>${esc(x.o.strength ?? (x.exists && x.exists.strength) ?? '')}</td><td>${esc(storeLabel(storeFrom(x.o.store) || (x.exists && x.exists.store) || 'Y001'))}</td><td>${esc(u.name)}</td><td class="num">${VM.priceText(u.price)}</td><td class="num">${x.stock === undefined ? '<span class="muted">giữ nguyên</span>' : num(x.stock)}</td><td>${VM.fmtDate(x.expiry)}</td><td class="mono">${esc(x.o.lot ?? '')}</td></tr>`; }).join('')}
          ${ok.length > 12 ? `<tr><td colspan="11" class="muted small">… và ${ok.length - 12} dòng nữa</td></tr>` : ''}</tbody></table></div>` : ''}
        ${skipped.length || dupCol.length ? `<div class="alert info" id="impSkip" style="margin:12px 0">${icon('shield', 's')}<span>Bỏ qua, <b>không lưu</b> vào app: ${skipped.concat(dupCol.map(h => h + ' (cột thứ 2 cùng loại)')).map(h => '“' + esc(h) + '”').join(', ')}.</span></div>` : ''}
        ${byCode.length ? `<div class="alert info" id="impByCode" style="margin:12px 0">${icon('check', 's')}<span><b>${byCode.length}</b> thuốc mới tự xếp nhóm theo mã OH: ${Object.keys(CAT).map(k => [k, byCode.filter(x => x.codeCat === k).length]).filter(([, n]) => n).map(([k, n]) => `${esc(CAT[k].label)} ${n}`).join(' · ')} <span class="muted small">(AA Thuốc · AC TPCN · AE Vật tư · AD, AG Khác)</span></span></div>` : ''}
        ${newNoCat ? `<div class="field" style="max-width:360px;margin:12px 0"><label for="impCat">${byCode.length ? 'Thuốc mới có mã không theo dạng mã OH – xếp vào nhóm' : 'File không có cột “Nhóm hàng” – xếp thuốc <b>mới</b> vào nhóm'}</label>
          <select class="select" id="impCat">${Object.keys(CAT).map(k => `<option value="${k}" ${k === 'otc' ? 'selected' : ''}>${esc(CAT[k].label)}</option>`).join('')}</select>
          <span class="muted small">Thuốc đã có trong danh mục giữ nhóm cũ. Sửa từng thuốc sau ở Danh mục.</span></div>` : ''}
        ${T() && opt.noExpiry && ok.some(x => !x.exists) ? `<div class="alert warn" style="margin:12px 0">${icon('alert', 's')}<span>File không có cột “Hạn sử dụng”: thuốc mới được thêm với HSD trống, tồn 0. Nhập tồn / lô / HSD sau (form sửa hoặc file mẫu).</span></div>` : ''}
        <label class="check" ${T() ? '' : 'hidden'}><input type="checkbox" id="impStock" checked> Cập nhật cả số lượng tồn từ file (bỏ chọn để chỉ cập nhật ${head() ? 'thông tin & giá' : 'lô, HSD, tồn tối thiểu'})</label>
        <div class="alert info">${icon('shield', 's')}<span>${head() ? 'Tên, nhóm, ĐVT, giá, mã SAP… được ghi lên <b>danh mục hệ thống</b> (mọi máy dùng chung); tồn, lô, HSD giữ riêng ở nhà thuốc này.' : 'Bạn không phải Trưởng khoa: chỉ <b>tồn, lô, HSD, tồn tối thiểu</b> được cập nhật, tên / giá / ĐVT trong file được bỏ qua.'} Hệ thống tự tạo bản sao lưu trước khi nhập.</span></div>
        <div class="alert bad hidden" id="impErr" style="margin-top:12px"></div>`,
      foot: `<button class="btn" data-x>Hủy</button><button class="btn primary" data-ok ${ok.length ? '' : 'disabled'}>${icon('check', 's')} Nhập ${ok.length} dòng</button>`,
      onMount(el, close) {
        el.querySelector('[data-x]').onclick = () => close();
        const btn = el.querySelector('[data-ok]'), errBox = el.querySelector('#impErr'), catSel = el.querySelector('#impCat');
        const defCat = () => (catSel && CAT[catSel.value] ? catSel.value : 'otc');
        if (catSel) catSel.onchange = () => el.querySelectorAll('[data-defcat]').forEach(t => { t.className = 'tag ' + defCat(); t.textContent = CAT[defCat()].short; });
        const has = (o, k) => o[k] !== undefined && o[k] !== null && String(o[k]).trim() !== '';
        // Thông tin gốc của 1 dòng (gộp với mặt hàng đã có: ô trống thì giữ giá trị cũ)
        const master = ({ o, units, exists, cat, codeCat }) => {
          const p = exists || {}, sorted = sortUnits(units), st = VM.normalize(String(o.status || '')).replace(/\s+/g, '');
          return {
            code: String(o.code).trim(), name: String(o.name).trim(), category: cat || p.category || (!exists && codeCat) || (noCat ? defCat() : 'other'),
            strength: has(o, 'strength') ? String(o.strength).trim() : (p.strength || ''),
            store: (has(o, 'store') && storeFrom(o.store)) || p.store || 'Y001',
            sap: has(o, 'sap') ? String(o.sap).trim() : (p.sap || ''), gtin: has(o, 'gtin') ? String(o.gtin).replace(/\D/g, '') : (p.gtin || ''),
            ingredient: has(o, 'ingredient') ? String(o.ingredient).trim() : (p.ingredient || ''), group: has(o, 'group') ? String(o.group).trim() : (p.group || ''),
            units: sorted, defaultUnit: sorted.find(u => u.name === String(o.defaultUnit || '')) ? String(o.defaultUnit) : sorted.find(u => u.name === p.defaultUnit) ? p.defaultUnit : sorted[0].name,
            active: /ngung/.test(st) ? false : /dangban/.test(st) ? true : p.active !== false,
          };
        };
        btn.onclick = async () => {
          const withStock = el.querySelector('#impStock').checked;
          btn.disabled = true; errBox.classList.add('hidden');
          await VM.backup.snapshot('Trước khi nhập Excel danh mục');
          if (head()) {
            // 1) Thông tin gốc → danh mục hệ thống. Lỗi ở 1 dòng thì cả nhóm 500 dòng đó không được ghi.
            const r = await VM.drugs.bulk(ok.map(master));
            if (r.created || r.updated) VM.store.save('drugs');
            if (!r.ok) {
              btn.disabled = false;
              const lines = (r.errors || []).slice(0, 8).map(x => `Dòng ${ok[(r.offset || 0) + x.i].line}: ${esc(x.error)}`);
              errBox.innerHTML = `${icon('alert', 's')}<div>${esc(r.error || 'Không ghi được lên danh mục hệ thống.')}${lines.length ? '<br>' + lines.join('<br>') : ''}${r.created || r.updated ? `<br>Đã ghi trước đó: ${r.created} thuốc mới, ${r.updated} cập nhật.` : ''}</div>`;
              errBox.classList.remove('hidden');
              return;
            }
          }
          // 2) Phần riêng của nhà thuốc này: tồn, lô, HSD, tồn tối thiểu
          ok.forEach(x => {
            const { o, stock, expiry, exists } = x, code = String(o.code).trim().toLowerCase();
            const p = head() ? S().products.find(y => String(y.code).toLowerCase() === code) : exists;
            if (!p) return;
            Object.assign(p, { minStock: has(o, 'minStock') ? Math.floor(VM.parseNum(o.minStock)) : (p.minStock ?? 10), lot: has(o, 'lot') ? String(o.lot).trim() : (p.lot || ''), expiry, updatedAt: VM.iso() });
            if ((withStock || !exists) && stock !== undefined) p.stock = stock;
          });
          VM.store.log('Nhập Excel danh mục', 'Danh mục', `${file.name}: ${ok.length} dòng, ${bad.length} lỗi${head() ? '' : ' (chỉ tồn / lô / HSD)'}`);
          VM.store.save('import'); close(); if ($('#cTable')) draw(); VM.ui.done('Nhập danh mục thành công', `${ok.length} mặt hàng`);
          if (opt0.onDone) opt0.onDone(ok.length);
        };
      },
    });
  }

  VM.catalog = { openEditor, removeProducts, catFrom, catFromCode, storeFrom, parseRow, HEAD, importRows, headKey, exportRows: () => [[...HEAD, ...EXTRA], ...S().products.map(toRow)] };
  VM.ui.register({ id: 'catalog', title: 'Danh mục hàng', group: 'retail', icon: 'package', perm: 'catalog', render, detail: true,
    badge: () => { const n = S().products.filter(p => p.active && VM.store.productIssue(p) && VM.store.productIssue(p).level === 'bad').length; return { n, title: n + ' mặt hàng hết hàng/hết hạn' }; },
    tour: () => [
      { el: '#cBar .cat-tabs', title: 'Lọc theo nhóm', text: 'Bấm <b>Thuốc</b>, <b>TPCN</b>, <b>Vật tư</b> hoặc <b>Khác</b> để chỉ xem nhóm đó; số bên cạnh là số mặt hàng.' },
      { el: '#cTable', title: 'Mỗi mặt hàng một dòng', text: 'Chỉ hiện thông tin chính. Bấm <b>Hiển thị tất cả</b> (góc trên) để xem thêm hàm lượng, kho, số lô. Ô <b>vàng</b> = sắp hết / cận hạn, ô <b>đỏ</b> = hết hàng / hết hạn. Nhấp đúp một dòng để sửa.' },
      { el: '#impBtn', title: 'Nhập Excel', text: 'Chọn file danh mục của khoa (.xlsx / .csv). App cho xem trước từng dòng trước khi ghi.' },
    ] });
})(window.VM);
