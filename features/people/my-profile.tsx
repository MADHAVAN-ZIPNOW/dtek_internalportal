"use client";
import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Plus, Save, X } from "lucide-react";
import { toast } from "sonner";
import { Avatar, Button, Card, CardHeader, ErrorState, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { ApiError, api, uploadFile } from "@/lib/client";
import { fmtDate } from "@/lib/utils";
import { Dots, type FullProfile, PageSkeleton, errMsg } from "./common";

export function MyProfileView() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["my-profile"], queryFn: () => api.get<FullProfile>("/api/me/profile") });
  const [form, setForm] = React.useState<{ phone: string; bio: string; emergencyContact: string; showPhone: boolean; photoUrl: string } | null>(null);
  const [skills, setSkills] = React.useState<{ skill: string; level: number }[]>([]);
  const [newSkill, setNewSkill] = React.useState("");
  const [newLevel, setNewLevel] = React.useState(3);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [uploading, setUploading] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (q.data && !form) {
      setForm({ phone: q.data.phone ?? "", bio: q.data.bio, emergencyContact: q.data.emergencyContact ?? "", showPhone: !!q.data.showPhone, photoUrl: q.data.photoUrl });
      setSkills(q.data.skills);
    }
  }, [q.data, form]);

  const save = useMutation({
    mutationFn: () => api.patch<FullProfile>("/api/me/profile", { ...form, skills }),
    onSuccess: (d) => { setErrors({}); qc.setQueryData(["my-profile"], d); qc.invalidateQueries({ queryKey: ["person"] }); qc.invalidateQueries({ queryKey: ["people"] }); toast.success("Profile updated"); },
    onError: (e) => { if (e instanceof ApiError && e.fields) setErrors(e.fields); toast.error(errMsg(e)); },
  });

  if (q.isLoading || (!form && !q.isError)) return <PageSkeleton />;
  if (q.isError || !q.data || !form) return <Card><ErrorState message={errMsg(q.error)} onRetry={() => q.refetch()} /></Card>;
  const p = q.data;
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm({ ...form, [k]: v });
  const dirty = JSON.stringify(form) !== JSON.stringify({ phone: p.phone ?? "", bio: p.bio, emergencyContact: p.emergencyContact ?? "", showPhone: !!p.showPhone, photoUrl: p.photoUrl }) || JSON.stringify(skills) !== JSON.stringify(p.skills);

  const addSkill = () => {
    const s = newSkill.trim();
    if (!s) return;
    if (skills.some((x) => x.skill.toLowerCase() === s.toLowerCase())) { toast.error("You already have that skill."); return; }
    setSkills([...skills, { skill: s, level: newLevel }]); setNewSkill("");
  };
  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) { toast.error("Please choose an image file."); return; }
    setUploading(true);
    try { const r = await uploadFile(f); set("photoUrl", r.url); toast.success("Photo ready. Save to apply it."); } catch (e) { toast.error(errMsg(e)); } finally { setUploading(false); }
  };

  return (
    <div>
      <PageHeader title="My profile" subtitle="Keep your details current. Your phone number is only visible to colleagues if you choose to share it."
        actions={<><Link href={`/directory/${p.id}`}><Button variant="secondary">View public profile</Button></Link><Button onClick={() => save.mutate()} loading={save.isPending} disabled={!dirty}><Save className="h-4 w-4" aria-hidden />Save changes</Button></>} />
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="h-fit p-6 text-center lg:col-span-1">
          <div className="relative mx-auto w-fit">
            <Avatar name={p.name} src={form.photoUrl} size={112} />
            <button onClick={() => fileRef.current?.click()} aria-label="Change photo" disabled={uploading} className="absolute bottom-0 right-0 flex h-9 w-9 items-center justify-center rounded-full border border-line bg-surface text-ink shadow hover:bg-surface2"><Camera className="h-4 w-4" /></button>
            <input ref={fileRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
          {form.photoUrl && <button onClick={() => set("photoUrl", "")} className="mt-2 text-xs text-muted hover:text-bad">Remove photo</button>}
          <h2 className="mt-3 text-lg font-semibold">{p.name}</h2>
          <p className="text-sm text-muted">{p.designation}</p>
          <dl className="mt-5 space-y-2 border-t border-line pt-4 text-left text-sm">
            {([["Employee ID", p.employeeCode], ["Work email", p.email], ["Department", p.department], ["Location", `${p.location}, ${p.city}`], ["Reports to", p.manager?.name ?? "Top of the organisation"], ["Joined", fmtDate(p.joinedOn)]] as const).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="break-all text-right text-ink">{v}</dd></div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-muted">These details are managed by HR.</p>
        </Card>

        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader title="Contact and about you" />
            <form className="grid gap-4 p-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
              <Field label="Phone number" error={errors.phone} hint="Include the country code, for example +91 98765 43210."><Input value={form.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" autoComplete="tel" /></Field>
              <Field label="Emergency contact" error={errors.emergencyContact} hint="Name, relationship and number. Visible only to you and HR."><Input value={form.emergencyContact} onChange={(e) => set("emergencyContact", e.target.value)} maxLength={200} /></Field>
              <div className="sm:col-span-2">
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface2 p-3">
                  <input type="checkbox" role="switch" checked={form.showPhone} onChange={(e) => set("showPhone", e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--color-brand,#6366f1)]" />
                  <span><span className="block text-sm font-medium">Show my phone number in the directory</span><span className="block text-xs text-muted">When off, only you and HR can see it.</span></span>
                </label>
              </div>
              <div className="sm:col-span-2">
                <Field label="Bio" error={errors.bio} hint={`${form.bio.length}/600`}><Textarea value={form.bio} onChange={(e) => set("bio", e.target.value)} maxLength={600} placeholder="A few lines about what you do and what you enjoy working on." /></Field>
              </div>
            </form>
          </Card>

          <Card>
            <CardHeader title="Skills" subtitle="Help colleagues find the right person to ask." />
            <div className="space-y-4 p-5">
              {skills.length === 0 ? <p className="text-sm text-muted">No skills yet. Add your first one below.</p> : (
                <ul className="flex flex-wrap gap-2">
                  {skills.map((s) => (
                    <li key={s.skill} className="flex items-center gap-2 rounded-full border border-line bg-surface2 py-1 pl-3 pr-1 text-sm">
                      {s.skill}<Dots level={s.level} />
                      <button onClick={() => setSkills(skills.filter((x) => x.skill !== s.skill))} aria-label={`Remove ${s.skill}`} className="rounded-full p-1 text-muted hover:bg-bad/10 hover:text-bad"><X className="h-3.5 w-3.5" /></button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-[180px] flex-1"><Field label="Add a skill"><Input value={newSkill} onChange={(e) => setNewSkill(e.target.value)} maxLength={40} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addSkill(); } }} placeholder="e.g. TypeScript" /></Field></div>
                <div className="w-40"><Field label="Level"><Select value={newLevel} onChange={(e) => setNewLevel(Number(e.target.value))}>{["Beginner", "Basic", "Proficient", "Advanced", "Expert"].map((l, i) => <option key={l} value={i + 1}>{l}</option>)}</Select></Field></div>
                <Button variant="secondary" onClick={addSkill}><Plus className="h-4 w-4" aria-hidden />Add</Button>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
