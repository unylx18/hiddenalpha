import { LogoMark } from "./logo-mark";
import { instruments, type SymbolKey } from "./instruments";

/** Hidden Alpha logo tile (vector redraw of the approved artwork). */
export function Mark() {
  return <LogoMark framed className="h-10 w-10 shrink-0"/>;
}

export function AssetBadge({id,small=false}:{id:SymbolKey;small?:boolean}) {
  const asset=instruments[id];
  return <span aria-hidden="true" title={id}
    className={"inline-flex shrink-0 items-center justify-center rounded-[9px] border font-black leading-none shadow-[inset_0_1px_0_rgba(255,255,255,.035)] "+
      (small?"h-[27px] w-[27px] text-[13px]":"h-10 w-10 text-[17px]")}
    style={{backgroundColor:asset.color+"18",borderColor:asset.color+"3a",color:asset.color}}>
    {asset.icon}
  </span>;
}
