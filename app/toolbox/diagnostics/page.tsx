import type { Metadata } from "next";
import DiagnosticsScreen from "@/components/screens/Diagnostics";

export const metadata: Metadata = { title: "System check" };

/** Public, so the sign-in status pill and error pages can link here (spec 02). */
export default function Page() {
  return <DiagnosticsScreen />;
}
