export const CHECKLIST_KEY = "hiddenalpha:checklist";
export const CHECKLIST_EVENT = "hiddenalpha:checklist";

export type ChecklistFlags = { dismissed: boolean; collapsed: boolean; signal: boolean; risk: boolean };

export function readChecklist(raw: string | null): ChecklistFlags {
  let parsed: Record<string, unknown> = {};
  try { parsed = raw ? JSON.parse(raw) as Record<string, unknown> : {}; } catch { parsed = {}; }
  return {
    dismissed: parsed.dismissed === true,
    collapsed: parsed.collapsed === true,
    signal: parsed.signal === true,
    risk: parsed.risk === true,
  };
}

export function writeChecklist(next: ChecklistFlags) {
  try {
    window.localStorage.setItem(CHECKLIST_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(CHECKLIST_EVENT));
  } catch { /* private mode */ }
}

export function markChecklist(part: "signal" | "risk") {
  try {
    const cur = readChecklist(window.localStorage.getItem(CHECKLIST_KEY));
    if (cur[part]) return;
    writeChecklist({ ...cur, [part]: true });
  } catch { /* ignore */ }
}
