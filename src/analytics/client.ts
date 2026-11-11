"use client";
// Funnel events (each flow doc lists them). PostHog runs with no cookies or storage,
// no autocapture and no screen recording, and not at all under Do Not Track.
// Events are also kept in window.__mpEvents so tests can check the funnel.
import { analyticsAllowed } from "./policy";

type Props = Record<string, string | number | boolean>;
type PostHog = { capture: (event: string, props?: Props) => void };

declare global {
  interface Window {
    __mpEvents?: { event: string; props: Props }[];
  }
}

let client: Promise<PostHog | null> | undefined;

function posthog(): Promise<PostHog | null> {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (!key || typeof window === "undefined") return Promise.resolve(null);
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (!analyticsAllowed({ doNotTrack: nav.doNotTrack, globalPrivacyControl: nav.globalPrivacyControl })) return Promise.resolve(null);
  client ??= import("posthog-js").then(({ default: ph }) => {
    ph.init(key, {
      api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com",
      persistence: "memory",
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
      disable_session_recording: true,
      respect_dnt: true,
      person_profiles: "identified_only",
    });
    return ph;
  });
  return client;
}

export function track(event: string, props: Props = {}): void {
  if (typeof window === "undefined") return;
  (window.__mpEvents ??= []).push({ event, props });
  void posthog().then((ph) => ph?.capture(event, props));
}
