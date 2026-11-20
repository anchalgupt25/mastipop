// mastipop.com/pros: the waitlist page for party pros (decorators, bakers, face painters...), kept apart
// from the parents' home page so each side only sees what's for them (docs/flows/01-waitlist-site.md).
import type { Metadata } from "next";
import Link from "next/link";
import { config } from "@/config";
import { Wordmark } from "@/components/Wordmark";
import { ExampleJob } from "@/components/waitlist/ExampleJob";
import { JoinSection } from "@/components/waitlist/JoinSection";
import { Tick } from "@/components/waitlist/Icons";
import { CONTACT_EMAIL } from "@/site";
import { HOST_CITIES, VENDOR_CATEGORIES } from "@/waitlist/options";
import "../waitlist.css";

export const metadata: Metadata = {
  title: "MastiPop Pros · Party jobs near you in the South Bay",
  description: "Fixed-price jobs for kids' birthdays and baby showers near you, at your own prices. Free to join. You only take the jobs you want.",
  alternates: { canonical: "/pros" },
};

const pct = config.commission.vendor_pct;
const pay = config.vendor_payouts;
const cities = HOST_CITIES.filter((c) => c !== "Other");
const listCities = `${cities.slice(0, -1).join(", ")} and ${cities.at(-1)}`;
const listCategories = VENDOR_CATEGORIES.join(", ").toLowerCase();

const FAQ = [
  { q: "What does it cost to join?", a: `Nothing. MastiPop keeps ${pct}% of each job you take, and every job offer shows exactly what you receive.` },
  { q: "Do I have to take every job?", a: "No. You see the date, place and payout first, and only take the jobs that suit you." },
  { q: "Who sets the prices?", a: "You do. Parents pay what you charge, and MastiPop adds no fee on top for them." },
  {
    q: "How do I get paid?",
    a: `MastiPop pays you, so there are no invoices to chase: ${pay.first_pct}% within ${pay.first_due_hours_after_booked} hours of the party being booked, and the other ${pay.final_pct}% after the party.`,
  },
  { q: "What kind of pros are you looking for?", a: `Anyone who makes kids' parties happen: ${listCategories}.` },
  { q: "Where are the parties?", a: `${listCities}, and nearby South Bay cities to start.` },
  { q: "When does it start?", a: "We're starting with a small group of pros. Join now and we'll text you when your profile can go live." },
];

const faqData = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
};

export default function Pros() {
  return (
    <div className="wl">
      <header>
        <div className="wrap nav-row">
          <Link href="/">
            <Wordmark />
          </Link>
          <a className="pill pill-marigold nav-cta" href="#join">
            Join MastiPop Pros
          </a>
        </div>
      </header>

      <main>
        <section className="wrap hero-grid" aria-labelledby="hero-title">
          <div className="hero-copy">
            <span className="soon">
              <i />
              South Bay pilot · Free to join
            </span>
            <h1 id="hero-title" className="hero-title">
              Party jobs that come to you. <span className="hl">At your prices.</span>
            </h1>
            <p className="lede">
              MastiPop plans kids&apos; birthdays and baby showers for South Bay families and books local pros to make them happen. You get
              fixed-price jobs near you, with the date, place and payout clear before you say yes.
            </p>
            <div className="ctas">
              <a className="pill pill-marigold" href="#join">
                Join MastiPop Pros
              </a>
              <a className="pill pill-ghost" href="#how">
                How it works
              </a>
            </div>
            <ul className="proof">
              {["Free to join", "Your own prices", "Only the jobs you want"].map((p) => (
                <li key={p}>
                  <Tick />
                  {p}
                </li>
              ))}
            </ul>
          </div>
          <ExampleJob />
        </section>

        <section className="wrap block" id="how" aria-labelledby="how-title">
          <div className="sec-head">
            <span className="kicker">How it works</span>
            <h2 id="how-title">More bookings. Less chasing.</h2>
            <p>No haggling, no endless messages, no invoices to chase.</p>
          </div>
          <ol className="how">
            <li className="card">
              <span className="num" aria-hidden="true">1</span>
              <h3>Set up your profile</h3>
              <p>Tell Mia, our planner, what you do and what you charge. Share your Instagram or rate card, or just type it.</p>
              <p className="eg">About 5 minutes, on your phone.</p>
            </li>
            <li className="card">
              <span className="num" aria-hidden="true">2</span>
              <h3>Get job offers</h3>
              <p>Each one shows the date, place, theme and what you receive. Accept with one tap, or pass.</p>
              <p className="eg">Updates on WhatsApp.</p>
            </li>
            <li className="card">
              <span className="num" aria-hidden="true">3</span>
              <h3>Do the party, get paid</h3>
              <p>MastiPop pays you, part soon after booking and the rest after the party.</p>
              <p className="eg">No invoices to chase.</p>
            </li>
          </ol>
          <p className="promise">
            <Tick size={20} />
            Free to join. MastiPop keeps {pct}% of each job, and every offer shows what you receive.
          </p>
        </section>

        <JoinSection kind="vendor" timezone={config.timezone} />

        <section className="wrap block" id="faq" aria-labelledby="faq-title" style={{ paddingTop: 0 }}>
          <div className="sec-head">
            <span className="kicker">Questions</span>
            <h2 id="faq-title">Good to know</h2>
          </div>
          <div className="faq">
            {FAQ.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqData) }} />
        </section>
      </main>

      <footer className="wrap foot">
        <Wordmark className="!text-[22px]" />
        <nav aria-label="Footer">
          <Link href="/">Planning a party?</Link>
          <Link href="/privacy">Privacy</Link>
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </nav>
        <span>Party jobs for local pros · © 2026 MastiPop</span>
      </footer>
    </div>
  );
}
