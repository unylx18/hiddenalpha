"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AuthShell } from "@/components/auth/auth-shell";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [message, setMessage] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("busy");
    const { error } = await createClient().auth.updateUser({ password });
    if (error) { setState("error"); setMessage(error.message); return; }
    setState("done");
    window.setTimeout(() => window.location.assign("/terminal"), 900);
  }

  return <AuthShell title="Buat password baru">
    <form onSubmit={submit} className="ha-panel space-y-4 p-6">
      <input type="password" required minLength={8} value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password"
        placeholder="Password baru (minimal 8 karakter)"
        className="w-full rounded-lg border border-[var(--ha-line-strong)] bg-[var(--ha-bg)] px-3.5 py-2.5 text-[14px] outline-none focus:border-[var(--ha-cyan)]"/>
      {state === "error" && <p role="alert" className="text-[12px] text-[var(--ha-bear)]">{message}</p>}
      {state === "done" && <p role="status" className="text-[12px] text-[var(--ha-bull)]">Password diperbarui. Membuka terminal…</p>}
      <button type="submit" disabled={state === "busy"} className="ha-btn-primary w-full justify-center py-3 disabled:opacity-60">
        {state === "busy" && <Loader2 size={16} className="animate-spin"/>} Simpan password
      </button>
    </form>
  </AuthShell>;
}
