import { z } from "zod";
import { route } from "@/lib/api";
import { myProfile, updateMyProfile } from "@/server/services/people";

const schema = z.object({
  phone: z.string().trim().max(24).optional(),
  bio: z.string().trim().max(600, "Keep your bio under 600 characters.").optional(),
  emergencyContact: z.string().trim().max(200).optional(),
  showPhone: z.boolean().optional(),
  photoUrl: z.string().max(500).refine((v) => v === "" || v.startsWith("/") || /^https:\/\//.test(v), "Invalid photo address.").optional(),
  skills: z.array(z.object({ skill: z.string().trim().min(1).max(40), level: z.number().int().min(1).max(5) })).max(30).optional(),
});

export const GET = route({ need: "portal.use" }, async ({ user }) => myProfile(user));
export const PATCH = route({ need: "portal.use", body: schema }, async ({ user, body }) => updateMyProfile(user, body));
