// Local test builds only: one page with a link to every screen, so the founder can bookmark it and jump
// straight to what they're testing. Not found on preview or live sites.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Wordmark } from "@/components/Wordmark";
import { testToolsOn } from "@/vendor/test-reset";

export const metadata: Metadata = { title: "Test links · MastiPop", robots: { index: false } };

const GROUPS: { title: string; note: string; links: [string, string, string][] }[] = [
  {
    title: "Parents",
    note: "Sign-in codes show on the page in test builds.",
    links: [
      ["/", "Home page", "What parents see on mastipop.com"],
      ["/waitlist", "Parents' waitlist", "Where the home page button goes while planning is off on the live site"],
      ["/plan?new=1", "Plan a new party with Mia", "Starts a fresh plan in this browser"],
      ["/plan", "Carry on my plan", "Picks up where this browser left off"],
      ["/plan/package", "My package", "After the plan is done: swap options, Hold my date"],
      ["/plan/book", "Book and pay", "Once every pro has said yes"],
      ["/plan/party", "My party", "After booking: payments, Pay your baker"],
    ],
  },
  {
    title: "Pros",
    note: "Text codes show on the page. Use Start over at the top to sign up again with the same phone.",
    links: [
      ["/pro", "Join as a pro (chat with Mia)", "The full sign-up"],
      ["/pro/signin", "Pro sign-in", "A returning pro signs in with a code"],
    ],
  },
  {
    title: "Ops (you)",
    note: "Sign in with your email; the code shows on the page.",
    links: [
      ["/ops/review", "New pros", "Approve, decline or ask for more"],
      ["/ops", "Pros and prices", "The rate-card table and sample pros"],
      ["/ops/bookings", "Bookings", "Approve held parties, record pros' yes and payments"],
    ],
  },
];

export default function DevLinks() {
  // Decided when the app is built: a production build (preview or live) never has this page.
  if (!testToolsOn()) notFound();
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <Wordmark />
      <h1 className="mt-6 font-display text-[32px] font-extrabold leading-tight tracking-[-0.03em]">Test links</h1>
      <p className="mt-2 text-ink-2">Only on your computer. Bookmark this page. Nothing here sends real texts or emails.</p>
      {GROUPS.map((g) => (
        <section key={g.title} className="mt-8">
          <h2 className="font-display text-2xl font-bold">{g.title}</h2>
          <p className="mt-1 text-[15px] text-ink-2">{g.note}</p>
          <ul className="mt-3 grid gap-2">
            {g.links.map(([href, label, hint]) => (
              <li key={href}>
                <Link href={href} className="block rounded-2xl border border-line bg-white px-4 py-3 no-underline hover:border-ink">
                  <span className="font-bold text-ink">{label}</span>
                  <span className="block text-[15px] text-ink-2">{hint}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section className="mt-8 text-[15px] text-ink-2">
        <h2 className="font-display text-2xl font-bold text-ink">Tidy up</h2>
        <p className="mt-1">
          Test runs leave pretend pros behind. To hide them from New pros, run <code>pnpm db:clean-test-pros</code> in Terminal.
        </p>
      </section>
    </main>
  );
}
