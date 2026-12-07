import "server-only";
import { isStepCount, streamText, tool, type ModelMessage } from "ai";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { collections, type ActivityDoc, type FileDoc, type MessageDoc, type UserDoc } from "@/lib/server/db";
import { credentialsFor } from "@/lib/server/providers";
import { filePages } from "@/lib/server/filetext";
import { hybridSearch } from "@/lib/ingest/search";
import { webSearch } from "@/lib/server/websearch";
import type { LiveMessage } from "@/lib/server/conversations";
import { LANGUAGES } from "@/lib/shared/languages";
import { TOOL_LABEL, type ToolId } from "@/lib/shared/composer";
import { messageText, type SourcesPart, type StepPart } from "@/lib/shared/chat";
import { getModel, NoProviderError, type Mode } from "./router";
import { toProviderError } from "./generate";
import { gate, onRateLimited, retriesFor } from "./queue";
import { recordUsage } from "./usage";
import { loadSkills, skillIndex } from "./skills";
import { teachingStyleInstructions } from "./prompts";
import { describeToolConfig, type ToolConfig } from "@/lib/shared/study";
import { providerInfo } from "@/lib/shared/providers";
import { addMemory, getPersona, recallMemories } from "@/lib/memory";
import { workerAvailable } from "@/lib/video/worker";
import { runVideo } from "@/lib/video/pipeline";
import { DEFAULT_VOICE } from "@/lib/shared/settings";
import {
  createCheatsheet,
  createDeck,
  createGapReport,
  createPlan,
  createQuiz,
  type Created,
} from "@/lib/study/create";

const MAX_STEPS: Record<Mode, number> = { fast: 5, normal: 10, deep: 12 };
const SESSION_SUBLINE =
  "Preparing your voice lesson — usually under a minute, longer with files. Stop cancels the lesson.";


export function languageLabel(user: UserDoc, activity: ActivityDoc) {
  const code =
    activity.replyLanguage && activity.replyLanguage !== "same"
      ? activity.replyLanguage
      : user.replyLanguage && user.replyLanguage !== "same"
        ? user.replyLanguage
        : user.language;
  return LANGUAGES.find((l) => l.code === code)?.label ?? "English";
}

const TOOL_GUIDANCE: Record<ToolId, string> = {
  whiteboard:
    "The learner picked the Whiteboard session tool: load the whiteboardSession skill and create a whiteboard session.",
  cheatsheet:
    "The learner picked the Cheatsheet tool: load the cheatsheet skill, read their material, then call save_cheatsheet. Don't paste the cheatsheet into your answer.",
  planner:
    "The learner picked the Study Planner tool: load the studyPlanner skill, then call save_study_plan. Don't paste the whole plan into your answer.",
  flashcards:
    "The learner picked the Flashcards tool: load the flashcards skill, read their material, then call save_flashcards. Don't paste the cards into your answer.",
  quiz: "The learner picked the Quiz tool: load the quiz skill, read their material, then call save_quiz. Never reveal the answers in your reply.",
  blindspots:
    "The learner asked to find their blind spots: load the gapFinding skill, compare their files, then call save_gap_report.",
};

/** Agent tools that save a study material (spec 10), with their timeline labels. */
const MATERIAL_TOOLS: Record<string, { running: string; done: string; summary: string }> = {
  save_cheatsheet: { running: "Making your cheatsheet…", done: "Made a cheatsheet", summary: "make a cheatsheet" },
  save_flashcards: { running: "Making flashcards…", done: "Made a flashcard deck", summary: "make flashcards" },
  save_quiz: { running: "Writing your quiz…", done: "Wrote a quiz", summary: "write a quiz" },
  save_study_plan: { running: "Building your study plan…", done: "Built a study plan", summary: "build a study plan" },
  save_gap_report: { running: "Comparing your sources…", done: "Found your blind spots", summary: "find your blind spots" },
};

const citationSchema = z.object({ file_id: z.string(), page: z.number().int().positive() });

