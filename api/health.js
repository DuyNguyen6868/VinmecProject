// GET /api/health → nhà cung cấp AI nào đã có khóa, mô hình nào đang dùng (không lộ khóa).
//   { ok, ready, providers: { openai: { label, ready, ocr: [...], stt: [...] }, gemini…, qwen…, local: { …, online } }, defaults: { ocr, stt } }
// local.online: máy chủ AI trên máy (npm run ai) có đang chạy không – hỏi nhanh /models, chờ tối đa 1,5 giây.
import { json } from './_lib.js';
import { summary } from './_providers.js';

async function localOnline() {
  const base = (process.env.LOCAL_AI_URL || '').trim().replace(/\/+$/, '');
  if (!base) return false;
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 1500);
  try { return (await fetch(base + '/models', { signal: ac.signal })).ok; } catch { return false; } finally { clearTimeout(t); }
}

export async function GET() {
  const s = summary();
  if (s.providers.local?.ready) s.providers.local.online = await localOnline();
  return json({ ok: true, ready: !!(s.defaults.ocr || s.defaults.stt), ...s });
}
