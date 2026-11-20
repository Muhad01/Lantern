import type { Metadata } from "next";
import { Suspense } from "react";
import { CheatsheetRoute } from "@/components/study/Routes";

export const metadata: Metadata = { title: "Cheatsheet" };

export default function Page() {
  return (
    <Suspense>
      <CheatsheetRoute />
    </Suspense>
  );
}
