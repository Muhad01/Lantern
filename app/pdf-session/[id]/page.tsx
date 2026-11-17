import type { Metadata } from "next";
import { Suspense } from "react";
import DemoOrPlaceholder from "@/components/DemoOrPlaceholder";
import SessionRoute from "@/components/session/SessionRoute";
import PdfSessionScreen from "@/components/screens/PdfSession";

export const metadata: Metadata = { title: "PDF walkthrough" };

export default function Page() {
  return (
    <Suspense>
      <DemoOrPlaceholder
        param="id"
        demo={<PdfSessionScreen />}
        placeholder={<SessionRoute />}
      />
    </Suspense>
  );
}
