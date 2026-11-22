import type { Metadata } from "next";
import { Suspense } from "react";
import CoursePage from "@/components/courses/CoursePage";

export const metadata: Metadata = { title: "Course" };

export default function Page() {
  return (
    <Suspense>
      <CoursePage />
    </Suspense>
  );
}
