/** Craft Courses, Your Courses and the Marketplace (spec 11), shared by server and browser. */

export const LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_LABEL: Record<Level, string> = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" };

export const GOALS = ["exam", "project", "curiosity"] as const;
export type Goal = (typeof GOALS)[number];
export const GOAL_LABEL: Record<Goal, string> = { exam: "Pass an exam", project: "Build a project", curiosity: "Curiosity" };

export const STYLES = ["whiteboard", "reading", "practice"] as const;
export type CourseStyle = (typeof STYLES)[number];
export const STYLE_LABEL: Record<CourseStyle, string> = {
  whiteboard: "More whiteboard lessons",
  reading: "More reading",
  practice: "More practice",
};

export const LESSON_KINDS = ["whiteboard", "pdf", "reading", "quiz", "project"] as const;
export type LessonKind = (typeof LESSON_KINDS)[number];
export const LESSON_KIND_LABEL: Record<LessonKind, string> = {
  whiteboard: "Whiteboard lesson",
  pdf: "PDF walkthrough",
  reading: "Reading",
  quiz: "Practice quiz",
  project: "Project",
};
export const LESSON_KIND_ICON: Record<LessonKind, string> = {
  whiteboard: "✎",
  pdf: "📄",
  reading: "📖",
  quiz: "✓",
  project: "🛠",
};

export const CATEGORIES = [
  "Exam Prep",
  "Math & Statistics",
  "Computer Science",
  "AI & Data Science",
  "Science",
  "Business & Economics",
  "Psychology",
  "Philosophy",
  "Social Science",
  "Communication",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const COVER_COLORS = ["clay", "slate", "sage", "sand"] as const;
export const COVER_MOTIFS = [
  "graph",
  "matrix",
  "wave",
  "nodes",
  "blocks",
  "orbit",
  "bars",
  "quote",
  "spark",
  "scale",
  "atom",
  "tree",
] as const;
export type Cover = { color: (typeof COVER_COLORS)[number]; motif: (typeof COVER_MOTIFS)[number] };

/** A stable cover for a topic (generated courses get one from their title). */
export function coverFor(seed: string): Cover {
  let h = 0;
  for (const ch of seed.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { color: COVER_COLORS[h % COVER_COLORS.length], motif: COVER_MOTIFS[(h >>> 3) % COVER_MOTIFS.length] };
}

export interface LessonSource {
  fileId?: string;
  pages?: number[];
  /** A web resource the lesson draws on (title or URL). */
  web?: string;
}

export interface SyllabusLesson {
  id: string;
  title: string;
  kind: LessonKind;
  objectives: string[];
  minutes: number;
  sources: LessonSource[];
}

export interface SyllabusUnit {
  id: string;
  title: string;
  summary: string;
  lessons: SyllabusLesson[];
}

export type CourseStatus = "generating" | "draft" | "active" | "archived" | "failed";

/** A course card on Your Courses. */
export interface CourseSummary {
  id: string;
  title: string;
  description: string;
  level: Level;
  cover: Cover;
  status: CourseStatus;
  source: "generated" | "marketplace";
  lessons: number;
  completed: number;
  progress: number;
  lastOpenedAt: string | null;
  createdAt: string;
  completedAt: string | null;
}

export type LessonState = {
  status: "pending" | "ready" | "failed";
  completedAt: string | null;
  sessionId: string | null;
  materialId: string | null;
  /** reading / project Markdown */
  markdown: string | null;
};

/** The player (and the syllabus preview) of one course. */
export interface CourseView extends CourseSummary {
  goal: Goal;
  style: CourseStyle;
  hoursPerWeek: number;
  error: string | null;
  templateId: string | null;
  units: SyllabusUnit[];
  /** lessonId (or `unitquiz:<unitId>`) → state */
  lessons_: Record<string, LessonState>;
  lastLessonId: string | null;
  files: { id: string; name: string }[];
  /** Template courses: whether the learner can rate it, and their rating. */
  rating: { canRate: boolean; mine: { stars: number; review: string | null } | null } | null;
}

/** A marketplace template (JSON shipped in config/courses or fetched from a community registry). */
export interface CourseTemplate {
  id: string;
  title: string;
  description: string;
  category: Category;
  level: Level;
  publisher: string;
  verified: boolean;
  official: boolean;
  featured?: boolean;
  cover: Cover;
  hours: number;
  units: SyllabusUnit[];
}

/** A template as listed, with live stats from this instance. */
export interface TemplateCard extends Omit<CourseTemplate, "units"> {
  lessonCount: number;
  enrolled: number;
  rating: number | null;
  ratings: number;
}

export const lessonCount = (units: SyllabusUnit[]) => units.reduce((n, u) => n + u.lessons.length, 0);
export const courseMinutes = (units: SyllabusUnit[]) =>
  units.reduce((n, u) => n + u.lessons.reduce((m, l) => m + l.minutes, 0), 0);

/** Key of a unit's end-of-unit quiz in the lesson state map. */
export const unitQuizKey = (unitId: string) => `unitquiz:${unitId}`;
