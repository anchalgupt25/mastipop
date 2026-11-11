// mastipop.com waitlist (docs/flows/01-waitlist-site.md), ported from the Nov 9 prototype.
import Link from "next/link";
import { config } from "@/config";
import { Wordmark } from "@/components/Wordmark";
import { ChatDemo } from "@/components/waitlist/ChatDemo";
import { JoinSection } from "@/components/waitlist/JoinSection";
import { Tick } from "@/components/waitlist/Icons";
import { CONTACT_EMAIL, PROMISE } from "@/site";
import "./waitlist.css";

const depositPct = config.host_payments.schedule[0].pct;

const FAQ = [
  {
    q: "What is MastiPop?",
    a: "Party planning for kids' birthdays and baby showers in the South Bay. Tell Mia, our planner, about the party, and she builds one package from vetted local vendors.",
  },
  { q: "What does it cost?", a: `${PROMISE} When you book, you pay a ${depositPct}% deposit.` },
  {
    q: "What's included?",
    a: "Decor, cake, activities, photography, return gifts and rentals. You take care of the venue and food. If you haven't booked a venue yet, Mia suggests a few.",
  },
  { q: "Where do you plan parties?", a: "Fremont, San Jose, Milpitas, Sunnyvale and nearby South Bay cities, to start." },
  {
    q: "I'm a party vendor. How does it work?",
    a: "MastiPop sends you fixed-price jobs near you, with the date, place and payout clear before you say yes. You only take the jobs you want. Register below and we'll text you when vendor sign-up opens.",
  },
];

const faqData = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
};

export default function Home() {
  return (
    <div className="wl">
      <header>
        <div className="wrap nav-row">
          <Link href="/">
            <Wordmark />
          </Link>
          <a className="pill pill-pink nav-cta" href="#host">
            Join the waitlist
          </a>
        </div>
      </header>

      <main>
        <section className="wrap hero-grid" aria-labelledby="hero-title">
          <div className="hero-copy">
            <span className="soon">
              <i />
              Launching soon · Free early access
            </span>
            <h1 id="hero-title" className="hero-title">
              Tell Mia about the party. <span className="hl">She plans the rest.</span>
            </h1>
            <p className="lede">
              Share your child&apos;s age, what they love, your date and budget. Mia builds a complete party package from trusted
              local vendors.
            </p>
            <div className="ctas">
              <a className="pill pill-pink" href="#host">
                I&apos;m planning a party
              </a>
              <a className="pill pill-ghost" href="#vendor">
                I&apos;m a party vendor
              </a>
            </div>
            <ul className="proof">
              {["Birthdays and baby showers", "Vetted local vendors", "Updates on WhatsApp"].map((p) => (
                <li key={p}>
                  <Tick />
                  {p}
                </li>
              ))}
            </ul>
          </div>
          <ChatDemo />
        </section>

        <section className="wrap block" id="how" aria-labelledby="how-title">
          <div className="sec-head">
            <span className="kicker">How it works</span>
            <h2 id="how-title">One chat, not twenty phone calls.</h2>
            <p>No chasing vendors. No adding up quotes.</p>
          </div>
          <ol className="how">
            <li className="card">
              <span className="num" aria-hidden="true">1</span>
              <h3>Tell Mia about the party</h3>
              <p>Venue, guests, theme, what your child loves and your budget. Add a photo if you like.</p>
              <p className="eg">&ldquo;Third birthday, she loves trucks, about 40 people.&rdquo;</p>
            </li>
            <li className="card">
              <span className="num" aria-hidden="true">2</span>
              <h3>Get a complete package</h3>
              <p>Vetted local vendors in one plan, every price up front.</p>
              <p className="eg">Decor, cake, activities, return gifts.</p>
            </li>
            <li className="card">
              <span className="num" aria-hidden="true">3</span>
              <h3>Book and relax</h3>
              <p>Book with a {depositPct}% deposit, send invites and track RSVPs. Mia handles the rest.</p>
              <p className="eg">Updates on WhatsApp.</p>
            </li>
          </ol>
          <p className="promise">
            <Tick size={20} />
            {PROMISE}
          </p>
        </section>

        <JoinSection timezone={config.timezone} />

        <section className="wrap vendors-wrap" id="vendors" aria-labelledby="vendors-title">
          <div className="vband">
            <div className="vband-in">
              <div className="vcopy">
                <span className="kicker">For party vendors</span>
                <h2 id="vendors-title">More bookings. Less chasing.</h2>
                <p>Fixed-price party jobs near you. No chasing leads, and you only take the jobs you want.</p>
                <a className="pill pill-marigold" href="#vendor">
                  Register as a vendor
                </a>
              </div>
              <div className="job" role="img" aria-label="Example job a vendor would receive: balloon arch and truck backdrop, Saturday December 12 in Fremont, payout $420">
                <div className="job-top" aria-hidden="true">
                  <span className="job-new">New job for you</span>
                  <span style={{ fontSize: 12, color: "var(--ink-muted)", fontWeight: 600 }}>EXAMPLE</span>
                </div>
                <div aria-hidden="true" style={{ display: "contents" }}>
                  <h3>Balloon arch + truck backdrop</h3>
                  <dl>
                    <dt>When</dt>
                    <dd>Sat, Dec 12 · setup 2 pm</dd>
                    <dt>Where</dt>
                    <dd>Fremont · home party</dd>
                    <dt>Guests</dt>
                    <dd>15 kids, 25 adults</dd>
                    <dt>Theme</dt>
                    <dd>Trucks, yellow and blue</dd>
                  </dl>
                  <div className="payout">
                    <span>You receive</span>
                    <strong>$420</strong>
                  </div>
                  <div className="job-btns">
                    <span className="no">Not available</span>
                    <span className="yes">Accept</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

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
          <Link href="/privacy">Privacy</Link>
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </nav>
        <span>Party planning for families · © 2026 MastiPop</span>
      </footer>
    </div>
  );
}
