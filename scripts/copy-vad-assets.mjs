// Spec 15: Silero VAD runs in the browser. Its worklet, model and the matching onnxruntime-web
// WebAssembly files are served from public/vad/ (no CDN), copied here before dev and build.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const vadDir = path.dirname(require.resolve("@ricky0123/vad-web/package.json"));
// vad-web pins its own onnxruntime-web; the .wasm must match that exact version.
const ortDir = [
  path.join(vadDir, "node_modules", "onnxruntime-web", "dist"),
  path.join(process.cwd(), "node_modules", "onnxruntime-web", "dist"),
].find((d) => existsSync(d));
if (!ortDir) throw new Error("onnxruntime-web isn't installed.");
const out = path.join(process.cwd(), "public", "vad");
mkdirSync(out, { recursive: true });

const files = [
  [path.join(vadDir, "dist", "vad.worklet.bundle.min.js"), "vad.worklet.bundle.min.js"],
  [path.join(vadDir, "dist", "silero_vad_v5.onnx"), "silero_vad_v5.onnx"],
  ...readdirSync(ortDir)
    .filter((f) => /^ort-wasm-simd-threaded(\.jsep)?\.(wasm|mjs)$/.test(f))
    .map((f) => [path.join(ortDir, f), f]),
];
for (const [from, name] of files) {
  if (!existsSync(from)) throw new Error(`Missing ${from}`);
  copyFileSync(from, path.join(out, name));
}
console.log(`[vad] copied ${files.length} files to public/vad`);
