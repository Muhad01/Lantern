import type { Metadata } from "next";
import { Suspense } from "react";
import ConversationScreen from "@/components/screens/Conversation";

export const metadata: Metadata = { title: "Conversation" };

export default function Page() {
  return (
    <Suspense>
      <ConversationScreen />
    </Suspense>
  );
}
