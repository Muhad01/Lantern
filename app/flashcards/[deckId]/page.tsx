import type { Metadata } from "next";
import { Suspense } from "react";
import DemoOrPlaceholder from "@/components/DemoOrPlaceholder";
import FlashcardsScreen from "@/components/screens/Flashcards";
import { DeckStudyRoute } from "@/components/study/Routes";

export const metadata: Metadata = { title: "Flashcards" };

/** Study mode (spec 10). The id "demo" still shows the design sample. */
export default function Page() {
  return (
    <Suspense>
      <DemoOrPlaceholder param="deckId" demo={<FlashcardsScreen />} placeholder={<DeckStudyRoute />} />
    </Suspense>
  );
}
