"use client";
import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronRight, Hash, Lock, Mail, MapPin, Pencil, Phone, ShieldAlert, Building2, UserRound } from "lucide-react";
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, ErrorState, PageHeader, StatusBadge } from "@/components/ui";
import { api } from "@/lib/client";
import { fmtDate } from "@/lib/utils";
import { useUser } from "@/components/providers";
import { Dots, type FullProfile, PageSkeleton, errMsg } from "./common";

const ROLE: Record<string, string> = { EMPLOYEE: "Employee", MANAGER: "Manager", HR_ADMIN: "HR Admin", IT_ADMIN: "IT Admin", FINANCE_ADMIN: "Finance Admin", SUPER_ADMIN: "Super Admin" };

function Row({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2.5">
      <span className="mt-0.5 text-muted" aria-hidden>{icon}</span>
      <div className="min-w-0"><p className="text-xs text-muted">{label}</p><div className="break-words text-sm text-ink">{children}</div></div>
    </div>
  );
}

export function ProfileView({ id }: { id: string }) {
  const me = useUser();
  const q = useQuery({ queryKey: ["person", id], queryFn: () => api.get<FullProfile>(`/api/people/${id}`) });
  if (q.isLoading) return <PageSkeleton />;
  if (q.isError || !q.data) return (
    <div><PageHeader title="Profile" crumbs={[{ label: "People", href: "/directory" }, { label: "Profile" }]} />
      <Card><ErrorState message={errMsg(q.error)} onRetry={() => q.refetch()} /></Card></div>
  );
  const p = q.data;
  const self = p.userId === me.uid;

  return (
    <div>
      <PageHeader title={p.name} crumbs={[{ label: "People", href: "/directory" }, { label: p.name }]}
        actions={self ? <Link href="/profile"><Button variant="secondary"><Pencil className="h-4 w-4" aria-hidden />Edit my profile</Button></Link> : undefined} />

      <Card className="overflow-hidden">
        <div className="h-24 bg-gradient-to-r from-brand/30 via-brand/10 to-transparent" aria-hidden />
        <div className="px-6 pb-6">
          <div className="-mt-12 flex flex-wrap items-end gap-4">
            <Avatar name={p.name} src={p.photoUrl} size={96} className="ring-4 ring-surface" />
            <div className="pb-1">
              <h2 className="text-xl font-semibold text-ink">{p.name}</h2>
              <p className="text-muted">{p.designation} · {p.department}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Badge tone="brand">{p.employeeCode}</Badge>
                {p.roles.filter((r) => r !== "EMPLOYEE").map((r) => <Badge key={r} tone="blue">{ROLE[r] ?? r}</Badge>)}
                {p.status !== "ACTIVE" && <StatusBadge status={p.status} />}
                {p.isRemote && <Badge tone="gray">Remote</Badge>}
              </div>
            </div>
          </div>
          {p.bio && <p className="mt-5 max-w-3xl text-sm leading-relaxed text-ink/90">{p.bio}</p>}
        </div>
      </Card>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader title="Details" />
          <div className="divide-y divide-line px-5 pb-3">
            <Row icon={<Mail className="h-4 w-4" />} label="Work email"><a className="text-brand hover:underline" href={`mailto:${p.email}`}>{p.email}</a></Row>
            <Row icon={<Phone className="h-4 w-4" />} label="Phone">
              {p.phone ? <a className="text-brand hover:underline" href={`tel:${p.phone}`}>{p.phone}</a> : p.phoneHidden ? <span className="inline-flex items-center gap-1 text-muted"><Lock className="h-3.5 w-3.5" aria-hidden />Not shared by this employee</span> : <span className="text-muted">Not provided</span>}
            </Row>
            {p.personalEmail != null && <Row icon={<Mail className="h-4 w-4" />} label="Personal email">{p.personalEmail || <span className="text-muted">Not provided</span>}</Row>}
            {p.emergencyContact != null && <Row icon={<ShieldAlert className="h-4 w-4" />} label="Emergency contact (private)">{p.emergencyContact || <span className="text-muted">Not provided</span>}</Row>}
            <Row icon={<MapPin className="h-4 w-4" />} label="Location">{p.location}, {p.city}</Row>
            <Row icon={<Building2 className="h-4 w-4" />} label="Department">{p.department}</Row>
            <Row icon={<Hash className="h-4 w-4" />} label="Employee ID">{p.employeeCode}</Row>
            <Row icon={<CalendarDays className="h-4 w-4" />} label="Joined">{fmtDate(p.joinedOn)}</Row>
            <Row icon={<UserRound className="h-4 w-4" />} label="Reports to">
              {p.manager ? <Link href={`/directory/${p.manager.id}`} className="text-brand hover:underline">{p.manager.name}</Link> : <span className="text-muted">Top of the organisation</span>}
            </Row>
          </div>
        </Card>

        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader title="Reporting line" subtitle="From the top of the organisation down to this person" />
            <div className="px-5 pb-5 pt-3">
              <ol className="flex flex-wrap items-center gap-y-2 text-sm">
                {p.chain.map((c) => (
                  <li key={c.id} className="flex items-center">
                    <Link href={`/directory/${c.id}`} className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-surface2">
                      <Avatar name={c.name} src={c.photoUrl} size={28} /><span><span className="font-medium text-ink">{c.name}</span><span className="ml-1.5 hidden text-xs text-muted sm:inline">{c.designation}</span></span>
                    </Link>
                    <ChevronRight className="mx-1 h-4 w-4 text-muted" aria-hidden />
                  </li>
                ))}
                <li aria-current="page" className="flex items-center gap-2 rounded-lg bg-brand-soft px-2 py-1 font-medium text-brand"><Avatar name={p.name} src={p.photoUrl} size={28} />{p.name}</li>
              </ol>
            </div>
          </Card>

          <Card>
            <CardHeader title="Skills" />
            <div className="px-5 pb-5 pt-3">
              {p.skills.length === 0 ? <p className="text-sm text-muted">{self ? "You have not added any skills yet." : "No skills listed."}</p> : (
                <ul className="flex flex-wrap gap-2">{p.skills.map((s) => <li key={s.skill} className="flex items-center gap-2 rounded-full border border-line bg-surface2 px-3 py-1 text-sm">{s.skill}<Dots level={s.level} /></li>)}</ul>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title={`Direct reports (${p.reports.length})`} />
            <div className="px-5 pb-5 pt-3">
              {p.reports.length === 0 ? <EmptyState title="No direct reports" text="This person does not manage anyone directly." /> : (
                <ul className="grid gap-2 sm:grid-cols-2">
                  {p.reports.map((r) => (
                    <li key={r.id}><Link href={`/directory/${r.id}`} className="flex items-center gap-3 rounded-xl border border-line p-3 transition-colors hover:border-brand/40 hover:bg-surface2">
                      <Avatar name={r.name} src={r.photoUrl} size={36} /><div className="min-w-0"><p className="truncate text-sm font-medium text-ink">{r.name}</p><p className="truncate text-xs text-muted">{r.designation}</p></div>
                    </Link></li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
