"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Composer from "@/components/home/Composer";
import { useConversation } from "@/lib/client/conversation";
import { useHandsFree } from "@/lib/client/handsfree";
import { useMe } from "@/lib/client/me";
import { toast } from "@/lib/client/toast";
import ChatHeader from "./ChatHeader";
import { AssistantMessage, UserMessage } from "./MessageView";

const DOCK_PLACEHOLDER = "Ask me to teach, solve, review, or research anything…";
const LOCKED = "Please complete the interaction above first";

/** /c/[id]: a live conversation with Lumi (spec 05). */
export default function ConversationView({ id }: { id: string }) {
  const me = useMe();
  const convo = useConversation(id);
  const { activity, messages, busy } = convo;
  const [voiceOn, setVoiceOn] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  // File name → id for clickable page citations (spec 06).
  const fileLinks: Record<string, string> = {};
  for (const f of activity?.files ?? []) fileLinks[f.name] = f.id;
  for (const m of messages)
    for (const p of m.parts) if (p.type === "files") for (const f of p.files) fileLinks[f.name] = f.id;

  const last = messages[messages.length - 1];
  const streaming = busy || last?.status === "streaming";
  const waiting = last?.role === "assistant" && last.status === "waiting";

  const voice = useHandsFree(
    voiceOn,
    messages,
    (text) => void convo.send({ text, mode: me?.chatMode }),
    me?.voice.speed ?? 1,
  );

  // Follow the stream unless the reader has scrolled up.
  useEffect(() => {
    const onScroll = () => {
      stick.current = window.innerHeight + window.scrollY >= document.body.scrollHeight - 160;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    if (stick.current) bottom.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  useEffect(() => {
    if (convo.error) toast(convo.error, "error");
  }, [convo.error]);

  if (!activity) {
    return convo.error ? (
      <div className="page">
        <div className="ln-empty">
          <h1 className="h-title">Conversation not found</h1>
          <p>{convo.error}</p>
          <Link className="ln-btn ln-btn--secondary" href="/home">
            Start a new chat
          </Link>
        </div>
      </div>
    ) : (
      <div className="page chat" aria-busy="true">
        <div className="ln-skel" style={{ height: 28, width: "40%" }} />
        <div className="ln-skel" style={{ height: 64, width: "60%", alignSelf: "flex-end" }} />
        <div className="ln-skel" style={{ height: 120 }} />
      </div>
    );
  }

  return (
    <div className="chat">
      <ChatHeader
        activity={activity}
        messages={messages}
        onChange={convo.setActivity}
        voiceOn={voiceOn}
        onVoice={(on) => {
          if (on && !voice.supported) {
            toast("Voice mode needs a browser with speech recognition (Chrome or Edge).", "error");
            return;
          }
          setVoiceOn(on);
        }}
        voiceState={voice.state}
      />

      <div className="chat__log" role="log" aria-label="Conversation">
        {messages.map((m, i) =>
          m.role === "user" ? (
            <UserMessage key={m.id} m={m} />
          ) : (
            <AssistantMessage
              key={m.id}
              m={m}
              isLast={i === messages.length - 1}
              busy={streaming}
              onAnswer={(a) => void convo.answer(a)}
              onRegenerate={() => void convo.regenerate()}
              fileLinks={fileLinks}
            />
          ),
        )}
        {voiceOn && voice.state !== "idle" && (
          <div className="chat__voice" role="status">
            {voice.state === "speaking" ? "🎧 Reading the answer aloud…" : `🎙 Listening… ${voice.heard}`}
          </div>
        )}
        <div ref={bottom} />
      </div>

      <div className="chat__dock">
        <Composer
          dock
          placeholderText={DOCK_PLACEHOLDER}
          lockedReason={waiting ? LOCKED : null}
          streaming={streaming}
          onStop={() => void convo.stop()}
          onSend={(p) => convo.send(p)}
        />
      </div>
    </div>
  );
}
