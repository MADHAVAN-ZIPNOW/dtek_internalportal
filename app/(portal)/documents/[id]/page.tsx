import { DocumentDetail } from "@/features/documents/detail";

export const metadata = { title: "Document" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DocumentDetail id={id} />;
}
