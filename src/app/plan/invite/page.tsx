import type { Metadata } from "next";
import { Wordmark } from "@/components/Wordmark";
import { FlagsProvider, HeaderFlags } from "@/components/plan/PartyFlags";
import { InviteScreen } from "@/components/plan/InviteScreen";
import "../plan.css";
import "../package/package.css";
import "./invite.css";

export const metadata: Metadata = { title: "Your invite · MastiPop", robots: { index: false } };

export default function Page() {
  return (
    <FlagsProvider>
      <div className="plan-page">
        <header className="plan-head">
          {/* Plain <a>: a full load, so the chat styles never stay on the home page. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/">
            <Wordmark className="!text-[22px]" />
          </a>
          <span className="plan-head-right">
            <span className="plan-head-title">Your invite</span>
            <HeaderFlags />
          </span>
        </header>
        <main className="plan-main">
          <InviteScreen />
        </main>
      </div>
    </FlagsProvider>
  );
}
