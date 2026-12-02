import { audit, route } from "@/lib/api";
import { attendees } from "@/server/services/content";

export const GET = route<unknown, { id: string }>({ need: "content.manage" }, async ({ user, params }) => {
  await audit(user, "event.attendees.view", "Event", params.id);
  return { items: await attendees(params.id) };
});
