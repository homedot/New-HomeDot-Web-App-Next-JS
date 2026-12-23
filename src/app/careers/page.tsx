import type { Metadata } from "next";
import CareersScreen from "@/screens/CareersScreen";

export const metadata: Metadata = {
  title: "Careers | HomeDot",
  description:
    "Join HomeDot and help make planning, building and caring for a home simple for everyone.",
};

export default function CareersPage() {
  return <CareersScreen />;
}