/** History for the model: plain user/assistant turns (clarifying Q&A and session cards as text). */
function toModelMessages(history: MessageDoc[], filesById: Map<string, FileDoc>): ModelMessage[] {
  const out: ModelMessage[] = [];
  for (const m of history.slice(-24)) {
    if (m.role === "user") {
      const files = m.parts.flatMap((p) => (p.type === "files" ? p.files : []));
      const fileLine = files.length
        ? `\n\n[Attached files: ${files.map((f) => `${f.name} (file_id ${f.id}${filesById.has(f.id) ? "" : ", removed"})`).join("; ")}]`
        : "";
      const tool = m.meta?.tool ? `\n\n[Tool chip: ${TOOL_LABEL[m.meta.tool as ToolId] ?? m.meta.tool}]` : "";
      const text = messageText(m) || "(no message, see attached files)";
      out.push({ role: "user", content: `${text}${fileLine}${tool}` });
    } else {
      const bits: string[] = [];
      for (const p of m.parts) {
        if (p.type === "text") bits.push(p.text);
        if (p.type === "ask_user") {
          bits.push(`[I asked: "${p.question}" Options: ${p.options.join(" | ")}]`);
        }
        if (p.type === "session_card")
          bits.push(`[Created a ${p.kind} session: "${p.title}" (${p.keypoints.join("; ")})]`);
        if (p.type === "material_card")
          bits.push(`[Saved a ${p.kind.replace("_", " ")}: "${p.title}" (${p.count} items, material_id ${p.materialId})]`);
        if (p.type === "video_card") bits.push(`[Started an explainer video: "${p.title}" (video_id ${p.videoId})]`);
      }
      if (bits.length) out.push({ role: "assistant", content: bits.join("\n\n") });
    }
  }
  return out;
}

/**
 * Runs one assistant turn (spec 05): a tool-calling loop on the main model that streams
 * visible steps, text, clarifying questions, session cards and web sources into `live`.
 */
