"use client";
/** Browser-side API helper. Throws ApiError with the server's safe message (and per-field messages for forms). */
export class ApiError extends Error {
  constructor(public status: number, message: string, public fields?: Record<string, string>) {
    super(message);
  }
}

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, { method, headers: body !== undefined ? { "Content-Type": "application/json" } : undefined, body: body !== undefined ? JSON.stringify(body) : undefined, credentials: "same-origin" });
  if (res.status === 401 && !url.startsWith("/api/auth")) { window.location.href = "/login?expired=1"; throw new ApiError(401, "Please sign in again."); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? "Something went wrong.", data.fields);
  return data as T;
}

export const api = {
  get: <T,>(url: string) => call<T>("GET", url),
  post: <T,>(url: string, body?: unknown) => call<T>("POST", url, body ?? {}),
  put: <T,>(url: string, body?: unknown) => call<T>("PUT", url, body ?? {}),
  patch: <T,>(url: string, body?: unknown) => call<T>("PATCH", url, body ?? {}),
  del: <T,>(url: string) => call<T>("DELETE", url),
};

export const qs = (o: Record<string, string | number | boolean | undefined | null>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

/** Upload a file to /api/files; returns the stored file's url and name. */
export async function uploadFile(file: File): Promise<{ url: string; name: string; size: number }> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch("/api/files", { method: "POST", body: fd, credentials: "same-origin" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? "Upload failed.");
  return data;
}
