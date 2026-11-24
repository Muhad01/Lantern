import "server-only";
import { collections, type MaterialDoc, type UserDoc } from "@/lib/server/db";
import { env } from "@/lib/server/env";
import { HttpError } from "@/lib/server/http";
import {
  PLAN_ACTIVITY_LABEL,
  QUESTION_TYPE_LABEL,
  type CheatsheetContent,
  type Citation,
  type GapReportContent,
} from "@/lib/shared/study";
import { citedFiles, fileNames, nameCitations } from "./common";
import { planIcs } from "./plan";
import { quizContent } from "./quiz";

export type ExportFormat = "md" | "csv" | "anki" | "ics";
type Out = { body: string; type: string; ext: string };

const csvCell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
/** A Markdown table cell: a pipe or line break would split the row. */
const mdCell = (v: unknown) => String(v ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
const cites = (cs: Citation[] | undefined) =>
  cs?.length ? ` *(${cs.map((c) => `${c.fileName} · p.${c.page}`).join("; ")})*` : "";

export async function exportMaterial(user: UserDoc, doc: MaterialDoc, format: ExportFormat): Promise<Out> {
  const c = await collections();
  const names = await fileNames(user, [...doc.sourceFileIds, ...citedFiles(doc.content)]);

  if (doc.kind === "flashcards") {
    const cards = await c.flashcards.find({ deckId: doc._id }).sort({ position: 1 }).toArray();
    if (format === "csv") {
      const rows = [
        ["front", "back", "tags", "difficulty", "source"],
        ...cards.map((k) => [
          k.front,
          k.back,
          k.tags.join(" "),
          k.difficulty,
          k.source ? `${names.get(k.source.fileId) ?? "file"} p.${k.source.page}` : "",
        ]),
      ];
      return { body: rows.map((r) => r.map(csvCell).join(",")).join("\r\n"), type: "text/csv", ext: "csv" };
    }
    if (format === "anki") {
      // Anki's text import (File › Import): tab-separated with header directives.
      const clean = (s: string) => s.replace(/\t/g, " ").replace(/\r?\n/g, "<br>");
      const lines = [
        "#separator:tab",
        "#html:true",
        `#deck:${doc.title.replace(/[\t\n]/g, " ")}`,
        "#tags column:3",
        ...cards.map((k) => [clean(k.front), clean(k.back), k.tags.map((t) => t.replace(/\s+/g, "_")).join(" ")].join("\t")),
      ];
      return { body: lines.join("\n"), type: "text/plain", ext: "anki.txt" };
    }
    if (format === "md") {
      const md = [`# ${doc.title}`, "", ...cards.flatMap((k, i) => [`**${i + 1}. ${k.front}**`, "", k.back, ""])];
      return { body: md.join("\n"), type: "text/markdown", ext: "md" };
    }
  }

  if (doc.kind === "plan" && format === "ics") {
    const items = await c.planItems.find({ planId: doc._id }).sort({ date: 1, position: 1 }).toArray();
    return { body: planIcs(doc, items, env.appUrl), type: "text/calendar", ext: "ics" };
  }

  if (format !== "md") throw new HttpError(400, "That export format isn't available for this material.");

  const out: string[] = [`# ${doc.title}`, ""];
  if (doc.description) out.push(`_${doc.description}_`, "");
  switch (doc.kind) {
    case "cheatsheet": {
      const content = nameCitations(doc.content as unknown as CheatsheetContent, names);
      for (const s of content.sections) {
        out.push(`## ${s.title}`, "");
        for (const it of s.items) {
          if (it.kind === "formula") out.push(`$$${it.latex}$$${it.text ? `\n${it.text}` : ""}${cites(it.citations)}`, "");
          else if (it.kind === "table" && it.rows?.length) {
            const [head, ...rest] = it.rows;
            const row = (r: string[]) => `| ${r.map(mdCell).join(" | ")} |`;
            out.push(row(head), `| ${head.map(() => "---").join(" | ")} |`, ...rest.map(row), "");
          } else if (it.kind === "diagram") out.push("```mermaid", it.mermaid ?? "", "```", "");
          else out.push(`- ${it.term ? `**${it.term}** ` : ""}${it.text ?? ""}${cites(it.citations)}`);
        }
        out.push("");
      }
      if (content.mistakes.length) out.push("## Common mistakes", "", ...content.mistakes.map((m) => `- ${m}`));
      break;
    }
    case "quiz": {
      const q = quizContent(doc);
      q.questions.forEach((x, i) => {
        out.push(`### ${i + 1}. ${x.prompt}`, `_${QUESTION_TYPE_LABEL[x.type]} · ${x.points} pt · ${x.topic}_`, "");
        x.options?.forEach((o, j) => out.push(`${String.fromCharCode(65 + j)}. ${o}`));
        out.push("");
      });
      out.push("## Answers", "");
      q.questions.forEach((x, i) => {
        const a =
          x.type === "mcq"
            ? String.fromCharCode(65 + (x.answer as number))
            : x.type === "multi"
              ? (x.answer as number[]).map((j) => String.fromCharCode(65 + j)).join(", ")
              : String(x.answer);
        out.push(`${i + 1}. **${a}**${x.unit ? ` ${x.unit}` : ""} - ${x.explanation}`);
      });
      break;
    }
    case "plan": {
      const items = await c.planItems.find({ planId: doc._id }).sort({ date: 1, position: 1 }).toArray();
      out.push("| Date | Topic | Activity | Minutes | Done |", "| --- | --- | --- | --- | --- |");
      for (const i of items)
        out.push(`| ${i.date} | ${mdCell(i.topic)} | ${PLAN_ACTIVITY_LABEL[i.activity]} | ${i.minutes} | ${i.status === "done" ? "✓" : ""} |`);
      break;
    }
    case "gap_report": {
      const g = nameCitations(doc.content as unknown as GapReportContent, names);
      out.push("## Missed topics", "", ...g.missed.map((m) => `- **${m.topic}** (importance ${m.importance}/5): ${m.why}${cites(m.citations)}`), "");
      out.push(
        "## Contradictions",
        "",
        ...g.contradictions.map(
          (x) => `- **${x.topic}**: “${x.a.text}”${cites(x.a.citation ? [x.a.citation] : [])} vs “${x.b.text}”${cites(x.b.citation ? [x.b.citation] : [])}. ${x.note}`,
        ),
        "",
      );
      out.push("## Shaky spots", "", ...g.shaky.map((x) => `- **${x.topic}**: ${x.issue} → ${x.correction}${cites(x.citations)}`));
      break;
    }
    default:
      out.push(String((doc.content as { markdown?: string }).markdown ?? ""));
  }
  return { body: out.join("\n"), type: "text/markdown", ext: "md" };
}
