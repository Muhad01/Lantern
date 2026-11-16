"use client";

import { useParams } from "next/navigation";
import TutorSession from "./TutorSession";

/** /pdf-session/[id] and /whiteboard/[id]: a live lesson (spec 07). */
export default function SessionRoute() {
  const params = useParams();
  return <TutorSession key={String(params.id)} id={String(params.id)} />;
}
