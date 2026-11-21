import type { Metadata } from "next";
import { Suspense } from "react";
import { PlannerRoute } from "@/components/study/Routes";

export const metadata: Metadata = { title: "Study plan" };

export default function Page() {
  return (
    <Suspense>
      <PlannerRoute />
    </Suspense>
  );
}
