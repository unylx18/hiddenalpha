"use client";

import { Printer } from "lucide-react";

export default function PrintButton({ label }: { label: string }) {
  return <button type="button" onClick={() => window.print()} className="ha-btn-ghost"><Printer size={15}/>{label}</button>;
}