export async function runAgent(opts: {
  user: UserDoc;
  activity: ActivityDoc;
  live: LiveMessage;
  mode: Mode;
}) {
  const { user, activity, live, mode } = opts;
  const c = await collections();
  const history = await c.messages
    .find({ activityId: activity._id, _id: { $ne: live.id } })
    .sort({ createdAt: 1 })
    .toArray();
  const lastUser = [...history].reverse().find((m) => m.role === "user");
  const allFileIds = [
    ...new Set(
      history.flatMap((m) => m.parts.flatMap((p) => (p.type === "files" ? p.files.map((f) => f.id) : []))),
    ),
  ].map((id) => new ObjectId(id));
  const files = allFileIds.length
    ? await c.files.find({ _id: { $in: allFileIds }, userId: user._id }).toArray()
    : [];
  const filesById = new Map(files.map((f) => [f._id.toHexString(), f]));
  const tool_ = (lastUser?.meta?.tool as ToolId | undefined) ?? null;
  const toolConfig = (lastUser?.meta?.toolConfig as ToolConfig | null | undefined) ?? null;
  const explanationMode =
    (lastUser?.meta?.explanationMode as never) ?? activity.explanationMode ?? user.explanationMode;
  const kbEnabled = Boolean(lastUser?.meta?.kbEnabled);
  const kbSubject = (lastUser?.meta as { kbSubjectId?: string } | null | undefined)?.kbSubjectId;
  const kbSubjectId = kbSubject && ObjectId.isValid(kbSubject) ? new ObjectId(kbSubject) : null;

  async function findFile(id: string) {
    return (
      filesById.get(id) ??
      (ObjectId.isValid(id) ? await c.files.findOne({ _id: new ObjectId(id), userId: user._id }) : null)
    );
  }
  const notReady = (f: FileDoc) =>
    f.status === "failed"
      ? `"${f.name}" couldn't be processed: ${f.error ?? "unknown error"}.`
      : `"${f.name}" is still being processed (${f.stage ?? "queued"}). Tell the learner it will be ready shortly.`;

  let model;
  try {
    model = await getModel(user, "main", mode);
  } catch (err) {
    if (err instanceof NoProviderError) {
      live.add({ type: "error", kind: "missing", message: "Connect an AI provider to start." });
      return live.finish("error");
    }
    throw err;
  }
  live.model = { provider: model.provider, model: model.modelId };
  const creds = await credentialsFor(user, model.provider);
  const hasWeb = Boolean(
    (await credentialsFor(user, "tavily")) || (await credentialsFor(user, "brave")) || (await credentialsFor(user, "searxng")),
  );

  // ---------- Steps that map tool activity onto the visible timeline ----------
  const stepFor = new Map<string, StepPart>();
  let sourcesPart: SourcesPart | null = null;
  let thinking: StepPart | null = null;
  let plannedTools: string[] = [];

  const lastStep = () => [...live.parts].reverse().find((p): p is StepPart => p.type === "step");

  // ---------- Tools (spec 05 architecture) ----------
  const tools = {
    recall_memory: tool({
      description:
        "Recall what you know about this learner (persona, preferences, relevant past facts). Call at the start of a new topic.",
      inputSchema: z.object({ topic: z.string().describe("What the learner is asking about") }),
      execute: async ({ topic }) => {
        // Spec 13: the persona plus the top-k relevant memory items (by embedding).
        const [{ persona }, relevant, weak] = await Promise.all([
          getPersona(user),
          recallMemories(user, topic),
          // Spec 10: weak topics from quizzes and gap reports are part of the learner persona.
          c.weakSpots.find({ userId: user._id, resolvedAt: null }).sort({ createdAt: -1 }).limit(12).toArray(),
        ]);
        return {
          learner: {
            name: user.fullName.split(" ")[0],
            preferredTeachingStyle: user.explanationMode ?? "intuitive",
            persona,
            weakTopics: weak.map((w) => `${w.topic} (${w.detail})`),
          },
          memories: relevant,
          note: relevant.length ? undefined : "(no relevant memory)",
        };
      },
    }),
    load_skill: tool({
      description: "Load a skill's instructions by name before doing that kind of task. See the skill index.",
      inputSchema: z.object({ name: z.string() }),
      execute: async ({ name }) => {
        const skill = (await loadSkills()).get(name);
        return skill ? { name, instructions: skill.body } : { error: `No skill called "${name}".` };
      },
    }),
    get_file_overview: tool({
      description:
        "Overview of a file: page count, summary, outline with page numbers, section summaries and key terms. Use this FIRST for long files (over ~150 pages), then read only the relevant pages.",
      inputSchema: z.object({ file_id: z.string() }),
      execute: async ({ file_id }) => {
        const f = await findFile(file_id);
        if (!f) return { error: "File not found." };
        if (f.status !== "ready") return { name: f.name, status: f.status, error: notReady(f) };
        return {
          name: f.name,
          pageCount: f.pageCount,
          summary: f.summary?.doc ?? null,
          outline: f.summary?.outline ?? [],
          sections: f.summary?.sections ?? [],
          keyTerms: f.summary?.keyTerms ?? [],
        };
      },
    }),
    read_file: tool({
      description:
        "Read pages of one of the learner's files (PDF pages, slides, document sections or transcript windows). Ask for specific `pages` (1-based) in long files; without them you get the first pages.",
      inputSchema: z.object({
        file_id: z.string(),
        pages: z.array(z.number().int().positive()).max(30).optional(),
      }),
      execute: async ({ file_id, pages }) => {
        const f = await findFile(file_id);
        if (!f) return { error: "File not found." };
        const r = await filePages(f, pages);
        if (!r.ok) return { name: f.name, error: notReady(f) };
        let budget = 60_000;
        const out: { page: number; label: string; text: string }[] = [];
        for (const p of r.pages) {
          if (budget <= 0) break;
          out.push({ page: p.page, label: p.label, text: p.text.slice(0, budget) });
          budget -= p.text.length;
        }
        return {
          name: f.name,
          totalPages: r.total,
          citeAs: f.kind === "audio" || f.kind === "video" ? `[${f.name} · <label>]` : `[${f.name} · p.N]`,
          pages: out,
          truncated: out.length < r.total || budget <= 0,
        };
      },
    }),
    search_files: tool({
      description:
        "Search the learner's files for passages (hybrid semantic + keyword). Optionally restrict to one file and a page range, e.g. 'slides 33 onwards' → page_from: 33.",
      inputSchema: z.object({
        query: z.string(),
        file_id: z.string().optional(),
        page_from: z.number().int().positive().optional(),
        page_to: z.number().int().positive().optional(),
      }),
      execute: async ({ query, file_id, page_from, page_to }) => {
        const f = file_id ? await findFile(file_id) : null;
        const hits = await hybridSearch(user, query, {
          fileIds: f ? [f._id] : undefined,
          subjectId: !f && kbSubjectId ? kbSubjectId : undefined,
          pageFrom: page_from,
          pageTo: page_to,
        });
        return hits.length
          ? {
              results: hits.map((h) => ({
                file_id: h.fileId,
                file_name: h.fileName,
                page: h.page,
                label: h.label,
                snippet: h.snippet,
              })),
            }
          : { results: [], note: "No matching passages in the learner's ready files." };
      },
    }),
    ...(hasWeb
      ? {
          web_search: tool({
            description: "Search the web for current or external information. Cite results inline as [n].",
            inputSchema: z.object({ query: z.string() }),
            execute: async ({ query }) => {
              const results = await webSearch(user, query);
              if (!results?.length) return { results: [] };
              sourcesPart ??= (() => {
                const p: SourcesPart = { type: "sources", sources: [] };
                live.add(p);
                return p;
              })();
              const numbered = results.map((r) => {
                const existing = sourcesPart!.sources.find((s) => s.url === r.url);
                if (existing) return { n: existing.n, ...r };
                const n = sourcesPart!.sources.length + 1;
                let site = r.url;
                try {
                  site = new URL(r.url).hostname.replace(/^www\./, "");
                } catch {}
                sourcesPart!.sources.push({ n, title: r.title, url: r.url, site, snippet: r.snippet });
                return { n, ...r };
              });
              live.changed(true);
              return {
                results: numbered.map((r) => ({ n: r.n, title: r.title, url: r.url, snippet: r.snippet })),
              };
            },
          }),
        }
      : {}),
    ask_user: tool({
      description:
        "Ask the learner a clarifying question with 2–5 options when the right approach genuinely depends on their answer. This ends your turn; their answer arrives as the next message.",
      inputSchema: z.object({
        question: z.string(),
        options: z.array(z.string()).min(2).max(5),
        multi: z.boolean().default(false).describe("Allow choosing several options"),
        skill: z.string().optional().describe("The skill this question is for, if any"),
      }),
      // No execute: the loop stops here and waits for the learner (spec 05).
    }),
    create_whiteboard_session: tool({
      description:
        "Create a spoken whiteboard lesson from a plan. Write a short intro inviting the learner to enter it afterwards.",
      inputSchema: z.object({
        title: z.string(),
        description: z.string(),
        keypoints: z.array(z.string()).min(2).max(8),
        tags: z.array(z.string()).max(4).default([]),
      }),
      execute: async (plan) => createSession("whiteboard", plan, null),
    }),
    create_pdf_session: tool({
      description: "Create a slide-by-slide walkthrough of one of the learner's PDFs.",
      inputSchema: z.object({
        file_id: z.string(),
        title: z.string(),
        description: z.string(),
        keypoints: z.array(z.string()).min(2).max(8),
        tags: z.array(z.string()).max(4).default([]),
      }),
      execute: async ({ file_id, ...plan }) => {
        const f = filesById.get(file_id);
        // PDFs, or slides/documents that were converted to PDF (spec 06, with LibreOffice).
        if (!f || !(f.kind === "pdf" || f.pdfGridId))
          return { error: "That file can't be walked through page by page (only PDFs, and slides or documents converted to PDF)." };
        if (f.status !== "ready") return { error: "That file is still being processed. Try again in a moment." };
        return createSession("pdf", plan, f._id);
      },
    }),
  };

  /** Saves a material and shows its card in the reply (spec 10). */
  function materialTool<S extends z.ZodType<Record<string, unknown>>>(
    description: string,
    inputSchema: S,
    save: (input: Record<string, unknown>) => Promise<Created | { error: string }>,
  ) {
    return tool({
      description,
      inputSchema,
      execute: async (input: Record<string, unknown>) => {
        const r = await save(input);
        if ("error" in r) return r;
        live.add({
          type: "material_card",
          materialId: r.materialId,
          kind: r.kind,
          title: r.title,
          description: r.description,
          count: r.count,
        });
        return {
          saved: true,
          material_id: r.materialId,
          items: r.count,
          note: "The learner sees a card that opens it. Reply with a short intro only.",
        };
      },
    });
  }

  const studyTools = {
    save_cheatsheet: materialTool(
      "Save a print-ready cheatsheet (opens in the cheatsheet editor). Every item should cite its source page when it comes from a file.",
      z.object({
        title: z.string(),
        description: z.string().describe("One sentence: what it covers"),
        sections: z
          .array(
            z.object({
              title: z.string(),
              items: z.array(
                z.object({
                  kind: z.enum(["bullet", "formula", "example", "table", "diagram"]),
                  term: z.string().optional().describe("Short keyword to highlight, e.g. 'Bayes:'"),
                  text: z.string().optional().describe("Markdown; inline maths as $...$"),
                  latex: z.string().optional().describe("formula items: LaTeX without $"),
                  rows: z.array(z.array(z.string())).optional().describe("table items: header row first"),
                  mermaid: z.string().optional().describe("diagram items: a small Mermaid diagram"),
                  citations: z.array(citationSchema).optional(),
                }),
              ),
            }),
          )
          .min(1),
        mistakes: z.array(z.string()).describe("Common mistakes, 2–5 bullets"),
      }),
      (input) => createCheatsheet(user, input, activity._id, tool_ === "cheatsheet" ? toolConfig : null),
    ),
    save_flashcards: materialTool(
      "Save a flashcard deck for spaced-repetition study.",
      z.object({
        title: z.string(),
        description: z.string(),
        cards: z
          .array(
            z.object({
              front: z.string(),
              back: z.string(),
              tags: z.array(z.string()).optional(),
              difficulty: z.enum(["easy", "medium", "hard"]).optional(),
              file_id: z.string().optional(),
              page: z.number().int().positive().optional(),
            }),
          )
          .min(1),
      }),
      (input) => createDeck(user, input, activity._id),
    ),
    save_quiz: materialTool(
      "Save an interactive quiz (the learner takes it on its own page, with grading). Types: mcq (answer = option index), multi (answer = array of indexes), tf (answer = true/false), numeric (answer = number, optional tolerance and unit), short (answer = model answer, rubric = 1–4 points for partial credit).",
      z.object({
        title: z.string(),
        description: z.string(),
        difficulty: z.enum(["easy", "medium", "hard", "mixed"]).optional(),
        questions: z
          .array(
            z.object({
              type: z.enum(["mcq", "multi", "tf", "short", "numeric"]),
              prompt: z.string(),
              options: z.array(z.string()).optional(),
              answer: z.any().describe("See the type list"),
              tolerance: z.number().optional(),
              unit: z.string().optional(),
              rubric: z.array(z.string()).optional(),
              explanation: z.string(),
              topic: z.string().describe("Short topic name, used to find weak topics"),
              file_id: z.string().optional(),
              page: z.number().int().positive().optional(),
              points: z.number().optional(),
            }),
          )
          .min(1),
      }),
      (input) => createQuiz(user, input, activity._id, tool_ === "quiz" ? toolConfig : null),
    ),
    save_study_plan: materialTool(
      "Save a day-by-day study plan (list and calendar views, .ics export, missed items reschedule automatically).",
      z.object({
        title: z.string(),
        description: z.string(),
        exams: z.array(z.object({ name: z.string(), date: z.string().describe("YYYY-MM-DD") })),
        hours_per_day: z.array(z.number()).optional().describe("7 numbers, Sunday first"),
        rest_days: z.array(z.number().int()).optional().describe("weekday numbers, Sunday = 0"),
        start_date: z.string().describe("YYYY-MM-DD"),
        file_ids: z.array(z.string()).optional(),
        items: z
          .array(
            z.object({
              date: z.string().describe("YYYY-MM-DD"),
              topic: z.string(),
              activity: z.enum(["whiteboard", "flashcards", "quiz", "reading", "practice", "review"]),
              minutes: z.number().int(),
              details: z.string().describe("e.g. 'Read pages 12–30 of Lecture4.pdf'"),
            }),
          )
          .min(1),
      }),
      (input) => createPlan(user, input, activity._id, tool_ === "planner" ? toolConfig : null),
    ),
    save_gap_report: materialTool(
      "Save a blind-spot (gap) report comparing the learner's notes with their slides/textbook/past papers.",
      z.object({
        title: z.string(),
        description: z.string(),
        files: z.array(
          z.object({ file_id: z.string(), role: z.enum(["my notes", "slides", "textbook", "past paper", "other"]) }),
        ),
        missed: z.array(
          z.object({
            topic: z.string(),
            importance: z.number().int().min(1).max(5).describe("5 = in a past paper or heavily emphasised"),
            why: z.string(),
            citations: z.array(citationSchema),
          }),
        ),
        contradictions: z.array(
          z.object({
            topic: z.string(),
            a: z.object({ text: z.string(), file_id: z.string(), page: z.number().int().positive() }),
            b: z.object({ text: z.string(), file_id: z.string(), page: z.number().int().positive() }),
            note: z.string().describe("Which one is right, if known"),
          }),
        ),
        shaky: z.array(
          z.object({ topic: z.string(), issue: z.string(), correction: z.string(), citations: z.array(citationSchema) }),
        ),
      }),
      (input) => createGapReport(user, input, activity._id),
    ),
  };

  async function createSession(
    kind: "whiteboard" | "pdf",
    plan: { title: string; description: string; keypoints: string[]; tags: string[] },
    fileId: ObjectId | null,
  ) {
    const now = new Date();
    const doc: ActivityDoc = {
      _id: new ObjectId(),
      userId: user._id,
      type: kind,
      title: plan.title.slice(0, 120),
      titleSource: "agent",
      prompt: null,
      fileIds: fileId ? [fileId] : [],
      tool: kind === "whiteboard" ? "whiteboard" : null,
      explanationMode,
      plan: { ...plan, fileId },
      parentActivityId: activity._id,
      pinned: false,
      createdAt: now,
      updatedAt: now,
    };
    await c.activities.insertOne(doc);
    // Spec 07: build the full lesson plan (pages per keypoint, goals) while the learner reads the card.
    void import("@/lib/teach/plan").then((m) => m.ensurePlan(user, doc)).catch(() => {});
    live.add({
      type: "session_card",
      activityId: doc._id.toHexString(),
      kind,
      title: plan.title,
      description: plan.description,
      tags: plan.tags,
      keypoints: plan.keypoints,
    });
    return { created: true, session_id: doc._id.toHexString(), kind };
  }

  // Spec 13: durable facts the learner states. "Pause memory" removes both memory tools.
  const memoryTools = {
    remember: tool({
      description:
        "Save a short, durable fact the learner explicitly told you (an exam date, what a test covers, a lasting preference). Never save guesses, opinions about them, or one-off details.",
      inputSchema: z.object({ fact: z.string().max(300).describe('e.g. "Has a test on the HCI Interaction chapter on Nov 12"') }),
      execute: async ({ fact }) => {
        const m = await addMemory(user, fact, activity._id);
        return m ? { saved: true, memory: m.content } : { saved: false, note: "Memory is paused." };
      },
    }),
  };
  // Spec 14: only when the learner turned videos on and the sandboxed worker is up.
  const videoOn = Boolean(user.videoEnabled) && (await workerAvailable());
  const create_video = tool({
    description:
      "Make a short animated explainer video (narrated, with captions). Takes a few minutes; the learner sees a progress card and can keep chatting.",
    inputSchema: z.object({
      title: z.string().max(120),
      topic: z.string().describe("What the video explains"),
      level: z.string().describe("e.g. 'high school', 'first-year university', 'beginner'"),
      focus: z.string().optional().describe("What to emphasise"),
      length_min: z.union([z.literal(1), z.literal(3), z.literal(5)]).default(1).describe("Minutes"),
      source_notes: z.string().max(20_000).optional().describe("Key facts from the learner's file or a web page"),
    }),
    execute: async (input) => {
      const now = new Date();
      const doc = {
        _id: new ObjectId(),
        userId: user._id,
        activityId: activity._id,
        title: input.title.slice(0, 120),
        topic: input.topic.slice(0, 500),
        level: input.level.slice(0, 80),
        focus: (input.focus ?? "").slice(0, 500),
        sourceNotes: input.source_notes ?? "",
        lengthMin: input.length_min,
        persona: user.voice?.persona ?? DEFAULT_VOICE.persona,
        stage: "script" as const,
        progress: { done: 0, total: 0 },
        scenes: [],
        fileId: null,
        durationSec: null,
        error: null,
        shareToken: null,
        createdAt: now,
        updatedAt: now,
      };
      await c.videos.insertOne(doc);
      void runVideo(user, doc._id);
      live.add({ type: "video_card", videoId: doc._id.toHexString(), title: doc.title });
      return {
        started: true,
        video_id: doc._id.toHexString(),
        note: "The learner sees a progress card with the player. Reply with one or two sentences only.",
      };
    },
  });
  const { recall_memory, ...otherTools } = tools;
  const allTools = user.memoryPaused
    ? { ...otherTools, ...studyTools, ...(videoOn ? { create_video } : {}) }
    : { recall_memory, ...otherTools, ...memoryTools, ...studyTools, ...(videoOn ? { create_video } : {}) };

  // ---------- Prompt ----------
  const fileList = files.length
    ? files
        .map(
          (f) =>
            `- ${f.name} (file_id ${f._id.toHexString()}, ${f.kind}, ${f.status === "ready" ? `${f.pageCount ?? "?"} pages` : f.status})`,
        )
        .join("\n")
    : "(none)";
  const instructions = [
    "You are Lumi, the tutor inside Lantern, an open-source study app. You teach from the learner's own files.",
    "Teach, don't just answer: explain, check understanding, adapt. Be warm, concise and concrete.",
    teachingStyleInstructions(explanationMode),
    `Reply in ${languageLabel(user, activity)}.`,
    "Format with Markdown. Write maths in LaTeX ($...$ inline, $$...$$ display). Cite files as [filename · p.N] and web results as [n].",
    "Use tools when they help: recall_memory for a new topic, load_skill before specialised tasks, read_file / search_files for the learner's material, ask_user only when the answer really changes what you do.",
    user.memoryPaused
      ? "The learner paused memory: don't refer to past sessions or remembered facts."
      : "When the learner states a durable fact about themselves or their course (exam date, what a test covers, a lasting preference), save it with remember. Use what recall_memory returns (persona, memories) to personalise the answer.",
    "Never claim to have read a file you didn't read. If a tool fails, say so briefly and continue.",
    "Long files (over ~150 pages): never read the whole file. Call get_file_overview, pick the relevant sections, then read_file those pages or search_files within the file. If the learner scopes a request ('just slides 33 onwards'), filter by those pages. For a vague request on a long file, ask with ask_user: concise summary / detailed summary / guided close reading.",
    `Skills you can load:\n${await skillIndex()}`,
    `Files in this conversation:\n${fileList}`,
    tool_ ? TOOL_GUIDANCE[tool_] : "",
    tool_ ? describeToolConfig(tool_, toolConfig) : "",
    videoOn
      ? "Explainer videos: when the learner asks for a video or animation, load the explainerVideo skill, then use create_video."
      : "",
    "Study materials: when the learner asks for a cheatsheet, flashcards, a quiz, a study plan or a blind-spot check (even without a tool chip), load that skill and save it with the matching save_* tool, so it opens in its own editor. Use real file_ids and page numbers for citations.",
    kbEnabled ? "The learner turned on 'search all my files': use search_files to ground your answer." : "",
    hasWeb
      ? mode === "deep"
        ? "Deep mode: research carefully. Use web_search for anything current or not in the files, and read more of the files."
        : "web_search is available for current or external information."
      : "",
    mode === "fast" ? "Fast mode: answer directly and briefly; avoid unnecessary tool calls." : "",
    `Today is ${new Date().toDateString()}.`,
  ]
    .filter(Boolean)
    .join("\n\n");

  // ---------- Stream ----------
  let askPending = false;
  // Spec 15: while the SDK backs off on a 429, say so under the running step.
  const busy = `${providerInfo(model.provider)?.name ?? model.provider}${creds?.plan === "free" ? " free tier" : ""} is busy, retrying…`;
  onRateLimited(() => {
    const step = thinking ?? lastStep();
    if (step?.status !== "running" || step.subline === busy) return;
    step.subline = busy;
    live.changed(true);
  });
  try {
    const result = streamText({
      model: model.model,
      instructions,
      messages: toModelMessages(history, filesById),
      tools: allTools,
      stopWhen: isStepCount(MAX_STEPS[mode]),
      abortSignal: live.controller.signal,
      maxRetries: retriesFor(model.provider, creds?.plan),
      // Spec 15: every step is a model call; rate-gated keys (Mistral free) wait their turn.
      prepareStep: async () => {
        if (creds) await gate(model.provider, creds.key, creds.plan);
        return {};
      },
    });

    for await (const part of result.stream) {
      switch (part.type) {
        case "start-step":
          plannedTools = [];
          thinking = live.addStep("thinking", "Agent is thinking");
          break;
        case "reasoning-delta":
          // Raw chain-of-thought is never shown; the step gets a short summary instead.
          break;
        case "text-delta":
          if (thinking) {
            live.finishStep(thinking, { detail: summarize(plannedTools, "Writing the answer") });
            thinking = null;
          }
          live.appendText(part.text);
          break;
        case "tool-call": {
          plannedTools.push(part.toolName);
          if (thinking) {
            live.finishStep(thinking, { detail: summarize(plannedTools) });
            thinking = null;
          }
          const input = part.input as Record<string, unknown>;
          if (part.toolName === "ask_user") {
            const q = input as { question: string; options: string[]; multi?: boolean; skill?: string };
            live.add({
              type: "ask_user",
              id: part.toolCallId,
              question: q.question,
              options: q.options,
              multi: Boolean(q.multi),
              skill: q.skill ?? null,
              answer: null,
            });
            askPending = true;
            break;
          }
          const step = openToolStep(part.toolName, input);
          if (step) stepFor.set(part.toolCallId, step);
          break;
        }
        case "tool-result": {
          const step = stepFor.get(part.toolCallId);
          const out = part.output as Record<string, unknown> | undefined;
          if (step) {
            if (out && typeof out.error === "string")
              live.finishStep(step, { status: "error", detail: out.error });
            else closeToolStep(step, part.toolName, out);
          }
          break;
        }
        case "tool-error": {
          const step = stepFor.get(part.toolCallId);
          if (step) {
            live.finishStep(step, {
              status: "error",
              detail: part.error instanceof Error ? part.error.message : "This step failed.",
            });
          }
          break;
        }
        case "finish": {
          const u = part.totalUsage;
          await recordUsage({
            user,
            provider: model.provider,
            model: model.modelId,
            task: "teaching",
            slot: model.slot,
            activityId: activity._id,
            inputTokens: u.inputTokens,
            outputTokens: u.outputTokens,
            freeTier: creds?.plan === "free",
          });
          break;
        }
        case "error":
          throw part.error;
        case "abort":
          break;
      }
    }

    if (thinking) live.finishStep(thinking, { detail: summarize(plannedTools) });
    if (live.controller.signal.aborted) return live.finish("cancelled");
    return live.finish(askPending ? "waiting" : "done");
  } catch (err) {
    if (live.controller.signal.aborted) return live.finish("cancelled");
    const pe = toProviderError(model.provider, err);
    live.add({
      type: "error",
      kind: pe instanceof NoProviderError ? "missing" : pe.kind,
      message: pe.message,
    });
    return live.finish("error");
  }

  // ---------- timeline helpers ----------
  function openToolStep(name: string, input: Record<string, unknown>): StepPart | null {
    const prev = lastStep();
    switch (name) {
      case "recall_memory":
        return live.addStep("memory", "Recalling memory");
      case "remember":
        return live.addStep("memory", "Saving to memory", { detail: String(input.fact ?? "") });
      case "load_skill": {
        const skill = String(input.name ?? "");
        // Several skills in a row share one "Loading skills" step with pills.
        if (prev?.kind === "skills") {
          prev.pills = [...(prev.pills ?? []), skill];
          prev.status = "running";
          live.changed(true);
          return prev;
        }
        return live.addStep("skills", "Loading skills", { pills: [skill] });
      }
      case "read_file": {
        const f = filesById.get(String(input.file_id));
        if (prev?.kind === "read") {
          const n = (prev.pills?.length ?? 1) + 1;
          prev.pills = [...(prev.pills ?? []), f?.name ?? "file"];
          prev.label = `Reading ${n} files`;
          prev.status = "running";
          live.changed(true);
          return prev;
        }
        return live.addStep("read", "Reading 1 file", { pills: [f?.name ?? "file"] });
      }
      case "get_file_overview": {
        const f = filesById.get(String(input.file_id));
        return live.addStep("read", "Reading the overview", { pills: [f?.name ?? "file"] });
      }
      case "search_files":
        return live.addStep("search_files", "Finding files…", {
          detail: `Query: ${String(input.query ?? "")}`,
        });
      case "web_search":
        return live.addStep("web", "Searching the web", { detail: `Query: ${String(input.query ?? "")}` });
      case "create_whiteboard_session":
        return live.addStep("session", "Creating whiteboard session…", { subline: SESSION_SUBLINE });
      case "create_pdf_session":
        return live.addStep("session", "Creating PDF session…", { subline: SESSION_SUBLINE });
      case "create_video":
        return live.addStep("tool", "Starting your video…");
      default:
        if (MATERIAL_TOOLS[name]) return live.addStep("tool", MATERIAL_TOOLS[name].running);
        return live.addStep("tool", name);
    }
  }

  function closeToolStep(step: StepPart, name: string, out: Record<string, unknown> | undefined) {
    switch (name) {
      case "recall_memory": {
        const mems = (out?.memories as string[] | undefined) ?? [];
        live.finishStep(step, {
          detail: `Retrieved memory: ${mems.length ? mems.join(" · ") : "(no relevant memory)"}`,
        });
        break;
      }
      case "read_file": {
        const n = step.pills?.length ?? 1;
        live.finishStep(step, { label: `Read ${n} file${n === 1 ? "" : "s"}` });
        break;
      }
      case "search_files": {
        const n = (out?.results as unknown[] | undefined)?.length ?? 0;
        live.finishStep(step, {
          label: n ? `Found ${n} passage${n === 1 ? "" : "s"}` : "No matching passages",
        });
        break;
      }
      case "web_search": {
        const n = (out?.results as unknown[] | undefined)?.length ?? 0;
        live.finishStep(step, { label: `Searched the web · ${n} result${n === 1 ? "" : "s"}` });
        break;
      }
      case "create_whiteboard_session":
        live.finishStep(step, { label: "Created whiteboard session" });
        break;
      case "create_pdf_session":
        live.finishStep(step, { label: "Created PDF session" });
        break;
      case "remember":
        live.finishStep(step, { label: out?.saved ? "Saved to memory" : "Memory is paused" });
        break;
      case "create_video":
        live.finishStep(step, { label: "Video started" });
        break;
      default:
        if (MATERIAL_TOOLS[name]) {
          live.finishStep(step, { label: MATERIAL_TOOLS[name].done });
          break;
        }
        live.finishStep(step);
    }
  }
}

