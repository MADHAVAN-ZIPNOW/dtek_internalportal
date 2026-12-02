import { route } from "@/lib/api";
import { orgChart } from "@/server/services/people";

export const GET = route({ need: "directory.view" }, async () => orgChart());
