// /api/admin – quản lý tài khoản + phân quyền của MỘT cơ sở (cơ sở của người đang đăng nhập), ngay trong app.
//   GET                                                   → { users:[…], perms:{head,pharmacist}, features, roles, me }
//   POST { action: 'add', username, name, role, title, store } → { user, password }  (mật khẩu tạm – chỉ trả về MỘT lần)
//   POST { action: 'reset', id }                          → { password }   mật khẩu tạm mới, mở khóa, đăng xuất mọi máy của người đó
//   POST { action: 'active', id, on }                     → khóa / mở tài khoản (khóa → đăng xuất mọi máy)
//   POST { action: 'edit', id, name, title, store, role } → sửa thông tin / vai trò (đổi vai trò → người đó đăng nhập lại)
//   POST { action: 'perms', perms: { head:[…], pharmacist:[…] } } → lưu bảng phân quyền (CHỈ Quản trị)
// Quyền: cần 'users'. Chỉ Quản trị tạo / sửa / khóa tài khoản Quản trị, đặt vai trò Quản trị và sửa bảng phân quyền.
// Không ai tự khóa / tự hạ vai trò của chính mình (tránh cơ sở mất người quản trị).
import { json, fail, check } from './_lib.js';
import { db, now, newId } from './_db.js';
import { requireUser, hashPassword, tempPassword, normUser, clearLoginLocks } from './_auth.js';
import { FEATURES, FEATURE_IDS, ROLES, ROLE_IDS, PERMS_V, permTable } from './_perms.js';

const str = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const STORE_RE = /^[A-Z0-9]{2,10}$/;

// Mỗi thao tác quản trị ghi 1 dòng Nhật ký (bảng sync_rows, coll 'audit') → hiện trong Khác → Sao lưu → Nhật ký ở mọi máy của cơ sở.
// Trước 30/11/2026 chỉ có console.log (log Vercel tự mất): Trưởng khoa đặt lại MK của Dược sĩ rồi đăng nhập thay mà không để lại dấu vết.
async function audit(d, me, action, ref, detail) {
  const t = now(), id = newId('srv_');
  const entry = { id, at: t, userId: String(me.username).toUpperCase(), user: me.name || me.username, action, entity: 'Tài khoản', ref, detail };
  await d.tx([
    [`INSERT INTO sync_head (facility, rev) VALUES ($1, 0) ON CONFLICT (facility) DO NOTHING`, [me.facility]],
    [`UPDATE sync_head SET rev = rev + 1 WHERE facility = $1`, [me.facility]],
    [`INSERT INTO sync_rows (facility, coll, id, data, num, deleted, rev, dev, grp, updated_at, updated_by)
      VALUES ($1, 'audit', $2, $3, 0, 0, (SELECT rev FROM sync_head WHERE facility = $1), 'server', '', $4, $5)`, [me.facility, id, JSON.stringify(entry), t, me.username]],
  ]);
}
const who = u => `${u.username} (${u.name})`;

const row = u => ({
  id: u.id, username: u.username, name: u.name, role: u.role, title: u.title, store: u.store, active: !!+u.active,
  mustChange: !!+u.must_change, locked: !!(u.locked_until && u.locked_until > now()), lastLoginAt: u.last_login_at || '', createdAt: u.created_at,
});

async function list(d, me) {
  const users = await d.all(`SELECT * FROM users WHERE facility = $1 ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'head' THEN 1 ELSE 2 END, username`, [me.facility]);
  return {
    users: users.map(row), perms: permTable(me.facility_perms),
    features: FEATURES.map(([id, label, group, desc]) => ({ id, label, group, desc })),
    roles: ROLE_IDS.map(id => ({ id, ...ROLES[id] })),
    me: { id: me.id, admin: me.role === 'admin' },
  };
}

export async function GET(req) {
  const r = await requireUser(req, { perm: 'users' });
  if (r.res) return r.res;
  try { return json(await list(await db(), r.user)); }
  catch (e) { console.error('admin', e); return fail(500, 'Không đọc được danh sách tài khoản.'); }
}

