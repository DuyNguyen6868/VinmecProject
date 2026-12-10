// Cơ sở dữ liệu dùng chung cho toàn hệ thống: cơ sở (bệnh viện), tài khoản dược sĩ, phiên đăng nhập, danh mục thuốc.
//  - Có DATABASE_URL (hoặc POSTGRES_URL): Postgres trên Neon (Vercel Marketplace → Storage → Neon). Bản Vercel bắt buộc dùng cách này.
//  - Không có (npm run dev trên máy): file SQLite data/vinmec.db (node:sqlite có sẵn trong Node ≥ 22.13, không cần npm install).
// SQL viết một kiểu chạy được trên cả hai: tham số $1 $2…, TEXT / INTEGER, thời gian là chuỗi ISO (UTC), cờ là 0/1.
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCHEMA_VERSION = '4'; // 2 (23/11/2026): vai trò admin + bảng phân quyền theo cơ sở (facilities.perms); 3 (25/11/2026): đồng bộ dữ liệu giữa các máy (sync_head, sync_rows); 4 (10/12/2026): giá bán tới 3 chữ số thập phân (drug_units.price NUMERIC)

// Cơ sở mặc định. Chỉ OCP2 đang dùng được; các cơ sở khác bật sau khi có dữ liệu (npm run users -- facility --code … --enable).
export const FACILITIES = [
  ['OCP2', 'Vinmec OCP2', 1],
  ['TIMESCITY', 'Vinmec Times City', 0],
  ['CENTRALPARK', 'Vinmec Central Park', 0],
];

