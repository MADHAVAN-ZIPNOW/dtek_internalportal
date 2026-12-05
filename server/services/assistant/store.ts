/** Per-person limits for the Claude assistant, kept in memory (one Render instance): questions per day and one running question at a time. */
type Slot = { day: string; asked: number; busy: boolean };
const g = globalThis as unknown as { __assistant?: Map<string, Slot> };
const slots = (g.__assistant ??= new Map<string, Slot>());

export const DAILY_LIMIT = Math.max(1, Number(process.env.ASSISTANT_DAILY_LIMIT) || 30);
const today = () => new Date().toISOString().slice(0, 10);
const slot = (uid: string) => {
  let s = slots.get(uid);
  if (!s) slots.set(uid, (s = { day: today(), asked: 0, busy: false }));
  if (s.day !== today()) { s.day = today(); s.asked = 0; }
  return s;
};
export const usage = (uid: string) => { const s = slot(uid); return { asked: s.asked, limit: DAILY_LIMIT, left: Math.max(0, DAILY_LIMIT - s.asked) }; };

/** Reserve one question: refused (with a reason) over the daily limit or while another is still running. */
export function begin(uid: string): { ok: true } | { ok: false; reason: string } {
  const s = slot(uid);
  if (s.busy) return { ok: false, reason: "Your previous question is still being answered. Please wait a moment." };
  if (s.asked >= DAILY_LIMIT) return { ok: false, reason: `You have used today's ${DAILY_LIMIT} questions. Try again tomorrow.` };
  s.busy = true; s.asked++;
  return { ok: true };
}
export const end = (uid: string) => { slot(uid).busy = false; };
