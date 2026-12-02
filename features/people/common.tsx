"use client";
import * as React from "react";

export type Person = {
  id: string; userId: string; name: string; email: string; employeeCode: string; photoUrl: string; status: string;
  department: string; departmentId: string; designation: string; designationId: string; location: string; city: string; locationId: string;
  isRemote: boolean; joinedOn: string; bio: string; roles: string[];
  manager: { id: string; name: string; designation: string; photoUrl: string } | null;
  phone: string | null; phoneHidden: boolean; emergencyContact: string | null; personalEmail: string | null; showPhone?: boolean;
};
export type FullProfile = Person & {
  chain: { id: string; name: string; designation: string; photoUrl: string }[];
  reports: { id: string; name: string; designation: string; photoUrl: string }[];
  skills: { skill: string; level: number }[];
};

export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = React.useState(value);
  React.useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

/** Five small dots showing a skill level. */
export function Dots({ level }: { level: number }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`Level ${level} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => <span key={i} className={`h-1.5 w-1.5 rounded-full ${i <= level ? "bg-brand" : "bg-line"}`} />)}
    </span>
  );
}

export function PageSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => <div key={i} className="skeleton h-32 w-full rounded-2xl" />)}
    </div>
  );
}
