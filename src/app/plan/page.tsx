// Host intake chat with Mia (flow 02). The page shell is static; the chat loads from the server.
import type { Metadata } from "next";
import { config } from "@/config";
import { Wordmark } from "@/components/Wordmark";
import { FlagsProvider, HeaderFlags } from "@/components/plan/PartyFlags";
import { PlanChat } from "@/components/plan/PlanChat";
import "./plan.css";

export const metadata: Metadata = {
  title: "Plan with Mia · MastiPop",
  description: "Tell Mia about the party, one question at a time. She'll put together one package from vetted local pros.",
  robots: { index: false },
};

export default function PlanPage() {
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
            <span className="plan-head-title">Plan with Mia</span>
            <HeaderFlags />
          </span>
        </header>
        <main className="plan-main">
          <PlanChat minNoticeDays={config.timers.min_notice_days} codeTtlMinutes={config.auth.otp_ttl_minutes} />
        </main>
      </div>
    </FlagsProvider>
  );
}
