import type { Metadata } from "next";
import AnalystChat from "@/components/v2/analyst-chat";

export const metadata: Metadata = { title: "Analyst & Public Chat", description: "Konsultasi privat dan diskusi komunitas Hidden Alpha." };

export default function AnalystPage() {
  return <AnalystChat/>;
}
