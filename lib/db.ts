import { PrismaClient } from "@prisma/client";

process.env.TZ ??= "Asia/Kolkata";   // the company works in India time: "today" and attendance days are Indian days, wherever the server runs

const g = globalThis as unknown as { prisma?: PrismaClient };
export const db = g.prisma ?? new PrismaClient({ log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"] });
if (process.env.NODE_ENV !== "production") g.prisma = db;
