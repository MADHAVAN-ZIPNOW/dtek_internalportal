import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { downloadText, getDocument } from "@/server/services/documents";

/** Visibility is checked by getDocument (404 when the role may not see it). ?kind=file goes to the uploaded file, otherwise the text content is downloaded. */
export const GET = route<unknown, { id: string }>({ need: "docs.view" }, async ({ user, params, query, req }) => {
  const d = await getDocument(user, params.id);
  if (query.get("kind") === "file" && d.fileUrl) return NextResponse.redirect(new URL(d.fileUrl, req.url));
  const name = d.title.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "document";
  return new Response(downloadText(d), { headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Disposition": `attachment; filename="${name}-v${d.version}.md"` } });
});
