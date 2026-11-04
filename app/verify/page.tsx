import type { Metadata } from "next";
import { Suspense } from "react";
import VerifyScreen from "@/components/screens/Verify";

export const metadata: Metadata = { title: "Verify your email" };

export default function Page() {
  return (
    <Suspense>
      <VerifyScreen />
    </Suspense>
  );
}
