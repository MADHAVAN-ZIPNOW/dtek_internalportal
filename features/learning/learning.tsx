"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, BookOpen, Briefcase, CheckCircle2, ExternalLink, GraduationCap, MapPin, Plus, Search, Send, Trash2 } from "lucide-react";
import { Bar, BarChart, PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/client";
import { fmtDate } from "@/lib/utils";
import { Badge, Button, Card, CardHeader, Confirm, EmptyState, ErrorState, Field, Input, PageHeader, Select, Skeleton, Stat, Tabs } from "@/components/ui";

type Tab = "learning" | "skills" | "careers" | "performance";
const TABS: { id: Tab; label: string }[] = [{ id: "learning", label: "Learning" }, { id: "skills", label: "My skills" }, { id: "careers", label: "Careers" }, { id: "performance", label: "Performance" }];

export function Learning() {
  const [tab, setTab] = React.useState<Tab>("learning");
  return (
    <>
      <PageHeader title="Learning & career" subtitle="Grow your skills, explore internal roles and keep track of reviews." />
      <div className="space-y-5">
        <Tabs tabs={TABS} value={tab} onChange={setTab} />
        {tab === "learning" && <Catalogue />}
        {tab === "skills" && <Skills />}
        {tab === "careers" && <Careers />}
        {tab === "performance" && <Performance />}
      </div>
    </>
  );
}

/* ---------- Learning catalogue ---------- */
type Resource = { id: string; title: string; provider: string; kind: string; durationHrs: number; level: string; url: string; description: string; percent: number; started: boolean };
type Cat = { items: Resource[]; kinds: string[]; levels: string[]; summary: { started: number; completed: number; hours: number } };

function Catalogue() {
  const qc = useQueryClient();
  const [kind, setKind] = React.useState("");
  const [level, setLevel] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [mine, setMine] = React.useState(false);
  const q = useQuery({ queryKey: ["learning"], queryFn: () => api.get<Cat>("/api/learning") });
  const set = useMutation({
    mutationFn: ({ id, percent }: { id: string; percent: number }) => api.put(`/api/learning/${id}/progress`, { percent }),
    onSuccess: (_d, v) => { toast.success(v.percent === 100 ? "Marked as complete. Well done!" : "Progress saved"); qc.invalidateQueries({ queryKey: ["learning"] }); },
    onError: (e) => toast.error(e.message),
  });
  if (q.isLoading) return <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Card key={i} className="space-y-3 p-5"><Skeleton className="h-5 w-1/2" /><Skeleton className="h-16" /></Card>)}</div>;
  if (q.error || !q.data) return <Card><ErrorState message={(q.error as Error)?.message ?? "Could not load courses."} onRetry={() => q.refetch()} /></Card>;
  const d = q.data;
  const rows = d.items.filter((r) => (!kind || r.kind === kind) && (!level || r.level === level) && (!mine || r.started) && (!search || `${r.title} ${r.provider}`.toLowerCase().includes(search.toLowerCase())));
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="In progress" value={d.summary.started} icon={<BookOpen className="h-5 w-5" />} />
        <Stat label="Completed" value={d.summary.completed} icon={<Award className="h-5 w-5" />} tone="green" />
        <Stat label="Hours learned" value={d.summary.hours} icon={<GraduationCap className="h-5 w-5" />} tone="blue" />
      </div>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-[220px] flex-1 sm:max-w-xs"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden /><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search courses…" aria-label="Search courses" className="pl-9" /></div>
        <Select aria-label="Filter by kind" value={kind} onChange={(e) => setKind(e.target.value)} className="w-40"><option value="">All kinds</option>{d.kinds.map((k) => <option key={k}>{k}</option>)}</Select>
        <Select aria-label="Filter by level" value={level} onChange={(e) => setLevel(e.target.value)} className="w-40"><option value="">All levels</option>{d.levels.map((k) => <option key={k}>{k}</option>)}</Select>
        <Button variant={mine ? "soft" : "secondary"} aria-pressed={mine} onClick={() => setMine(!mine)}>My learning</Button>
      </div>
      {!rows.length ? <Card><EmptyState icon={<BookOpen className="h-6 w-6" />} title={mine ? "You have not started anything yet" : "No courses match"} text={mine ? "Pick a course below to get going." : "Try changing the filters."} action={(mine || kind || level || search) && <Button variant="secondary" onClick={() => { setMine(false); setKind(""); setLevel(""); setSearch(""); }}>Clear filters</Button>} /></Card> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => <CourseCard key={r.id} r={r} busy={set.isPending && set.variables?.id === r.id} onSet={(percent) => set.mutate({ id: r.id, percent })} />)}
        </div>
      )}
    </div>
  );
}

