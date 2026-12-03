import type { Metadata } from "next";
import AnalystChat from "@/components/v2/analyst-chat";

export const metadata: Metadata = { title: "Private Analyst", description: "Konsultasi privat langsung dengan analyst Hidden Alpha." };

export default function AnalystPage() {
  return <AnalystChat/>;
}
