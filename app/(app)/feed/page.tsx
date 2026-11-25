import type { Metadata } from "next";
import FeedScreen from "@/components/screens/Feed";

export const metadata: Metadata = { title: "Learning feed" };

export default function Page() {
  return <FeedScreen />;
}
