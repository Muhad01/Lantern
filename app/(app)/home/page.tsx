import type { Metadata } from "next";
import { Suspense } from "react";
import HomeScreen from "@/components/home/HomeScreen";

export const metadata: Metadata = { title: "Home" };

export default function Page() {
  // Home reads ?compose=1 (keyboard shortcuts), so it renders inside Suspense.
  return (
    <Suspense>
      <HomeScreen />
    </Suspense>
  );
}
