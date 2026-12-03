import { Fragment } from "react";

/**
 * Small, safe text formatter for analyst-written content (no HTML is ever injected):
 * "# " / "## " headings, "- " bullets, "1. " numbered lists, "> " callouts, **bold**,
 * _italic_ and bare https:// links. Blank lines separate paragraphs.
 */
function inline(text: string, key: string) {
  const out: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|_[^_]+_|https:\/\/[^\s)]+)/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith("**")) out.push(<strong key={`${key}-${i++}`} className="font-semibold text-[var(--ha-ink)]">{t.slice(2, -2)}</strong>);
    else if (t.startsWith("_")) out.push(<em key={`${key}-${i++}`}>{t.slice(1, -1)}</em>);
    else out.push(<a key={`${key}-${i++}`} href={t} target="_blank" rel="noopener noreferrer" className="text-[var(--ha-cyan)] underline-offset-2 hover:underline">{t.replace(/^https:\/\//, "")}</a>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export default function RichText({ text, className = "" }: { text: string; className?: string }) {
  const blocks = text.replace(/\r/g, "").split(/\n{2,}/);
  return <div className={"space-y-3 text-[15px] leading-7 text-[var(--ha-muted)] " + className}>
    {blocks.map((b, bi) => {
      const lines = b.split("\n").filter(l => l.trim());
      if (!lines.length) return null;
      const k = `b${bi}`;
      if (lines.every(l => /^\s*[-•]\s+/.test(l))) return <ul key={k} className="list-disc space-y-1 pl-5 marker:text-[var(--ha-cyan)]">
        {lines.map((l, i) => <li key={i}>{inline(l.replace(/^\s*[-•]\s+/, ""), `${k}${i}`)}</li>)}</ul>;
      if (lines.every(l => /^\s*\d+[.)]\s+/.test(l))) return <ol key={k} className="list-decimal space-y-1 pl-5 marker:text-[var(--ha-cyan)]">
        {lines.map((l, i) => <li key={i}>{inline(l.replace(/^\s*\d+[.)]\s+/, ""), `${k}${i}`)}</li>)}</ol>;
      if (lines.every(l => l.startsWith(">"))) return <blockquote key={k} className="rounded-r-lg border-l-2 border-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)] px-4 py-2.5 text-[var(--ha-ink)]">
        {inline(lines.map(l => l.replace(/^>\s?/, "")).join(" "), k)}</blockquote>;
      return <Fragment key={k}>{lines.map((l, i) => {
        if (l.startsWith("## ")) return <h3 key={i} className="pt-2 text-[17px] font-semibold text-[var(--ha-ink)]">{inline(l.slice(3), `${k}${i}`)}</h3>;
        if (l.startsWith("# ")) return <h2 key={i} className="pt-2 text-[20px] font-semibold text-[var(--ha-ink)]">{inline(l.slice(2), `${k}${i}`)}</h2>;
        return <p key={i}>{inline(l, `${k}${i}`)}</p>;
      })}</Fragment>;
    })}
  </div>;
}
