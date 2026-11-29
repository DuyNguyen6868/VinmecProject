/* Đồng bộ dữ liệu nghiệp vụ giữa các máy cùng cơ sở (api/sync).
   Trước 25/11/2026 đơn bán, sổ vay, hóa đơn, tồn kho… chỉ nằm trong localStorage của từng trình duyệt → mỗi máy thấy một bộ dữ liệu khác.
   Giờ mỗi bản ghi (1 đơn bán, 1 dòng vay, 1 hóa đơn, 1 mặt hàng, 1 dòng nhật ký, 1 mục cài đặt chung, 1 bộ đếm) được gửi lên máy chủ
   khi đổi, và máy nào cũng tải về các bản ghi máy khác vừa đổi (mỗi 15 giây khi đang mở app, khi quay lại tab, khi có mạng lại).
   - Mất mạng vẫn bán / ghi sổ bình thường; thay đổi xếp hàng chờ, có mạng lại thì tự gửi.
   - Biết bản ghi nào đã đổi trên máy: so mã băm của bản ghi với mã băm lần đồng bộ trước (vmhub.sync.h).
   - Tồn kho gửi CHÊNH LỆCH (bán 2 viên → -2), máy chủ cộng dồn → 2 quầy cùng bán một thuốc không mất lượt trừ kho.
   - Riêng từng máy, không đồng bộ: mã quầy (settings.counter), cài đặt AI, thống kê độ chính xác AI, giỏ hàng / mã vay đang làm dở.
   - Nhiều tab cùng mở: chỉ 1 tab (giữ khóa Web Lock) nói chuyện với máy chủ; các tab khác nhận thay đổi qua localStorage như trước. */
