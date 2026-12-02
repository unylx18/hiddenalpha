import { LogoMark } from "./logo-mark";
import { getInstrument, type SymbolKey } from "./instruments";
import CoinIcon from "./coin-icon";

/** Hidden Alpha logo tile (vector redraw of the approved artwork, compact cut for UI sizes). */
export function Mark({ size = 36 }: { size?: number }) {
  return <span style={{ width: size, height: size }} className="inline-flex shrink-0"><LogoMark framed compact={size <= 40} className="h-full w-full"/></span>;
}
export { Logo } from "./logo-mark";

export function AssetBadge({id,small=false}:{id:SymbolKey;small?:boolean}) {
  const asset=getInstrument(id);
  if(asset.market==="crypto")return <CoinIcon symbol={id} size={small?27:40}/>;
  return <span aria-hidden="true" title={id}
    className={"inline-flex shrink-0 items-center justify-center rounded-[9px] border font-black leading-none shadow-[inset_0_1px_0_rgba(255,255,255,.035)] "+
      (small?"h-[27px] w-[27px] text-[13px]":"h-10 w-10 text-[17px]")}
    style={{backgroundColor:asset.color+"18",borderColor:asset.color+"3a",color:asset.color}}>
    {asset.icon}
  </span>;
}