const DDL = [
  `CREATE TABLE IF NOT EXISTS facilities (
    code TEXT PRIMARY KEY, name TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, perms TEXT NOT NULL DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, facility TEXT NOT NULL REFERENCES facilities(code), username TEXT NOT NULL,
    name TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('admin', 'head', 'pharmacist')), title TEXT NOT NULL DEFAULT '', store TEXT NOT NULL DEFAULT 'Y001',
    pass_hash TEXT NOT NULL, must_change INTEGER NOT NULL DEFAULT 1, active INTEGER NOT NULL DEFAULT 1,
    failed INTEGER NOT NULL DEFAULT 0, locked_until TEXT, pass_changed_at TEXT, last_login_at TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE (facility, username))`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, facility TEXT NOT NULL,
    created_at TEXT NOT NULL, expires_at TEXT NOT NULL, ip TEXT NOT NULL DEFAULT '', ua TEXT NOT NULL DEFAULT '')`,
  `CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id)`,
  // Danh mục thuốc chung toàn hệ thống (thông tin gốc). Tồn kho / lô / HSD vẫn riêng từng nhà thuốc (trên máy).
  `CREATE TABLE IF NOT EXISTS drugs (
    id TEXT PRIMARY KEY, code TEXT NOT NULL, code_key TEXT NOT NULL UNIQUE, sap TEXT NOT NULL DEFAULT '', gtin TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL, strength TEXT NOT NULL DEFAULT '', ingredient TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL CHECK (category IN ('otc', 'supp', 'device', 'other')), grp TEXT NOT NULL DEFAULT '', store TEXT NOT NULL DEFAULT 'Y001',
    default_unit TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS drugs_gtin ON drugs (gtin)`,
  // Đơn vị tính của từng thuốc: factor = số ĐVT nhỏ nhất trong 1 đơn vị (ĐVT nhỏ nhất có factor 1), price = giá bán (đồng, tới 3 số lẻ)
  `CREATE TABLE IF NOT EXISTS drug_units (
    drug_id TEXT NOT NULL REFERENCES drugs(id) ON DELETE CASCADE, name TEXT NOT NULL,
    factor INTEGER NOT NULL CHECK (factor >= 1), price NUMERIC(16,3) NOT NULL CHECK (price >= 0), PRIMARY KEY (drug_id, name))`,
  // Nhật ký danh mục: ai thêm / sửa thuốc nào, lúc nào, từ cơ sở nào
  `CREATE TABLE IF NOT EXISTS drug_log (
    id TEXT PRIMARY KEY, drug_id TEXT NOT NULL, code TEXT NOT NULL, action TEXT NOT NULL, at TEXT NOT NULL,
    user_id TEXT NOT NULL, user_name TEXT NOT NULL, facility TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '')`,
  `CREATE INDEX IF NOT EXISTS drug_log_drug ON drug_log (drug_id)`,
  // Đếm số lần đăng nhập sai theo địa chỉ IP (chống dò mật khẩu)
  `CREATE TABLE IF NOT EXISTS throttle (k TEXT PRIMARY KEY, n INTEGER NOT NULL, reset_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS app_meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)`,
  // Đồng bộ dữ liệu nghiệp vụ giữa các máy cùng cơ sở (schema 3, 25/11/2026): mỗi đơn bán / dòng vay / hóa đơn / mặt hàng /
  // dòng nhật ký / khóa cài đặt là 1 dòng. rev tăng dần theo cơ sở (sync_head) → máy khác hỏi "có gì mới sau rev N".
  // num: tồn kho của mặt hàng (cộng dồn chênh lệch từ các máy, không ghi đè) hoặc giá trị bộ đếm mã (lấy số lớn nhất).
  // dev: máy tạo bản ghi; grp: mã vay / mã đơn để phát hiện 2 máy cấp trùng mã.
  `CREATE TABLE IF NOT EXISTS sync_head (facility TEXT PRIMARY KEY, rev INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS sync_rows (
    facility TEXT NOT NULL, coll TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, num INTEGER NOT NULL DEFAULT 0,
    deleted INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL, dev TEXT NOT NULL DEFAULT '', grp TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL, updated_by TEXT NOT NULL DEFAULT '', PRIMARY KEY (facility, coll, id))`,
  `CREATE INDEX IF NOT EXISTS sync_rows_rev ON sync_rows (facility, rev)`,
  `CREATE INDEX IF NOT EXISTS sync_rows_grp ON sync_rows (facility, coll, grp)`,
];

export const now = () => new Date().toISOString();
export const newId = prefix => prefix + crypto.randomBytes(12).toString('base64url');
const bad = (status, message) => Object.assign(new Error(message), { status });

let ready = null;
/** Mở kết nối (một lần cho mỗi tiến trình) + tạo bảng nếu chưa có. → { kind, all(q, p), run(q, p), tx([[q, p], …]) } */
export function db() {
  if (!ready) ready = open().catch(e => { ready = null; throw e; });
  return ready;
}

async function open() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  const d = url ? await openPg(url) : await openSqlite();
  await migrate(d);
  return d;
}

async function openPg(url) {
  let neon;
  try { ({ neon } = await import('@neondatabase/serverless')); }
  catch { throw bad(503, 'Thiếu thư viện @neondatabase/serverless – chạy npm install (bản Vercel tự cài).'); }
  const sql = neon(url);
  return {
    kind: 'postgres',
    all: (q, p = []) => sql.query(q, p),
    run: async (q, p = []) => { await sql.query(q, p); },
    tx: list => sql.transaction(list.map(([q, p = []]) => sql.query(q, p))),
  };
}

async function openSqlite() {
  if (process.env.VERCEL) throw bad(503, 'Máy chủ chưa có cơ sở dữ liệu: thêm Neon (Vercel → Storage) để có biến DATABASE_URL, rồi deploy lại.');
  let DatabaseSync;
  try { ({ DatabaseSync } = await import('node:sqlite')); }
  catch { throw bad(503, `Node ${process.version} chưa có SQLite – cài Node.js ≥ 22.13, hoặc đặt DATABASE_URL trong .env.`); }
  const file = process.env.SQLITE_FILE || path.join(ROOT, 'data', 'vinmec.db');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const s = new DatabaseSync(file);
  s.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  // node:sqlite chỉ gán tham số "?" theo vị trí → $1 $2 $1 thành ? ? ? với mảng [p0, p1, p0]; true/false → 1/0; undefined → NULL
  const cache = new Map();
  const conv = q => {
    if (!cache.has(q)) { const order = []; const text = q.replace(/\$(\d+)/g, (_, n) => { order.push(+n - 1); return '?'; }); cache.set(q, { stmt: s.prepare(text), order }); }
    return cache.get(q);
  };
  const call = (how, q, p = []) => {
    const { stmt, order } = conv(q);
    return stmt[how](...order.map(i => { const v = p[i]; return v === undefined ? null : typeof v === 'boolean' ? +v : v; }));
  };
  const run = (q, p) => call('run', q, p);
  return {
    kind: 'sqlite', file,
    all: async (q, p) => call('all', q, p),
    run: async (q, p = []) => { run(q, p); },
    exec: async q => { s.exec(q); },
    tx: async list => {
      s.exec('BEGIN IMMEDIATE');
      try { for (const [q, p] of list) run(q, p); s.exec('COMMIT'); }
      catch (e) { s.exec('ROLLBACK'); throw e; }
    },
  };
}

async function migrate(d) {
  try {
    const r = await d.all(`SELECT v FROM app_meta WHERE k = 'schema'`);
    if (r[0] && r[0].v === SCHEMA_VERSION) return;
  } catch { /* bảng chưa có → tạo */ }
  for (const q of DDL) await d.run(q);
  await upgrade(d);
  const t = now();
  for (const [code, name, enabled] of FACILITIES) await d.run(`INSERT INTO facilities (code, name, enabled, created_at) VALUES ($1, $2, $3, $4) ON CONFLICT (code) DO NOTHING`, [code, name, enabled, t]);
  await d.run(`INSERT INTO app_meta (k, v) VALUES ('schema', $1) ON CONFLICT (k) DO UPDATE SET v = excluded.v`, [SCHEMA_VERSION]);
}

// Nâng CSDL đã có từ schema 1 (CREATE TABLE IF NOT EXISTS không sửa bảng cũ). Chạy lại nhiều lần vẫn an toàn.
async function upgrade(d) {
  if (d.kind === 'postgres') {
    await d.run(`ALTER TABLE facilities ADD COLUMN IF NOT EXISTS perms TEXT NOT NULL DEFAULT ''`);
    await d.run(`ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check`);
    await d.run(`ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'head', 'pharmacist'))`);
    // schema 4: INTEGER → NUMERIC(16,3) để giữ giá lẻ (VD 96377.125). Giá cũ là số nguyên nên đổi kiểu không mất gì; đã là numeric thì bỏ qua.
    const t = await d.all(`SELECT data_type FROM information_schema.columns WHERE table_name = 'drug_units' AND column_name = 'price'`);
    if (t[0] && t[0].data_type !== 'numeric') await d.run(`ALTER TABLE drug_units ALTER COLUMN price TYPE NUMERIC(16,3)`);
    return;
  }
  // SQLite: cột INTEGER cũ vẫn lưu được số lẻ (kiểu REAL), không cần dựng lại bảng drug_units.
  const cols = await d.all(`PRAGMA table_info(facilities)`);
  if (!cols.some(c => c.name === 'perms')) await d.run(`ALTER TABLE facilities ADD COLUMN perms TEXT NOT NULL DEFAULT ''`);
  // SQLite không sửa được CHECK → dựng lại bảng users (giữ nguyên id nên sessions vẫn trỏ đúng)
  const sql = ((await d.all(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'`))[0] || {}).sql || '';
  if (sql && !sql.includes("'admin'")) {
    const ddl = DDL.find(q => q.includes('CREATE TABLE IF NOT EXISTS users')).replace('IF NOT EXISTS users', 'users_v2');
    await d.exec(`PRAGMA foreign_keys = OFF; BEGIN IMMEDIATE;
      ${ddl};
      INSERT INTO users_v2 (id, facility, username, name, role, title, store, pass_hash, must_change, active, failed, locked_until, pass_changed_at, last_login_at, created_at, updated_at)
        SELECT id, facility, username, name, role, title, store, pass_hash, must_change, active, failed, locked_until, pass_changed_at, last_login_at, created_at, updated_at FROM users;
      DROP TABLE users; ALTER TABLE users_v2 RENAME TO users;
      COMMIT; PRAGMA foreign_keys = ON;`);
  }
}
