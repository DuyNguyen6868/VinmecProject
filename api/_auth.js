// Đăng nhập: băm mật khẩu (scrypt), phiên đăng nhập (cookie HttpOnly, máy chủ giữ bản băm SHA-256 của mã phiên),
// khóa tài khoản / IP khi sai nhiều lần, kiểm tra quyền cho mọi API cần đăng nhập.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { db, now } from './_db.js';
import { fail } from './_lib.js';
import { permsOf, ROLES } from './_perms.js';

const scrypt = promisify(crypto.scrypt);
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const SESSION_HOURS = 12;            // một ca làm việc; hết hạn thì đăng nhập lại
// Không thao tác: trình duyệt tự khóa sau 15 phút (app.js IDLE_MIN) và xóa phiên. Máy chủ chốt chặn thêm: phiên không có
// lượt gọi nào trong 20 phút thì hết hạn (máy gập nắp / tắt trình duyệt không kịp khóa, cookie bị lấy cắp). Lệch 5 phút
// so với 15 để máy chủ không bao giờ cắt trước khi trình duyệt khóa (app đang dùng gọi máy chủ ít nhất mỗi 15 giây).
export const SESSION_IDLE_MIN = 20;
export const MAX_FAILED = 5;                // sai 5 lần liền → khóa tài khoản
export const LOCK_MINUTES = 15;
export const IP_MAX_FAILED = 20;            // một địa chỉ IP sai 20 lần / 15 phút → tạm chặn
const IP_WINDOW_MIN = 15;

