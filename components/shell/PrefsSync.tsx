"use client";

import { useEffect } from "react";
import { api } from "@/lib/client/api";
import { useMe } from "@/lib/client/me";
import { applyAccessibility, initThemeWatcher } from "@/lib/client/theme";
import { toast } from "@/lib/client/toast";

type UsageToday = { today: { cost: number }; budget: number | null };

const todayKey = () => new Date().toISOString().slice(0, 10);

/**
 * Keeps per-account settings applied on this device (accessibility, "System" theme) and shows the
 * soft daily budget warning (spec 03): a toast, at most once a day, never a block.
 */
export default function PrefsSync() {
  const me = useMe();

  useEffect(() => {
    initThemeWatcher();
  }, []);

  useEffect(() => {
    if (me) applyAccessibility(me.accessibility);
  }, [me]);

  const budget = me?.dailyBudgetUsd ?? null;
  useEffect(() => {
    if (!budget) return;
    let alive = true;
    const check = async () => {
      let warned: string | null = null;
      try {
        warned = localStorage.getItem("lantern-budget-warned");
      } catch {}
      if (warned === todayKey()) return;
      const r = await api<UsageToday>(`/api/usage?tz=${new Date().getTimezoneOffset()}`);
      if (!alive || !r.ok || r.data.budget == null) return;
      if (r.data.today.cost > r.data.budget) {
        toast(
          `Today's estimated AI spend ($${r.data.today.cost.toFixed(2)}) is over your $${r.data.budget.toFixed(2)} budget. Lantern keeps working.`,
          "info",
          10_000,
        );
        try {
          localStorage.setItem("lantern-budget-warned", todayKey());
        } catch {}
      }
    };
    void check();
    const onUsage = () => void check();
    window.addEventListener("lantern:usage", onUsage);
    const t = setInterval(check, 10 * 60 * 1000);
    return () => {
      alive = false;
      window.removeEventListener("lantern:usage", onUsage);
      clearInterval(t);
    };
  }, [budget]);

  return null;
}
