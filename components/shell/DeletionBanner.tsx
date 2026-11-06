"use client";

import { api } from "@/lib/client/api";
import { setMe, useMe } from "@/lib/client/me";
import { toast } from "@/lib/client/toast";
import type { Me } from "@/lib/shared/me";

/** App-wide notice during the 7-day deletion grace period (spec 03), with a one-click cancel. */
export default function DeletionBanner() {
  const me = useMe();
  if (!me?.deletionScheduledAt) return null;

  async function keep() {
    const r = await api<Me>("/api/account/delete", { method: "DELETE" });
    if (r.ok) {
      setMe(r.data);
      toast("Deletion cancelled. Your account stays.");
    } else toast(r.error, "error");
  }

  return (
    <div className="ln-banner ln-banner--danger deletion-banner" role="alert">
      <span style={{ flex: 1 }}>
        Your account will be deleted on{" "}
        <b>{new Date(me.deletionScheduledAt).toLocaleDateString(undefined, { dateStyle: "long" })}</b>.
      </span>
      <button type="button" className="ln-btn ln-btn--primary ln-btn--sm" onClick={keep}>
        Keep my account
      </button>
    </div>
  );
}
