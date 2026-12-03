import type { Metadata } from "next";
import SignalDetail from "@/components/v2/signal-detail";

export const metadata: Metadata = { title: "Detail sinyal" };

export default async function SignalDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SignalDetail id={id}/>;
}
