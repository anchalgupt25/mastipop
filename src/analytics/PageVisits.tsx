"use client";
// Unique visitors per page through Vercel Web Analytics: cookieless and no personal data (Vercel
// counts a visitor with a daily hash, never stored). Same rule as the rest of our analytics: nothing
// is sent under Do Not Track or Global Privacy Control, and the address goes without its ?src=/utm
// tags. Used on /workshops; turn Web Analytics on for the project in Vercel to see the numbers.
import { Analytics } from "@vercel/analytics/next";
import { analyticsAllowed } from "./policy";

export function PageVisits() {
  return (
    <Analytics
      beforeSend={(event) => {
        const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
        if (
          !analyticsAllowed({
            doNotTrack: nav.doNotTrack,
            globalPrivacyControl: nav.globalPrivacyControl,
          })
        )
          return null;
        return { ...event, url: event.url.split("?")[0] };
      }}
    />
  );
}
