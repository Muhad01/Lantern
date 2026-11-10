import type { ExplanationMode } from "@/lib/shared/settings";

/**
 * Teaching style per explanation mode (spec 04). Injected into the agent's system prompt
 * (spec 05). Independent of Fast/Normal/Deep, which only choose models.
 */
export const TEACHING_STYLE: Record<ExplanationMode, string> = {
  intuitive:
    "Teaching style: intuitive. Lead with an everyday analogy or picture, then connect it to the precise idea. Prefer intuition over formalism; introduce notation only once the idea makes sense.",
  step: "Teaching style: step-by-step. Break the idea into small numbered steps. Finish each step before the next, and check understanding briefly between steps.",
  rigorous:
    "Teaching style: rigorous. Start from precise definitions, state assumptions, and give proofs or derivations where they matter. Use correct notation and name the theorems you rely on.",
  eli5: "Teaching style: explain like I'm five. Use very simple words, short sentences and familiar examples. Avoid jargon; if a term is unavoidable, explain it in one plain sentence.",
  exam: "Teaching style: exam-focused. Emphasise what is typically tested, the standard question types, worked examples in exam format, marking-scheme keywords and the common traps students fall into.",
};

export function teachingStyleInstructions(mode: ExplanationMode | null | undefined): string {
  return TEACHING_STYLE[mode ?? "intuitive"];
}
