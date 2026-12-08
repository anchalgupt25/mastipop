// mastipop.com/workshops: early access for people who want to teach paid local classes (baking,
// crafts, Zumba, tutoring...). The founder's workshops-landing design and copy, on the site's stack.
// Sign-ups go to workshop_signups and show in /ops/workshops.
import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import { PageVisits } from "@/analytics/PageVisits";
import { Wordmark } from "@/components/Wordmark";
import { KitCards } from "@/components/workshops/KitCards";
import { RotatingWord } from "@/components/workshops/Motion";
import { PhoneMock } from "@/components/workshops/PhoneMock";
import { WorkshopsSignup } from "@/components/workshops/WorkshopsSignup";
import "@/components/workshops/workshops.css";

const outfit = Outfit({
  subsets: ["latin"],
  weight: ["400", "600", "800", "900"],
  display: "swap",
});

const DESCRIPTION =
  "Turn your talent into paid local classes. Booking page, Apple Pay, waivers, flyers and Instagram Reels in 2 minutes, and MastiPop tells local families about your class.";

export const metadata: Metadata = {
  title: "MastiPop Workshops",
  description: DESCRIPTION,
  alternates: { canonical: "/workshops" },
  openGraph: {
    title: "MastiPop Workshops",
    description: DESCRIPTION,
    url: "/workshops",
    siteName: "MastiPop",
    type: "website",
  },
};

const STRIP = ["Cupcake Decorating", "Kids Crafts", "Watercolor", "Bollywood Zumba", "Sensory Play", "Guitar", "Henna", "Makeup Basics", "Baking", "STEM Club", "Yoga", "Pottery", "Hair Styling", "Piano"];

const TILES = [
  {
    n: "1 tap",
    title: "Early access for regulars",
    text: "Text past families first dibs on your next class.",
  },
  {
    n: "8-pack",
    title: "Prepaid class packs",
    text: "Sell 4 or 8 classes upfront. Paid before class starts.",
  },
  {
    n: "10 sec",
    title: "Repeat schedules",
    text: "Copy a class across 8 Saturdays in one go.",
  },
  {
    n: "$600",
    title: "Private bookings",
    text: "Take birthday parties and office workshops from your page.",
  },
];

export default function Workshops() {
  return (
    <div className={`ws-root ${outfit.className}`}>
      <div className="ws-pad">
        <nav className={`ws-wrap ws-nav`} aria-label="MastiPop Workshops">
          <a className="ws-logo" href="#top">
            <Wordmark className="!text-[#fbf7ff] !text-[26px]" />
            <span className="ws-logo-word">Workshops</span>
          </a>
          <a className="ws-pill" href="#kit">
            See what you get
          </a>
        </nav>
      </div>

      <header className={`ws-hero ws-pad`} id="top">
        <div className={`ws-wrap ws-hero-grid`}>
          <div id="join">
            <h1>
              Turn your <RotatingWord /> into paid classes.
            </h1>
            <p className="ws-sub">
              <strong>Starting out or already teaching?</strong> Get a trusted booking page, WhatsApp flyer, Instagram Reel, payments and waivers in 2 minutes.{" "}
              <strong>No followers needed:</strong> we tell MastiPop families about your class.
            </p>
            <ul className="ws-who">
              <li>
                <b>New?</b> Launch your first class this month
              </li>
              <li>
                <b>Busy?</b> Fill classes with your regulars
              </li>
            </ul>
            <WorkshopsSignup />
          </div>
          <PhoneMock />
        </div>
      </header>

      <div className="ws-strip" aria-hidden="true">
        <div className="ws-track">
          {[...STRIP, ...STRIP].map((t, i) => (
            <span key={i} style={{ display: "contents" }}>
              <span>{t}</span>
              <i>✦</i>
            </span>
          ))}
        </div>
      </div>

      <section className={`ws-pad ws-aud`} aria-labelledby="ws-families">
        <div className={`ws-wrap ws-agrid`}>
          <div>
            <h2 id="ws-families" className="ws-h2">
              Students find you, from day one.
            </h2>
            <p className="ws-aud-text">
              MastiPop already plans parties for local families. When you post a class, we tell families near you about it. Your first seats can fill before you share a single
              flyer.
            </p>
          </div>
          <div className="ws-notif" role="img" aria-label="Sample MastiPop alerts to families: a new cupcake class near you in Fremont, and this month's workshops near Sunnyvale">
            <div className="ws-nf" aria-hidden="true">
              <span className="ws-nf-app">MastiPop</span>
              <span className="ws-nf-t">now</span>
              <b>New near you in Fremont 🧁</b>Kids&apos; Cupcake Decorating · Sun 10 am · $28. 3 spots left.
            </div>
            <div className={`ws-nf ws-nf-later`} aria-hidden="true">
              <span className="ws-nf-app">MastiPop</span>
              <span className="ws-nf-t">2h ago</span>
              <b>This month near Sunnyvale 🎸</b>Beginner guitar, Bollywood Zumba and 4 more workshops.
            </div>
            <p className="ws-cap" aria-hidden="true">
              Sample alerts
            </p>
          </div>
        </div>
      </section>

      <main className="ws-pad">
        <section className={`ws-wrap ws-kit`} id="kit" aria-labelledby="ws-kit">
          <h2 id="ws-kit" className="ws-h2">
            Here&apos;s everything you get
          </h2>
          <p className="ws-kl">Made for you from 3 camera-roll photos and a few details.</p>
          <KitCards />
          <p className="ws-cap">Samples for illustration</p>
        </section>

        <section className={`ws-wrap ws-grow`} id="grow" aria-labelledby="ws-grow">
          <h2 id="ws-grow" className="ws-h2">
            Built to grow with you
          </h2>
          <p className="ws-kl">Already teaching every week? Keep your regulars booking here, not in your DMs.</p>
          <div className="ws-path">
            <div>
              Just starting<small>Page, flyer and vouches</small>
            </div>
            <div>
              Growing<small>Repeat classes, full every week</small>
            </div>
            <div>
              Busy pro<small>Packs, private events, less admin</small>
            </div>
          </div>
          <div className="ws-tiles">
            {TILES.map((t) => (
              <div key={t.title} className="ws-tile">
                <div className="ws-tile-n">{t.n}</div>
                <h3>{t.title}</h3>
                <p>{t.text}</p>
              </div>
            ))}
          </div>
          <p className="ws-cap">Pro features. Sample numbers for illustration.</p>
        </section>

        <section className={`ws-wrap ws-end`} aria-labelledby="ws-end">
          <h2 id="ws-end" className="ws-h2">
            Launch your first class this month, or fill your fiftieth.
          </h2>
          <p>Free to start. A small booking fee only when a seat sells.</p>
          <a className={`ws-go ws-end-go`} href="#top">
            Get early access
          </a>
        </section>

        <footer className={`ws-wrap ws-footer`}>
          <span>
            © 2026 MastiPop · <a href="https://mastipop.com">mastipop.com</a>
          </span>
          <span>Made in the Bay Area</span>
        </footer>
      </main>
      <PageVisits />
    </div>
  );
}
