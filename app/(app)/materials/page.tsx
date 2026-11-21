import type { Metadata } from "next";
import MaterialsLibrary from "@/components/study/MaterialsLibrary";

export const metadata: Metadata = { title: "Materials" };

export default function Page() {
  return <MaterialsLibrary />;
}