const TOOL_SUMMARY: Record<string, string> = {
  recall_memory: "recall what I know about you",
  remember: "remember that for later",
  load_skill: "load the right skill",
  read_file: "read your files",
  get_file_overview: "skim the file overview",
  search_files: "search your files",
  web_search: "search the web",
  ask_user: "ask you a quick question",
  create_whiteboard_session: "prepare a whiteboard lesson",
  create_pdf_session: "prepare a PDF walkthrough",
  create_video: "make an explainer video",
  ...Object.fromEntries(Object.entries(MATERIAL_TOOLS).map(([k, v]) => [k, v.summary])),
};

/** A short, human summary of what the model decided to do (not its raw reasoning). */
function summarize(tools: string[], fallback = "Answering directly") {
  const uniq = [...new Set(tools)].map((t) => TOOL_SUMMARY[t] ?? t);
  return uniq.length ? `Plan: ${uniq.join(", then ")}.` : fallback;
}

/** Auto-title after the first exchange (spec 05: generated by the fast model). */
export async function autoTitle(
  user: UserDoc,
  activity: ActivityDoc,
  firstUser: string,
  firstAnswer: string,
) {
  const { runText } = await import("./generate");
  const r = await runText({
    user,
    slot: "fast",
    task: "title",
    prompt: `Write a short title (at most 6 words, no quotes, no trailing punctuation) for this study conversation.\n\nLearner: ${firstUser.slice(0, 600)}\n\nTutor: ${firstAnswer.slice(0, 600)}`,
    maxOutputTokens: 24,
    activityId: activity._id,
  });
  return r.text
    .replace(/^["'“”\s#*]+|["'“”\s.*]+$/g, "")
    .split("\n")[0]
    .slice(0, 80);
}
