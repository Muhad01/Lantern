import type { Metadata } from "next";
import FullScreenNotice from "@/components/FullScreenNotice";

export const metadata: Metadata = { title: "Offline" };

/** Served by the service worker when a page isn't cached and there's no connection. */
export default function Page() {
  return (
    <FullScreenNotice title="You're offline" action={{ href: "/flashcards/demo", label: "Study flashcards" }}>
      This page needs a connection. Flashcards and downloaded notes still work.
    </FullScreenNotice>
  );
}
