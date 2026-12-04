import type { Metadata } from "next";
import SignalFeedTable from "@/components/v2/signal-feed-table";

export const metadata: Metadata = {
  title: "Signals",
  description: "Crypto signals, Forex and Gold research, and economic calendar.",
};

export default function SignalsPage() {
  return <SignalFeedTable/>;
}
