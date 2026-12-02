import { ImageResponse } from "next/og";

export const alt = "Hidden Alpha — Trading pakai rencana, bukan perasaan";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Social preview card for links shared on WhatsApp, Telegram, X, etc. */
export default function OpengraphImage() {
  return new ImageResponse(
    <div style={{
      width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between",
      padding: "72px 80px", background: "linear-gradient(160deg, #04121c 0%, #061f33 60%, #052a44 100%)", color: "#e9f7ff",
      fontFamily: "sans-serif",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <div style={{ width: 64, height: 64, borderRadius: 14, border: "4px solid #22c8f5", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
          <div style={{ width: 9, height: 22, background: "#e5303c", borderRadius: 2 }}/>
          <div style={{ width: 9, height: 34, background: "#0aa2ec", borderRadius: 2 }}/>
          <div style={{ width: 9, height: 26, background: "#0e9a5c", borderRadius: 2 }}/>
        </div>
        <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: -1, display: "flex" }}>HIDDEN&nbsp;<span style={{ color: "#22c8f5" }}>ALPHA</span></div>
      </div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2 }}>Trading pakai rencana,</div>
        <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2, color: "#22c8f5" }}>bukan perasaan.</div>
        <div style={{ marginTop: 28, fontSize: 30, color: "#8eb2c5" }}>Sinyal crypto futures · Risk manager · Jurnal · Alert Telegram</div>
      </div>
      <div style={{ display: "flex", fontSize: 26, color: "#8fe3fb" }}>Coba gratis 7 hari · tanpa kartu</div>
    </div>,
    size,
  );
}
