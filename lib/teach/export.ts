import "server-only";
import { PDFDocument } from "pdf-lib";
import { collections, type ActivityDoc, type FileDoc, type SessionEventDoc } from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";
import { readGrid } from "@/lib/ingest/io";
import type { BoardCommand } from "@/lib/shared/teach";
import { drawMarks, type Mark } from "./annotate";
import { commandLabel } from "@/lib/shared/teach";
import { planOf } from "./plan";

/** Shown (not skipped) board commands of a session, in order. */
async function shownCommands(a: ActivityDoc): Promise<SessionEventDoc[]> {
  const c = await collections();
  return c.sessionEvents
    .find({ activityId: a._id, skipped: { $ne: true } })
    .sort({ seq: 1 })
    .toArray();
}

/**
 * Spec 08 export: a copy of the original PDF with the session's highlights, underlines, circles
 * and margin notes drawn in. Pages with notes get a wider right margin, like on screen.
 */
export async function annotatedPdf(a: ActivityDoc, file: FileDoc): Promise<Uint8Array> {
  const c = await collections();
  const gridId = file.kind === "pdf" ? file.gridId : file.pdfGridId;
  if (!gridId) throw new HttpError(400, "This file has no PDF version to annotate.");
  const doc = await PDFDocument.load(await readGrid(c.fileData, gridId), { ignoreEncryption: true });
  const hand = a.session?.settings.annotationFont !== "standard";

  const byPage = new Map<number, Mark[]>();
  for (const e of await shownCommands(a)) {
    if (e.type !== "cmd") continue;
    const m = e.payload as unknown as BoardCommand;
    if (!m.page || !m.rects?.length) continue;
    if (!["highlight", "underline", "circle", "margin_note"].includes(m.cmd)) continue;
    byPage.set(m.page, [...(byPage.get(m.page) ?? []), m as Mark]);
  }

  await drawMarks(doc, byPage, hand);
  return doc.save();
}

/** Spec 08 export: the session transcript as Markdown, grouped by page. */
export async function transcriptMarkdown(a: ActivityDoc, file: FileDoc | null): Promise<string> {
  const plan = planOf(a);
  const out: string[] = [`# ${a.title}`, ""];
  if (file) out.push(`*Walkthrough of ${file.name}*`, "");
  if (plan.description) out.push(plan.description, "");
  out.push(`Exported from Lantern on ${new Date().toISOString().slice(0, 10)}.`, "");
  let page: number | null = null;
  for (const e of await shownCommands(a)) {
    const p = e.payload as Record<string, unknown> & BoardCommand;
    if (e.type === "cmd" && p.cmd === "go_to_page" && p.page && p.page !== page) {
      page = p.page;
      out.push("", `## Page ${page}`, "");
      continue;
    }
    if (e.type === "cmd" && p.page && page === null) {
      page = p.page;
      out.push("", `## Page ${page}`, "");
    }
    switch (e.type) {
      case "say":
        out.push(`**Lumi:** ${p.text}`, "");
        break;
      case "user":
        out.push(`**You:** ${p.text}`, "");
        break;
      case "quick_check": {
        const opts = (p.options as string[] | undefined) ?? [];
        const ans = p.answerIndex as number | undefined;
        out.push(
          `**Quick check:** ${p.question}`,
          ...opts.map((o, i) => `- ${i === ans ? "**" + o + "** ✓" : o}`),
          "",
        );
        break;
      }
      case "cmd": {
        if (p.cmd === "margin_note")
          out.push(
            `> ✎ Note${p.page ? ` · p.${p.page}` : ""}: ${String(p.text ?? "").replace(/\n/g, " / ")}`,
            "",
          );
        else if (p.cmd === "write" || p.cmd === "bullet_list")
          out.push(p.cmd === "write" ? `> ${p.text}` : (p.items ?? []).map((i) => `> - ${i}`).join("\n"), "");
        else if (p.cmd === "equation") out.push(`$$${p.latex}$$`, "");
        else {
          const l = commandLabel(p);
          if (l && p.phrase) out.push(`> ${l.icon} ${l.text}: “${p.phrase}”`, "");
        }
        break;
      }
    }
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}

/** Spec 09 export: the transcript as plain text (the Markdown, with the markup taken out). */
export async function transcriptText(a: ActivityDoc, file: FileDoc | null): Promise<string> {
  const md = await transcriptMarkdown(a, file);
  return md
    .split("\n")
    .map((l) =>
      l
        .replace(/^#+\s*/, "")
        .replace(/^>\s?/, "  ")
        .replace(/\*\*(.+?)\*\*/g, "$1")
        .replace(/^\*(.+)\*$/, "$1")
        .replace(/^\$\$(.+)\$\$$/, "  $1"),
    )
    .join("\n");
}
