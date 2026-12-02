import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Risk Disclosure" };

export default function RiskDisclosurePage() {
  return <LegalPage title="Risk Disclosure" updated="2 December 2026">
    <p><b className="text-[var(--ha-ink)]">Trading crypto derivatives is high risk. You can lose all the money you put into a position, and with leverage losses happen fast.</b> Read this page before you act on anything in Hidden Alpha.</p>

    <h2>What Hidden Alpha is, and is not</h2>
    <ul>
      <li>Hidden Alpha is software that applies fixed technical rules to public market data and shows the result. It is educational market analysis.</li>
      <li>It is not investment, financial, legal or tax advice, and nothing in it is a recommendation that a particular trade suits you.</li>
      <li>It is not a broker, exchange, fund manager or custodian. We never hold your money, connect to your exchange balance or place orders for you.</li>
    </ul>

    <h2>Signals can and will lose</h2>
    <ul>
      <li>A signal is the output of rules applied to past price data. Markets change, and rules that worked before can stop working.</li>
      <li>Expect losing streaks. Several stop losses in a row is normal, not a malfunction.</li>
      <li>Published results are measured in R (multiples of the stop-loss distance) and exclude exchange fees, funding and slippage. Your real result will differ, and is often worse.</li>
      <li>Past performance, including the live track record we publish, does not predict future results.</li>
    </ul>

    <h2>Leverage</h2>
    <p>Suggested leverage is calculated so the stop loss sits well before liquidation. It is not a target. Higher leverage does not change how far price must move against you to hit your stop; it changes how much money that move costs. Many traders lose by using leverage that is too high for their account.</p>

    <h2>Data and technical risk</h2>
    <p>Market data comes from third parties such as Bybit and may be delayed, wrong or unavailable. Alerts can arrive late or not at all. Always check the live price on your exchange before you trade.</p>

    <h2>Your responsibility</h2>
    <ul>
      <li>Only trade money you can afford to lose.</li>
      <li>Make sure derivatives trading is legal for you where you live, and use a properly licensed exchange.</li>
      <li>Every trade you place is your own decision.</li>
    </ul>
  </LegalPage>;
}
