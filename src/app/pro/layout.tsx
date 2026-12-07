// The vendor app (PWA): installable from the browser, marigold-led.
import type { Metadata, Viewport } from "next";
import "../plan/plan.css";
import "./vendor.css";

export const metadata: Metadata = {
  title: "MastiPop Pros",
  description: "Party jobs near you, at a fixed price. Take only the ones you want.",
  manifest: "/pro.webmanifest",
  robots: { index: false },
  appleWebApp: { capable: true, title: "MastiPop", statusBarStyle: "default" },
  // The link preview pros see when /pro (or the old /pros link) is shared; the image is ./opengraph-image.tsx.
  openGraph: {
    title: "MastiPop Pros: party jobs that come to you, at your prices.",
    description: "Kids' birthdays, bridal and baby showers, corporate events and more, across the Bay Area. Free to join.",
    url: "/pro",
    siteName: "MastiPop",
    type: "website",
  },
};

export const viewport: Viewport = { themeColor: "#F0A93B" };

export default function VendorLayout({ children }: { children: React.ReactNode }) {
  return <div className="vendor-app">{children}</div>;
}
