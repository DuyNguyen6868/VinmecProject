/* Quản trị (góp ý của khoa 23/11/2026: "Nên có role Admin để quản lý chính các chức năng riêng biệt").
   - Tài khoản: tạo tài khoản, đặt lại mật khẩu (mật khẩu tạm hiện MỘT lần), khóa / mở, đổi họ tên / chức danh / kho / vai trò.
   - Phân quyền: bật / tắt từng chức năng cho Trưởng khoa và Dược sĩ của cơ sở này. Quản trị luôn đủ quyền.
   Mọi thao tác đi qua api/admin – máy chủ kiểm tra quyền, giao diện chỉ để thao tác cho nhanh.
   Cần quyền 'users' (mặc định: Quản trị + Trưởng khoa). Chỉ Quản trị sửa được bảng phân quyền và tài khoản Quản trị. */
'use strict';
(function (VM) {
  const { $, esc, icon } = VM;
  const URL_ = 'api/admin';
  const ROLE_PILL = { admin: 'pri', head: 'info', pharmacist: '' };
  let data = null, tab = 'users', q = '';

  const roleLabel = r => ((data && data.roles.find(x => x.id === r)) || { label: r }).label;
  const stateOf = u => !u.active ? ['bad', 'Đã khóa', 'x'] : u.locked ? ['warn', 'Tạm khóa (sai mật khẩu)', 'clock'] : u.mustChange ? ['warn', 'Chưa đổi mật khẩu tạm', 'alert'] : ['ok', 'Đang dùng', 'checkc'];
  const canTouch = u => data.me.admin || u.role !== 'admin';

  async function load() {
    const r = await VM.auth.api(URL_);
    if (r.status !== 200) throw new Error(r.noServer ? 'Cần mở app qua máy chủ (chay.bat / npm run dev / bản Vercel).' : r.error);
    data = r.data;
    return data;
  }
  async function post(body) {
    const r = await VM.auth.api(URL_, body);
    if (r.status !== 200) throw new Error(r.error || 'Lỗi máy chủ');
    return r.data;
  }

  // Mục Phân quyền chỉ hiện với tài khoản Quản trị (01/12/2026, yêu cầu của khoa); Trưởng khoa vẫn quản lý tài khoản ở tab Tài khoản.
  // Máy chủ vẫn chặn sửa phân quyền của người không phải Quản trị (api/admin action 'perms').
  const permsOk = () => !!(VM.store.currentUser() || {}).admin;
  function render(view, top, arg) {
    // Người khác vừa đăng nhập trong cùng trang (không F5): bỏ dữ liệu của người trước, tải lại
    if (data && data.me && data.me.id !== (VM.store.currentUser() || {}).id) data = null;
    tab = arg === 'perms' && permsOk() ? 'perms' : 'users';
    // Không được xem Phân quyền: vẽ luôn tab Tài khoản tại chỗ và chỉ sửa địa chỉ. Trước đây chuyển trang bằng VM.ui.go rồi chờ
    // hashchange vẽ lại – có lúc sự kiện đó bị bỏ qua nên màn trống trơn (Quản trị báo 01/12/2026).
    if (arg === 'perms' && tab !== 'perms') { try { history.replaceState(null, '', location.pathname + location.search + '#/admin'); } catch (_) { } }
    top.innerHTML = `<button class="btn primary" id="qtAdd">${icon('plus', 's')}<span class="label">Thêm tài khoản</span></button>`;
    view.innerHTML = `<div class="qt-wrap">
      <div class="row" style="gap:10px;flex-wrap:wrap;margin-bottom:14px">
        ${permsOk() ? `<div class="seg" id="qtTab"><button data-t="users">${icon('user', 's')}Tài khoản</button><button data-t="perms">${icon('shield', 's')}Phân quyền</button></div>` : ''}
        <div class="muted small" id="qtFac"></div>
      </div>
      <div id="qtBody"><div class="card"><div class="card-body muted">Đang tải…</div></div></div></div>`;
    const paint = () => {
      view.querySelectorAll('#qtTab button').forEach(b => b.classList.toggle('active', b.dataset.t === tab));
      $('#qtAdd').classList.toggle('hidden', tab !== 'users');
      if (!data) return;
      const u = VM.store.currentUser() || {};
      $('#qtFac').textContent = `${u.facilityName || u.facility || ''} · ${data.users.length} tài khoản`;
      if (tab === 'perms' && permsOk()) drawPerms(view); else drawUsers(view);
    };
    view.querySelectorAll('#qtTab button').forEach(b => b.onclick = () => { tab = b.dataset.t; VM.ui.go('admin' + (tab === 'perms' ? '/perms' : '')); });
    $('#qtAdd').onclick = () => openUser(null, () => paint());
    load().then(paint).catch(e => { $('#qtBody').innerHTML = `<div class="alert bad">${icon('alert', 's')}<span>${esc(e.message)}</span></div>`; });
    paint();
  }

  // ---------- Tài khoản ----------
  function drawUsers(view) {
    const nq = VM.normalize(q);
    const list = data.users.filter(u => !nq || VM.normalize(`${u.username} ${u.name} ${u.title} ${roleLabel(u.role)}`).includes(nq));
    $('#qtBody').innerHTML = `<div class="card">
      <div class="card-h"><div style="flex:1"><h3>Tài khoản ở cơ sở này</h3><div class="sub">Mật khẩu tạm chỉ hiện một lần – đưa trực tiếp cho người dùng, lần đăng nhập đầu app bắt đổi.</div></div>
        <input class="input" id="qtQ" placeholder="Tìm kiếm" value="${esc(q)}" style="max-width:220px" autocomplete="off"></div>
      <div class="table-wrap"><table class="t qt-t"><thead><tr><th>Tên đăng nhập</th><th>Họ tên</th><th>Vai trò</th><th class="hide-m">Kho</th><th>Trạng thái</th><th class="hide-m">Đăng nhập gần nhất</th><th></th></tr></thead>
      <tbody>${list.map(u => {
        const [tone, st, ic] = stateOf(u), me = u.id === data.me.id, touch = canTouch(u);
        return `<tr data-id="${esc(u.id)}" class="${u.active ? '' : 'qt-off'}">
          <td class="mono"><b>${esc(u.username)}</b>${me ? ' <span class="tag">bạn</span>' : ''}</td>
          <td><b>${esc(u.name)}</b><div class="muted small">${esc(u.title || '')}</div></td>
          <td>${VM.ui.pill(ROLE_PILL[u.role] || '', roleLabel(u.role), u.role === 'admin' ? 'shield' : 'user')}</td>
          <td class="mono hide-m">${esc(u.store)}</td>
          <td>${VM.ui.pill(tone, st, ic)}</td>
          <td class="hide-m small">${u.lastLoginAt ? esc(VM.fmtDT(u.lastLoginAt)) : '<span class="muted">chưa</span>'}</td>
          <td class="qt-acts">${touch ? `<button class="btn ghost sm" data-a="edit" title="Sửa">${icon('edit', 's')}<span class="label">Sửa</span></button>
            ${me ? '' : `<button class="btn ghost sm" data-a="reset" title="Cấp mật khẩu tạm mới">${icon('refresh', 's')}<span class="label">Đặt lại MK</span></button>
            <button class="btn ghost sm ${u.active ? 'danger' : ''}" data-a="active">${icon(u.active ? 'x' : 'check', 's')}<span class="label">${u.active ? 'Khóa' : 'Mở khóa'}</span></button>`}` : '<span class="muted small">Chỉ Quản trị sửa</span>'}</td></tr>`;
      }).join('') || `<tr><td colspan="7" class="muted">Không có tài khoản khớp “${esc(q)}”.</td></tr>`}</tbody></table></div></div>`;
    const qi = $('#qtQ');
    qi.oninput = VM.debounce(() => { q = qi.value; drawUsers(view); const n = $('#qtQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 150);
    $('#qtBody').querySelectorAll('tr[data-id]').forEach(tr => {
      const u = data.users.find(x => x.id === tr.dataset.id);
      tr.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
        if (b.dataset.a === 'edit') openUser(u, () => drawUsers(view));
        if (b.dataset.a === 'reset') resetPw(u);
        if (b.dataset.a === 'active') toggle(u, () => drawUsers(view));
      });
    });
  }

  function roleOptions(cur) {
    return data.roles.filter(r => r.id !== 'admin' || data.me.admin || cur === 'admin')
      .map(r => `<option value="${r.id}" ${r.id === cur ? 'selected' : ''}>${esc(r.label)}</option>`).join('');
  }
  function openUser(u, after) {
    const isNew = !u;
    u = u || { username: '', name: '', role: 'pharmacist', title: '', store: VM.store.state.settings.stores[0] ? VM.store.state.settings.stores[0].code : 'Y001' };
    const self = !isNew && u.id === data.me.id;
    const stores = VM.store.state.settings.stores.some(s => s.code === u.store) ? VM.ui.storeOptions(u.store) : `<option value="${esc(u.store)}" selected>${esc(u.store)}</option>` + VM.ui.storeOptions('');
    VM.ui.modal({
      title: isNew ? 'Thêm tài khoản' : 'Sửa tài khoản ' + u.username, ic: 'user',
      sub: isNew ? 'App tạo mật khẩu tạm; người dùng phải đổi ở lần đăng nhập đầu' : 'Đổi vai trò thì người đó phải đăng nhập lại',
      body: `<div class="form-grid">
        <div class="field c6"><label for="auU">Tên đăng nhập <span class="req">*</span></label><input class="input mono" id="auU" value="${esc(u.username)}" ${isNew ? 'autofocus' : 'readonly'} placeholder="VD DS05 (mã nhân viên)" autocomplete="off"><small class="hint">Chữ không dấu, số, dấu . _ - · không phân biệt hoa thường</small></div>
        <div class="field c6"><label for="auN">Họ tên <span class="req">*</span></label><input class="input" id="auN" value="${esc(u.name)}" placeholder="VD DS. Trần Thị B" autocomplete="off"></div>
        <div class="field c4"><label for="auR">Vai trò</label><select class="select" id="auR" ${self ? 'disabled title="Không tự đổi vai trò của mình"' : ''}>${roleOptions(u.role)}</select></div>
        <div class="field c4"><label for="auT">Chức danh</label><input class="input" id="auT" value="${esc(u.title || '')}" placeholder="Theo vai trò"></div>
        <div class="field c4"><label for="auS">Kho</label><select class="select" id="auS">${stores}</select></div>
      </div>
      <div class="muted small" id="auHint" style="margin-top:8px"></div>
      <div class="alert bad hidden" id="auErr" style="margin-top:10px"></div>`,
      foot: `<button class="btn" data-x>Hủy</button><button class="btn primary" data-ok>${icon('check')} ${isNew ? 'Tạo tài khoản' : 'Lưu'}</button>`,
      onMount(el, close) {
        const hint = () => { const r = el.querySelector('#auR').value; el.querySelector('#auHint').innerHTML = `Quyền của <b>${esc(roleLabel(r))}</b>: ${r === 'admin' ? 'mọi chức năng, kể cả phân quyền' : esc((data.perms[r] || []).map(f => (data.features.find(x => x.id === f) || {}).label).filter(Boolean).join(' · ') || 'chưa có chức năng nào')}`; };
        el.querySelector('#auR').onchange = hint; hint();
        el.querySelector('[data-x]').onclick = () => close();
        const err = m => { const e = el.querySelector('#auErr'); e.textContent = m; e.classList.remove('hidden'); };
        const save = async () => {
          const body = { username: el.querySelector('#auU').value.trim(), name: el.querySelector('#auN').value.trim(), role: el.querySelector('#auR').value, title: el.querySelector('#auT').value.trim(), store: el.querySelector('#auS').value };
          if (!body.username || !body.name) return err('Nhập tên đăng nhập và họ tên.');
          const btn = el.querySelector('[data-ok]'); btn.disabled = true;
          try {
            if (isNew) {
              const r = await post({ action: 'add', ...body });
              data.users.push(r.user); close(); after();
              showPw(r.user, r.password, 'Đã tạo tài khoản');
            } else {
              const r = await post({ action: 'edit', id: u.id, ...body });
              Object.assign(u, r.user); close(); after();
              VM.ui.done('Đã lưu tài khoản', u.username);
            }
          } catch (e) { err(e.message); btn.disabled = false; }
        };
        el.querySelector('[data-ok]').onclick = save;
        el.querySelectorAll('input').forEach(i => i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
      },
    });
  }

  function showPw(u, pw, title) {
    const fac = (VM.store.currentUser() || {}).facility || '';
    VM.ui.modal({
      title, sub: 'Mật khẩu tạm chỉ hiện MỘT lần – ghi lại trước khi đóng', ic: 'shield', dismissable: false,
      body: `<div class="kv qt-pw"><div><span>Mã cơ sở</span><b class="mono">${esc(fac)}</b></div><div><span>Tên đăng nhập</span><b class="mono">${esc(u.username)}</b></div>
        <div><span>Mật khẩu tạm</span><b class="mono qt-pw-v">${esc(pw)}</b></div></div>
        <div class="alert warn" style="margin-top:12px">${icon('alert', 's')}<span>Đưa <b>trực tiếp</b> cho người dùng (không gửi qua nhóm chat). Lần đăng nhập đầu app bắt đổi mật khẩu.</span></div>`,
      foot: `<button class="btn" data-copy>${icon('copy', 's')} Chép mật khẩu</button><button class="btn primary" data-x>Đã ghi lại, đóng</button>`,
      onMount(el, close) {
        el.querySelector('[data-x]').onclick = () => close();
        el.querySelector('[data-copy]').onclick = async () => { if (await VM.copyText(pw)) VM.ui.toast('Đã chép mật khẩu tạm'); };
      },
    });
  }

  async function resetPw(u) {
    const ok = await VM.ui.confirm({ title: `Đặt lại mật khẩu cho ${u.name}?`, message: `Mật khẩu hiện tại của <b>${esc(u.username)}</b> mất vĩnh viễn, mọi máy đang đăng nhập bằng tài khoản này bị đăng xuất. App cấp mật khẩu tạm mới.`, ok: 'Đặt lại mật khẩu', danger: true });
    if (!ok) return;
    try { const r = await post({ action: 'reset', id: u.id }); u.mustChange = true; u.locked = false; showPw(u, r.password, 'Đã đặt lại mật khẩu'); }
    catch (e) { VM.ui.toast(e.message, 'bad', 5000); }
  }
  async function toggle(u, after) {
    const on = !u.active;
    if (!on) {
      const ok = await VM.ui.confirm({ title: `Khóa tài khoản ${u.username}?`, message: `${esc(u.name)} không đăng nhập được nữa và bị đăng xuất ngay trên mọi máy (dữ liệu bán / vay / hóa đơn đã ghi vẫn giữ). Mở lại bất cứ lúc nào.`, ok: 'Khóa tài khoản', danger: true });
      if (!ok) return;
    }
    try { const r = await post({ action: 'active', id: u.id, on }); Object.assign(u, r.user); after(); VM.ui.done(on ? 'Đã mở khóa tài khoản' : 'Đã khóa tài khoản', u.username); }
    catch (e) { VM.ui.toast(e.message, 'bad', 5000); }
  }

  // ---------- Phân quyền ----------
  function drawPerms(view) {
    const edit = data.me.admin, draft = { head: data.perms.head.slice(), pharmacist: data.perms.pharmacist.slice() };
    const groups = [...new Set(data.features.map(f => f.group))];
    // Chỉ đọc (Trưởng khoa / Dược sĩ): hiện ✓ / — rõ ràng thay vì ô đánh dấu bị khóa (ô disabled mờ 30% trông như bảng trống – 01/12/2026)
    const box = (r, f) => !edit
      ? (draft[r].includes(f.id) ? `<span class="qt-all" title="${esc(roleLabel(r))} có quyền này" aria-label="${esc(roleLabel(r) + ': ' + f.label + ' – có')}">${icon('check', 's')}</span>` : `<span class="qt-no" title="${esc(roleLabel(r))} không có quyền này" aria-label="${esc(roleLabel(r) + ': ' + f.label + ' – không')}">—</span>`)
      : `<label class="qt-ck"><input type="checkbox" data-r="${r}" data-f="${f.id}" ${draft[r].includes(f.id) ? 'checked' : ''} aria-label="${esc(roleLabel(r) + ': ' + f.label)}"></label>`;
    $('#qtBody').innerHTML = `<div class="card">
      <div class="card-h"><div style="flex:1"><h3>Phân quyền theo chức năng</h3><div class="sub">${edit ? 'Bật / tắt từng chức năng cho Trưởng khoa và Dược sĩ của cơ sở này. Quản trị luôn đủ quyền.' : `Đang xem (chỉ đọc): ${icon('check', 's')} = có quyền, — = không có. Chỉ tài khoản Quản trị được sửa bảng này.`} Thay đổi áp dụng khi người dùng tải lại trang (F5) hoặc vào ca sau.</div></div></div>
      <div class="table-wrap"><table class="t qt-perm"><thead><tr><th>Chức năng</th><th class="qt-c">${esc(roleLabel('admin'))}</th><th class="qt-c">${esc(roleLabel('head'))}</th><th class="qt-c">${esc(roleLabel('pharmacist'))}</th></tr></thead>
      <tbody>${groups.map(g => `<tr class="qt-g"><td colspan="4">${esc(g)}</td></tr>` + data.features.filter(f => f.group === g).map(f => `<tr>
        <td><b>${esc(f.label)}</b><div class="muted small">${esc(f.desc)}</div></td>
        <td class="qt-c"><span class="qt-all" title="Quản trị luôn có">${icon('check', 's')}</span></td><td class="qt-c">${box('head', f)}</td><td class="qt-c">${box('pharmacist', f)}</td></tr>`).join('')).join('')}</tbody></table></div>
      ${edit ? `<div class="row qt-perm-f"><span class="muted small" id="apMsg"></span><span style="flex:1"></span><button class="btn ghost" id="apDef">${icon('undo', 's')} Về mặc định</button><button class="btn primary" id="apSave" disabled>${icon('check', 's')} Lưu phân quyền</button></div>` : ''}</div>`;
    if (!edit) return;
    const same = () => ['head', 'pharmacist'].every(r => draft[r].length === data.perms[r].length && draft[r].every(f => data.perms[r].includes(f)));
    const sync = () => {
      $('#apSave').disabled = same();
      const warn = [];
      ['head', 'pharmacist'].forEach(r => { if (!['pos', 'loans', 'invoices'].some(f => draft[r].includes(f))) warn.push(`${roleLabel(r)} sẽ không vào được nghiệp vụ nào`); });
      if (!draft.head.includes('users')) warn.push('chỉ Quản trị còn quản lý được tài khoản');
      $('#apMsg').innerHTML = warn.length ? `${icon('alert', 's')} ${esc(warn.join(' · '))}` : (same() ? '' : 'Chưa lưu');
    };
    $('#qtBody').querySelectorAll('input[data-r]').forEach(c => c.onchange = () => {
      const l = draft[c.dataset.r]; const i = l.indexOf(c.dataset.f);
      if (c.checked && i < 0) l.push(c.dataset.f); if (!c.checked && i >= 0) l.splice(i, 1);
      // Sửa danh mục chung cần xem được danh mục
      if (c.dataset.f === 'catalog_edit' && c.checked && !l.includes('catalog')) { l.push('catalog'); $(`input[data-r="${c.dataset.r}"][data-f="catalog"]`).checked = true; }
      if (c.dataset.f === 'catalog' && !c.checked && l.includes('catalog_edit')) { l.splice(l.indexOf('catalog_edit'), 1); $(`input[data-r="${c.dataset.r}"][data-f="catalog_edit"]`).checked = false; }
      sync();
    });
    $('#apDef').onclick = () => {
      const D = { head: ['pos', 'loans', 'invoices', 'catalog', 'catalog_add', 'catalog_edit', 'dashboard', 'cancel_any', 'bank', 'settings', 'backup', 'users'], pharmacist: ['pos', 'loans', 'invoices', 'catalog', 'catalog_add', 'dashboard', 'backup'] };
      ['head', 'pharmacist'].forEach(r => { draft[r] = D[r].slice(); });
      $('#qtBody').querySelectorAll('input[data-r]').forEach(c => { c.checked = draft[c.dataset.r].includes(c.dataset.f); });
      sync();
    };
    $('#apSave').onclick = async () => {
      $('#apSave').disabled = true;
      try {
        const r = await post({ action: 'perms', perms: draft });
        data.perms = r.perms;
        VM.store.log('Sửa phân quyền', 'Quản trị', ['head', 'pharmacist'].map(x => `${roleLabel(x)}: ${r.perms[x].join(', ') || '—'}`).join(' | '));
        VM.store.save('perms');
        drawPerms(view);
        VM.ui.done('Đã lưu phân quyền', 'Người dùng tải lại trang (F5) để nhận quyền mới');
      } catch (e) { VM.ui.toast(e.message, 'bad', 5000); sync(); }
    };
    sync();
  }

  VM.ui.register({
    id: 'admin', title: 'Quản trị', group: 'system', icon: 'user', perm: 'users', render,
    subs: () => permsOk() ? [{ arg: 'perms', label: 'Phân quyền' }] : [],
  });
})(window.VM);