export async function POST(req) {
  const badReq = check(req, 50_000);
  if (badReq) return badReq;
  if (!/^application\/json/i.test(req.headers.get('content-type') || '')) return fail(415, 'Dữ liệu phải là JSON.');
  const r = await requireUser(req, { perm: 'users' });
  if (r.res) return r.res;
  let body;
  try { body = await req.json(); } catch { return fail(400, 'Dữ liệu gửi lên không phải JSON.'); }
  const me = r.user, isAdmin = me.role === 'admin';
  try {
    const d = await db(), t = now();
    // Tài khoản cùng cơ sở (không sửa được tài khoản cơ sở khác dù biết id)
    const target = async () => {
      const u = (await d.all(`SELECT * FROM users WHERE id = $1 AND facility = $2`, [str(body.id, 64), me.facility]))[0];
      if (!u) throw Object.assign(new Error('Không tìm thấy tài khoản này ở cơ sở của bạn.'), { status: 404 });
      if (u.role === 'admin' && !isAdmin) throw Object.assign(new Error('Chỉ Quản trị được sửa tài khoản Quản trị.'), { status: 403 });
      return u;
    };
    const roleOk = role => {
      if (!ROLE_IDS.includes(role)) return 'Vai trò không hợp lệ.';
      if (role === 'admin' && !isAdmin) return 'Chỉ Quản trị được cấp vai trò Quản trị.';
      return '';
    };
    switch (body && body.action) {
      case 'add': {
        const username = normUser(body.username), name = str(body.name, 80), role = str(body.role, 20) || 'pharmacist';
        const store = str(body.store, 10).toUpperCase() || 'Y001';
        if (!/^[a-z0-9._-]{2,64}$/.test(username)) return fail(400, 'Tên đăng nhập 2–64 ký tự, chỉ gồm chữ không dấu, số, dấu . _ - (VD mã nhân viên DS01).');
        if (!name) return fail(400, 'Nhập họ tên.');
        const why = roleOk(role); if (why) return fail(403, why);
        if (!STORE_RE.test(store)) return fail(400, 'Mã kho không hợp lệ (VD Y001).');
        if ((await d.all(`SELECT id FROM users WHERE facility = $1 AND username = $2`, [me.facility, username]))[0]) return fail(409, `Đã có tài khoản ${username}. Dùng "Đặt lại mật khẩu" nếu người đó quên mật khẩu.`);
        const pw = tempPassword(), id = newId('u_');
        await d.run(`INSERT INTO users (id, facility, username, name, role, title, store, pass_hash, must_change, active, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 1, 1, $9, $9)`,
          [id, me.facility, username, name, role, str(body.title, 60) || ROLES[role].title, store, await hashPassword(pw), t]);
        const u = (await d.all(`SELECT * FROM users WHERE id = $1`, [id]))[0];
        await audit(d, me, 'Tạo tài khoản', username, `${who(u)} · vai trò ${ROLES[role].label}`);
        return json({ user: row(u), password: pw });
      }
      case 'reset': {
        const u = await target(), pw = tempPassword();
        if (u.id === me.id) return fail(400, 'Đổi mật khẩu của chính mình ở Kết thúc ca → Đổi mật khẩu.');
        await d.run(`UPDATE users SET pass_hash = $1, must_change = 1, failed = 0, locked_until = NULL, updated_at = $2 WHERE id = $3`, [await hashPassword(pw), t, u.id]);
        await d.run(`DELETE FROM sessions WHERE user_id = $1`, [u.id]);
        await clearLoginLocks(me.facility, u.username);
        await audit(d, me, 'Đặt lại mật khẩu', u.username, `${me.username} đặt lại mật khẩu của ${who(u)} – mọi máy của người đó bị đăng xuất`);
        return json({ password: pw });
      }
      case 'active': {
        const u = await target(), on = !!body.on;
        if (u.id === me.id && !on) return fail(400, 'Không tự khóa tài khoản của chính mình.');
        await d.run(`UPDATE users SET active = $1, failed = 0, locked_until = NULL, updated_at = $2 WHERE id = $3`, [on ? 1 : 0, t, u.id]);
        if (!on) await d.run(`DELETE FROM sessions WHERE user_id = $1`, [u.id]);
        else await clearLoginLocks(me.facility, u.username);
        await audit(d, me, on ? 'Mở khóa tài khoản' : 'Khóa tài khoản', u.username, who(u));
        return json({ user: row({ ...u, active: on ? 1 : 0, failed: 0, locked_until: null }) });
      }
      case 'edit': {
        const u = await target(), name = str(body.name, 80) || u.name, role = str(body.role, 20) || u.role;
        const store = (str(body.store, 10) || u.store).toUpperCase(), title = body.title === undefined ? u.title : str(body.title, 60);
        if (role !== u.role) {
          const why = roleOk(role); if (why) return fail(403, why);
          if (u.id === me.id) return fail(400, 'Không tự đổi vai trò của chính mình – nhờ một Quản trị khác.');
        }
        if (!STORE_RE.test(store)) return fail(400, 'Mã kho không hợp lệ (VD Y001).');
        await d.run(`UPDATE users SET name = $1, role = $2, title = $3, store = $4, updated_at = $5 WHERE id = $6`, [name, role, title, store, t, u.id]);
        if (role !== u.role) await d.run(`DELETE FROM sessions WHERE user_id = $1`, [u.id]); // quyền mới áp dụng từ lần đăng nhập sau
        const diff = [name !== u.name && `tên → ${name}`, role !== u.role && `vai trò ${u.role} → ${role}`, title !== u.title && `chức danh → ${title}`, store !== u.store && `kho → ${store}`].filter(Boolean);
        if (diff.length) await audit(d, me, 'Sửa tài khoản', u.username, `${who(u)}: ${diff.join(', ')}`);
        return json({ user: row({ ...u, name, role, title, store }) });
      }
      case 'perms': {
        if (!isAdmin) return fail(403, 'Chỉ Quản trị được sửa bảng phân quyền.');
        const p = body.perms || {}, out = {};
        for (const role of ['head', 'pharmacist']) {
          if (!Array.isArray(p[role])) return fail(400, 'Bảng phân quyền không hợp lệ.');
          out[role] = FEATURE_IDS.filter(f => p[role].includes(f));
        }
        await d.run(`UPDATE facilities SET perms = $1 WHERE code = $2`, [JSON.stringify({ ...out, v: PERMS_V }), me.facility]);
        const label = id => (FEATURES.find(f => f[0] === id) || [id, id])[1];
        await audit(d, me, 'Sửa phân quyền', me.facility, `Trưởng khoa: ${out.head.map(label).join(', ') || '(không)'} · Dược sĩ: ${out.pharmacist.map(label).join(', ') || '(không)'}`);
        return json({ perms: out });
      }
      default: return fail(400, 'Thao tác không hợp lệ.');
    }
  } catch (e) {
    if (!e.status) console.error('admin', e);
    return fail(e.status || 500, e.status ? e.message : 'Lỗi máy chủ. Thử lại sau ít phút.');
  }
}
