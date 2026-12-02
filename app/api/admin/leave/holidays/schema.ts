import { z } from "zod";
import { isKey } from "@/features/leave/dates";

export const holidaySchema = z.object({
  name: z.string().trim().min(2, "Name is required.").max(80), date: z.string().refine(isKey, "Choose a date."), optional: z.boolean().default(false), locationId: z.string().nullable().default(null),
});
