import { SearchView } from "@/features/search/search-view";

export const metadata = { title: "Search" };
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  return <SearchView initialQuery={q ?? ""} />;
}
