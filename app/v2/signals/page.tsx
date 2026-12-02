import type { Metadata } from "next";
import SignalFeedTable from "@/components/v2/signal-feed-table";

export const metadata: Metadata = {
  title: "Signals | Hidden Alpha",
  description: "Rule-based crypto signals with entry, take profit, stop loss and tracked outcome.",
};

export default function SignalsPage() {
  return <SignalFeedTable/>;
}