function CourseCard({ r, onSet, busy }: { r: Resource; onSet: (p: number) => void; busy: boolean }) {
  const [pct, setPct] = React.useState(r.percent);
  React.useEffect(() => setPct(r.percent), [r.percent]);
  const done = r.percent === 100;
  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex flex-wrap items-center gap-1.5"><Badge tone={r.kind === "Mandatory" ? "amber" : "brand"}>{r.kind}</Badge><Badge>{r.level}</Badge><span className="ml-auto text-xs text-muted">{r.durationHrs} h</span></div>
      <div><h3 className="font-semibold text-ink">{r.title}</h3><p className="text-xs text-muted">{r.provider}</p>{r.description && <p className="mt-1.5 line-clamp-2 text-sm text-muted">{r.description}</p>}</div>
      <div className="mt-auto space-y-2.5">
        {r.started && (
          <div>
            <div className="mb-1 flex justify-between text-xs"><span className="text-muted">{done ? "Completed" : "Progress"}</span><span className="font-medium text-ink">{pct}%</span></div>
            {done ? <div className="h-2 rounded-full bg-ok" /> : <input type="range" min={0} max={100} step={5} value={pct} aria-label={`Progress for ${r.title}`} onChange={(e) => setPct(Number(e.target.value))} onMouseUp={() => pct !== r.percent && onSet(pct)} onTouchEnd={() => pct !== r.percent && onSet(pct)} onKeyUp={() => pct !== r.percent && onSet(pct)} className="w-full accent-[var(--brand)]" />}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {!r.started && <Button size="sm" loading={busy} onClick={() => onSet(5)}>Start learning</Button>}
          {r.started && !done && <Button size="sm" variant="soft" loading={busy} onClick={() => onSet(100)}><CheckCircle2 className="h-4 w-4" />Mark complete</Button>}
          {done && <Badge tone="green"><CheckCircle2 className="h-3 w-3" />Completed</Badge>}
          {done && <Button size="sm" variant="ghost" loading={busy} onClick={() => onSet(0)}>Reset</Button>}
          {r.url && <a href={r.url} target="_blank" rel="noopener noreferrer"><Button size="sm" variant="ghost"><ExternalLink className="h-4 w-4" />Open</Button></a>}
        </div>
      </div>
    </Card>
  );
}

/* ---------- Skills ---------- */
type Skill = { id: string; skill: string; level: number };
const LEVELS = ["", "Beginner", "Basic", "Proficient", "Advanced", "Expert"];
function Skills() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["skills"], queryFn: () => api.get<{ items: Skill[] }>("/api/learning/skills") });
  const [name, setName] = React.useState("");
  const [level, setLevel] = React.useState("3");
  const [errs, setErrs] = React.useState<Record<string, string>>({});
  const [del, setDel] = React.useState<Skill | null>(null);
  const done = () => qc.invalidateQueries({ queryKey: ["skills"] });
  const add = useMutation({
    mutationFn: () => api.post("/api/learning/skills", { skill: name, level: Number(level) }),
    onSuccess: () => { toast.success("Skill saved"); setName(""); setErrs({}); done(); },
    onError: (e) => { if (e instanceof ApiError) { setErrs(e.fields ?? {}); toast.error(e.message); } },
  });
  const rm = useMutation({ mutationFn: (id: string) => api.del(`/api/learning/skills/${id}`), onSuccess: () => { toast.success("Skill removed"); setDel(null); done(); }, onError: (e) => toast.error(e.message) });
  if (q.isLoading) return <Card className="space-y-3 p-6"><Skeleton className="h-6 w-1/4" /><Skeleton className="h-48" /></Card>;
  if (q.error) return <Card><ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} /></Card>;
  const items = q.data?.items ?? [];
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
      <div className="space-y-5">
        <Card className="p-5">
          <form className="grid gap-3 sm:grid-cols-[1fr_170px_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
            <Field label="Skill" error={errs.skill}><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. TypeScript" maxLength={40} /></Field>
            <Field label="Level" error={errs.level}><Select value={level} onChange={(e) => setLevel(e.target.value)}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} · {LEVELS[n]}</option>)}</Select></Field>
            <Button type="submit" loading={add.isPending}><Plus className="h-4 w-4" />Add</Button>
          </form>
          <p className="mt-2 text-xs text-muted">Adding a skill you already have updates its level.</p>
        </Card>
        <Card>
          <CardHeader title="Your skills" subtitle={`${items.length} listed`} />
          {!items.length ? <EmptyState icon={<Award className="h-6 w-6" />} title="No skills yet" text="Add the skills you use so colleagues and managers can find you." /> : (
            <ul className="divide-y divide-line p-2">{items.map((s) => (
              <li key={s.id} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-ink">{s.skill}</p><p className="text-xs text-muted">{LEVELS[s.level]}</p></div>
                <div className="flex gap-1" role="img" aria-label={`Level ${s.level} of 5`}>{[1, 2, 3, 4, 5].map((n) => <i key={n} className={`h-2 w-5 rounded-full ${n <= s.level ? "bg-brand" : "bg-surface2"}`} />)}</div>
                <Button variant="ghost" size="icon" aria-label={`Remove ${s.skill}`} onClick={() => setDel(s)}><Trash2 className="h-4 w-4" /></Button>
              </li>))}</ul>
          )}
        </Card>
      </div>
      <Card>
        <CardHeader title="Skill profile" subtitle="Level 1 to 5" />
        {items.length < 1 ? <EmptyState title="Nothing to chart yet" text="Add a skill to see your profile." /> : (
          <div className="h-80 p-4" role="img" aria-label={`Skill levels: ${items.map((s) => `${s.skill} ${s.level}`).join(", ")}`}>
            <ResponsiveContainer width="100%" height="100%">
              {items.length >= 3 ? (
                <RadarChart data={items} outerRadius="72%"><PolarGrid stroke="var(--line)" /><PolarAngleAxis dataKey="skill" tick={{ fill: "var(--muted)", fontSize: 12 }} /><Radar dataKey="level" stroke="#4f46e5" fill="#4f46e5" fillOpacity={0.3} /><Tooltip contentStyle={{ borderRadius: 12, border: "1px solid var(--line)", background: "var(--surface)", color: "var(--ink)" }} /></RadarChart>
              ) : (
                <BarChart data={items} layout="vertical"><XAxis type="number" domain={[0, 5]} tick={{ fill: "var(--muted)", fontSize: 12 }} /><YAxis type="category" dataKey="skill" width={90} tick={{ fill: "var(--muted)", fontSize: 12 }} /><Bar dataKey="level" fill="#4f46e5" radius={6} /><Tooltip contentStyle={{ borderRadius: 12, border: "1px solid var(--line)", background: "var(--surface)", color: "var(--ink)" }} /></BarChart>
              )}
            </ResponsiveContainer>
          </div>
        )}
      </Card>
      <Confirm open={!!del} onClose={() => setDel(null)} busy={rm.isPending} danger title="Remove skill" text={`Remove “${del?.skill}” from your profile?`} onConfirm={() => del && rm.mutate(del.id)} />
    </div>
  );
}

