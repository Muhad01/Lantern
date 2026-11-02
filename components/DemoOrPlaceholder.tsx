"use client";

import { useParams } from "next/navigation";
import type { ReactNode } from "react";

/**
 * Session routes (/pdf-session/[id], /whiteboard/[id], /flashcards/[deckId]) show the design
 * demo for id "demo"; real sessions arrive with their specs, so other ids get the placeholder.
 */
export default function DemoOrPlaceholder({
  param,
  demo,
  placeholder,
}: {
  param: string;
  demo: ReactNode;
  placeholder: ReactNode;
}) {
  const params = useParams();
  return <>{params[param] === "demo" ? demo : placeholder}</>;
}
