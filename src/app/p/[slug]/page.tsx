import type { Metadata } from "next";
import { Suspense } from "react";
import { Wordmark } from "@/components/Wordmark";
import { GuestInvite } from "@/components/invite/GuestInvite";
import "../../plan/plan.css";
import "../../plan/package/package.css";
import "../../plan/invite/invite.css";

// The invite link is the guest's key: never indexed, never sent on as a referrer.
export const metadata: Metadata = { title: "You're invited · MastiPop", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function GuestInvitePage() {
  return (
    <div className="plan-page">
      <header className="plan-head">
        <Wordmark className="!text-[22px]" />
      </header>
      <main className="plan-main">
        <Suspense fallback={<p className="plan-loading">Loading…</p>}>
          <GuestInvite />
        </Suspense>
      </main>
    </div>
  );
}
