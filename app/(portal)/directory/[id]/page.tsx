import { ProfileView } from "@/features/people/profile-view";

export const metadata = { title: "Profile | Nexora" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProfileView id={id} />;
}
