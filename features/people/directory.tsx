"use client";
import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Building2, Mail, MapPin, Phone, Search, Users, X } from "lucide-react";
import { Avatar, Badge, Card, EmptyState, ErrorState, Input, PageHeader, Select, Skeleton } from "@/components/ui";
import { api, qs } from "@/lib/client";
import { type Person, errMsg, useDebounced } from "./common";

type Meta = { departments: { id: string; name: string }[]; locations: { id: string; name: string }[]; designations: { id: string; title: string }[] };
const SIZE = 100;   // one screenful at a time is handled by the page strip (Previous / Next at the bottom), so the list loads in one go

export function DirectoryView() {
  const [search, setSearch] = React.useState("");
  const [dept, setDept] = React.useState("");
  const [loc, setLoc] = React.useState("");
  const [des, setDes] = React.useState("");
  const [page, setPage] = React.useState(1);
  const q = useDebounced(search);
  React.useEffect(() => setPage(1), [q, dept, loc, des]);

  const meta = useQuery({ queryKey: ["people-meta"], queryFn: () => api.get<Meta>("/api/people/meta"), staleTime: 5 * 60_000 });
  const list = useQuery({
    queryKey: ["people", q, dept, loc, des, page],
    queryFn: () => api.get<{ items: Person[]; total: number }>(`/api/people${qs({ q, departmentId: dept, locationId: loc, designationId: des, page, size: SIZE })}`),
    placeholderData: (p) => p,
  });
  const filtered = !!(q || dept || loc || des);
  const clear = () => { setSearch(""); setDept(""); setLoc(""); setDes(""); };

  return (
    <div>
      <PageHeader title="People" subtitle="Find colleagues across Nexora by name, team, location or role." />
      <Card className="mb-5 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email, employee ID or role" aria-label="Search people" className="pl-9" />
          </div>
          <Select aria-label="Department" value={dept} onChange={(e) => setDept(e.target.value)} className="w-auto min-w-[150px]">
            <option value="">All departments</option>{meta.data?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
          <Select aria-label="Location" value={loc} onChange={(e) => setLoc(e.target.value)} className="w-auto min-w-[140px]">
            <option value="">All locations</option>{meta.data?.locations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
          <Select aria-label="Designation" value={des} onChange={(e) => setDes(e.target.value)} className="w-auto min-w-[160px]">
            <option value="">All designations</option>{meta.data?.designations.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
          </Select>
          {filtered && <button onClick={clear} className="inline-flex h-10 items-center gap-1 rounded-lg px-3 text-sm text-muted hover:bg-surface2 hover:text-ink"><X className="h-4 w-4" aria-hidden />Clear</button>}
        </div>
      </Card>

      {list.isError ? (
        <Card><ErrorState message={errMsg(list.error)} onRetry={() => list.refetch()} /></Card>
      ) : !list.data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {Array.from({ length: 6 }).map((_, i) => <Card key={i} className="p-5"><div className="flex gap-3"><Skeleton className="h-12 w-12 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-3 w-1/2" /></div></div><Skeleton className="mt-4 h-3 w-full" /></Card>)}
        </div>
      ) : list.data.items.length === 0 ? (
        <Card><EmptyState icon={<Users className="h-6 w-6" />} title="No one matches these filters" text="Try a different name or clear the filters." action={filtered ? <button onClick={clear} className="text-sm font-medium text-brand hover:underline">Clear filters</button> : undefined} /></Card>
      ) : (
        <>
          <p className="mb-3 text-sm text-muted" aria-live="polite">{list.data.total} {list.data.total === 1 ? "person" : "people"}</p>
          <ul className={`grid gap-4 sm:grid-cols-2 xl:grid-cols-3 ${list.isFetching ? "opacity-70" : ""}`}>
            {list.data.items.map((p) => (
              <li key={p.id}>
                <Link href={`/directory/${p.id}`} className="group block h-full rounded-2xl border border-line bg-surface p-5 shadow-card transition-all hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-brand">
                  <div className="flex items-center gap-3">
                    <Avatar name={p.name} src={p.photoUrl} size={48} />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink group-hover:text-brand">{p.name}</p>
                      <p className="truncate text-sm text-muted">{p.designation}</p>
                    </div>
                  </div>
                  <div className="mt-4 space-y-1.5 text-sm text-muted">
                    <p className="flex items-center gap-2"><Building2 className="h-4 w-4 shrink-0" aria-hidden /><span className="truncate">{p.department}</span></p>
                    <p className="flex items-center gap-2"><MapPin className="h-4 w-4 shrink-0" aria-hidden /><span className="truncate">{p.location}{p.isRemote ? " (remote)" : ""}</span></p>
                    <p className="flex items-center gap-2"><Mail className="h-4 w-4 shrink-0" aria-hidden /><span className="truncate">{p.email}</span></p>
                    {p.phone ? <p className="flex items-center gap-2"><Phone className="h-4 w-4 shrink-0" aria-hidden />{p.phone}</p> : null}
                  </div>
                  {p.status === "ON_NOTICE" && <Badge tone="amber" className="mt-3">On notice</Badge>}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
