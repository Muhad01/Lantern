import { connection } from "next/server";
import { env } from "@/lib/server/env";
import { json } from "@/lib/server/http";

/** What the sign-in page can offer. */
export async function GET() {
  await connection(); // read env at request time, not at build
  return json({ googleEnabled: env.googleEnabled, authDisabled: env.authDisabled });
}
