// GET /api/health → nhà cung cấp AI nào đã có khóa, mô hình nào đang dùng (không lộ khóa).
//   Chưa đăng nhập: chỉ { ok, ready } (đủ để kiểm tra máy chủ sống – 30/11/2026, kịch bản C2: trước đây ai trên Internet cũng xem được
//   danh sách nhà cung cấp / mô hình và mỗi lượt gọi lại hỏi tiếp máy chủ AI trên máy).
//   Đã đăng nhập: { ok, ready, providers: { openai: { label, ready, ocr: [...], stt: [...] }, gemini…, qwen…, local: { …, online } }, defaults: { ocr, stt } }
// local.online: máy chủ AI trên máy (npm run ai) có đang chạy không – hỏi nhanh /models, chờ tối đa 1,5 giây.
import { json } from './_lib.js';
import { summary } from './_providers.js';
import { sessionUser } from './_auth.js';

async function localOnline() {
  const base = (process.env.LOCAL_AI_URL || '').trim().replace(/\/+$/, '');
  if (!base) return false;
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 1500);
  try { return (await fetch(base + '/models', { signal: ac.signal })).ok; } catch { return false; } finally { clearTimeout(t); }
}

export async function GET(req) {
  const s = summary(), ready = !!(s.defaults.ocr || s.defaults.stt);
  let u = null;
  try { u = req && await sessionUser(req); } catch { }
  if (!u) return json({ ok: true, ready });
  if (s.providers.local?.ready) s.providers.local.online = await localOnline();
  return json({ ok: true, ready, ...s });
}
