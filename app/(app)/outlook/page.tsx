import type { Metadata } from "next";
import OutlookBoard from "@/components/v2/outlook-board";

export const metadata: Metadata = { title: "Outlook", description: "Pandangan pasar dari analyst Hidden Alpha." };

export default function OutlookPage() {
  return <OutlookBoard/>;
}
