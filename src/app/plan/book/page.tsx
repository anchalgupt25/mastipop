import type { Metadata } from "next";
import { Wordmark } from "@/components/Wordmark";
import { FlagsProvider, HeaderFlags } from "@/components/plan/PartyFlags";
import { BookScreen } from "@/components/plan/BookScreen";
import "../plan.css";
import "../package/package.css";

export const metadata: Metadata = { title: "Book and pay · MastiPop", robots: { index: false } };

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
            <span className="plan-head-title">Book and pay</span>
            <HeaderFlags />
          </span>
        </header>
        <main className="plan-main">
          <BookScreen />
        </main>
      </div>
    </FlagsProvider>
  );
}
