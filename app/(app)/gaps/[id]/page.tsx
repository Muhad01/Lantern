import type { Metadata } from "next";
import { Suspense } from "react";
import { GapRoute } from "@/components/study/Routes";

export const metadata: Metadata = { title: "Gap report" };

export default function Page() {
  return (
    <Suspense>
      <GapRoute />
    </Suspense>
  );
}
