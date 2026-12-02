import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-6xl font-semibold text-brand">404</p>
      <h1 className="text-xl font-semibold">We could not find that page</h1>
      <p className="max-w-sm text-sm text-muted">It may have moved, or the link is wrong. Try the search (Ctrl K) from your dashboard.</p>
      <Link href="/dashboard" className="mt-2 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white dark:text-[#0b0e17]">Go to dashboard</Link>
    </div>
  );
}