'use strict';
(function (VM) {
  const URL_ = 'api/sync', BASE = 'vmhub.sync', DEV = 'vmhub.device';
  const ARR = ['sales', 'loans', 'invoices', 'settlements', 'loanCatalog', 'products', 'audit'];
  const LOCAL_SETTINGS = ['counter', 'ai']; // mỗi máy một mã quầy riêng; AI chọn theo máy
  const UNION = { loans: ['returns', 'edits'], invoices: ['history'] };
  const ORDER = ['products', 'settings', 'seq', 'sales', 'loans', 'loanCatalog', 'settlements', 'invoices', 'audit'];
  const EVERY = 15e3, SOON = 1500, CHUNK = 300, CHUNK_BYTES = 1.8e6;
  // Không ai thao tác (chuột, phím, chạm, cuộn, máy quét) quá IDLE → ngừng tự hỏi máy chủ, để Neon được "ngủ"
  // (không tính giờ chạy) và Vercel bớt lượt gọi hàm. Thao tác lại → đồng bộ ngay. Thay đổi trên máy vẫn gửi lên như thường.
  const IDLE = 10 * 60e3;
  const ID = /^[A-Za-z0-9_.:-]{1,120}$/;
  const S = () => VM.store.state;
  const ABORT = new Error('sync-abort');

  let leader = !(navigator.locks && navigator.locks.request), started = false, running = null, again = false, soonTimer = 0, warnedCounter = false;
  let lastAct = Date.now(), sleeping = false;
  const info = { level: 'idle', at: 0, error: '', pending: 0, offline: false };
  const listeners = [];
  const emit = () => listeners.forEach(f => { try { f(info); } catch (e) { console.error(e); } });

  // ---------- mã băm (cyrb53) ----------
  function hash(str) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0, ch; i < str.length; i++) { ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  const H = d => hash(JSON.stringify(d));

  // ---------- mã máy + trạng thái lần đồng bộ trước ----------
  function device() {
    let d = '';
    try { d = localStorage.getItem(DEV) || ''; } catch (_) { }
    if (!/^[A-Za-z0-9_-]{6,64}$/.test(d)) {
      const a = new Uint8Array(12);
      (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach((_, i) => { a[i] = Math.random() * 256; });
      d = 'd' + Array.from(a, x => x.toString(16).padStart(2, '0')).join('');
      try { localStorage.setItem(DEV, d); } catch (_) { }
    }
    return d;
  }
  const epoch = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  function readBase() { try { const b = JSON.parse(localStorage.getItem(BASE) || 'null'); return b && typeof b === 'object' ? b : null; } catch (_) { return null; } }
  function writeBase(b) { try { localStorage.setItem(BASE, JSON.stringify(b)); } catch (e) { console.error('sync base', e); } }
  const fresh = (fac, ep) => ({ epoch: ep || epoch(), fac, cur: { r: 0, c: '', i: '' }, h: {}, st: {}, joined: false });

  // ---------- bản ghi trên máy ----------
  /** Map 'coll/id' → { c, id, d } – d là chính object trong state (settings / seq / staff bọc trong {v}) */
  function records() {
    const out = new Map(), s = S();
    ARR.forEach(c => (s[c] || []).forEach(r => { if (r && ID.test(String(r.id || ''))) out.set(c + '/' + r.id, { c, id: String(r.id), d: r }); }));
    Object.keys(s.settings || {}).forEach(k => { if (!LOCAL_SETTINGS.includes(k) && ID.test(k) && s.settings[k] !== undefined) out.set('settings/' + k, { c: 'settings', id: k, d: { v: s.settings[k] } }); });
    out.set('settings/__staff', { c: 'settings', id: '__staff', d: { v: s.staff || [] } });
    Object.keys(s.seq || {}).forEach(k => { const v = s.seq[k]; if (Number.isInteger(v) && v >= 0 && v < 1e9 && ID.test(k)) out.set('seq/' + k, { c: 'seq', id: k, d: { v } }); });
    return out;
  }
  function put(c, id, d) {
    const s = S();
    if (c === 'settings') { if (id === '__staff') { if (Array.isArray(d.v)) s.staff = d.v; } else if (!LOCAL_SETTINGS.includes(id)) s.settings[id] = d.v; return; }
    if (c === 'seq') { s.seq[id] = d.v; return; }
    const list = s[c], i = list.findIndex(x => x && x.id === id);
    if (i >= 0) list[i] = d; else list.push(d);
  }
  function remove(c, id) {
    const s = S();
    if (c === 'settings') { if (id !== '__staff') delete s.settings[id]; return; }
    if (c === 'seq') return;
    s[c] = s[c].filter(x => !x || x.id !== id);
  }
  const keyOf = x => x && typeof x === 'object' && x.id ? 'i:' + x.id : 'j:' + JSON.stringify(x);
  function union(a, b) {
    const out = Array.isArray(a) ? a.slice() : [], have = new Set(out.map(keyOf));
    (Array.isArray(b) ? b : []).forEach(x => { const k = keyOf(x); if (!have.has(k)) { have.add(k); out.push(x); } });
    if (out.every(x => x && typeof x.at === 'string')) out.sort((x, y) => x.at.localeCompare(y.at));
    return out;
  }
  // Đổi mã mặt hàng trong đơn bán / sổ vay (khi nối mặt hàng trên máy với mặt hàng đã có trên máy chủ)
  function rewriteRefs(map) {
    const s = S();
    s.sales.forEach(x => (x.items || []).forEach(it => { if (map[it.productId]) it.productId = map[it.productId]; }));
    s.loans.forEach(l => { if (map[l.productId]) l.productId = map[l.productId]; });
  }
  const lc = v => String(v || '').trim().toLowerCase();
  const created = x => String(x.createdAt || x.receivedAt || x.at || '');
  function tidy(touched) {
    const s = S();
    if (touched.has('audit')) { s.audit.sort((a, b) => String(b.at).localeCompare(String(a.at))); if (s.audit.length > 3000) s.audit.length = 3000; }
    ['sales', 'loans', 'invoices'].forEach(c => { if (touched.has(c)) s[c].sort((a, b) => created(a).localeCompare(created(b)) || (a.line || 0) - (b.line || 0)); });
  }

  /**
   * Ghi các bản ghi từ máy chủ vào state.
   * opt.join: lần đầu nối máy này với dữ liệu trên máy chủ → bản trên máy chủ thắng (trừ lịch sử gạch sổ / sửa / hóa đơn: gộp cả hai).
   * opt.sent: Map 'coll/id' → {h, st} của lần gửi vừa xong (phản hồi của POST) – dùng thay cho base để biết bản ghi có đổi tiếp trong lúc chờ không.
   * → có thay đổi state hay không
   */
  function applyRows(rows, base, opt = {}) {
    const recs = records(), touched = new Set();
    let changed = false;
    for (const row of rows) {
      const k = row.c + '/' + row.id, cur = recs.get(k), ref = opt.sent && opt.sent.get(k);
      const refH = ref ? ref.h : base.h[k], refSt = ref ? ref.st : base.st[row.id];
      const isProd = row.c === 'products';
      if (row.rej && row.x) { if (ref) base.h[k] = ref.h; continue; } // máy chủ từ chối, chưa có bản nào → thôi gửi lại
      const dirty = opt.join || row.rej ? false : cur ? H(cur.d) !== refH : refH !== undefined;
      if (row.x) { // bản ghi đã bị xóa trên máy chủ (VD xóa dữ liệu mẫu ở máy khác)
        if (cur && !dirty) { remove(row.c, row.id); changed = true; touched.add(row.c); }
        delete base.h[k];
        if (isProd) delete base.st[row.id];
        continue;
      }
      const rd = row.d, rh = H(rd);
      if (row.c === 'audit') { if (!cur) { S().audit.push(rd); changed = true; touched.add('audit'); } base.h[k] = rh; continue; }
      if (row.c === 'seq') { if (!cur || rd.v > cur.d.v) { S().seq[row.id] = rd.v; changed = true; } base.h[k] = rh; continue; }
      const setBase = () => { base.h[k] = rh; if (isProd) base.st[row.id] = +rd.stock || 0; };
      if (!cur) {
        if (dirty) { setBase(); continue; } // máy này vừa xóa → giữ, lần gửi sau báo xóa
        let d = rd;
        // Mặt hàng mới từ máy chủ trùng mặt hàng chỉ có trên máy này (cùng thuốc trong danh mục chung / cùng mã hàng) → nối làm một
        const twin = isProd && !opt.join && S().products.find(p => base.h['products/' + p.id] === undefined && p.id !== row.id && (p.drugId && rd.drugId ? p.drugId === rd.drugId : lc(p.code) && lc(p.code) === lc(rd.code)));
        if (twin) {
          d = Object.assign({}, rd, { stock: (+rd.stock || 0) + (+twin.stock || 0) }); // tồn của mặt hàng trên máy là phần chênh lệch kể từ 0
          S().products = S().products.filter(p => p !== twin);
          rewriteRefs({ [twin.id]: row.id });
        }
        put(row.c, row.id, d); changed = true; touched.add(row.c); setBase();
        continue;
      }
      if (!dirty) {
        let d = rd;
        if (opt.join && UNION[row.c]) { d = Object.assign({}, rd); UNION[row.c].forEach(f => { if (Array.isArray(rd[f]) || Array.isArray(cur.d[f])) d[f] = union(rd[f], cur.d[f]); }); }
        if (H(cur.d) !== H(d)) { put(row.c, row.id, d); changed = true; touched.add(row.c); }
        setBase();
        continue;
      }
      // Máy này cũng đang sửa bản ghi đó (chưa gửi) → giữ bản trên máy (gửi sau, máy gửi sau thắng), nhưng:
      if (isProd) { // tồn kho: lấy tồn trên máy chủ + phần máy này thay đổi
        const ns = (+rd.stock || 0) + ((+cur.d.stock || 0) - (+refSt || 0));
        if (ns !== cur.d.stock) { cur.d.stock = ns; changed = true; }
      }
      if (UNION[row.c]) UNION[row.c].forEach(f => { // lịch sử gạch sổ / sửa / hóa đơn: không mất lần nào của máy khác
        const u = union(cur.d[f], rd[f]);
        if (u.length !== (Array.isArray(cur.d[f]) ? cur.d[f].length : 0)) { cur.d[f] = u; changed = true; }
      });
      setBase();
    }
    tidy(touched);
    return changed;
  }

  // ---------- gọi máy chủ ----------
  const q = cur => `${URL_}?r=${encodeURIComponent(cur.r || 0)}&c=${encodeURIComponent(cur.c || '')}&i=${encodeURIComponent(cur.i || '')}`;
  function bad(r) {
    const e = new Error(r.error || 'Lỗi đồng bộ');
    e.network = !!r.network; e.status = r.status; e.noServer = !!r.noServer;
    return e;
  }
  /** Ghi state + base cùng lúc (cùng một đoạn code đồng bộ → không thể lệch nhau). Tab khác vừa khôi phục / đặt lại → bỏ. */
  function commit(base, changed) {
    const now = readBase();
    if (!now || now.epoch !== base.epoch) throw ABORT;
    if (changed) VM.store.save('sync');
    base.at = Date.now();
    writeBase(base);
  }
  // Tab khác vừa ghi dữ liệu mà tab này chưa nhận sự kiện → nạp lại trước khi gộp (không ghi đè mất thay đổi của tab kia)
  const reload = () => { if (VM.store.reload) VM.store.reload(); };

  async function pull(base, opt = {}) {
    let more = true, pages = 0;
    while (more && pages++ < 200) {
      const r = await VM.auth.api(q(base.cur));
      if (r.status !== 200 || !r.data) throw bad(r);
      // Quyền đọc đổi (VD vừa được cấp quyền Sổ hóa đơn): phần trước đây máy chủ bỏ qua nằm sau con trỏ → tải lại từ đầu (gộp, không mất gì)
      const scopeChanged = typeof r.data.scope === 'string' && typeof base.scope === 'string' && r.data.scope !== base.scope;
      if (typeof r.data.scope === 'string' && base.scope === undefined) base.scope = r.data.scope;
      if (r.data.reset || scopeChanged) { // máy chủ đã làm lại từ đầu → nối lại
        const b = fresh(base.fac, base.epoch);
        Object.keys(b).forEach(k => { base[k] = b[k]; });
        writeBase(base);
        throw Object.assign(new Error('reset'), { rejoin: true });
      }
      reload();
      const changed = applyRows(r.data.rows || [], base, opt);
      base.cur = r.data.cur || base.cur;
      commit(base, changed);
      more = !!r.data.more;
    }
  }

  // Lần đầu máy này nối vào máy chủ (hoặc sau khi khôi phục / đặt lại): tải hết về, gộp với dữ liệu đang có trên máy
  async function join(base) {
    const all = [];
    let cur = { r: 0, c: '', i: '' }, more = true, pages = 0;
    while (more && pages++ < 500) {
      const r = await VM.auth.api(q(cur));
      if (r.status !== 200 || !r.data) throw bad(r);
      all.push(...(r.data.rows || []));
      cur = r.data.cur || cur;
      if (typeof r.data.scope === 'string') base.scope = r.data.scope;
      more = !!r.data.more;
    }
    reload();
    const s = S();
    let changed = false;
    if (all.length) {
      const remote = new Set(all.filter(x => !x.x).map(x => x.c + '/' + x.id));
      // 1. Dữ liệu mẫu chỉ có trên máy này: bỏ (máy đầu tiên đã đưa dữ liệu của nó lên; giữ lại sẽ thành 2 bộ dữ liệu mẫu)
      ['sales', 'loans', 'invoices'].forEach(c => { const n = s[c].length; s[c] = s[c].filter(x => !x || !x.demo || remote.has(c + '/' + x.id)); if (s[c].length !== n) changed = true; });
      //    Mặt hàng mẫu (41 mặt hàng sinh khi mở app lần đầu) cũng vậy khi máy chủ đã có danh mục: mã mẫu (OTC001…) không trùng mã thật
      //    nên bước 2 không nối được → trước 28/11/2026 bị gửi lên thành 41 mặt hàng thừa ngoài danh mục của khoa.
      if ([...remote].some(k => k.startsWith('products/'))) { const n = s.products.length; s.products = s.products.filter(p => !p || !p.demo || p.drugId || remote.has('products/' + p.id)); if (s.products.length !== n) changed = true; }
      // 2. Mặt hàng trên máy trùng mặt hàng trên máy chủ (cùng thuốc / cùng mã hàng) → dùng bản trên máy chủ
      const rp = all.filter(x => x.c === 'products' && !x.x).map(x => x.d);
      const byDrug = new Map(rp.filter(d => d.drugId).map(d => [d.drugId, d.id])), byCode = new Map(rp.filter(d => lc(d.code)).map(d => [lc(d.code), d.id]));
      const map = {};
      s.products.forEach(p => {
        if (!p || remote.has('products/' + p.id)) return;
        const to = (p.drugId && byDrug.get(p.drugId)) || byCode.get(lc(p.code));
        if (to) map[p.id] = to;
      });
      if (Object.keys(map).length) { s.products = s.products.filter(p => !map[p.id]); rewriteRefs(map); changed = true; }
      // 3. Bản ghi có trên cả hai: lấy bản trên máy chủ. Bản ghi chỉ có trên máy này: giữ, lát nữa gửi lên.
      changed = applyRows(all, base, { join: true }) || changed;
    }
    base.cur = cur;
    base.joined = true;
    commit(base, changed);
  }

  async function push(base, dev) {
    const recs = records(), keys = [];
    recs.forEach((r, k) => { if (base.h[k] !== H(r.d)) keys.push(k); });
    Object.keys(base.h).forEach(k => {
      if (recs.has(k)) return;
      if (k.startsWith('audit/')) { delete base.h[k]; return; } // nhật ký chỉ giữ 3000 dòng gần nhất trên máy → dòng cũ bị cắt, không phải xóa
      keys.push(k);
    });
    info.pending = keys.length;
    if (!keys.length) return;
    // Thứ tự gửi: mặt hàng, cài đặt, bộ đếm, đơn bán, sổ vay (các thuốc cùng mã vay đi chung một lần), hóa đơn, nhật ký
    const rank = k => ORDER.indexOf(k.slice(0, k.indexOf('/')));
    const grp = k => { const r = recs.get(k); return r && r.c === 'loans' ? String(r.d.group || r.d.code || '') : ''; };
    keys.sort((a, b) => rank(a) - rank(b) || grp(a).localeCompare(grp(b)));
    let i = 0;
    while (i < keys.length) {
      const chunk = [], sent = new Map();
      let bytes = 0;
      while (i < keys.length) {
        const k = keys[i], r = recs.get(k);
        const text = r ? JSON.stringify(r.d) : '';
        const sameGroup = chunk.length && grp(k) && grp(k) === grp(keys[i - 1]);
        if (chunk.length && !sameGroup && (chunk.length >= CHUNK || bytes + text.length > CHUNK_BYTES)) break;
        if (r) {
          const row = { c: r.c, id: r.id, d: JSON.parse(text) };
          if (r.c === 'products') row.sd = (+r.d.stock || 0) - (+base.st[r.id] || 0);
          chunk.push(row);
          sent.set(k, { h: hash(text), st: +r.d.stock || 0 });
        } else {
          const c = k.slice(0, k.indexOf('/'));
          chunk.push({ c, id: k.slice(c.length + 1), x: 1 });
          sent.set(k, { h: undefined, st: 0 });
        }
        bytes += text.length + 60;
        i++;
      }
      const r = await VM.auth.api(URL_, { dev, rows: chunk });
      if (r.status !== 200 || !r.data) throw bad(r);
      reload();
      let changed = false;
      const ren = r.data.renamed || {};
      if (Object.keys(ren).length) { renameLoans(ren); changed = true; }
      changed = applyRows(r.data.rows || [], base, { sent }) || changed;
      commit(base, changed);
      info.pending = Math.max(0, keys.length - i);
      if (r.data.dupCounter && !warnedCounter) {
        warnedCounter = true;
        VM.ui && VM.ui.toast(`Máy khác cũng đang dùng mã quầy "${S().settings.counter || 'Q1'}" → mã đơn bán bị trùng. Đặt mã quầy riêng cho máy này: Khác → Cài đặt.`, 'warn', 10000);
      }
      if (r.data.rejected) console.warn('sync: máy chủ từ chối', r.data.rejected, 'bản ghi (thiếu quyền)');
    }
  }

  // 2 máy cùng tạo VAY-…-001 trước khi kịp đồng bộ → máy chủ cấp số mới cho mã vay của máy gửi sau
  function renameLoans(ren) {
    const s = S();
    s.loans.forEach(l => {
      const g = String(l.group || l.code || ''), to = ren[g];
      if (!to) return;
      l.group = to; l.code = `${to}/${l.line || 1}`;
    });
    Object.entries(ren).forEach(([from, to]) => {
      const key = 'VAY' + to.slice(4, 12), n = parseInt(to.slice(13), 10) || 0;
      if ((s.seq[key] || 0) < n) s.seq[key] = n;
      VM.store.log('Đổi mã vay (trùng với máy khác)', 'Sổ vay', `${from} → ${to}`, to);
      VM.ui && VM.ui.toast(`Mã vay ${from} trùng với mã vay máy khác vừa tạo → đổi thành ${to}`, 'warn', 9000);
      if (VM.ui && VM.ui.current === 'loans' && decodeURIComponent(location.hash).includes(from)) setTimeout(() => VM.ui.go('loans/' + encodeURIComponent(to)), 0);
    });
  }

  // Số bản ghi trên máy chưa gửi lên máy chủ (để báo khi mất mạng)
  function pendingCount() {
    const base = readBase();
    if (!base || !base.joined) return 0;
    const recs = records();
    let n = 0;
    recs.forEach((r, k) => { if (base.h[k] !== H(r.d)) n++; });
    Object.keys(base.h).forEach(k => { if (!recs.has(k) && !k.startsWith('audit/')) n++; });
    return n;
  }

  // ---------- vòng đồng bộ ----------
  const canRun = () => { const u = VM.store.currentUser(); return !!(u && u.facility && location.protocol !== 'file:' && !VM.auth.isLocked()); }; // màn khóa: phiên đã xóa, chờ mở khóa
  async function cycleOnce() {
    const u = VM.store.currentUser(), fac = u.facility, dev = device();
    let base = readBase();
    if (!base || !base.epoch) { base = fresh(fac); writeBase(base); }
    if (base.fac && base.fac !== fac) dropFacility(base);
    if (!base.joined || base.fac !== fac) {
      const b = fresh(fac, base.epoch); Object.keys(b).forEach(k => { base[k] = b[k]; });
      writeBase(base);
      await join(base);
    } else await pull(base);
    await push(base, dev);
  }
  // Máy chuyển sang đăng nhập cơ sở khác: bỏ các bản ghi đã đồng bộ của cơ sở cũ (vẫn còn trên máy chủ của cơ sở đó)
  function dropFacility(base) {
    const s = S(), had = k => base.h[k] !== undefined;
    ARR.forEach(c => { s[c] = s[c].filter(x => !x || !had(c + '/' + x.id)); });
    VM.store.log('Đổi cơ sở – bỏ dữ liệu đồng bộ của cơ sở cũ', 'Đồng bộ', `${base.fac} → ${(VM.store.currentUser() || {}).facility}`);
    VM.store.save('sync');
    const b = fresh(null, base.epoch); Object.keys(b).forEach(k => { base[k] = b[k]; });
    writeBase(base);
  }

  function run() {
    if (!canRun()) return Promise.resolve();
    if (running) { again = true; return running; }
    info.level = 'busy'; emit();
    running = (async () => {
      for (let n = 0; n < 3; n++) {
        again = false;
        try { await locked(cycleOnce); info.level = 'ok'; info.at = Date.now(); info.error = ''; info.offline = false; }
        catch (e) {
          if (e === ABORT || e.rejoin) { again = true; continue; }
          if (e.status === 401) { info.level = 'idle'; break; }
          info.offline = !!e.network;
          if (e.network) info.pending = pendingCount();
          info.level = e.network ? 'warn' : e.noServer ? 'idle' : 'bad';
          info.error = e.network ? 'Mất kết nối máy chủ' : e.message || 'Lỗi đồng bộ';
          if (!e.network) console.error('sync', e);
          break;
        }
        if (!again) break;
      }
    })().finally(() => { running = null; emit(); });
    return running;
  }
  const locked = fn => navigator.locks && navigator.locks.request ? navigator.locks.request('vmhub-sync-run', fn) : fn();

  function soon(ms = SOON) {
    if (!leader || !canRun()) return;
    clearTimeout(soonTimer);
    soonTimer = setTimeout(run, ms);
  }

  // ---------- ngủ khi không thao tác ----------
  const asleep = () => Date.now() - lastAct > IDLE;
  function checkSleep() {
    const s = asleep();
    if (s !== sleeping) { sleeping = s; emit(); }
    return s;
  }
  // Có thao tác: nếu đang ngủ thì dậy, tải dữ liệu máy khác vừa đổi + danh mục chung (nếu lâu chưa tải)
  function activity() {
    lastAct = Date.now();
    if (!sleeping) return;
    sleeping = false; emit();
    soon(200);
    if (VM.drugs && VM.store.currentUser() && Date.now() - VM.drugs.lastAt > 2 * 60e3) VM.drugs.sync();
  }
  let actT = 0;
  const onAct = () => { const t = Date.now(); if (t - actT < 1000 && !sleeping) return; actT = t; activity(); };

  /** Bắt đầu sau khi vào ca (app.js enter) */
  function start() {
    lastAct = Date.now(); sleeping = false;
    if (started) { soon(50); return; }
    started = true;
    device();
    VM.store.onChange(reason => { if (reason !== 'sync') soon(); });
    setInterval(() => { if (leader && document.visibilityState === 'visible' && !checkSleep()) run(); }, EVERY);
    ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(ev => window.addEventListener(ev, onAct, { capture: true, passive: true }));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { activity(); soon(200); } });
    window.addEventListener('online', () => soon(200));
    window.addEventListener('focus', () => { activity(); soon(400); });
    if (!leader) navigator.locks.request('vmhub-sync-leader', () => { leader = true; soon(50); return new Promise(() => { }); });
    soon(50);
  }

  /** Sau khi khôi phục bản sao lưu / đặt lại ứng dụng: nối lại từ đầu (gộp với máy chủ, không xóa dữ liệu của máy khác) */
  function rejoin() {
    const b = readBase();
    writeBase(fresh(null));
    if (b) soon(300);
  }
  /** Gửi ngay (VD trước khi kết thúc ca). Chờ tối đa ms. → true nếu xong */
  function flush(ms = 6000) {
    if (!canRun()) return Promise.resolve(false);
    clearTimeout(soonTimer);
    return Promise.race([run().then(() => info.level === 'ok'), new Promise(res => setTimeout(() => res(false), ms))]);
  }

  /** Trạng thái để vẽ chip: { level: ok|warn|bad|busy|idle, title, sub } */
  function status() {
    const at = info.at || ((readBase() || {}).at || 0), t = at ? VM.fmtTime(at) : '';
    if (!canRun()) return { level: 'idle', title: 'Chưa đồng bộ', sub: 'Chỉ dữ liệu trên máy này' };
    if (info.level === 'busy') return { level: 'busy', title: 'Đang đồng bộ…', sub: t ? 'Lần trước ' + t : 'Lần đầu có thể mất vài giây' };
    if (info.level === 'warn') return { level: 'warn', title: 'Ngoại tuyến', sub: info.pending ? `${info.pending} thay đổi chờ gửi` : 'Có mạng lại sẽ tự đồng bộ' };
    if (info.level === 'bad') return { level: 'bad', title: 'Lỗi đồng bộ', sub: info.error };
    if (sleeping) return { level: 'idle', title: 'Tạm nghỉ đồng bộ', sub: 'Không thao tác 10 phút · chạm để tiếp tục' + (t ? ' · lần trước ' + t : '') };
    if (info.level === 'ok') return { level: 'ok', title: 'Đã đồng bộ', sub: (t ? 'Lúc ' + t : '') + ' · các máy cùng cơ sở' };
    return at ? { level: 'ok', title: 'Đã đồng bộ', sub: 'Lúc ' + t } : { level: 'idle', title: 'Đồng bộ', sub: 'Đang chờ…' };
  }

  /** Máy này chưa tải xong lần nào từ máy chủ (vừa đăng nhập trên máy mới / sau khi đặt lại) và đang / sắp tải → dữ liệu chung (VD danh mục thuốc vay) chưa về kịp */
  const pulling = () => canRun() && !(info.at || (readBase() || {}).at) && info.level !== 'bad' && info.level !== 'warn';
  VM.sync = { start, run, soon, flush, rejoin, status, pulling, asleep: () => started && asleep(), IDLE, onChange: f => listeners.push(f), device, _hash: H };
})(window.VM);
