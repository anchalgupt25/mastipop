// The host's package (flow 03). The page shell is static; the package loads from the server.
import type { Metadata } from "next";
import { Wordmark } from "@/components/Wordmark";
import { FlagsProvider, HeaderFlags } from "@/components/plan/PartyFlags";
import { PackageScreen } from "@/components/plan/PackageScreen";
import { PROMISE } from "@/site";
import "../plan.css";
import "./package.css";

export const metadata: Metadata = {
  title: "Your package · MastiPop",
  robots: { index: false },
};

export default function PackagePage() {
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
            <span className="plan-head-title">Your package</span>
            <HeaderFlags />
          </span>
        </header>
        <main className="plan-main">
          <PackageScreen promise={PROMISE} />
        </main>
      </div>
    </FlagsProvider>
  );
}
