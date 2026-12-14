// My jobs (flow 11): every party the pro is on, with where it stands. Date, part of day, city, what they
// bring and their pay; never the family's name, contact, budget or address (hard rule 5).
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ProHeader } from "@/components/vendor/ProHeader";
import type { MyJob } from "@/vendor/my-jobs";
import { jobsPage } from "../calendar/actions";

export const metadata: Metadata = { title: "My jobs · MastiPop Pros" };

const money = (c: number) =>
  `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

export default function MyJobsPage() {
  return (
    <div className="plan-page">
      <ProHeader current="/pro/jobs" />
      <Suspense
        fallback={
          <main className="plan-main">
            <p className="plan-loading" role="status">
              Loading your jobs…
            </p>
          </main>
        }
      >
        <Jobs />
      </Suspense>
    </div>
  );
}

async function Jobs() {
  const page = await jobsPage();
  return (
    <main className="plan-main stack profile-page">
      <h1 className="panel-title">My jobs</h1>
      {!page.signedIn ? (
        <>
          <p>Sign in to see your jobs.</p>
          <Link href="/pro/signin" className="primary">
            Sign in
          </Link>
        </>
      ) : (
        <>
          <section className="plan-widget stack" aria-labelledby="coming-title">
            <h2 id="coming-title" className="panel-title">
              Coming up
            </h2>
            {page.coming.length ? (
              <JobList list={page.coming} />
            ) : (
              <p className="fine">
                No jobs yet. When the MastiPop team asks you about a party, it
                shows here. Keep your <Link href="/pro/calendar">calendar</Link>{" "}
                up to date so we only ask about days you&apos;re free.
              </p>
            )}
          </section>
          {page.past.length > 0 && (
            <section className="plan-widget stack" aria-labelledby="past-title">
              <h2 id="past-title" className="panel-title">
                Done and cancelled
              </h2>
              <JobList list={page.past} />
            </section>
          )}
        </>
      )}
    </main>
  );
}

function JobList({ list }: { list: MyJob[] }) {
  return (
    <ul className="stack">
      {list.map((j) => (
        <li key={j.id} className="pkg job-card">
          <p className="pkg-name">{j.when}</p>
          <p>
            <span
              className={
                j.state === "BOOKED" || j.state === "PAID"
                  ? "badge ok"
                  : "badge draft"
              }
            >
              {j.status}
            </span>{" "}
            {j.detail}
          </p>
          <dl className="profile-dl">
            <dt>Party</dt>
            <dd>
              {j.occasion}
              {j.city ? ` in ${j.city}` : ""}
            </dd>
            {j.what && (
              <>
                <dt>You bring</dt>
                <dd>{j.what}</dd>
              </>
            )}
            {j.kids != null && j.kids > 0 && (
              <>
                <dt>Kids</dt>
                <dd>{j.kids}</dd>
              </>
            )}
            {j.theme && (
              <>
                <dt>Theme</dt>
                <dd>{j.theme}</dd>
              </>
            )}
            {j.payCents != null && (
              <>
                <dt>You get</dt>
                <dd>
                  {money(j.payCents)}
                  {j.paidDirect ? ", paid by the family" : ""}
                </dd>
              </>
            )}
          </dl>
        </li>
      ))}
    </ul>
  );
}
