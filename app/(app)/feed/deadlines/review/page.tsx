import type { Metadata } from "next";
import DeadlineReview from "@/components/feed/DeadlineReview";

export const metadata: Metadata = { title: "Review deadlines" };

export default function Page() {
  return <DeadlineReview />;
}
