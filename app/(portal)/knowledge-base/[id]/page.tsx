import { ArticleView } from "@/features/it/knowledge-base";

export const metadata = { title: "Knowledge base" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ArticleView id={id} />;
}
