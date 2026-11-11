"use client";

import { useParams } from "next/navigation";
import ChatScreen from "@/components/screens/Chat";
import ConversationView from "@/components/chat/ConversationView";

/** /c/[id]: "demo" shows the design's sample conversation; anything else is a live conversation. */
export default function ConversationScreen() {
  const { id } = useParams<{ id: string }>();
  if (id === "demo") return <ChatScreen />;
  return <ConversationView key={id} id={id} />;
}
