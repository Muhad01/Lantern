import type { Metadata } from "next";
import CoursesScreen from "@/components/screens/Courses";

export const metadata: Metadata = { title: "Your courses" };

export default function Page() {
  return <CoursesScreen />;
}
