"use client";

import type { ChatMessage } from "@/lib/shared/chat";
import { AssistantMessage, UserMessage } from "./MessageView";

/** Read-only message list for /share/[token]. */
export default function SharedConversation({ messages }: { messages: ChatMessage[] }) {
  return (
    <div className="chat__log">
      {messages.map((m, i) =>
        m.role === "user" ? (
          <UserMessage key={m.id} m={m} readOnly />
        ) : (
          <AssistantMessage key={m.id} m={m} isLast={i === messages.length - 1} readOnly />
        ),
      )}
    </div>
  );
}
