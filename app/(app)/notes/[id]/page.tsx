import type { Metadata } from "next";
import { Suspense } from "react";
import { NotesRoute } from "@/components/study/Routes";

export const metadata: Metadata = { title: "Notes" };

export default function Page() {
  return (
    <Suspense>
      <NotesRoute />
    </Suspense>
  );
}
