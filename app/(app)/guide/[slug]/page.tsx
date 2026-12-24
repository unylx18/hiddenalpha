import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import GuideChapter from "@/components/guide/guide-chapter";
import { getAccount } from "@/lib/auth/account";
import { chapterFor, QUICK_START } from "@/lib/guide/chapters";
import { guideContent } from "@/lib/guide/content";
import { getLocale } from "@/lib/i18n/server";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const chapter = chapterFor(slug);
  if (!chapter) return {};
  const account = await getAccount();
  const c = guideContent[account?.locale ?? await getLocale()].chapters[chapter.slug];
  return { title: c.title, description: c.short };
}

export default async function GuideChapterPage({ params }: Props) {
  const { slug } = await params;
  if (slug === QUICK_START) redirect("/guide");
  const chapter = chapterFor(slug);
  if (!chapter) notFound();
  return <GuideChapter chapter={chapter}/>;
}
