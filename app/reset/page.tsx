import type { Metadata } from "next";
import { Suspense } from "react";
import ResetScreen from "@/components/screens/Reset";

export const metadata: Metadata = { title: "Reset password" };

export default function Page() {
  return (
    <Suspense>
      <ResetScreen />
    </Suspense>
  );
}
