/**
 * Hidden Alpha logo: two mirrored panels opening onto three candles.
 * Vector redraw of the approved logo artwork, colors taken from it.
 * `framed` adds the app-icon tile (dark square with the blue gradient rim).
 */
export function LogoMark({ className = "h-10 w-10", framed = false, compact = false, size }: { className?: string; framed?: boolean; compact?: boolean; size?: number }) {
  if (compact) return <CompactMark className={className} framed={framed} size={size}/>;
  const id = framed ? "hf" : "hm";
  return <svg width={size} height={size} viewBox="0 0 1024 1024" className={className} role="img" aria-label="Hidden Alpha" fill="none">
    <defs>
      <linearGradient id={id + "-rim"} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3fd2ff"/><stop offset="1" stopColor="#0a7cff"/></linearGradient>
      <linearGradient id={id + "-door"} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0b4f94"/><stop offset="1" stopColor="#061f3d"/></linearGradient>
      <linearGradient id={id + "-red"} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f7b3b7"/><stop offset="1" stopColor="#e5303c"/></linearGradient>
      <linearGradient id={id + "-blue"} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0aa2ec"/><stop offset="1" stopColor="#041b33"/></linearGradient>
      <linearGradient id={id + "-green"} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0e9a5c"/><stop offset="1" stopColor="#a3ddc1"/></linearGradient>
    </defs>
    {framed && <>
      <rect x="10" y="10" width="1004" height="1004" rx="190" fill="#020c13" stroke={`url(#${id}-rim)`} strokeWidth="18"/>
      <rect x="30" y="30" width="964" height="964" rx="172" stroke="#0b2c48" strokeWidth="4"/>
    </>}
    <g strokeLinejoin="round">
      <path d="M212 215 412 330v367L212 812Z" fill="#0a2647" stroke="#22c8f5" strokeWidth="24"/>
      <path d="M245 280 380 352v320L245 752Z" fill={`url(#${id}-door)`}/>
      <path d="M812 215 612 330v367l200 115Z" fill="#0a2647" stroke="#22c8f5" strokeWidth="24"/>
      <path d="M780 280 645 352v320l135 80Z" fill={`url(#${id}-door)`}/>
    </g>
    <g stroke="#1fd8ff" strokeWidth="8" strokeLinecap="round">
      <path d="M456 412v286M513 328v370M569 328v296"/>
      <rect x="435" y="552" width="42" height="118" rx="3" fill={`url(#${id}-red)`}/>
      <rect x="492" y="407" width="42" height="210" rx="3" fill={`url(#${id}-blue)`}/>
      <rect x="548" y="354" width="42" height="118" rx="3" fill={`url(#${id}-green)`}/>
    </g>
  </svg>;
}

/**
 * Same artwork tuned for 16-40 px: identical silhouette, flat brand colours and
 * heavier strokes so the panels and candles stay crisp instead of blurring.
 */
function CompactMark({ className, framed, size }: { className: string; framed: boolean; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 1024 1024" className={className} role="img" aria-label="Hidden Alpha" fill="none">
    {framed && <rect x="16" y="16" width="992" height="992" rx="220" fill="#03111b" stroke="#22c8f5" strokeOpacity=".55" strokeWidth="28"/>}
    <g strokeLinejoin="round" stroke="#22c8f5" strokeWidth="44" fill="#0a2a4d">
      <path d="M212 215 412 330v367L212 812Z"/>
      <path d="M812 215 612 330v367l200 115Z"/>
    </g>
    <g strokeLinecap="round" strokeWidth="18">
      <path d="M456 470v230" stroke="#ff5a66"/>
      <path d="M513 330v360" stroke="#22c8f5"/>
      <path d="M569 330v210" stroke="#22d38a"/>
    </g>
    <rect x="426" y="545" width="60" height="125" rx="8" fill="#ff5a66"/>
    <rect x="483" y="405" width="60" height="215" rx="8" fill="#22c8f5"/>
    <rect x="539" y="355" width="60" height="120" rx="8" fill="#22d38a"/>
  </svg>;
}

/** Brand lockup: mark + wordmark. Use everywhere instead of ad-hoc text. */
export function Logo({ size = 32, tagline, className = "" }: { size?: number; tagline?: string; className?: string }) {
  return <span className={"inline-flex items-center gap-2.5 " + className}>
    <span style={{ width: size, height: size }} className="inline-flex shrink-0">
      <LogoMark compact={size <= 40} framed className="h-full w-full"/>
    </span>
    <span className="leading-none">
      <span className="block font-semibold tracking-[-0.02em] text-[var(--ha-ink)]" style={{ fontSize: Math.round(size * 0.5) }}>
        Hidden<span className="text-[var(--ha-cyan)]"> Alpha</span>
      </span>
      {tagline && <span className="mt-1 block text-[10px] font-medium uppercase tracking-[0.18em] text-[var(--ha-faint)]">{tagline}</span>}
    </span>
  </span>;
}
