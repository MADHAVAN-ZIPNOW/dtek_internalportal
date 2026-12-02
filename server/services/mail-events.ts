import { db } from "@/lib/db";
import { sendMail } from "@/lib/mail";
import { fmtDate } from "@/lib/utils";

const APP = () => process.env.APP_URL ?? "";

type Applied = { employeeId: string; kind: "LEAVE" | "WFH"; leaveTypeName: string; start: Date; end: Date; days: number; reason: string; requestId?: string };

/**
 * E-mails that go out when an employee applies for leave or work from home: one to the manager (to approve), a copy to HR, and a confirmation to the employee.
 * Call it right after the request is saved; it never throws and never blocks the request.
 */
export async function emailLeaveApplied(a: Applied) {
  try {
    const emp = await db.user.findUnique({
      where: { id: a.employeeId },
      include: { profile: { include: { manager: { include: { user: { select: { email: true, name: true, notificationPrefs: true } } } } } } },
    });
    if (!emp) return;
    const manager = emp.profile?.manager?.user;
    const hr = await db.user.findMany({ where: { roles: { some: { role: { key: "HR_ADMIN" } } }, status: "ACTIVE" }, select: { email: true } });
    const what = a.kind === "WFH" ? "work from home" : a.leaveTypeName.toLowerCase();
    const range = a.start.getTime() === a.end.getTime() ? fmtDate(a.start) : `${fmtDate(a.start)} to ${fmtDate(a.end)}`;
    const table = `<table style="border-collapse:collapse;margin:12px 0;font-size:14px">
      <tr><td style="padding:4px 16px 4px 0;color:#5b6478">Employee</td><td><b>${esc(emp.name)}</b></td></tr>
      <tr><td style="padding:4px 16px 4px 0;color:#5b6478">Type</td><td>${esc(a.kind === "WFH" ? "Work from home" : a.leaveTypeName)}</td></tr>
      <tr><td style="padding:4px 16px 4px 0;color:#5b6478">Dates</td><td>${range} (${a.days} day${a.days === 1 ? "" : "s"})</td></tr>
      <tr><td style="padding:4px 16px 4px 0;color:#5b6478">Reason</td><td>${esc(a.reason || "–")}</td></tr></table>`;
    const link = `<p><a href="${APP()}/approvals" style="background:#4f46e5;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;display:inline-block">Review in the portal</a></p>`;
    const mgrPrefs = (manager ? (emp.profile?.manager?.user.notificationPrefs as { email?: boolean } | null) : null) ?? {};

    if (manager && mgrPrefs.email !== false) {
      await sendMail({ to: manager.email, cc: hr.map((h) => h.email).filter((e) => e !== manager.email), subject: `${emp.name} applied for ${what} (${range})`, html: `<p>Hi ${esc(manager.name.split(" ")[0]!)},</p><p><b>${esc(emp.name)}</b> has applied for ${esc(what)} and is waiting for your decision.</p>${table}${link}` });
    } else if (hr.length) {
      await sendMail({ to: hr.map((h) => h.email), subject: `${emp.name} applied for ${what} (${range}): no manager on record`, html: `<p><b>${esc(emp.name)}</b> applied for ${esc(what)} but has no reporting manager.</p>${table}` });
    }
    const own = (emp.notificationPrefs as { email?: boolean } | null) ?? {};
    if (own.email !== false) await sendMail({ to: emp.email, subject: `Your ${what} request was submitted`, html: `<p>Hi ${esc(emp.name.split(" ")[0]!)},</p><p>Your request was sent to ${manager ? esc(manager.name) : "HR"} for approval.</p>${table}<p style="color:#5b6478">You will get another e-mail when it is decided.</p>` });
  } catch (e) {
    console.error("[mail-events] leave applied", e);
  }
}

/** E-mail to the employee when the manager decides. */
export async function emailLeaveDecided(a: { employeeId: string; kind: "LEAVE" | "WFH"; approved: boolean; start: Date; end: Date; byName: string; comment?: string }) {
  try {
    const emp = await db.user.findUnique({ where: { id: a.employeeId }, select: { email: true, name: true, notificationPrefs: true } });
    if (!emp || (emp.notificationPrefs as { email?: boolean } | null)?.email === false) return;
    const what = a.kind === "WFH" ? "work from home" : "leave";
    await sendMail({ to: emp.email, subject: `Your ${what} request was ${a.approved ? "approved" : "rejected"}`, html: `<p>Hi ${esc(emp.name.split(" ")[0]!)},</p><p>${esc(a.byName)} ${a.approved ? "approved" : "rejected"} your ${what} for ${fmtDate(a.start)}${a.start.getTime() === a.end.getTime() ? "" : ` to ${fmtDate(a.end)}`}.</p>${a.comment ? `<p><i>“${esc(a.comment)}”</i></p>` : ""}` });
  } catch (e) {
    console.error("[mail-events] leave decided", e);
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
