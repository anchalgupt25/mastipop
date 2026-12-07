// mastipop.com: the home page for parents planning a kid's birthday or a baby shower (docs/flows/01-waitlist-site.md).
// One main button: to the waitlist while planning is off on the live site, to /plan once it's on (src/site.ts).
// Below the FAQ, "Also on MastiPop" points the other audiences to their own pages: people who teach
// classes to /workshops, party pros to the sign-up at /pro (also linked in the footer).
// Links into /plan and /pro are plain <a>, not <Link>: a full page load, so this page's styles
// (waitlist.css, which has names like .mia and .stage) never stay loaded on the chat screens.
import Link from "next/link";
import { config } from "@/config";
import { Wordmark } from "@/components/Wordmark";
import { ChatDemo } from "@/components/waitlist/ChatDemo";
import { Tick } from "@/components/waitlist/Icons";
import { HomeLinks } from "@/components/home/HomeLinks";
import { CONTACT_EMAIL, PROMISE, hostCta } from "@/site";
import "./waitlist.css";

const depositPct = config.host_payments.schedule[0].pct;

export default function Home() {
  const cta = hostCta();
  const open = cta.href === "/plan";

  const FAQ = [
    {
      q: "What is MastiPop?",
      a: "Party planning for kids' birthdays and baby showers in the South Bay. Tell Mia, our planner, about the party, and she builds one package from vetted local pros.",
    },
    { q: "What does it cost?", a: `${PROMISE} When you book, you pay a ${depositPct}% deposit.` },
    {
      q: "What's included?",
      a: "Decor, cake, activities, photography, return gifts and rentals. You take care of the venue and food. If you haven't booked a venue yet, Mia suggests a few.",
    },
    { q: "Where do you plan parties?", a: "Fremont, San Jose, Milpitas, Sunnyvale and nearby South Bay cities, to start." },
    open
      ? { q: "How do I start?", a: "Tap Plan my party. Mia asks a few short questions, one at a time, and puts your package together." }
      : { q: "When can I start?", a: "We're inviting a small group of families first. Join the waitlist and we'll send your free invite." },
  ];
  const faqData = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };

  return (
    <div className="wl">
      <HomeLinks ctaHref={cta.href} />
      <header>
        <div className="wrap nav-row">
          <Link href="/">
            <Wordmark />
          </Link>
          <a className="pill pill-pink nav-cta" href={cta.href} data-cta>
            {cta.label}
          </a>
        </div>
      </header>

      <main>
        <section className="wrap hero-grid" aria-labelledby="hero-title">
          <div className="hero-copy">
            <span className="soon">
              <i />
              {open ? "Kids' birthdays and baby showers · South Bay" : "Launching soon · Free early access"}
            </span>
            <h1 id="hero-title" className="hero-title">
              Tell Mia about the party. <span className="hl">She plans the rest.</span>
            </h1>
            <p className="lede">
              Share your child&apos;s age, what they love, your date and budget. Mia builds a complete party package from trusted
              local pros.
            </p>
            <div className="ctas">
              <a className="pill pill-pink" href={cta.href} data-cta>
                {cta.label}
              </a>
              <a className="pill pill-ghost" href="#how">
                How it works
              </a>
            </div>
            <ul className="proof">
              {["Birthdays and baby showers", "Vetted local pros", "Updates on WhatsApp"].map((p) => (
                <li key={p}>
                  <Tick />
                  {p}
                </li>
              ))}
            </ul>
            <p className="also-line">
              Not planning a party? <a href="/workshops">Teach a class</a>
              <span aria-hidden="true"> · </span>
              <a href="/pro">Join as a pro</a>
            </p>
          </div>
          <ChatDemo />
        </section>

        <section className="wrap block" id="how" aria-labelledby="how-title">
          <div className="sec-head">
            <span className="kicker">How it works</span>
            <h2 id="how-title">One chat, not twenty phone calls.</h2>
            <p>No chasing pros. No adding up quotes.</p>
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
              <p>Vetted local pros in one plan, every price up front.</p>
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

        <section className="wrap join-wrap" aria-labelledby="start-title">
          <div className="start-card">
            <span className="kicker">{open ? "Start planning" : "Early access"}</span>
            <h2 id="start-title">{open ? "Your party, planned in one chat." : "Be the first to plan with Mia."}</h2>
            <p>
              {open
                ? "A few short questions, then one package and one price."
                : "We're inviting a small group of families first. Join for a free early invite."}
            </p>
            <a className="pill pill-pink" href={cta.href} data-cta>
              {cta.label}
            </a>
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

        <section className="wrap block" id="also" aria-labelledby="also-title" style={{ paddingTop: 0 }}>
          <div className="sec-head">
            <span className="kicker">Also on MastiPop</span>
            <h2 id="also-title">Not planning a party?</h2>
          </div>
          <ul className="how also">
            <li className="card">
              <h3>Teach a class</h3>
              <p>Baking, crafts, dance or tutoring. Get a booking page for your classes, and we tell MastiPop families about them.</p>
              <a className="pill pill-ghost" href="/workshops">
                MastiPop Workshops
              </a>
            </li>
            <li className="card">
              <h3>Do parties for a living?</h3>
              <p>Decorators, bakers, face painters and more. Get fixed-price party jobs near you, at your own prices.</p>
              <a className="pill pill-ghost" href="/pro">
                Join as a MastiPop Pro
              </a>
            </li>
          </ul>
        </section>
      </main>

      <footer className="wrap foot">
        <Wordmark className="!text-[22px]" />
        <nav aria-label="Footer">
          <a href="/workshops">Teach a class</a>
          <a href="/pro">Are you a party pro?</a>
          <Link href="/privacy">Privacy</Link>
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </nav>
        <span>Party planning for families · © 2026 MastiPop</span>
      </footer>
    </div>
  );
}
