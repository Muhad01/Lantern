import { ObjectId } from "mongodb";
import { strToU8, zipSync, type Zippable } from "fflate";
import { z } from "zod";
import { handler, HttpError, readJson, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { exportItem } from "@/lib/server/history";

const Body = z.object({
  items: z
    .array(z.object({ kind: z.enum(["chat", "pdf", "whiteboard", "course", "material"]), id: z.string().length(24) }))
    .min(1)
    .max(100),
});

/** POST /api/history/export: one item as its own file, several as a ZIP (History row and bulk export). */
export const POST = handler(async (req) => {
  const user = await requireUser(req);
  const { items } = await readJson(req, Body);
  await rateLimit(`history-export:${user._id.toHexString()}`, 20, 60);
  const files: { name: string; body: string | Uint8Array }[] = [];
  for (const it of items) {
    if (!ObjectId.isValid(it.id)) continue;
    const f = await exportItem(user, it.kind, new ObjectId(it.id));
    if (f) files.push(f);
  }
  if (!files.length) throw new HttpError(404, "Those items no longer exist.");
  const disposition = (name: string) => `attachment; filename="${name.replace(/"/g, "")}"`;
  if (files.length === 1) {
    const f = files[0];
    return new Response(typeof f.body === "string" ? f.body : new Uint8Array(f.body), {
      headers: { "Content-Type": "application/octet-stream", "Content-Disposition": disposition(f.name) },
    });
  }
  const zip: Zippable = {};
  files.forEach((f, i) => {
    zip[`${String(i + 1).padStart(3, "0")}-${f.name}`] = typeof f.body === "string" ? strToU8(f.body) : f.body;
  });
  return new Response(new Uint8Array(zipSync(zip)), {
    headers: { "Content-Type": "application/zip", "Content-Disposition": disposition("lantern-history.zip") },
  });
});
