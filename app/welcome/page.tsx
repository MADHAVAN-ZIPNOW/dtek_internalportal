import { redirect } from "next/navigation";

/** The first-sign-in profile form was removed. Old links and notifications that point here go straight to the dashboard. */
export default function Welcome() {
  redirect("/dashboard");
}
