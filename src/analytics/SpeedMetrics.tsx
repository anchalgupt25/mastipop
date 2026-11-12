"use client";
// Real-user page speed (Core Web Vitals such as LCP) through Vercel Speed Insights: cookieless,
// no personal data. Same rule as our analytics: nothing is sent under Do Not Track or Global
// Privacy Control, and the page address goes without its ?src=/utm tags.
import { SpeedInsights } from "@vercel/speed-insights/next";
import { analyticsAllowed } from "./policy";

export function SpeedMetrics() {
  return (
    <SpeedInsights
      beforeSend={(event) => {
        const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
        if (!analyticsAllowed({ doNotTrack: nav.doNotTrack, globalPrivacyControl: nav.globalPrivacyControl })) return null;
        return { ...event, url: event.url.split("?")[0] };
      }}
    />
  );
}
