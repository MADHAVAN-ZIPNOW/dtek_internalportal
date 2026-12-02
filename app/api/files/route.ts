import { route, badRequest } from "@/lib/api";
import { MAX_UPLOAD_BYTES, saveUpload } from "@/server/services/files";

export const POST = route({}, async ({ user, req }) => {
  // Reject oversized uploads from the declared length before reading the body (multipart adds a little overhead).
  if (Number(req.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES + 512 * 1024) throw badRequest("The file is too large. The limit is 10 MB.");
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw badRequest("Choose a file to upload (10 MB maximum).");
  return saveUpload(file, user.uid);
});
