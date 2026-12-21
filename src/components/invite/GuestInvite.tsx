"use client";
// The guest's page (flow 04): the invite, Yes · Maybe · Can't make it, then a short form
// (name, adults and kids, allergies or diet, a note for the family). After a yes or maybe it
// becomes their party page: the address once the venue is booked, Maps and Add to calendar.
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { openInvite, plannedWithClick, sendReply, type GuestReplyInput } from "@/app/p/actions";
import { Counter } from "./Counter";
import type { RsvpResponse } from "@/invites/rules";
import type { GuestInvite as Invite, GuestPage } from "@/server/invites";
import { InviteCard } from "./InviteCard";

const people = (adults: number, kids: number) =>
  [adults ? `${adults} ${adults === 1 ? "adult" : "adults"}` : null, kids ? `${kids} ${kids === 1 ? "kid" : "kids"}` : null].filter(Boolean).join(" and ");

function calendarLink(inv: Invite): string {
  const stamp = (s: string) => s.replace(/[-:]/g, "") + "00";
  const q = new URLSearchParams({
    action: "TEMPLATE",
    text: inv.headline,
    dates: `${stamp(inv.calendar!.start)}/${stamp(inv.calendar!.end)}`,
    ctz: "America/Los_Angeles",
    details: inv.message,
    location: inv.address?.street ?? inv.area,
  });
  return `https://calendar.google.com/calendar/render?${q}`;
}

