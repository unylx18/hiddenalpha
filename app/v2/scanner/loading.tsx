export default function ScannerLoading(){
  return <main aria-busy="true" aria-label="Loading Market Scanner" className="min-h-screen bg-[#05111a] p-4 text-[#8eb2c5] lg:p-6">
    <div className="mx-auto max-w-[1500px] space-y-4">
      <div className="h-12 animate-pulse rounded-xl border border-[#14364d] bg-[#0a2647]"/>
      <div className="rounded-2xl border border-[#14364d] bg-[#0a2647] p-5">
        <div className="h-3 w-28 animate-pulse rounded bg-[#0d2638]"/>
        <div className="mt-4 h-7 w-60 animate-pulse rounded bg-[#0d2638]"/>
        <p className="mt-4 text-[11px]">Opening Market Scanner… Scans run only when requested.</p>
      </div>
      <div className="h-[440px] animate-pulse rounded-2xl border border-[#14364d] bg-[#0a1e2d]"/>
    </div>
  </main>;
}
