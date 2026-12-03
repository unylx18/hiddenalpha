import type { Metadata } from "next";
import CourseLibrary from "@/components/v2/course-library";

export const metadata: Metadata = { title: "Course", description: "Materi belajar trading dari analyst Hidden Alpha." };

export default function CoursePage() {
  return <CourseLibrary/>;
}
