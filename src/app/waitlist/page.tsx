// mastipop.com/waitlist: the parents' waitlist form (docs/flows/01-waitlist-site.md § Forms), moved here from
// the home page. Parents only: pros sign up at /pro.
import type { Metadata } from "next";
import Link from "next/link";
import { config } from "@/config";
import { Wordmark } from "@/components/Wordmark";
import { JoinSection } from "@/components/waitlist/JoinSection";
import { CONTACT_EMAIL } from "@/site";
import "../waitlist.css";

export const metadata: Metadata = {
  title: "Join the waitlist · MastiPop",
  description: "Get a free early invite to plan your child's birthday or baby shower with Mia, in the South Bay.",
  alternates: { canonical: "/waitlist" },
};

export default function WaitlistPage() {
  return (
    <div className="wl">
      <header>
        <div className="wrap nav-row">
          <Link href="/">
            <Wordmark />
          </Link>
          <Link className="pill pill-ghost nav-cta" href="/#how">
            How it works
          </Link>
        </div>
      </header>
      <main>
        <section className="wrap wl-intro" aria-labelledby="wl-title">
          <h1 id="wl-title">Join the waitlist.</h1>
          <p className="lede">Kids&apos; birthdays and baby showers in the South Bay, planned with Mia. Leave your details and we&apos;ll send your invite.</p>
        </section>
        <JoinSection timezone={config.timezone} />
      </main>
      <footer className="wrap foot">
        <Wordmark className="!text-[22px]" />
        <nav aria-label="Footer">
          <Link href="/">Home</Link>
          <Link href="/privacy">Privacy</Link>
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </nav>
        <span>Party planning for families · © 2026 MastiPop</span>
      </footer>
    </div>
  );
}
