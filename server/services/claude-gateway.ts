/**
 * Asks Claude THROUGH Team-Pulse (our other app), so the Claude accounts, the automatic switch when a limit is reached and the usage dashboard live in one place.
 * The portal holds only a shared secret (PORTAL_SERVICE_KEY) and the Team-Pulse address (TEAM_PULSE_URL), never a Claude token.
 * Text in, text out: Team-Pulse gives Claude no tools for these calls.
 */
export const gatewayConfigured = () => !!(process.env.TEAM_PULSE_URL && (process.env.PORTAL_SERVICE_KEY || "").length >= 32);

export class GatewayError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function askViaTeamPulse(input: { system: string; prompt: string; schema?: Record<string, unknown> }): Promise<{ text: string; data: unknown; account: string | null }> {
  const base = (process.env.TEAM_PULSE_URL || "").replace(/\/+$/, "");
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 170_000);   // Team-Pulse may be waking up (free plan): allow time
  try {
    const res = await fetch(`${base}/api/service/claude`, {
      method: "POST", signal: ac.signal,
      headers: { "Content-Type": "application/json", "X-Service-Key": process.env.PORTAL_SERVICE_KEY || "" },
      body: JSON.stringify({ system: input.system, prompt: input.prompt, ...(input.schema ? { schema: input.schema } : {}) }),
    });
    const body = (await res.json().catch(() => ({}))) as { text?: string; data?: unknown; account?: string | null; detail?: string };
    if (!res.ok) throw new GatewayError(res.status, typeof body.detail === "string" ? body.detail : `Team-Pulse answered ${res.status}`);
    return { text: body.text ?? "", data: body.data ?? null, account: body.account ?? null };
  } finally {
    clearTimeout(timer);
  }
}
