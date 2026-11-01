import type { NextConfig } from "next";
import pkg from "./package.json";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Spec 06 ingestion: native addons and binaries are loaded from node_modules at runtime.
  serverExternalPackages: [
    "@napi-rs/canvas",
    "@huggingface/transformers",
    "onnxruntime-node",
    "sharp",
    "ffmpeg-static",
    "kokoro-js",
    "unpdf",
    "mammoth",
    "tesseract.js",
    "tesseract.js-core",
  ],
  outputFileTracingIncludes: {
    "/api/**/*": ["./node_modules/ffmpeg-static/ffmpeg*"],
  },
  env: {
    // Shown in the sidebar ("What's new · v0.2.0") and the system check report.
    NEXT_PUBLIC_APP_VERSION: pkg.version,
    // Settings › About: commit (Vercel sets VERCEL_GIT_COMMIT_SHA) and license.
    NEXT_PUBLIC_COMMIT_SHA: process.env.NEXT_PUBLIC_COMMIT_SHA || process.env.VERCEL_GIT_COMMIT_SHA || "",
    NEXT_PUBLIC_LICENSE: (pkg as { license?: string }).license || "",
  },
  // Spec 02 routing: older demo paths point at their new homes.
  async redirects() {
    return [
      { source: "/chat", destination: "/c/demo", permanent: false },
      { source: "/knowledge-base", destination: "/files", permanent: false },
      { source: "/pdf-session", destination: "/pdf-session/demo", permanent: false },
      { source: "/whiteboard", destination: "/whiteboard/demo", permanent: false },
      { source: "/whiteboard/mobile", destination: "/whiteboard/demo", permanent: false },
      { source: "/flashcards", destination: "/flashcards/demo", permanent: false },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
