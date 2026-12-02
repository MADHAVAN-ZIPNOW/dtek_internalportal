import { z } from "zod";

export const typeSchema = z.object({
  name: z.string().trim().min(2, "Name is required.").max(60), code: z.string().trim().toUpperCase().min(1, "Code is required.").max(6),
  annualQuota: z.number().int().min(0, "Cannot be negative.").max(365), carryForward: z.boolean(), requiresAttachment: z.boolean(), paid: z.boolean(), active: z.boolean(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a colour."),
}).transform((t) => (t.code === "WFH" ? { ...t, annualQuota: 0, requiresAttachment: false } : t));
