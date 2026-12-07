import { ImageResponse } from "next/og";

export const alt = "MastiPop Pros: party jobs that come to you, at your prices.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// The link preview a pro sees when mastipop.com/pro (or the old /pros link) is shared on WhatsApp, Instagram or elsewhere.
export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 80, background: "#FBF7F1", color: "#2B1A12" }}>
        <div style={{ display: "flex", alignItems: "center", fontSize: 56, fontWeight: 800, letterSpacing: -2 }}>
          mastip
          <div style={{ width: 40, height: 40, borderRadius: 40, background: "#D6336C", margin: "12px 2px 0" }} />p
          <div style={{ marginLeft: 20, fontSize: 40, color: "#B86E00" }}>Pros</div>
        </div>
        <div style={{ marginTop: 40, fontSize: 76, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2 }}>Party jobs that come to you.</div>
        <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2, color: "#B86E00" }}>At your prices.</div>
        <div style={{ marginTop: 36, fontSize: 32, color: "#54453B" }}>Kids&apos; birthdays, bridal and baby showers, corporate events and more, across the Bay Area. Free to join.</div>
      </div>
    ),
    size,
  );
}
