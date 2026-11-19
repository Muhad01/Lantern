import { z } from "zod";
import { QUESTION_TYPES } from "@/lib/shared/study";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Validates the composer's tool setup form (spec 10 §10) before it reaches the agent. */
export const ToolConfigSchema = z
  .object({
    pages: z.union([z.literal(1), z.literal(2), z.literal(4), z.literal(12)]),
    density: z.enum(["compact", "normal"]),
    formulas: z.boolean(),
    examples: z.boolean(),
    count: z.number().int().min(1).max(100),
    types: z.array(z.enum(QUESTION_TYPES)).min(1).max(5),
    difficulty: z.enum(["easy", "medium", "hard", "mixed"]),
    scope: z.string().trim().max(300),
    timer: z.enum(["off", "quiz", "question"]),
    timerMinutes: z.number().min(0.25).max(240),
    exams: z.array(z.object({ name: z.string().trim().min(1).max(120), date })).max(10),
    hoursPerDay: z.array(z.number().min(0).max(16)).length(7),
    restDays: z.array(z.number().int().min(0).max(6)).max(7),
    startDate: date,
    topics: z.string().trim().max(1000),
  })
  .partial()
  .strict();