/* ---------- Careers ---------- */
type Job = { id: string; title: string; department: string; location: string; level: string; description: string; postedOn: string; interestSent: boolean };
function Careers() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["careers"], queryFn: () => api.get<{ items: Job[] }>("/api/careers") });
  const go = useMutation({
    mutationFn: (id: string) => api.post(`/api/careers/${id}/interest`),
    onSuccess: () => { toast.success("Interest sent. HR will be in touch."); qc.invalidateQueries({ queryKey: ["careers"] }); },
    onError: (e) => { toast.error(e.message); qc.invalidateQueries({ queryKey: ["careers"] }); },
  });
  if (q.isLoading) return <div className="grid gap-4 md:grid-cols-2">{[0, 1].map((i) => <Card key={i} className="space-y-3 p-5"><Skeleton className="h-5 w-1/2" /><Skeleton className="h-16" /></Card>)}</div>;
  if (q.error) return <Card><ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} /></Card>;
  if (!q.data?.items.length) return <Card><EmptyState icon={<Briefcase className="h-6 w-6" />} title="No open roles right now" text="Internal openings are posted here first." /></Card>;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {q.data.items.map((j) => (
        <Card key={j.id} className="flex flex-col gap-3 p-5">
          <div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold text-ink">{j.title}</h3><p className="text-sm text-muted">{j.department}</p></div><Badge tone="brand">{j.level}</Badge></div>
          <p className="line-clamp-3 text-sm text-muted">{j.description}</p>
          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="inline-flex items-center gap-3 text-xs text-muted"><span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{j.location}</span><span>Posted {fmtDate(j.postedOn)}</span></span>
            {j.interestSent ? <Badge tone="green"><CheckCircle2 className="h-3 w-3" />Interest sent</Badge> : <Button size="sm" loading={go.isPending && go.variables === j.id} onClick={() => go.mutate(j.id)}><Send className="h-4 w-4" />Express interest</Button>}
          </div>
        </Card>
      ))}
    </div>
  );
}

