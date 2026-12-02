import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, SUPPORT_EMAIL } from "@/components/legal/legal-page";
import { PLANS, TRIAL_DAYS, formatIdr } from "@/lib/billing/plans";

export const metadata: Metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return <LegalPage title="Terms of Service" updated="2 December 2026">
    <p>These terms apply when you create an account or use Hidden Alpha (&ldquo;the service&rdquo;). By using the service you agree to them. If you do not agree, do not use the service.</p>

    <h2>1. The service</h2>
    <p>Hidden Alpha provides rule-based market analysis, trading signals, charts, a risk calculator, a journal and portfolio tools for crypto and forex markets. The service is educational and informational. It is not investment advice, and we are not a broker or exchange. Please read the <Link href="/risk-disclosure">Risk Disclosure</Link>.</p>

    <h2>2. Your account</h2>
    <ul>
      <li>You must be at least 18 and legally able to enter into this agreement.</li>
      <li>Keep your login secure. You are responsible for activity on your account.</li>
      <li>One person per account. Do not share your account or create several accounts to extend the free trial.</li>
    </ul>

    <h2>3. Trial, plans and payment</h2>
    <ul>
      <li>New accounts get a {TRIAL_DAYS}-day free trial with full access. No payment details are needed for the trial.</li>
      <li>After the trial, access requires a paid plan: {PLANS.monthly.name} ({formatIdr(PLANS.monthly.priceIdr)} per month) or {PLANS.yearly.name} ({formatIdr(PLANS.yearly.priceIdr)} per year). Prices include any applicable taxes unless stated otherwise.</li>
      <li>Payments are processed by Xendit. Plans do not renew automatically; you pay each period by completing an invoice. Paying before your current period ends adds the new period on top.</li>
      <li>Because you can use the full service free before paying, payments are non-refundable except where the law requires otherwise or where we fail to provide the service you paid for.</li>
      <li>We may change prices for future periods. Changes never affect a period you have already paid for.</li>
    </ul>

    <h2>4. Acceptable use</h2>
    <p>Do not resell, republish or redistribute signals or other content from the service, scrape it, interfere with it, or use it to break any law.</p>

    <h2>5. Intellectual property</h2>
    <p>The service, its software and content belong to Hidden Alpha. Your journal entries and data remain yours.</p>

    <h2>6. No warranty and limitation of liability</h2>
    <p>The service is provided &ldquo;as is&rdquo;. We do not guarantee that signals are accurate, that the service is uninterrupted, or that you will make money. To the extent the law allows, we are not liable for trading losses or for indirect or consequential losses, and our total liability is limited to the amount you paid us in the 3 months before the claim.</p>

    <h2>7. Suspension and termination</h2>
    <p>You can stop using the service at any time. We may suspend accounts that break these terms. You can ask us to delete your account by emailing <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>

    <h2>8. Changes and governing law</h2>
    <p>We may update these terms and will notify you of material changes. These terms are governed by the laws of the Republic of Indonesia.</p>
  </LegalPage>;
}
