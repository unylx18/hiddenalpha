/** Public market reads only. Never bypass provider access or rate-limit responses. */
const HOSTS = ["https://api.bybit.id", "https://api.bybit.com"] as const;
type Payload = { retCode: number; retMsg?: string; result: { list?: unknown[]; nextPageCursor?: string } };
export async function publicMarketJson(path: string, signal?: AbortSignal): Promise<Payload> {
  if (!path.startsWith("/v5/market/")) throw new Error("Invalid public market path");
  let failure = "Market provider unavailable";
  for (const host of HOSTS) {
    const timeout = AbortSignal.timeout(3500);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
    let res: Response;
    try { res = await fetch(host + path, { cache: "no-store", signal: combined }); }
    catch (e) {
      if (signal?.aborted) throw e;
      failure = new URL(host).hostname + ": " + (e instanceof Error ? e.name : "Network error");
      console.warn("[market-data]", failure);
      continue;
    }
    if (!res.ok) {
      failure = new URL(host).hostname + ": HTTP " + res.status;
      console.warn("[market-data]", failure);
      // A denied or rate-limited request must not be retried through another host.
      if (res.status < 500) throw new Error(failure);
      continue;
    }
    let data: Payload;
    try { data = await res.json() as Payload; }
    catch { failure = new URL(host).hostname + ": invalid JSON"; console.warn("[market-data]", failure); continue; }
    if (data.retCode !== 0) {
      failure = new URL(host).hostname + ": retCode " + String(data.retCode);
      console.warn("[market-data]", failure);
      throw new Error(failure);
    }
    if (!data.result || !Array.isArray(data.result.list)) {
      failure = new URL(host).hostname + ": missing list";
      console.warn("[market-data]", failure);
      continue;
    }
    return data;
  }
  throw new Error(failure);
}
