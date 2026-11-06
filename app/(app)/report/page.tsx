import type { Metadata } from "next";
import ReportScreen from "@/components/screens/Report";

export const metadata: Metadata = { title: "Blind-spot report" };

export default function Page() {
  return <ReportScreen />;
}
