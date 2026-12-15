// DRAFT privacy notice for the waitlist, in plain English, until the lawyer's version
// (docs/legal/) replaces it. Founder to approve before launch.
import type { Metadata } from "next";
import Link from "next/link";
import { Wordmark } from "@/components/Wordmark";
import { CONTACT_EMAIL } from "@/site";

export const metadata: Metadata = {
  title: "Privacy · MastiPop",
  description: "What MastiPop collects on the waitlist, why, and how to ask us to delete it.",
};

export default function Privacy() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <Link href="/">
        <Wordmark />
      </Link>
      <h1 className="mt-8 font-display text-[40px] font-extrabold leading-tight tracking-[-0.03em]">Privacy</h1>
      <p className="mt-2 text-ink-muted">Last updated November 2026. This is a short draft for our waitlist; a full policy comes before we take bookings.</p>

      <div className="mt-8 grid gap-6 text-[17px] leading-relaxed text-ink-2">
        <section>
          <h2 className="font-display text-2xl font-bold text-ink">What we collect</h2>
          <p className="mt-2">
            When you join the waitlist we keep what you type in the form: your name, email and city, and if you give them, your party
            month and whether you want updates. For MastiPop Pros: your name, business name, email, phone, what you do, and your Instagram or
            website. We also note which link brought you here (for example a QR code at a talk).
          </p>
        </section>
        <section>
          <h2 className="font-display text-2xl font-bold text-ink">Why</h2>
          <p className="mt-2">
            To send your early invite or tell you when sign-up for MastiPop Pros opens, and to understand which talks and links bring people to us.
            We only contact you about MastiPop. We never sell your details.
          </p>
        </section>
        <section>
          <h2 className="font-display text-2xl font-bold text-ink">Party guests</h2>
          <p className="mt-2">
            If a family adds your name and number to their guest list, we keep them so the family can send you your invite from their own phone,
            and so they can see whether you&apos;ve opened it and replied. We don&apos;t message you ourselves unless you ask us to.
          </p>
        </section>
        <section>
          <h2 className="font-display text-2xl font-bold text-ink">Analytics</h2>
          <p className="mt-2">
            We count visits and sign-ups, and measure how fast pages load, without cookies and without your personal details. We do neither if your browser sends Do Not Track or Global Privacy Control.
          </p>
        </section>
        <section>
          <h2 className="font-display text-2xl font-bold text-ink">Children</h2>
          <p className="mt-2">The waitlist is for adults. We don&apos;t ask for children&apos;s names or details here.</p>
        </section>
        <section>
          <h2 className="font-display text-2xl font-bold text-ink">Your choices</h2>
          <p className="mt-2">
            To see, change or delete what we hold about you, or to stop hearing from us, email{" "}
            <a className="font-semibold text-pink-deep underline" href={`mailto:${CONTACT_EMAIL}`}>
              {CONTACT_EMAIL}
            </a>
            .
          </p>
        </section>
      </div>
    </main>
  );
}
