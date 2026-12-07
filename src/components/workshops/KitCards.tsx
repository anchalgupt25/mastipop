// "Here's everything you get": the 8 sample cards, drawn in HTML and CSS (no images), so they stay
// sharp and responsive: 4 across on desktop, 2 on tablets and phones.
import type { ReactNode } from "react";

function Card({ title, text, mock, label }: { title: string; text: string; mock: ReactNode; label: string }) {
  return (
    <figure className="ws-card">
      <div role="img" aria-label={label}>
        {mock}
      </div>
      <figcaption>
        <b>{title}</b>
        {text}
      </figcaption>
    </figure>
  );
}

export function FlyerCard() {
  return (
    <Card
      title="WhatsApp flyer"
      text="Ready to drop in neighborhood mom groups and Status."
      label="Sample flyer: Kids' Cupcake Studio, Sunday 10 am in Fremont, $28, ages 4 to 8, nut-free, with a QR code"
      mock={
        <div className={`ws-m ws-flyer`} aria-hidden="true">
          <div className="ws-fl-top">Sun · 10 am · Fremont</div>
          <div className="ws-fl-t">
            KIDS&apos;
            <br />
            CUPCAKE
            <br />
            STUDIO
          </div>
          <div className="ws-fl-b">
            <span>
              $28
              <br />
              <small>ages 4–8 · nut-free</small>
            </span>
            <i className="ws-qr" />
          </div>
        </div>
      }
    />
  );
}

export function ReelCard() {
  return (
    <Card
      title="Instagram Reel"
      text="A 15-second video with music and captions from your photos."
      label="Sample Reel captioned: POV: my first baking class sold out in a day"
      mock={
        <div className={`ws-m ws-reel`} aria-hidden="true">
          <div className="ws-rl-art" />
          <div className="ws-rl-cap">
            POV: my first baking
            <br />
            class sold out in a day
          </div>
          <div className="ws-rl-play" />
          <div className="ws-rl-bar">
            <i />
          </div>
        </div>
      }
    />
  );
}

export function BookingPageCard() {
  return (
    <Card
      title="Your booking page"
      text="One link with your photos, bio and class schedule."
      label="Sample booking page for Kids' Cupcake Decorating, ages 4 to 8, supplies included, with a Book for $28 button"
      mock={
        <div className={`ws-m ws-page`} aria-hidden="true">
          <div className="ws-pg-h" />
          <div className="ws-pg-t">Kids&apos; Cupcake Decorating</div>
          <div className="ws-pg-l" />
          <div className={`ws-pg-l ws-pg-l-short`} />
          <div className="ws-pg-chip">Ages 4–8</div>
          <div className="ws-pg-chip">Supplies included</div>
          <div className="ws-pg-btn">Book · $28</div>
        </div>
      }
    />
  );
}

const VOUCHES = [
  {
    who: "Anita · Mission Hills",
    text: "Best birthday cupcakes ever—kids adore her!",
  },
  {
    who: "Meera · Irvington",
    text: "So organized and patient with little hands.",
  },
  { who: "Sarah · Niles", text: "My daughter asked when the next class is!" },
];

export function VouchesCard() {
  return (
    <Card
      title="Neighbor vouches"
      text="Friends vouch in one tap so local parents trust you."
      label={`Sample vouches from neighbors: ${VOUCHES.map((v) => `${v.who}: ${v.text}`).join(" ")}`}
      mock={
        <div className={`ws-m ws-vouch`} aria-hidden="true">
          {VOUCHES.map((v) => (
            <div key={v.who} className="ws-vc">
              <b>{v.who}</b>&ldquo;{v.text}&rdquo;
            </div>
          ))}
        </div>
      }
    />
  );
}

export function CheckoutCard() {
  return (
    <Card
      title="Checkout with waiver"
      text="Apple Pay, liability waiver and allergy notes in one step."
      label="Sample checkout: 2 Kids' Cupcake seats for $56, parent waiver signed, allergies: no peanuts, Pay with Apple Pay"
      mock={
        <div className={`ws-m ws-pay`} aria-hidden="true">
          <div className="ws-py-row">
            <span>2 × Kids&apos; Cupcake</span>
            <span>$56</span>
          </div>
          <div className="ws-py-row">
            <span>Parent Waiver</span>
            <span className="ws-ok">✓ Signed</span>
          </div>
          <div className="ws-py-row">
            <span>Allergies</span>
            <span>No peanuts</span>
          </div>
          <div className="ws-py-ap">
            <span>Pay with Apple Pay</span>
          </div>
        </div>
      }
    />
  );
}

export function WaitlistCard() {
  return (
    <Card
      title="Seat limit and waitlist"
      text="Never overbook. Cancelled spots refill themselves."
      label="Sample full class: 10 of 10 seats, Join waitlist button, 4 parents waiting"
      mock={
        <div className={`ws-m ws-wait`} aria-hidden="true">
          <div className="ws-wt-n">10/10</div>
          <div className="ws-wt-s">Class full</div>
          <div className="ws-wt-btn">Join waitlist</div>
          <div className="ws-wt-q">4 parents waiting</div>
        </div>
      }
    />
  );
}

export function ReminderCard() {
  return (
    <Card
      title="Text reminders"
      text="Sent the day before with the map pin. No more “where is it?”"
      label="Sample text reminder: Kids' Cupcake Decorating is tomorrow at 10 am at Niles Park Pavilion, and a parent replies Can't wait"
      mock={
        <div className={`ws-m ws-sms`} aria-hidden="true">
          <div className="ws-bub">Hi! Kids&apos; Cupcake Decorating is tomorrow at 10 am 📍 Niles Park Pavilion. Park near the rose garden!</div>
          <div className={`ws-bub ws-bub-me`}>Can&apos;t wait! 🧁</div>
        </div>
      }
    />
  );
}

export function PayoutCard() {
  return (
    <Card
      title="Money in your bank"
      text="Payouts go straight to you. No Venmo chasing."
      label="Sample payout: you earned $280 for 10 kids, paid to your bank"
      mock={
        <div className={`ws-m ws-paid`} aria-hidden="true">
          <div className="ws-pd-t">You earned</div>
          <div className="ws-pd-n">$280</div>
          <div className="ws-pd-s">10 kids · paid to your bank</div>
          <div className="ws-pd-bar">
            <i />
          </div>
        </div>
      }
    />
  );
}

export function KitCards() {
  return (
    <div className="ws-cards">
      <FlyerCard />
      <ReelCard />
      <BookingPageCard />
      <VouchesCard />
      <CheckoutCard />
      <WaitlistCard />
      <ReminderCard />
      <PayoutCard />
    </div>
  );
}
