import type { Metadata } from "next";
import { Suspense } from "react";
import { DeckEditRoute } from "@/components/study/Routes";

export const metadata: Metadata = { title: "Edit deck" };

export default function Page() {
  return (
    <Suspense>
      <DeckEditRoute />
    </Suspense>
  );
}
