type SignalTime = { signalAt: string };
/** A read watermark tracks only the signals actually loaded, not the device clock. */
export function isUnreadSignal(signal: SignalTime, seen: string): boolean {
  const at = Date.parse(signal.signalAt);
  const previous = Date.parse(seen);
  return Number.isFinite(at) && (!Number.isFinite(previous) || at > previous);
}
export function latestSeenSignal(seen: string, signals: readonly SignalTime[]): string {
  let latest = Date.parse(seen);
  for (const signal of signals) {
    const at = Date.parse(signal.signalAt);
    if (Number.isFinite(at) && (!Number.isFinite(latest) || at > latest)) latest = at;
  }
  return Number.isFinite(latest) ? new Date(latest).toISOString() : "";
}
