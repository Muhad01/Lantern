import { json } from "@/lib/server/http";
import { readChangelog } from "@/lib/server/changelog";

/** GET /api/changelog: CHANGELOG.md as entries. Built once at deploy time (the file ships with the app). */
export async function GET() {
  return json({ entries: await readChangelog() });
}
