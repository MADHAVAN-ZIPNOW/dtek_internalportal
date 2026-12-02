export type Balance = { id: string; leaveTypeId: string; name: string; code: string; color: string; total: number; used: number; pending: number; available: number };
export type LeaveTypeLite = { id: string; name: string; code: string; color: string; requiresAttachment: boolean; paid: boolean };
export type Overview = { year: number; balances: Balance[]; types: LeaveTypeLite[]; workflow: { levels: number; autoApproveDays: number } };
export type Holiday = { id: string; name: string; date: string; optional: boolean; locationId: string | null; location: string | null };
export type MyRequest = {
  id: string; type: string; color: string; startDate: string; endDate: string; days: number; halfDay: boolean; reason: string; attachmentUrl: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED"; createdAt: string; updatedAt: string;
  approvals: { id: string; approver: string; decision: string; comment: string; decidedAt: string }[];
};
export type Preview = { days: number; available: number; conflicts: { id: string; type: string; status: string; startDate: string; endDate: string; days: number }[]; errors: Record<string, string>; issues: string[]; requiresAttachment: boolean; isWfh?: boolean; ok: boolean };

export const fmtRange = (a: string, b: string) => {
  const f = (k: string, y: boolean) => new Date(k + "T00:00:00Z").toLocaleDateString("en-GB", { day: "2-digit", month: "short", ...(y ? { year: "numeric" } : {}), timeZone: "UTC" });
  return a === b ? f(a, true) : `${f(a, a.slice(0, 4) !== b.slice(0, 4))} – ${f(b, true)}`;
};
export const fmtDay = (k: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "2-digit", month: "short", year: "numeric" }) => new Date(k + "T00:00:00Z").toLocaleDateString("en-GB", { ...opts, timeZone: "UTC" });
export const pl = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
