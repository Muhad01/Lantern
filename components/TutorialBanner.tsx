"use client";

import Link from "next/link";
import { useState } from "react";
import WhiteboardTour from "@/components/session/WhiteboardTour";

/** Overlay on the sample whiteboard at /whiteboard/tutorial (spec 09): nothing here is live. */
export default function TutorialBanner() {
  const [tour, setTour] = useState(false);
  return (
    <>
      <div className="tutorial-banner" role="status">
        <b>Sample lesson.</b>
        <span>Nothing here is live or saved. Explore the controls, or take the tour.</span>
        <button type="button" className="ln-btn ln-btn--secondary ln-btn--sm" onClick={() => setTour(true)}>
          Show me around
        </button>
        <Link className="ln-btn ln-btn--primary ln-btn--sm" href="/home">
          Done
        </Link>
      </div>
      <WhiteboardTour open={tour} onFinish={() => setTour(false)} finishLabel="Done" />
    </>
  );
}
