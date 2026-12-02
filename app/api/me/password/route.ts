import bcrypt from "bcryptjs";
import { z } from "zod";
import { audit, badRequest, route } from "@/lib/api";
import { db } from "@/lib/db";

const schema = z.object({
  current: z.string().min(1, "Enter your current password."),
  next: z.string().min(10, "Use at least 10 characters.").regex(/[A-Za-z]/, "Add a letter.").regex(/[0-9]/, "Add a number."),
});

/** Change your own password. The current one must be right. */
export const POST = route({ body: schema }, async ({ user, body }) => {
  const me = await db.user.findUnique({ where: { id: user.uid }, select: { passwordHash: true } });
  if (!me || !(await bcrypt.compare(body.current, me.passwordHash))) throw badRequest("Your current password is not right.", { current: "Not right." });
  if (body.current === body.next) throw badRequest("Choose a password that is different from the current one.", { next: "Must be different." });
  await db.user.update({ where: { id: user.uid }, data: { passwordHash: await bcrypt.hash(body.next, 10) } });
  await audit(user, "password.change", "User", user.uid);
  return { ok: true };
});
