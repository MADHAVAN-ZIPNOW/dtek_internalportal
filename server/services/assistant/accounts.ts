/**
 * Which Claude account the assistant uses (same idea as Team-Pulse's shared accounts):
 *  - the accounts live ONLY in server settings: SHARED_CLAUDE_TOKENS="Abinaya=sk-ant-...;Monika=sk-ant-..." (and CLAUDE_CODE_OAUTH_TOKEN as "Default")
 *  - an admin (settings.manage) picks which one everybody's questions use; only the NAME of the pick is saved (system setting), never a token
 *  - tokens are never sent to a browser or logged.
 */
import { db } from "@/lib/db";

const KEY = "assistant.account";
export function pool(): { label: string; token: string }[] {
  const out: { label: string; token: string }[] = [];
  for (const part of (process.env.SHARED_CLAUDE_TOKENS || "").split(";")) {
    const i = part.indexOf("=");
    const label = part.slice(0, i).trim(), token = part.slice(i + 1).trim();
    if (i > 0 && label && /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(token) && !out.some((o) => o.label === label)) out.push({ label, token });
  }
  const single = (process.env.CLAUDE_CODE_OAUTH_TOKEN || "").trim();
  if (single && !out.some((o) => o.label === "Default")) out.push({ label: "Default", token: single });
  return out;
}
export const labels = () => pool().map((p) => p.label);
export const configured = () => pool().length > 0;

export async function activeLabel(): Promise<string | null> {
  const all = labels();
  if (!all.length) return null;
  const saved = (await db.systemSetting.findUnique({ where: { key: KEY } }))?.value;
  return saved && all.includes(saved) ? saved : all[0];
}
export async function setActive(label: string) {
  if (!labels().includes(label)) return false;
  await db.systemSetting.upsert({ where: { key: KEY }, create: { key: KEY, value: label }, update: { value: label } });
  return true;
}
export async function activeToken(): Promise<string | null> {
  const l = await activeLabel();
  return pool().find((p) => p.label === l)?.token ?? null;
}
