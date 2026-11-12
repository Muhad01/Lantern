import assert from "node:assert/strict";
import { test } from "node:test";
import { messageText, type MessagePart } from "../lib/shared/chat";

test("messageText joins text parts and skips the rest", () => {
  const parts: MessagePart[] = [
    { type: "step", id: "s", kind: "thinking", label: "Thinking", status: "done", startedAt: "" },
    { type: "text", text: "  First paragraph." },
    { type: "sources", sources: [] },
    { type: "text", text: "Second.  " },
  ];
  assert.equal(messageText({ parts }), "First paragraph.\n\nSecond.");
  assert.equal(messageText({ parts: [] }), "");
});
