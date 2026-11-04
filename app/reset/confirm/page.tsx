import type { Metadata } from "next";
import { Suspense } from "react";
import ResetConfirmScreen from "@/components/screens/ResetConfirm";

export const metadata: Metadata = { title: "Choose a new password" };

export default function Page() {
  return (
    <Suspense>
      <ResetConfirmScreen />
    </Suspense>
  );
}
