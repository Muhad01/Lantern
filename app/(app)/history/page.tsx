import type { Metadata } from "next";
import HistoryScreen from "@/components/screens/History";

export const metadata: Metadata = { title: "History" };

export default function Page() {
  return <HistoryScreen />;
}
