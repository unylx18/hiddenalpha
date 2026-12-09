import type { Metadata } from "next";
import EconCalendar from "@/components/v2/econ-calendar";

export const metadata: Metadata = { title: "Kalender Ekonomi", description: "Rilis ekonomi berdampak besar (FOMC, CPI, NFP) dalam jam WIB/WITA/WIT, dengan pengingat 30 menit sebelumnya." };

export default function CalendarPage() {
  return <EconCalendar/>;
}
