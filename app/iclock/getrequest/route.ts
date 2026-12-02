import { NextResponse } from "next/server";

/** The machine polls here for commands. We have none to give. */
export async function GET() {
  return new NextResponse("OK", { headers: { "Content-Type": "text/plain" } });
}
