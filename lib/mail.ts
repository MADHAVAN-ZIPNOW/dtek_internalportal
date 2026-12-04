import nodemailer from "nodemailer";

/**
 * E-mail, in one place. It picks a way to send from the environment (all free to start with):
 *  1. Microsoft Graph (the company Microsoft 365 mailbox): MAIL_FROM + AZURE_TENANT_ID + AZURE_CLIENT_ID + AZURE_CLIENT_SECRET (the app needs the Mail.Send permission)
 *  2. SMTP (Office 365, Gmail app password, any provider): SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM
 *  3. Nothing configured: the message is printed to the server log, so nothing is lost and nothing is faked.
 * MAIL_TO_OVERRIDE sends every message to one real inbox instead (handy for demos, because the demo addresses are not real mailboxes).
 */
export type MailAttachment = { name: string; type: string; content: Buffer };
/** `external: true` is for mail to people outside the company (e.g. an invoice to a customer): no "[Nexora Portal]" subject prefix and no portal footer. */
export type Mail = { to: string | string[]; subject: string; html: string; cc?: string | string[]; attachments?: MailAttachment[]; external?: boolean };
const list = (v?: string | string[]) => (Array.isArray(v) ? v : v ? [v] : []);

export function mailMode(): "graph" | "smtp" | "log" {
  if (process.env.MAIL_FROM && process.env.AZURE_TENANT_ID && process.env.AZURE_CLIENT_ID && process.env.AZURE_CLIENT_SECRET) return "graph";
  if (process.env.SMTP_HOST && process.env.MAIL_FROM) return "smtp";
  return "log";
}

async function graphToken() {
  const res = await fetch(`https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID}/oauth2/v2.0/token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.AZURE_CLIENT_ID!, client_secret: process.env.AZURE_CLIENT_SECRET!, scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }),
  });
  if (!res.ok) throw new Error(`Graph token ${res.status}`);
  return (await res.json()).access_token as string;
}

/** Sends one e-mail. Never throws: a mail problem must never block the leave or request it is about. Returns whether it was really sent. */
export async function sendMail(m: Mail): Promise<boolean> {
  const override = process.env.MAIL_TO_OVERRIDE;
  const to = override ? [override] : list(m.to);
  const cc = override ? [] : list(m.cc);
  if (!to.length) return false;
  const subject = m.external ? m.subject : `[Nexora Portal] ${m.subject}`;
  const html = m.external ? `<div style="font-family:Segoe UI,Helvetica,Arial,sans-serif;font-size:14px;color:#0f172a;max-width:560px">${m.html}</div>` : `<div style="font-family:Segoe UI,Helvetica,Arial,sans-serif;font-size:14px;color:#0f172a;max-width:560px">${m.html}<hr style="border:none;border-top:1px solid #e4e7ef;margin:20px 0"><p style="color:#5b6478;font-size:12px">Nexora Employee Portal${override ? ` · redirected from ${list(m.to).join(", ")}` : ""}</p></div>`;
  try {
    const mode = mailMode();
    if (mode === "graph") {
      const token = await graphToken();
      const res = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(process.env.MAIL_FROM!)}/sendMail`, {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ message: { subject, body: { contentType: "HTML", content: html }, toRecipients: to.map((a) => ({ emailAddress: { address: a } })), ccRecipients: cc.map((a) => ({ emailAddress: { address: a } })), attachments: (m.attachments ?? []).map((f) => ({ "@odata.type": "#microsoft.graph.fileAttachment", name: f.name, contentType: f.type, contentBytes: f.content.toString("base64") })) }, saveToSentItems: false }),
      });
      if (!res.ok) throw new Error(`Graph sendMail ${res.status}`);
      return true;
    }
    if (mode === "smtp") {
      const t = nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT ?? 587), secure: process.env.SMTP_PORT === "465", auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined });
      await t.sendMail({ from: process.env.MAIL_FROM, to, cc, subject, html, attachments: (m.attachments ?? []).map((f) => ({ filename: f.name, contentType: f.type, content: f.content })) });
      return true;
    }
    console.log(`[email not configured: logged only] to=${to.join(",")} subject="${subject}"`);
    return false;
  } catch (e) {
    console.error("[email failed]", e instanceof Error ? e.message : e);
    return false;
  }
}
