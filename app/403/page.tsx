import Link from "next/link";
import { ShieldAlert } from "lucide-react";

export default function Forbidden() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-red-500/10 text-bad"><ShieldAlert className="h-7 w-7" /></span>
      <h1 className="text-2xl font-semibold">You do not have access to this page</h1>
      <p className="max-w-sm text-sm text-muted">Your role does not include this area. If you think this is a mistake, ask your HR or IT admin.</p>
      <Link href="/dashboard" className="mt-2 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white dark:text-[#0b0e17]">Back to my dashboard</Link>
    </div>
  );
}
