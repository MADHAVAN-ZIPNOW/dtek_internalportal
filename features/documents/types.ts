export type DocCategory = { id: string; name: string; slug: string; count?: number };
export type DocItem = {
  id: string; title: string; description: string; tags: string[]; version: number; fileUrl: string; fileName: string; fileSize: number;
  mandatory: boolean; audience: string[]; createdAt: string; updatedAt: string; acknowledged: boolean;
  category: DocCategory; uploadedBy: { name: string };
};
export type DocDetail = Omit<DocItem, "acknowledged"> & {
  content: string; versions: { id: string; version: number; note: string; createdAt: string }[]; acknowledgedAt: string | null; needsAck: boolean;
};
export type AckTrack = {
  document: { id: string; title: string; version: number; mandatory: boolean };
  rows: { id: string; name: string; email: string; code: string; department: string; acknowledgedAt: string | null }[];
  done: number; total: number; percent: number;
};
export const ROLE_OPTIONS = [
  { value: "EMPLOYEE", label: "Employee" }, { value: "MANAGER", label: "Manager" }, { value: "HR_ADMIN", label: "HR Admin" }, { value: "IT_ADMIN", label: "IT Admin" }, { value: "FINANCE_ADMIN", label: "Finance Admin" }, { value: "SUPER_ADMIN", label: "Super Admin" },
] as const;
export const fileSize = (n: number) => (n > 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
