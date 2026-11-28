// Spec 14: pure helpers around LLM-written Manim code. The worker's sandbox is the real
// protection; these checks catch obvious mistakes early and save a render round-trip.

export const sceneName = (i: number) => `Scene${i + 1}`;

/** The Python code from a model reply (a ```python block, or the whole reply). */
export function extractCode(text: string): string {
  const m = /```(?:python|py)?\s*\n([\s\S]*?)```/i.exec(text);
  return (m ? m[1] : text).trim() + "\n";
}

const ALLOWED_IMPORTS = new Set(["manim", "numpy", "math", "random"]);
const FORBIDDEN = /\b(open|exec|eval|compile|__import__|globals|getattr|setattr|input|breakpoint)\s*\(|\b(os|sys|subprocess|socket|shutil|pathlib|ctypes|importlib|urllib|requests|http)\b\s*\./;

/** A problem to send back to the model, or null when the code looks renderable. */
export function checkSceneCode(code: string, name: string): string | null {
  for (const line of code.split("\n")) {
    const m = /^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w.]+))/.exec(line);
    if (m && !ALLOWED_IMPORTS.has((m[1] ?? m[2]).split(".")[0])) return `Import not allowed: "${line.trim()}". Only manim, numpy, math and random.`;
  }
  const bad = FORBIDDEN.exec(code);
  if (bad) return `"${bad[0].trim()}" is not allowed in scene code.`;
  if (!new RegExp(`^class\\s+${name}\\s*\\(`, "m").test(code)) return `Define the scene as \`class ${name}(Scene):\`.`;
  if (!/def\s+construct\s*\(\s*self/.test(code)) return "The scene needs a construct(self) method.";
  return null;
}

/** A plain title card that always renders: used when a scene keeps failing. */
export function fallbackScene(name: string, narration: string, seconds: number): string {
  const title = narration.split(/(?<=[.!?])\s/)[0].slice(0, 80);
  const wait = Math.max(0.5, seconds - 1).toFixed(2);
  return [
    "from manim import *",
    "",
    `class ${name}(Scene):`,
    "    def construct(self):",
    `        t = Text(${JSON.stringify(title)}, font_size=36)`,
    "        if t.width > 12:",
    "            t.scale_to_fit_width(12)",
    "        self.play(FadeIn(t), run_time=1)",
    `        self.wait(${wait})`,
    "",
  ].join("\n");
}
