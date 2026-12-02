import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { badRequest } from "@/lib/api";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Allow-list of file types: extension -> content type. The browser-supplied type is never trusted. */
export const ALLOWED_TYPES: Record<string, string> = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv", txt: "text/plain",
};
const INLINE = new Set(["pdf", "png", "jpg", "jpeg", "webp"]);

export type StoredMeta = { id: string; name: string; type: string; size: number; ownerId: string; createdAt: string };

/** Where bytes live. Implement this interface for S3 / Azure Blob and change `storage` below. */
export interface StorageAdapter {
  put(id: string, data: Buffer, meta: StoredMeta): Promise<void>;
  get(id: string): Promise<{ data: Buffer; meta: StoredMeta } | null>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export class LocalDiskStorage implements StorageAdapter {
  private dir = () => path.resolve(process.env.UPLOAD_DIR ?? "./uploads");
  /** Ids are validated as uuids, so a request can never point outside the upload folder. */
  private file(id: string, ext: string) {
    if (!UUID.test(id)) throw new Error("bad id");
    return path.join(this.dir(), `${id}.${ext}`);
  }
  async put(id: string, data: Buffer, meta: StoredMeta) {
    await fs.mkdir(this.dir(), { recursive: true });
    await fs.writeFile(this.file(id, "bin"), data);
    await fs.writeFile(this.file(id, "json"), JSON.stringify(meta));
  }
  async get(id: string) {
    if (!UUID.test(id)) return null;
    try {
      const meta = JSON.parse(await fs.readFile(this.file(id, "json"), "utf8")) as StoredMeta;
      const data = await fs.readFile(this.file(id, "bin"));
      return { data, meta };
    } catch {
      return null;
    }
  }
}
export const storage: StorageAdapter = new LocalDiskStorage();

export const extOf = (name: string) => (name.includes(".") ? name.split(".").pop()!.toLowerCase() : "");

/** Safe display/storage name: no paths, no control characters, bounded length. */
export function sanitizeName(raw: string) {
  const base = raw.split(String.fromCharCode(92)).join("/").split("/").pop() ?? "file";
  const clean = base.normalize("NFKD").replace(/[^\w.\- ()]+/g, "_").replace(/\.{2,}/g, ".").replace(/^\.+/, "").trim().slice(0, 120);
  return clean || "file";
}

export async function saveUpload(file: File, ownerId: string) {
  const name = sanitizeName(file.name);
  const ext = extOf(name);
  if (!ALLOWED_TYPES[ext]) throw badRequest("This file type is not allowed. Use PDF, PNG, JPG, WEBP, DOC, DOCX, XLS, XLSX, CSV or TXT.");
  if (file.size === 0) throw badRequest("The file is empty.");
  if (file.size > MAX_UPLOAD_BYTES) throw badRequest("The file is too large. The limit is 10 MB.");
  const data = Buffer.from(await file.arrayBuffer());
  if (data.length > MAX_UPLOAD_BYTES) throw badRequest("The file is too large. The limit is 10 MB.");
  const id = randomUUID();
  await storage.put(id, data, { id, name, type: ALLOWED_TYPES[ext]!, size: data.length, ownerId, createdAt: new Date().toISOString() });
  return { url: `/api/files/${id}/${encodeURIComponent(name)}`, name, size: data.length };
}

export async function readUpload(id: string) {
  const f = await storage.get(id);
  if (!f) return null;
  const inline = INLINE.has(extOf(f.meta.name));
  const asciiName = f.meta.name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
  return {
    data: f.data,
    headers: {
      "Content-Type": f.meta.type,
      "Content-Length": String(f.data.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(f.meta.name)}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "Cache-Control": "private, max-age=300",
    } as Record<string, string>,
  };
}
