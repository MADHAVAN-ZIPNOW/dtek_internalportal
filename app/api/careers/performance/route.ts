import { route } from "@/lib/api";
import { performanceCycles } from "@/server/services/learning";

export const GET = route({}, async () => performanceCycles());
