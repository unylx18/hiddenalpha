import type { Metadata } from "next";
import { LegalPage, SUPPORT_EMAIL } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return <LegalPage title="Privacy Policy" updated="2 December 2026">
    <p>This policy explains what personal data Hidden Alpha collects, why, and the choices you have. We handle personal data in line with Indonesia&rsquo;s Personal Data Protection Law (UU No. 27 Tahun 2022).</p>

    <h2>What we collect</h2>
    <ul>
      <li><b className="text-[var(--ha-ink)]">Account data:</b> your email address, the name you give us and, if you sign in with Google, the basic profile Google shares (name and email).</li>
      <li><b className="text-[var(--ha-ink)]">Setup answers:</b> the markets you trade, your experience level and your preferred risk per trade.</li>
      <li><b className="text-[var(--ha-ink)]">Billing data:</b> your plan, invoice amounts, payment status and payment method type. Card and bank details are handled by Xendit; we never see or store them.</li>
      <li><b className="text-[var(--ha-ink)]">Technical data:</b> logs needed to run and secure the service, such as IP address and request times.</li>
    </ul>
    <p>Your journal, portfolio entries, watchlist and risk rules are stored in your own browser, not on our servers.</p>

    <h2>Why we use it</h2>
    <ul>
      <li>To create your account, give you access and keep it secure.</li>
      <li>To process payments and keep records we are legally required to keep.</li>
      <li>To send service emails such as sign-in links and payment receipts.</li>
      <li>To improve the service using aggregated, non-identifying usage.</li>
    </ul>
    <p>We do not sell your personal data.</p>

    <h2>Who we share it with</h2>
    <p>Only the providers that run the service for us: Supabase (database and authentication, Singapore region), Vercel (hosting), Xendit (payments) and Google (if you use Google sign-in). Each processes data only to provide its service to us.</p>

    <h2>How long we keep it</h2>
    <p>Account data is kept while your account is open. Payment records are kept for as long as tax and accounting law requires. When you delete your account, other personal data is deleted within 30 days.</p>

    <h2>Your rights</h2>
    <p>You can ask to access, correct, download or delete your personal data, or withdraw consent, by emailing <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. We reply within 3 x 24 hours as the law requires.</p>

    <h2>Cookies</h2>
    <p>We use only the cookies needed to keep you signed in. We do not use advertising cookies.</p>
  </LegalPage>;
}
