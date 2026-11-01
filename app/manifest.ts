import type { MetadataRoute } from "next";

/** PWA manifest (spec 02): installable app; offline support comes from public/sw.js. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Lantern",
    short_name: "Lantern",
    description: "An open-source AI study agent that teaches from your own lecture files.",
    start_url: "/home",
    scope: "/",
    display: "standalone",
    background_color: "#FAFAF7",
    theme_color: "#FAFAF7",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "New chat", url: "/home?compose=1" },
      { name: "Study flashcards", url: "/flashcards/demo" },
    ],
  };
}
