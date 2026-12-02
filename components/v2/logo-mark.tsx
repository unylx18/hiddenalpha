/**
 * Hidden Alpha logo: two mirrored panels opening onto three candles.
 * Vector redraw of the approved logo artwork, colors taken from it.
 * `framed` adds the app-icon tile (dark square with the blue gradient rim).
 */
export function LogoMark({ className = "h-10 w-10", framed = false }: { className?: string; framed?: boolean }) {
  const id = framed ? "hf" : "hm";
  return <svg viewBox="0 0 1024 1024" className={className} role="img" aria-label="Hidden Alpha" fill="none">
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
