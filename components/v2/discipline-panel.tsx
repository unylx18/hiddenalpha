"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { CircleCheck, CircleSlash, OctagonX, Settings2, TriangleAlert } from "lucide-react";
import { JOURNAL_STORAGE_KEY, decodeJournalStorage, realTrades } from "@/lib/trading/v2/journal";
import {
  DEFAULT_DISCIPLINE_RULES, DISCIPLINE_RULES_STORAGE_KEY, decodeDisciplineRules,
  evaluateDiscipline, validateRuleValue,
  type CheckStatus, type DisciplineRules, type DisciplineVerdict,
} from "@/lib/trading/v2/discipline-rules";
import { useI18n } from "@/components/i18n/provider";
import { markChecklist } from "@/lib/account/checklist";

const JOURNAL_EVENT = "hiddenalpha:v2:journal-updated";
const RULES_EVENT = "hiddenalpha:v2:discipline-rules-updated";

function subscribe(callback: () => void) {
  window.addEventListener(JOURNAL_EVENT, callback);
  window.addEventListener(RULES_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(JOURNAL_EVENT, callback);
    window.removeEventListener(RULES_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}
function read(key: string, fallback: string) {
  try { return window.localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}
const journalSnapshot = () => read(JOURNAL_STORAGE_KEY, "[]");
const rulesSnapshot = () => read(DISCIPLINE_RULES_STORAGE_KEY, "");
const serverJournal = () => "[]";
const serverRules = () => "";

const RULE_KEYS = ["maxRiskPercent", "minNetRiskReward", "maxTradesPerDay", "maxConsecutiveLosses", "maxDailyLossPercent"] as const;

const VERDICT_BOX: Record<DisciplineVerdict, { box: string; text: string }> = {
  CLEAR: { box: "border-[#14364d] bg-[#0d2638]", text: "text-[#1fc47f]" },
  CAUTION: { box: "border-[#14364d] bg-[#0a1e2d]", text: "text-[#f5b942]" },
  STOP: { box: "border-[#1d4a66] bg-[#0a1e2d]", text: "text-[#f0505c]" },
};

function StatusIcon({ status }: { status: CheckStatus }) {
  const { t } = useI18n();
  if (status === "pass") return <CircleCheck size={15} className="mt-0.5 shrink-0 text-[#1fc47f]" aria-label={t.discipline.pass}/>;
  if (status === "warn") return <TriangleAlert size={15} className="mt-0.5 shrink-0 text-[#f5b942]" aria-label={t.discipline.warn}/>;
  if (status === "block") return <OctagonX size={15} className="mt-0.5 shrink-0 text-[#f0505c]" aria-label={t.discipline.block}/>;
  return <CircleSlash size={15} className="mt-0.5 shrink-0 text-[#5d8094]" aria-label={t.discipline.off}/>;
}

export default function DisciplinePanel({ equityUsd, plannedRiskPercent, plannedLossUsd, netRiskReward }: {
  equityUsd: number;
  plannedRiskPercent: number;
  plannedLossUsd: number;
  netRiskReward: number | null;
}) {
  const { t } = useI18n();
  const d = t.discipline;
  const journalRaw = useSyncExternalStore(subscribe, journalSnapshot, serverJournal);
  const rulesRaw = useSyncExternalStore(subscribe, rulesSnapshot, serverRules);
  const rules = useMemo(() => decodeDisciplineRules(rulesRaw), [rulesRaw]);
  const trades = useMemo(() => { try { return realTrades(decodeJournalStorage(journalRaw)); } catch { return []; } }, [journalRaw]);

  // Re-evaluate each minute so the local day rolls over without a reload.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const evaluation = useMemo(() => evaluateDiscipline({
    rules, equityUsd, plannedRiskPercent, plannedLossUsd, netRiskReward, trades, now,
    utcOffsetMinutes: -now.getTimezoneOffset(),
  }), [rules, equityUsd, plannedRiskPercent, plannedLossUsd, netRiskReward, trades, now]);

  const [draft, setDraft] = useState<Record<keyof DisciplineRules, string> | null>(null);
  const [draftError, setDraftError] = useState("");
  const editing = draft !== null;

  function startEdit() {
    setDraftError("");
    setDraft(Object.fromEntries(RULE_KEYS.map(key => [key, String(rules[key])])) as Record<keyof DisciplineRules, string>);
  }
  function save() {
    if (!draft) return;
    try {
      const next = { ...DEFAULT_DISCIPLINE_RULES };
      for (const key of RULE_KEYS) {
        const label = d.labels[key];
        const raw = draft[key].trim();
        if (raw === "") throw new Error(d.required(label));
        const whole = key === "maxTradesPerDay" || key === "maxConsecutiveLosses";
        try { next[key] = validateRuleValue(key, Number(raw)); }
        catch { throw new Error(d.invalid(label, d.hints[key], whole)); }
      }
      window.localStorage.setItem(DISCIPLINE_RULES_STORAGE_KEY, JSON.stringify(next));
      markChecklist("risk");
      window.dispatchEvent(new Event(RULES_EVENT));
      setDraft(null);
    } catch (cause) {
      setDraftError(cause instanceof Error ? cause.message : d.saveFailed);
    }
  }

  const style = VERDICT_BOX[evaluation.verdict];
  const verdictTitle = evaluation.verdict === "CLEAR" ? d.clearTitle : evaluation.verdict === "CAUTION" ? d.cautionTitle : d.stopTitle;
  const verdictNote = evaluation.verdict === "CLEAR" ? d.clearNote : evaluation.verdict === "CAUTION" ? d.cautionNote : d.stopNote;
  const money = (v: number) => (v < 0 ? "-$" : "$") + Math.abs(v).toFixed(2);
  function detail(id: string, status: string): string {
    if (status === "off") return d.disabled;
    if (id === "maxRiskPercent") return status === "block" ? d.riskBlock(plannedRiskPercent, rules.maxRiskPercent) : d.riskPass(plannedRiskPercent, rules.maxRiskPercent);
    if (id === "minNetRiskReward") {
      if (netRiskReward === null) return d.rrMissing(rules.minNetRiskReward);
      const net = netRiskReward.toFixed(2);
      return status === "block" ? d.rrBlock(net, rules.minNetRiskReward) : d.rrPass(net, rules.minNetRiskReward);
    }
    if (id === "maxTradesPerDay") {
      const next = evaluation.today.trades + 1;
      return status === "block" ? d.tradesBlock(evaluation.today.trades, rules.maxTradesPerDay) : d.tradesOk(next, rules.maxTradesPerDay);
    }
    if (id === "maxConsecutiveLosses") {
      const n = evaluation.today.consecutiveLosses;
      if (status === "block") return d.streakBlock(n, rules.maxConsecutiveLosses);
      return n > 0 ? d.streakWarn(n, rules.maxConsecutiveLosses) : d.streakClear;
    }
    const limitUsd = equityUsd * rules.maxDailyLossPercent / 100;
    const left = evaluation.today.remainingLossUsd ?? 0;
    if (status === "block") return d.dailyBlock(money(Math.max(0, -evaluation.today.netPnlUsd)), money(limitUsd));
    if (status === "warn") return d.dailyWarn(money(plannedLossUsd), money(left));
    return d.dailyPass(money(left), money(limitUsd));
  }
  return <section aria-labelledby="discipline-heading" className="rounded-xl border border-[#14364d] bg-[#0a1e2d] p-4">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#14364d] pb-3">
      <h2 id="discipline-heading" className="text-[14px] font-bold">{d.title}</h2>
      <button type="button" onClick={editing ? () => setDraft(null) : startEdit}
        className="inline-flex items-center gap-1.5 rounded-lg border border-[#14364d] px-3 py-1.5 text-[11px] font-semibold text-[#8eb2c5] hover:bg-[#0a2647] focus-visible:outline-2 focus-visible:outline-[#22c8f5]">
        <Settings2 size={14}/>{editing ? d.cancel : d.myRules}
      </button>
    </div>

    {editing ? <div className="mt-4 space-y-3">
      <p className="text-[11px] leading-5 text-[#8eb2c5]">{d.intro}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {RULE_KEYS.map(key => <label key={key} className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold text-[#8eb2c5]">{d.labels[key]}</span>
          <input type="text" inputMode="decimal" value={draft[key]}
            onChange={e => setDraft({ ...draft, [key]: e.target.value })}
            className="rounded-lg border border-[#14364d] bg-[#071723] px-3 py-2 text-[13px] text-[#8fe3fb] outline-none focus:border-[#22c8f5]"/>
          <span className="text-[10px] text-[#8eb2c5]">{d.hints[key]}</span>
        </label>)}
      </div>
      {draftError && <p role="alert" className="text-[11px] text-[#f0505c]">{draftError}</p>}
      <button type="button" onClick={save}
        className="rounded-lg border border-[#22c8f5] bg-[#0a2647] px-4 py-2 text-[12px] font-semibold text-[#8fe3fb] hover:bg-[#0d2638]">
        {d.save}
      </button>
    </div> : <div className="mt-4 space-y-4">
      <div role="status" className={"rounded-lg border p-4 " + style.box}>
        <div className={"text-[18px] font-extrabold " + style.text}>{verdictTitle}</div>
        <p className="mt-1 text-[11px] text-[#e9f7ff]">{verdictNote}</p>
      </div>
      <ul className="space-y-2.5 text-[12px]">
        {evaluation.checks.map(c => <li key={c.id} className="flex items-start gap-2.5">
          <StatusIcon status={c.status}/>
          <div className="min-w-0">
            <div className="font-semibold text-[#8fe3fb]">{d.labels[c.id as keyof typeof d.labels] ?? c.label}</div>
            <div className="text-[11px] leading-5 text-[#8eb2c5]">{detail(c.id, c.status)}</div>
          </div>
        </li>)}
      </ul>
      <p className="border-t border-[#14364d] pt-3 text-[10px] leading-4 text-[#8eb2c5]">
        {d.todayNote(evaluation.today.trades)}
      </p>
    </div>}
  </section>;
}
