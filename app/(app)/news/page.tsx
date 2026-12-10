import type { Metadata } from "next";
import NewsBoard from "@/components/v2/news-board";

export const metadata: Metadata = { title: "News", description: "Daily market briefs, macro releases and market updates from Hidden Alpha." };

export default function NewsPage() {
  return <NewsBoard/>;
}