// ---------- mật khẩu ----------
export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(String(pw).normalize('NFC'), salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}
export async function verifyPassword(pw, stored) {
  const [alg, N, r, p, salt, hash] = String(stored || '').split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const want = Buffer.from(hash, 'base64');
  const got = await scrypt(String(pw).normalize('NFC'), Buffer.from(salt, 'base64'), want.length, { N: +N, r: +r, p: +p, maxmem: SCRYPT.maxmem });
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
// Băm giả khi không có tài khoản → thời gian trả lời như nhau, không dò được tên đăng nhập nào tồn tại
let dummy = null;
export async function burnTime(pw) { dummy = dummy || await hashPassword('vm-dummy-' + crypto.randomUUID()); await verifyPassword(pw, dummy); }

/** Chính sách mật khẩu. Trả về câu lỗi tiếng Việt, hoặc '' nếu đạt. */
export function passwordProblem(pw, username = '') {
  const s = String(pw || '');
  if (s.length < 8) return 'Mật khẩu cần ít nhất 8 ký tự.';
  if (s.length > 128) return 'Mật khẩu dài quá 128 ký tự.';
  if (!/[A-Za-zÀ-ỹ]/.test(s) || !/\d/.test(s)) return 'Mật khẩu cần có cả chữ và số.';
  if (username && s.toLowerCase().includes(String(username).toLowerCase())) return 'Mật khẩu không được chứa tên đăng nhập.';
  if (/^(.)\1+$/.test(s) || /^(12345678|password|matkhau|vinmec)/i.test(s)) return 'Mật khẩu quá dễ đoán.';
  return '';
}
/** Mật khẩu tạm (cấp cho tài khoản mới / khi đặt lại), dễ đọc: bỏ 0/O, 1/l/I */
export function tempPassword() {
  const A = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ', D = '23456789', all = A + D;
  const pick = set => set[crypto.randomInt(set.length)];
  const out = [pick(A), pick(D), ...Array.from({ length: 8 }, () => pick(all))];
  for (let i = out.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out.join('');
}

export const normCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 32);
export const normUser = s => String(s || '').trim().toLowerCase().replace(/\s+/g, '').slice(0, 64);

// ---------- yêu cầu HTTP ----------
export function clientIp(req) {
  return (req.headers.get('x-real-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0] || 'local').trim().slice(0, 64);
}
const isHttps = req => (req.headers.get('x-forwarded-proto') || new URL(req.url).protocol.replace(':', '')) === 'https';
// https: tiền tố __Host- (bắt buộc Secure, Path=/, không Domain) → trang con / tên miền khác không ghi đè được cookie
const cookieName = req => isHttps(req) ? '__Host-vm_sid' : 'vm_sid';
export function sessionCookie(req, token, maxAgeSec) {
  return `${cookieName(req)}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSec}${isHttps(req) ? '; Secure' : ''}`;
}
export const clearCookie = req => sessionCookie(req, '', 0);
function readToken(req) {
  const name = cookieName(req);
  for (const part of (req.headers.get('cookie') || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) { const v = part.slice(i + 1).trim(); return /^[A-Za-z0-9_-]{40,64}$/.test(v) ? v : ''; }
  }
  return '';
}
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

// ---------- phiên ----------
export async function createSession(req, user) {
  const d = await db(), token = crypto.randomBytes(32).toString('base64url'), t = now();
  const exp = new Date(Date.now() + SESSION_IDLE_MIN * 6e4).toISOString(); // trượt theo mỗi lượt gọi (sessionUser), tối đa SESSION_HOURS
  await d.run(`DELETE FROM sessions WHERE expires_at < $1`, [t]); // dọn phiên hết hạn
  await d.run(`INSERT INTO sessions (id, user_id, facility, created_at, expires_at, ip, ua) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [sha(token), user.id, user.facility, t, exp, clientIp(req), (req.headers.get('user-agent') || '').slice(0, 200)]);
  return { cookie: sessionCookie(req, token, SESSION_HOURS * 3600), expiresAt: exp };
}
export async function destroySession(req) {
  const token = readToken(req);
  if (token) await (await db()).run(`DELETE FROM sessions WHERE id = $1`, [sha(token)]);
}
export async function dropOtherSessions(userId, keepReq) {
  const token = keepReq && readToken(keepReq);
  await (await db()).run(`DELETE FROM sessions WHERE user_id = $1 AND id <> $2`, [userId, token ? sha(token) : '']);
}

/** Người đang đăng nhập (đọc từ cookie) hoặc null. Tài khoản bị khóa / cơ sở bị tắt / phiên hết hạn → null. */
export async function sessionUser(req) {
  const token = readToken(req);
  if (!token) return null;
  const d = await db();
  const rows = await d.all(`SELECT s.id AS sid, s.expires_at, s.created_at AS s_created, u.*, f.name AS facility_name, f.enabled AS facility_enabled, f.perms AS facility_perms
    FROM sessions s JOIN users u ON u.id = s.user_id JOIN facilities f ON f.code = u.facility WHERE s.id = $1`, [sha(token)]);
  const u = rows[0];
  if (!u) return null;
  if (u.expires_at < now() || !+u.active || !+u.facility_enabled) { await d.run(`DELETE FROM sessions WHERE id = $1`, [u.sid]); return null; }
  // Gia hạn trượt: hạn mới = bây giờ + SESSION_IDLE_MIN, không quá SESSION_HOURS kể từ lúc đăng nhập.
  // Chỉ ghi khi hạn đổi ≥ 1 phút → mỗi phiên tối đa ~1 lần ghi / phút (bớt tải Neon). Phiên cũ (hạn 12 giờ) cũng rút về 20 phút.
  const cap = new Date(u.s_created).getTime() + SESSION_HOURS * 36e5;
  const want = Math.min(cap, Date.now() + SESSION_IDLE_MIN * 6e4);
  if (Math.abs(want - new Date(u.expires_at).getTime()) >= 6e4) await d.run(`UPDATE sessions SET expires_at = $1 WHERE id = $2`, [new Date(want).toISOString(), u.sid]);
  return u;
}

/** Thông tin gửi về trình duyệt (không có băm mật khẩu) */
export const publicUser = u => ({
  id: u.username.toUpperCase(), username: u.username, name: u.name, role: u.role, title: u.title, store: u.store,
  facility: u.facility, facilityName: u.facility_name || '', head: u.role === 'head', admin: u.role === 'admin',
  roleLabel: (ROLES[u.role] || ROLES.pharmacist).label, perms: permsOf(u.role, u.facility_perms), mustChange: !!+u.must_change,
});
export const can = (u, perm) => permsOf(u.role, u.facility_perms).includes(perm);

/**
 * Bắt buộc đăng nhập. Trả về { user } hoặc { res } (Response lỗi cần trả ngay).
 * opt.perm: cần quyền chức năng (xem _perms.js). opt.admin: chỉ Quản trị. opt.allowMustChange: cho phép khi chưa đổi mật khẩu tạm (chỉ dùng cho API đổi mật khẩu).
 */
export async function requireUser(req, opt = {}) {
  let u;
  try { u = await sessionUser(req); } catch (e) { return { res: fail(e.status || 500, e.message) }; }
  if (!u) return { res: fail(401, 'Phiên đăng nhập đã hết hạn hoặc chưa đăng nhập. Hãy đăng nhập lại.') };
  if (+u.must_change && !opt.allowMustChange) return { res: fail(403, 'Cần đổi mật khẩu tạm trước khi dùng app.') };
  if (opt.admin && u.role !== 'admin') return { res: fail(403, 'Chỉ Quản trị được thực hiện thao tác này.') };
  if (opt.perm && !can(u, opt.perm)) return { res: fail(403, 'Tài khoản của bạn chưa được cấp quyền cho chức năng này. Nhờ Quản trị cấp quyền.') };
  return { user: u };
}

// ---------- bộ đếm theo cửa sổ thời gian (bảng throttle) ----------
/** Cộng 1 vào bộ đếm k (cửa sổ windowMin phút tính từ lần đầu). → { n, resetAt } sau khi cộng */
export async function bump(k, windowMin) {
  const d = await db(), t = now(), reset = new Date(Date.now() + windowMin * 6e4).toISOString();
  await d.run(`INSERT INTO throttle (k, n, reset_at) VALUES ($1, 1, $2) ON CONFLICT (k) DO UPDATE SET
      n = CASE WHEN throttle.reset_at < $3 THEN 1 ELSE throttle.n + 1 END,
      reset_at = CASE WHEN throttle.reset_at < $3 THEN $2 ELSE throttle.reset_at END`, [k, reset, t]);
  const r = (await d.all(`SELECT n, reset_at FROM throttle WHERE k = $1`, [k]))[0] || {};
  return { n: +r.n || 0, resetAt: r.reset_at || reset };
}
/** Giá trị bộ đếm còn hiệu lực (0 nếu đã hết cửa sổ) */
async function counter(k) {
  const r = (await (await db()).all(`SELECT n, reset_at FROM throttle WHERE k = $1`, [k]))[0];
  return r && r.reset_at > now() ? { n: +r.n, resetAt: r.reset_at } : { n: 0, resetAt: '' };
}
const minutesLeft = iso => Math.max(1, Math.ceil((new Date(iso) - Date.now()) / 6e4));

// ---------- chống dò mật khẩu theo IP ----------
export async function ipBlocked(req) { return (await counter('ip:' + clientIp(req))).n >= IP_MAX_FAILED; }
export async function ipFailed(req) { await bump('ip:' + clientIp(req), IP_WINDOW_MIN); }

// ---------- khóa đăng nhập theo (tài khoản, máy) – 30/11/2026, kịch bản A4 của tools/attack-test.mjs ----------
// Trước: sai 5 lần → khóa CẢ tài khoản 15 phút → người ngoài biết mã cơ sở + tên đăng nhập (TK01, DS01… dễ đoán) khóa được cả khoa;
// tài khoản có thật trả 423, tên không có luôn trả 401 → dò được tên nào tồn tại.
// Giờ: sai 5 lần chỉ khóa tài khoản đó TỪ IP ĐÓ (dược sĩ ở quầy vẫn vào được). Chống dò từ nhiều IP: 50 lần sai / giờ cho một tài khoản
// → khóa với mọi máy CHƯA TỪNG đăng nhập đúng tài khoản đó (máy quầy quen vẫn vào). Tên không tồn tại cũng đếm y hệt → không dò được tên.
export const ACCT_MAX_FAILED = 50;
const ACCT_WINDOW_MIN = 60, TRUST_DAYS = 30;
export function loginKeys(code, uname, req) {
  const a = `${code}/${uname}`, ip = clientIp(req);
  return { pair: `lf:${a}:${ip}`, acct: `lg:${a}`, trust: `ok:${a}:${ip}` };
}
/** Đang bị khóa đăng nhập từ máy này? → số phút còn lại, 0 = không khóa */
export async function loginLocked(k) {
  const p = await counter(k.pair);
  if (p.n >= MAX_FAILED) return minutesLeft(p.resetAt);
  const a = await counter(k.acct);
  if (a.n >= ACCT_MAX_FAILED && !(await counter(k.trust)).n) return minutesLeft(a.resetAt);
  return 0;
}
/** Ghi 1 lần sai. → số lần sai liên tiếp của (tài khoản, máy này) */
export async function loginFailed(req, k, userId) {
  const p = await bump(k.pair, LOCK_MINUTES), a = await bump(k.acct, ACCT_WINDOW_MIN);
  await ipFailed(req);
  // Quản trị thấy "đang khóa" trong danh sách tài khoản khi bị dò từ nhiều máy
  if (userId && a.n === ACCT_MAX_FAILED) await (await db()).run(`UPDATE users SET locked_until = $1 WHERE id = $2`, [a.resetAt, userId]);
  return p.n;
}
/** Đăng nhập đúng: xóa khóa của máy này, nhớ máy này là máy quen của tài khoản (30 ngày), dọn bộ đếm đã hết hạn */
export async function loginOk(k) {
  const d = await db();
  await d.run(`DELETE FROM throttle WHERE k = $1 OR reset_at < $2`, [k.pair, now()]);
  await d.run(`INSERT INTO throttle (k, n, reset_at) VALUES ($1, 1, $2) ON CONFLICT (k) DO UPDATE SET n = 1, reset_at = excluded.reset_at`,
    [k.trust, new Date(Date.now() + TRUST_DAYS * 864e5).toISOString()]);
}
/** Quản trị đặt lại mật khẩu / mở khóa → bỏ mọi khóa đăng nhập của tài khoản */
export async function clearLoginLocks(code, uname) {
  const a = `${code}/${uname}`;
  await (await db()).run(`DELETE FROM throttle WHERE k = $1 OR k LIKE $2`, [`lg:${a}`, `lf:${a}:%`]);
}

// ---------- giới hạn lượt gọi AI theo người dùng (30/11/2026, kịch bản B3) ----------
// Khóa AI tính tiền theo lần gọi: 1 tài khoản (hoặc người lấy được phiên) gọi vòng lặp api/ocr sẽ đốt tiền không giới hạn.
// Mặc định 300 lần đọc hóa đơn / giờ (quét hàng loạt tối đa 40 file / lần) và 600 lần nói / giờ cho mỗi tài khoản; đổi bằng biến môi trường.
const AI_LIMIT = { ocr: () => +process.env.AI_OCR_PER_HOUR || 300, stt: () => +process.env.AI_STT_PER_HOUR || 600 };
/** Còn lượt gọi AI không (đã tính lượt này)? → null nếu được, Response 429 nếu hết */
export async function aiQuota(user, kind) {
  const r = await bump(`ai:${kind}:${user.id}`, 60);
  if (r.n <= AI_LIMIT[kind]()) return null;
  return fail(429, `Đã dùng hết ${AI_LIMIT[kind]()} lượt ${kind === 'ocr' ? 'đọc hóa đơn' : 'nhận giọng nói'} bằng AI trong 1 giờ. Thử lại sau ${minutesLeft(r.resetAt)} phút.`);
}