export function GuestInvite() {
  const { slug } = useParams<{ slug: string }>();
  // A guest's personal link carries their code (flow 04, decisions 2026-12-15).
  const g = useSearchParams().get("g");
  const [page, setPage] = useState<GuestPage | null>(null);
  const [form, setForm] = useState<GuestReplyInput | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    start(async () => setPage(await openInvite(slug, true, g)));
  }, [slug, g]);

  if (!page) return <p className="plan-loading" role="status">Loading…</p>;
  if (page.kind === "not_found") {
    return (
      <div className="pkg-empty stack">
        <h1 className="pkg-title">This invite link isn&apos;t working</h1>
        <p>The family may have made a new link. Please ask them to send it again.</p>
      </div>
    );
  }
  if (page.kind === "not_ready") {
    return (
      <div className="pkg-empty stack">
        <h1 className="pkg-title">This invite isn&apos;t ready yet</h1>
        <p>Please check back soon.</p>
      </div>
    );
  }
  const inv = page.invite;
  const mine = inv.mine;

  const pick = (response: RsvpResponse) => {
    setError(null);
    setForm({
      guestName: mine?.guestName ?? form?.guestName ?? inv.guestName ?? "",
      response,
      adults: mine?.adults || form?.adults || 1,
      kids: mine?.kids ?? form?.kids ?? 0,
      allergies: mine?.allergies ?? form?.allergies ?? "",
      note: mine?.note ?? form?.note ?? "",
    });
  };
  const submit = () =>
    start(async () => {
      const r = await sendReply(slug, form!, g);
      setPage(r.page);
      if (r.error) setError(r.error);
      else setForm(null);
    });

  const card = <InviteCard {...inv} hideRsvpBy={!!mine} />;
  const planned = (
    <aside className="inv-planned">
      <strong>Planned with MastiPop</strong>
      <p>
        Mia planned this party with the family.{" "}
        <a href="/about" onClick={() => void plannedWithClick(slug)}>
          See how it works
        </a>
      </p>
    </aside>
  );

  if (form) {
    const coming = form.response !== "no";
    const title = form.response === "yes" ? "Yay, see you there" : form.response === "maybe" ? "Maybe is fine" : "Sorry you can't make it";
    return (
      <div className="stack">
        <form
          className="pkg-waiting inv-form"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <h1 className="pkg-title">{title}</h1>
          <p className="fine">No account needed. Only {inv.firstName ? `${inv.firstName}'s family` : "the family"} sees your reply.</p>
          <label>
            Your name
            <input className="pkg-input" autoComplete="name" value={form.guestName} maxLength={80} onChange={(e) => setForm({ ...form, guestName: e.target.value })} />
          </label>
          {coming && (
            <>
              <Counter label="Adults" value={form.adults} onChange={(n) => setForm({ ...form, adults: n })} />
              <Counter label="Kids" value={form.kids} onChange={(n) => setForm({ ...form, kids: n })} />
              <label>
                Any allergies or diet needs?
                <input className="pkg-input" placeholder="For example: nut allergy, eggless, Jain. Or none" value={form.allergies} maxLength={200} onChange={(e) => setForm({ ...form, allergies: e.target.value })} />
              </label>
            </>
          )}
          <label>
            A note for the family (optional)
            <textarea className="pkg-input" value={form.note} maxLength={300} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </label>
          {error && (
            <p className="inv-err" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="primary" disabled={pending || !form.guestName.trim() || (coming && form.adults + form.kids === 0)}>
            Send RSVP
          </button>
          <button type="button" className="inv-link" onClick={() => setForm(null)}>
            Back to the invite
          </button>
        </form>
      </div>
    );
  }

  if (mine && mine.response !== "no") {
    return (
      <div className="stack">
        {card}
        <section className="pkg-waiting" aria-labelledby="going-title">
          <h2 id="going-title" className="pkg-section-title">
            {mine.response === "yes" ? "You're going" : "You said maybe"}
          </h2>
          <p>
            {inv.dateText} · {inv.timeText}
          </p>
          {inv.address ? (
            <>
              <p>
                <strong>{inv.address.street}</strong>
              </p>
              {inv.address.parking && <p>Parking: {inv.address.parking}</p>}
              <a className="secondary" href={`https://maps.google.com/?q=${encodeURIComponent(inv.address.street)}`} target="_blank" rel="noopener noreferrer">
                Open in Maps
              </a>
            </>
          ) : (
            <p>{inv.area}. Address coming soon. Keep this link and check back.</p>
          )}
          {inv.calendar && (
            <a className="secondary" href={calendarLink(inv)} target="_blank" rel="noopener noreferrer">
              Add to calendar
            </a>
          )}
        </section>
        <section className="pkg-waiting inv-reply" aria-labelledby="mine-title">
          <h2 id="mine-title" className="pkg-section-title">
            Your RSVP
          </h2>
          <p>
            {mine.guestName}: {people(mine.adults, mine.kids)}
          </p>
          {mine.allergies && <p>Allergies or diet: {mine.allergies}</p>}
          {mine.note && <p>Note: {mine.note}</p>}
          {!inv.past && (
            <button type="button" className="secondary" onClick={() => pick(mine.response)}>
              Change my RSVP
            </button>
          )}
        </section>
        <p className="fine">Keep this link: it&apos;s your page for the party.</p>
        {planned}
      </div>
    );
  }

  return (
    <div className="stack">
      {card}
      {mine?.response === "no" ? (
        <section className="pkg-waiting" aria-labelledby="no-title">
          <h2 id="no-title" className="pkg-section-title">
            Thanks for letting them know
          </h2>
          <p>We&apos;ve told the family you can&apos;t make it.</p>
          {!inv.past && (
            <button type="button" className="secondary" onClick={() => pick("yes")}>
              Change my RSVP
            </button>
          )}
        </section>
      ) : inv.past ? (
        <p className="pkg-empty">This party has already happened.</p>
      ) : (
        <section className="stack" aria-label="RSVP">
          <p className="fine">The full address shows here once you RSVP.</p>
          <button type="button" className="primary" onClick={() => pick("yes")}>
            Yes, we&apos;ll be there
          </button>
          <button type="button" className="secondary" onClick={() => pick("maybe")}>
            Maybe
          </button>
          <button type="button" className="secondary" onClick={() => pick("no")}>
            Can&apos;t make it
          </button>
        </section>
      )}
      {planned}
    </div>
  );
}
