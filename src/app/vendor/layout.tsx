// The vendor app (PWA): installable from the browser, marigold-led.
import type { Metadata, Viewport } from "next";
import "../plan/plan.css";
import "./vendor.css";

export const metadata: Metadata = {
  title: "MastiPop for vendors",
  description: "Party jobs near you, at a fixed price. Take only the ones you want.",
  manifest: "/vendor.webmanifest",
  robots: { index: false },
  appleWebApp: { capable: true, title: "MastiPop", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#F0A93B" };

export default function VendorLayout({ children }: { children: React.ReactNode }) {
  return <div className="vendor-app">{children}</div>;
}
