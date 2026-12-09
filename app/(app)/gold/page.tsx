import type { Metadata } from "next";
import GoldLab from "@/components/v2/gold-lab";

export const metadata: Metadata = { title: "Gold Lab", description: "Sinyal XAU eksperimental untuk member VIP: scalping M5/M15, Gold Grid, NY 5m, swing 4 jam dan harian, dengan track record sebelum dan sesudah biaya." };

export default function GoldPage() {
  return <GoldLab/>;
}
