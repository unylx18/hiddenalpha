"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { CircleCheck, CircleSlash, OctagonX, Settings2, TriangleAlert } from "lucide-react";
import { JOURNAL_STORAGE_KEY, decodeJournalStorage } from "@/lib/trading/v2/journal";
import {
  DEFAULT_DISCIPLINE_RULES, DISCIPLINE_RULES_STORAGE_KEY, decodeDisciplineRules,
  evaluateDiscipline, validateRuleValue,
  type CheckStatus, type DisciplineRules, type DisciplineVerdict,
} from "@/lib/trading/v2/discipline-rules";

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

const RULE_FIELDS: { key: keyof DisciplineRules; label: string; hint: string }[] = [
  { key: "maxRiskPercent", label: "Max risk per trade (%)", hint: "0.01–5" },
  { key: "minNetRiskReward", label: "Min net R:R", hint: "0–20, 0 = off" },
  { key: "maxTradesPerDay", label: "Max trades per day", hint: "0–100, 0 = off" },
  { key: "maxConsecutiveLosses", label: "Stop after losses in a row", hint: "0–50, 0 = off" },
  { key: "maxDailyLossPercent", label: "Daily loss limit (%)", hint: "0–100, 0 = off" },
];

const VERDICT_STYLE: Record<DisciplineVerdict, { box: string; text: string; title: string; note: string }> = {
  CLEAR: { box: "border-[#14364d] bg-[#0d2638]", text: "text-[#1fc47f]", title: "Clear to plan",
    note: "This trade fits every rule you set." },
  CAUTION: { box: "border-[#14364d] bg-[#0a1e2d]", text: "text-[#f5b942]", title: "Caution",
    note: "Allowed by your rules, but read the warnings first." },
  STOP: { box: "border-[#1d4a66] bg-[#0a1e2d]", text: "text-[#f0505c]", title: "Stop — rule broken",
    note: "You wrote these rules for moments like this. Step away or fix the plan." },
};

function StatusIcon({ status }: { status: CheckStatus }) {
  if (status === "pass") return <CircleCheck size={15} className="mt-0.5 shrink-0 text-[#1fc47f]" aria-label="Pass"/>;
  if (status === "warn") return <TriangleAlert size={15} className="mt-0.5 shrink-0 text-[#f5b942]" aria-label="Warning"/>;
  if (status === "block") return <OctagonX size={15} className="mt-0.5 shrink-0 text-[#f0505c]" aria-label="Rule broken"/>;
  return <CircleSlash size={15} className="mt-0.5 shrink-0 text-[#5d8094]" aria-label="Off"/>;
}

export default function DisciplinePanel({ equityUsd, plannedRiskPercent, plannedLossUsd, netRiskReward }: {
  equityUsd: number;
  plannedRiskPercent: number;
  plannedLossUsd: number;
  netRiskReward: number | null;
}) {
  const journalRaw = useSyncExternalStore(subscribe, journalSnapshot, serverJournal);
  const rulesRaw = useSyncExternalStore(subscribe, rulesSnapshot, serverRules);
  const rules = useMemo(() => decodeDisciplineRules(rulesRaw), [rulesRaw]);
  const trades = useMemo(() => { try { return decodeJournalStorage(journalRaw); } catch { return []; } }, [journalRaw]);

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
    setDraft(Object.fromEntries(RULE_FIELDS.map(f => [f.key, String(rules[f.key])])) as Record<keyof DisciplineRules, string>);
  }
  function save() {
    if (!draft) return;
    try {
      const next = { ...DEFAULT_DISCIPLINE_RULES };
      for (const f of RULE_FIELDS) {
        const raw = draft[f.key].trim();
        if (raw === "") throw new Error(f.label + " is required.");
        try { next[f.key] = validateRuleValue(f.key, Number(raw)); }
        catch { throw new Error(`${f.label}: enter a valid value (${f.hint}${f.key === "maxTradesPerDay" || f.key === "maxConsecutiveLosses" ? ", whole number" : ""}).`); }
      }
      window.localStorage.setItem(DISCIPLINE_RULES_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(RULES_EVENT));
      setDraft(null);
    } catch (cause) {
      setDraftError(cause instanceof Error ? cause.message : "Could not save rules.");
    }
  }

  const style = VERDICT_STYLE[evaluation.verdict];
  return <section aria-labelledby="discipline-heading" className="rounded-xl border border-[#14364d] bg-[#0a1e2d] p-4">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#14364d] pb-3">
      <h2 id="discipline-heading" className="text-[14px] font-bold">Discipline check</h2>
      <button type="button" onClick={editing ? () => setDraft(null) : startEdit}
        className="inline-flex items-center gap-1.5 rounded-lg border border-[#14364d] px-3 py-1.5 text-[11px] font-semibold text-[#8eb2c5] hover:bg-[#0a2647] focus-visible:outline-2 focus-visible:outline-[#22c8f5]">
        <Settings2 size={14}/>{editing ? "Cancel" : "My rules"}
      </button>
    </div>

    {editing ? <div className="mt-4 space-y-3">
      <p className="text-[11px] leading-5 text-[#8eb2c5]">Set these once, when you are calm. They apply to every plan on this device.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {RULE_FIELDS.map(f => <label key={f.key} className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold text-[#8eb2c5]">{f.label}</span>
          <input type="text" inputMode="decimal" value={draft[f.key]}
            onChange={e => setDraft({ ...draft, [f.key]: e.target.value })}
            className="rounded-lg border border-[#14364d] bg-[#071723] px-3 py-2 text-[13px] text-[#8fe3fb] outline-none focus:border-[#22c8f5]"/>
          <span className="text-[10px] text-[#8eb2c5]">{f.hint}</span>
        </label>)}
      </div>
      {draftError && <p role="alert" className="text-[11px] text-[#f0505c]">{draftError}</p>}
      <button type="button" onClick={save}
        className="rounded-lg border border-[#22c8f5] bg-[#0a2647] px-4 py-2 text-[12px] font-semibold text-[#8fe3fb] hover:bg-[#0d2638]">
        Save rules
      </button>
    </div> : <div className="mt-4 space-y-4">
      <div role="status" className={"rounded-lg border p-4 " + style.box}>
        <div className={"text-[18px] font-extrabold " + style.text}>{style.title}</div>
        <p className="mt-1 text-[11px] text-[#e9f7ff]">{style.note}</p>
      </div>
      <ul className="space-y-2.5 text-[12px]">
        {evaluation.checks.map(c => <li key={c.id} className="flex items-start gap-2.5">
          <StatusIcon status={c.status}/>
          <div className="min-w-0">
            <div className="font-semibold text-[#8fe3fb]">{c.label}</div>
            <div className="text-[11px] leading-5 text-[#8eb2c5]">{c.detail}</div>
          </div>
        </li>)}
      </ul>
      <p className="border-t border-[#14364d] pt-3 text-[10px] leading-4 text-[#8eb2c5]">
        Today uses closed trades from your Trading Journal on this device ({evaluation.today.trades} so far). Open positions and trades not logged are not counted.
      </p>
    </div>}
  </section>;
}
