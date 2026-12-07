"use client";
// The home page is for parents only. Old links that pointed at a form on it keep working:
// /#host and /#join open the parents' waitlist, /#pro and /#vendor open the pros' sign-up at /pro.
// Taps on the main button are counted (waitlist_cta_click), so the funnel still starts here, and they carry
// the page's ?src= and utm_ tags along, so a parent who came from a talk QR code is still counted as one.
import { useEffect } from "react";
import { track } from "@/analytics/client";

export function HomeLinks({ ctaHref }: { ctaHref: string }) {
  useEffect(() => {
    const forward = () => {
      const h = window.location.hash.slice(1);
      const to = h === "host" || h === "join" ? "/waitlist" : h === "pro" || h === "vendor" ? "/pro" : null;
      if (to) window.location.replace(`${to}${window.location.search}`);
    };
    // Capture phase: runs before the link's own navigation, so it can add the tags first.
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[data-cta]");
      if (!a) return;
      track("waitlist_cta_click", { kind: "host", to: ctaHref });
      const search = window.location.search;
      if (search && !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        // A full load on purpose (see src/app/page.tsx): the home page styles must not follow into /plan.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign(`${ctaHref}${search}`);
      }
    };
    forward();
    window.addEventListener("hashchange", forward);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("hashchange", forward);
      document.removeEventListener("click", onClick, true);
    };
  }, [ctaHref]);
  return null;
}
