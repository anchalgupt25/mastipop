import { ImageResponse } from "next/og";

export const alt = "MastiPop: tell Mia about the party. She plans the rest.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Shared when the link is posted on WhatsApp, Instagram or elsewhere.
export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 80, background: "#FBF7F1", color: "#2B1A12" }}>
        <div style={{ display: "flex", alignItems: "center", fontSize: 56, fontWeight: 800, letterSpacing: -2 }}>
          mastip
          <div style={{ width: 40, height: 40, borderRadius: 40, background: "#D6336C", margin: "12px 2px 0" }} />p
        </div>
        <div style={{ marginTop: 40, fontSize: 76, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2 }}>Tell Mia about the party.</div>
        <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2, color: "#D6336C" }}>She plans the rest.</div>
        <div style={{ marginTop: 36, fontSize: 32, color: "#54453B" }}>Kids&apos; birthdays and baby showers in the South Bay. One price for your whole party.</div>
      </div>
    ),
    size,
  );
}
