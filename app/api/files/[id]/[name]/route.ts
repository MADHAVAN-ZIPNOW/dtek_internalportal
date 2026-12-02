import { route, notFound } from "@/lib/api";
import { readUpload } from "@/server/services/files";

export const GET = route<unknown, { id: string; name: string }>({}, async ({ params }) => {
  const f = await readUpload(params.id);
  if (!f) throw notFound("File not found.");
  return new Response(new Uint8Array(f.data), { headers: f.headers });
});
