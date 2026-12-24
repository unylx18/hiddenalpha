import type { Metadata } from "next";
import { notFound } from "next/navigation";
import GuideChapter from "@/components/guide/guide-chapter";
import { getAccount } from "@/lib/auth/account";
import { isGuideSlug } from "@/lib/guide/chapters";
import { guideContent } from "@/lib/guide/content";
import { getLocale } from "@/lib/i18n/server";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  if (!isGuideSlug(slug)) return {};
  const account = await getAccount();
  const c = guideContent[account?.locale ?? await getLocale()].chapters[slug];
  return { title: c.title, description: c.short };
}

export default async function GuideChapterPage({ params }: Props) {
  const { slug } = await params;
  if (!isGuideSlug(slug)) notFound();
  return <GuideChapter slug={slug}/>;
}
