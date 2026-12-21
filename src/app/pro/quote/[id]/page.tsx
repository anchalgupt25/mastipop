// A quote request for a pro (flow 10): the family's pictures and party details, answered by tap.
import Link from "next/link";
import { Suspense } from "react";
import { Wordmark } from "@/components/Wordmark";
import { ProQuote } from "@/components/vendor/ProQuote";

export const metadata = { title: "Quote request · MastiPop Pros", robots: { index: false, follow: false } };

export default function QuoteRequestPage() {
  return (
    <div className="plan-page">
      <header className="plan-head">
        <Link href="/pro">
          <Wordmark className="!text-[22px]" />
        </Link>
      </header>
      <main className="stack quote-page">
        <Suspense fallback={<p className="plan-loading">Opening the request…</p>}>
          <ProQuote />
        </Suspense>
      </main>
    </div>
  );
}
