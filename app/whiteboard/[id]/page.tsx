import type { Metadata } from "next";
import { Suspense } from "react";
import DemoOrPlaceholder from "@/components/DemoOrPlaceholder";
import SessionRoute from "@/components/session/SessionRoute";
import WhiteboardScreen from "@/components/screens/Whiteboard";

export const metadata: Metadata = { title: "Whiteboard session" };

export default function Page() {
  return (
    <Suspense>
      <DemoOrPlaceholder
        param="id"
        demo={<WhiteboardScreen />}
        placeholder={<SessionRoute />}
      />
    </Suspense>
  );
}
