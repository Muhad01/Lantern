import type { Metadata } from "next";
import WhiteboardScreen from "@/components/screens/Whiteboard";
import TutorialBanner from "@/components/TutorialBanner";

export const metadata: Metadata = { title: "Whiteboard tutorial" };

/** Static sample board (spec 02/09) with the whiteboard tour on demand. */
export default function Page() {
  return (
    <>
      <WhiteboardScreen />
      <TutorialBanner />
    </>
  );
}
