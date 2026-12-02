// Reads punches from a ZKTeco / eSSL machine over the office network and sends them to the Nexora portal. See README.md.
import ZKLib from "node-zklib";
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const { PORTAL_URL, DEVICE_KEY, DEVICE_IP } = process.env;
const EVERY = Number(process.env.POLL_SECONDS ?? 60) * 1000;
const STATE = new URL("./.last-sent.json", import.meta.url);
if (!PORTAL_URL || !DEVICE_KEY || !DEVICE_IP) { console.error("Set PORTAL_URL, DEVICE_KEY and DEVICE_IP."); process.exit(2); }

let last = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")).last ?? 0 : 0;

async function once() {
  const zk = new ZKLib(DEVICE_IP, 4370, 10000, 4000);
  try {
    await zk.createSocket();
    const { data } = await zk.getAttendances();
    const fresh = data.filter((r) => new Date(r.recordTime).getTime() > last);
    for (let i = 0; i < fresh.length; i += 200) {
      const batch = fresh.slice(i, i + 200).map((r) => ({ employeeCode: String(r.deviceUserId), timestamp: new Date(r.recordTime).toISOString() }));
      const res = await fetch(`${PORTAL_URL}/api/devices/punches`, { method: "POST", headers: { "Content-Type": "application/json", "X-Device-Key": DEVICE_KEY }, body: JSON.stringify({ punches: batch }) });
      if (!res.ok) throw new Error(`Portal said ${res.status}`);
      const out = await res.json();
      console.log(new Date().toISOString(), `sent ${batch.length}: accepted ${out.accepted}, repeats ${out.duplicates}${out.unknownCodes?.length ? `, unknown codes ${out.unknownCodes.join(",")}` : ""}`);
    }
    if (fresh.length) { last = Math.max(...fresh.map((r) => new Date(r.recordTime).getTime())); writeFileSync(STATE, JSON.stringify({ last })); }
  } finally {
    await zk.disconnect().catch(() => undefined);
  }
}

for (;;) {
  try { await once(); } catch (e) { console.error(new Date().toISOString(), "problem:", e instanceof Error ? e.message : e); }
  await new Promise((r) => setTimeout(r, EVERY));
}
