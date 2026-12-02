import { MyProfileView } from "@/features/people/my-profile";
import { ChangePassword } from "@/features/people/change-password";

export const metadata = { title: "My profile | Nexora" };
export default function Page() {
  return (
    <>
      <MyProfileView />
      <ChangePassword />
    </>
  );
}
