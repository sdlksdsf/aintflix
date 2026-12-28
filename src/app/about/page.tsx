import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";
export const metadata: Metadata = { title: "about" };
export default function Page() {
  return <LegalPage slug="about" />;
}
