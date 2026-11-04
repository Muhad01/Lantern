import type { Metadata } from "next";
import { Suspense } from "react";
import MainScreen from "@/components/screens/Main";

export const metadata: Metadata = { title: "Sign in" };

export default function Page() {
  // The form reads ?mode, ?next and ?error from the URL.
  return (
    <Suspense>
      <MainScreen />
    </Suspense>
  );
}
