import type { Metadata } from "next";
import LandingScreen from "@/components/screens/Landing";

export const metadata: Metadata = {
  title: { absolute: "Lantern · Learn from your own notes" },
};

export default function Page() {
  return <LandingScreen />;
}
