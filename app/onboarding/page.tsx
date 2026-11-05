import type { Metadata } from "next";
import OnboardingScreen from "@/components/screens/Onboarding";

export const metadata: Metadata = { title: "Connect your AI provider" };

export default function Page() {
  return <OnboardingScreen />;
}
