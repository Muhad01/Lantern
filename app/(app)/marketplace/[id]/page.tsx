import type { Metadata } from "next";
import { Suspense } from "react";
import TemplatePreview from "@/components/courses/TemplatePreview";

export const metadata: Metadata = { title: "Course preview" };

export default function Page() {
  return (
    <Suspense>
      <TemplatePreview />
    </Suspense>
  );
}
