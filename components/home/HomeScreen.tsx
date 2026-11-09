"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Lumi } from "@/components/Brand";
import ProductTour from "@/components/ProductTour";
import RightRail from "@/components/shell/RightRail";
import { GREETINGS } from "@/lib/shared/composer";
import Composer, { type ComposerHandle } from "./Composer";
import CraftComposer from "./CraftComposer";
import Discovery from "./Discovery";
import MarketplaceRow from "./MarketplaceRow";
import SkillChips from "./SkillChips";

// Greeting rotates per visit (spec 04): one step per page load, remembered on this device.
let visitGreeting: number | null = null;
function greetingIndex() {
  if (visitGreeting === null) {
    let n = 0;
    try {
      n = (Number(localStorage.getItem("lantern-greeting")) + 1) % GREETINGS.length || 0;
      localStorage.setItem("lantern-greeting", String(n));
    } catch {}
    visitGreeting = n;
  }
  return visitGreeting;
}

/** Home (spec 04): mode switch, greeting, composer, skill chips, discovery; right rail (spec 02). */
export default function HomeScreen() {
  const params = useSearchParams();
  // ?mode=craft opens Craft Courses (e.g. from the empty course shelf).
  const [mode, setMode] = useState<"inst" | "craft">(() => (params.get("mode") === "craft" ? "craft" : "inst"));
  const composer = useRef<ComposerHandle>(null);
  const greeting = useSyncExternalStore(
    () => () => {},
    greetingIndex,
    () => 0,
  );

  // "N" / "/" shortcuts land here with ?compose=1.
  useEffect(() => {
    if (params.get("compose")) composer.current?.focus();
  }, [params]);

  return (
    <>
      <div className="home">
        <div className="home__main">
          <div className="ln-seg" role="tablist" aria-label="Mode" data-tour="mode">
            <button role="tab" aria-selected={mode === "craft"} onClick={() => setMode("craft")}>
              Craft Courses
            </button>
            <button role="tab" aria-selected={mode === "inst"} onClick={() => setMode("inst")}>
              Instant Assistance
            </button>
          </div>

          {mode === "inst" ? (
            <div className="home__col">
              <div className="home__greet">
                <Lumi width={40} float wave />
                <h1 className="h-title">{GREETINGS[greeting]}</h1>
              </div>
              <Composer ref={composer} />
              <SkillChips composer={composer} />
              <Discovery />
            </div>
          ) : (
            <div className="home__col">
              <div className="home__greet" style={{ textAlign: "center" }}>
                <Lumi width={40} float />
                <h1 className="h-title">Build a course for anything you want to master.</h1>
              </div>
              <CraftComposer />
              <MarketplaceRow />
            </div>
          )}
        </div>
        <RightRail />
      </div>
      <ProductTour />
    </>
  );
}
