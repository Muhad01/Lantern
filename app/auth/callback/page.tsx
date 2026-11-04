import type { Metadata } from "next";
import { Suspense } from "react";
import AuthCallbackScreen from "@/components/screens/AuthCallback";

export const metadata: Metadata = { title: "Authenticating" };

export default function Page() {
  return (
    <Suspense>
      <AuthCallbackScreen />
    </Suspense>
  );
}
