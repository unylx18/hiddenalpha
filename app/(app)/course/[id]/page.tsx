import type { Metadata } from "next";
import CoursePlayer from "@/components/v2/course-player";

export const metadata: Metadata = { title: "Course" };

export default async function CourseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CoursePlayer id={id}/>;
}
