import type { Metadata } from "next";
import { Suspense } from "react";
import FileViewer from "@/components/kb/FileViewer";

export const metadata: Metadata = { title: "File" };

export default function Page() {
  return (
    <Suspense>
      <FileViewer />
    </Suspense>
  );
}
