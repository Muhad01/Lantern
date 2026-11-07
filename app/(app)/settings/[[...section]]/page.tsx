import type { Metadata } from "next";
import { Suspense } from "react";
import SettingsScreen from "@/components/settings/SettingsScreen";

export const metadata: Metadata = { title: "Settings" };

/** /settings/<section> (spec 03): general, providers, models, voice, integrations, notifications, usage, data, about. */
export default function Page() {
  return (
    <Suspense
      fallback={
        <div className="page">
          <div className="ln-skel" style={{ height: 420 }} />
        </div>
      }
    >
      <SettingsScreen />
    </Suspense>
  );
}
