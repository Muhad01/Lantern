import type { Metadata } from "next";
import MarketplaceScreen from "@/components/screens/Marketplace";

export const metadata: Metadata = { title: "Marketplace" };

export default function Page() {
  return <MarketplaceScreen />;
}
