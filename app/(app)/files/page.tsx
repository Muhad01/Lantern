import type { Metadata } from "next";
import KnowledgeBase from "@/components/kb/KnowledgeBase";

export const metadata: Metadata = { title: "Knowledge base" };

export default function Page() {
  return <KnowledgeBase />;
}