/* ---------- Performance ---------- */
type Cycles = { cycle: string; items: { id: string; name: string; owner: string; text: string; opens: string; due: string; state: "Open" | "Upcoming" | "Closed" }[] };
function Performance() {
  const q = useQuery({ queryKey: ["perf"], queryFn: () => api.get<Cycles>("/api/careers/performance") });
  if (q.isLoading) return <div className="grid gap-4 md:grid-cols-3">{[0, 1, 2].map((i) => <Card key={i} className="space-y-3 p-5"><Skeleton className="h-5 w-1/2" /><Skeleton className="h-16" /></Card>)}</div>;
  if (q.error || !q.data) return <Card><ErrorState message={(q.error as Error)?.message ?? "Could not load review cycles."} onRetry={() => q.refetch()} /></Card>;
  const tone = { Open: "green", Upcoming: "blue", Closed: "gray" } as const;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold text-ink">Review cycle {q.data.cycle}</h2></div>
      <div className="grid gap-4 md:grid-cols-3">
        {q.data.items.map((c, i) => (
          <Card key={c.id} className="flex flex-col gap-3 p-5">
            <div className="flex items-center justify-between"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-sm font-semibold text-brand">{i + 1}</span><Badge tone={tone[c.state]}>{c.state}</Badge></div>
            <div><h3 className="font-semibold text-ink">{c.name}</h3><p className="mt-1 text-sm text-muted">{c.text}</p></div>
            <dl className="mt-auto space-y-1 border-t border-line pt-3 text-sm"><div className="flex justify-between"><dt className="text-muted">Owner</dt><dd className="font-medium text-ink">{c.owner}</dd></div><div className="flex justify-between"><dt className="text-muted">Opens</dt><dd className="text-ink">{fmtDate(c.opens)}</dd></div><div className="flex justify-between"><dt className="text-muted">Due</dt><dd className="font-medium text-ink">{fmtDate(c.due)}</dd></div></dl>
          </Card>
        ))}
      </div>
      <Card className="flex flex-wrap items-center gap-4 p-5">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface2 text-muted"><ExternalLink className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1"><p className="font-medium text-ink">Reviews are completed in the performance system</p><p className="text-sm text-muted">The performance system is not connected to this portal yet. These cards show the cycle timeline; submissions and ratings stay in that system until the connection is set up.</p></div>
        <Button variant="secondary" disabled>Open performance system</Button>
      </Card>
    </div>
  );
}
