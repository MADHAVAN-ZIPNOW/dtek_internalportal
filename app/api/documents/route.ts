import { route, paging } from "@/lib/api";
import { createDocument, documentInput, listDocuments } from "@/server/services/documents";

export const GET = route({ need: "docs.view" }, async ({ user, query }) => {
  const { take, skip, page, size } = paging(query, 50);
  return { ...(await listDocuments(user, query, take, skip)), page, size };
});

export const POST = route({ need: "content.manage", body: documentInput }, async ({ user, body }) => createDocument(user, body));
