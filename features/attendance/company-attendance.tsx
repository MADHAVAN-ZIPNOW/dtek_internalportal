"use client";
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Building2, Home, Plane, UserCheck, Users } from "lucide-react";
import { Badge, Select, Stat, type Tone } from "@/components/ui";
import { DataTable, type Column } from "@/components/data-table";
import { api } from "@/lib/client";

type Status = "IN_OFFICE" | "WFH" | "ON_LEAVE" | "HOLIDAY" | "WEEKEND" | "NOT_IN_YET" | "CHECKED_OUT";
type Row = { id: string; userId: string; name: string; designation: string; department: string; status: Status; checkIn: string | null; checkOut: string | null; present: number; wfh: number; leave: number; halfDay: number; absent: number; avgHours: number };
type Data = { date: string; month: { year: number; month: number }; members: Row[]; today: { inOffice: number; wfh: number; onLeave: number; notIn: number; total: number } };
const STATUS: Record<Status, { label: string; tone: Tone }> = {
  IN_OFFICE: { label: "In office", tone: "green" }, WFH: { label: "Working from home", tone: "blue" }, ON_LEAVE: { label: "On leave", tone: "brand" }, HOLIDAY: { label: "Holiday", tone: "brand" },
  WEEKEND: { label: "Weekend", tone: "gray" }, NOT_IN_YET: { label: "Not in yet", tone: "amber" }, CHECKED_OUT: { label: "Checked out", tone: "gray" },
};
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const tm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }) : "–");

export function CompanyAttendance() {
  const now = new Date();
  const [ym, setYm] = React.useState({ y: now.getFullYear(), m: now.getMonth() + 1 });
  const q = useQuery({ queryKey: ["company-attendance", ym], queryFn: () => api.get<Data>(`/api/admin/attendance?year=${ym.y}&month=${ym.m}`), refetchInterval: 120_000 });
  const rows = q.data?.members;
  const depts = React.useMemo(() => [...new Set((rows ?? []).map((r) => r.department))].sort(), [rows]);
  const years = [ym.y - 1, ym.y, ym.y + 1];
  const cols: Column<Row>[] = [
    { key: "name", header: "Person", sortValue: (r) => r.name, cell: (r) => <div className="min-w-[160px]"><p className="font-medium text-ink">{r.name}</p><p className="text-xs text-muted">{r.designation} · {r.department}</p></div>, csv: (r) => r.name },
    { key: "status", header: "Today", sortValue: (r) => r.status, cell: (r) => <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>, csv: (r) => STATUS[r.status].label },
    { key: "in", header: "In", hideOnMobile: true, cell: (r) => <span className="text-muted">{tm(r.checkIn)}</span>, csv: (r) => tm(r.checkIn) },
    { key: "out", header: "Out", hideOnMobile: true, cell: (r) => <span className="text-muted">{tm(r.checkOut)}</span>, csv: (r) => tm(r.checkOut) },
    { key: "present", header: "Present", sortValue: (r) => r.present, cell: (r) => r.present, csv: (r) => r.present },
    { key: "wfh", header: "WFH", hideOnMobile: true, sortValue: (r) => r.wfh, cell: (r) => r.wfh, csv: (r) => r.wfh },
    { key: "leave", header: "Leave", sortValue: (r) => r.leave, cell: (r) => r.leave, csv: (r) => r.leave },
    { key: "absent", header: "Absent", sortValue: (r) => r.absent, cell: (r) => <span className={r.absent ? "font-medium text-bad" : ""}>{r.absent}</span>, csv: (r) => r.absent },
    { key: "avg", header: "Avg hrs", hideOnMobile: true, sortValue: (r) => r.avgHours, cell: (r) => r.avgHours || "–", csv: (r) => r.avgHours },
  ];
  const t = q.data?.today;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="In today" value={t ? `${t.inOffice}` : "–"} hint={t ? `of ${t.total} people` : undefined} icon={<Building2 className="h-5 w-5" />} tone="green" />
        <Stat label="Working from home" value={t?.wfh ?? "–"} icon={<Home className="h-5 w-5" />} tone="blue" />
        <Stat label="On leave" value={t?.onLeave ?? "–"} icon={<Plane className="h-5 w-5" />} tone="brand" />
        <Stat label="Not in yet" value={t?.notIn ?? "–"} icon={<UserCheck className="h-5 w-5" />} tone="amber" />
      </div>
      <DataTable
        rows={rows} columns={cols} loading={q.isLoading} error={q.isError ? (q.error instanceof Error ? q.error.message : "Could not load attendance.") : null} onRetry={() => q.refetch()}
        searchText={(r) => `${r.name} ${r.department} ${r.designation}`} pageSize={25} exportName={`attendance-${ym.y}-${String(ym.m).padStart(2, "0")}`}
        filters={[
          { label: "All statuses", options: (Object.keys(STATUS) as Status[]).map((s) => ({ value: s, label: STATUS[s].label })), test: (r, v) => r.status === v },
          { label: "All departments", options: depts.map((d) => ({ value: d, label: d })), test: (r, v) => r.department === v },
        ]}
        toolbar={
          <div className="flex items-center gap-2">
            <Select aria-label="Month" value={ym.m} onChange={(e) => setYm({ ...ym, m: Number(e.target.value) })} className="w-auto">{MONTHS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</Select>
            <Select aria-label="Year" value={ym.y} onChange={(e) => setYm({ ...ym, y: Number(e.target.value) })} className="w-auto">{years.map((y) => <option key={y} value={y}>{y}</option>)}</Select>
          </div>
        }
        empty={{ title: "No people found" }}
      />
      <p className="flex items-center gap-2 text-xs text-muted"><Users className="h-3.5 w-3.5" /> Month columns count days for {MONTHS[ym.m - 1]} {ym.y}. "Today" is live and refreshes every two minutes.</p>
    </div>
  );
}
