"use client";

import { useParams } from "next/navigation";
import CheatsheetEditor from "./CheatsheetEditor";
import DeckEditor from "./DeckEditor";
import FlashcardStudy from "./FlashcardStudy";
import GapReportView from "./GapReportView";
import NotesView from "./NotesView";
import PlannerView from "./PlannerView";
import QuizPlayer from "./QuizPlayer";

/** Spec 10 routes: read the id from the URL; a new id remounts the screen. */
function useId(param = "id") {
  return String(useParams()[param] ?? "");
}

export function CheatsheetRoute() {
  const id = useId();
  return <CheatsheetEditor key={id} id={id} />;
}
export function DeckStudyRoute() {
  const id = useId("deckId");
  return <FlashcardStudy key={id} id={id} />;
}
export function DeckEditRoute() {
  const id = useId("deckId");
  return <DeckEditor key={id} id={id} />;
}
export function QuizRoute() {
  const id = useId();
  return <QuizPlayer key={id} id={id} />;
}
export function PlannerRoute() {
  const id = useId();
  return <PlannerView key={id} id={id} />;
}
export function NotesRoute() {
  const id = useId();
  return <NotesView key={id} id={id} />;
}
export function GapRoute() {
  const id = useId();
  return <GapReportView key={id} id={id} />;
}
