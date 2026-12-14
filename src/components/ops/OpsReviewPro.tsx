"use client";
// One new pro, for the founder: their profile, photos, prices, Mia's pre-vetting report (shared page
// first), the review thread, and Approve · Decline · Ask for more. A question goes to the pro by
// text or WhatsApp (their choice) and email, with a link back to the app to answer.
import { ProTagsPanel } from "./ProTagsPanel";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import {
  approveProAction,
  askProAction,
  confirmPageAction,
  confirmPhoneAction,
  declineProAction,
  photoLooksFineAction,
  photoNotApprovedAction,
  decideChangeAction,
  removeProAction,
  reviewPro,
  type ReviewPage,
} from "@/app/ops/actions";
import { CHANNEL_WORDS, STATE_WORDS } from "./OpsReviewBoard";

const RESULT_WORDS: Record<string, string> = {
  pass: "OK",
  flag: "Check",
  fail: "Missing",
};
const CHECK_WORDS: Record<string, string> = {
  page_owner: "Shared page is theirs",
};
const VIA_WORDS: Record<string, string> = {
  sms: "text",
  whatsapp: "WhatsApp",
  email: "email",
};
const EXPERIENCE: Record<string, string> = {
  starting: "Just starting",
  under_1: "Under a year",
  "1_3": "1–3 years",
  "3_10": "3–10 years",
  over_10: "Over 10 years",
};

export function OpsReviewPro() {
  const { id } = useParams<{ id: string }>();
  const [page, setPage] = useState<ReviewPage | null | "signin" | undefined>(
    undefined,
  );
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [removed, setRemoved] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const load = useCallback(
    () => start(async () => setPage(await reviewPro(id))),
    [id],
  );
  useEffect(load, [load]);
  useEffect(() => {
    if (page === "signin") router.replace("/ops/signin");
  }, [page, router]);

  const act = (
    fn: () => Promise<{ ok: boolean; error?: string }>,
    said: string,
    after?: () => void,
  ) =>
    start(async () => {
      const r = await fn();
      setError(r.ok ? null : (r.error ?? "That didn't work."));
      setDone(r.ok ? said : null);
      if (r.ok) after?.();
      setPage(await reviewPro(id));
    });

  if (page === undefined)
    return (
      <p className="plan-loading" role="status">
        Loading…
      </p>
    );
  if (page === "signin") return <p className="plan-loading">Please sign in.</p>;
  if (removed) {
    return (
      <div className="stack">
        <p className="ops-ok" role="status">
          {removed}
        </p>
        <Link href="/ops/review">Back to New pros</Link>
      </div>
    );
  }
  if (page === null) {
    return (
      <div className="stack">
        <p>That pro isn&apos;t on the board.</p>
        <Link href="/ops/review">Back to New pros</Link>
      </div>
    );
  }
  const p = page;
  const reviewing = p.state === "IN_REVIEW";
  const asking = p.state === "IN_REVIEW" || p.state === "NEEDS_INFO";

  return (
    <div className="stack">
      <Link href="/ops/review" className="fine">
        ← New pros
      </Link>
      <div className="ops-bar">
        <h1 className="ops-title">
          {p.name}
          {p.business ? ` · ${p.business}` : ""}
        </h1>
        <span className="fine">{STATE_WORDS[p.state] ?? p.state}</span>
      </div>
      <p className="fine">
        Signed up {p.signedUpText}
        {p.submittedText
          ? ` · sent for review ${p.submittedText}`
          : " · not sent for review yet"}
      </p>

      {error && (
        <p className="plan-error" role="alert">
          {error}
        </p>
      )}
      {done && (
        <p className="ops-ok" role="status">
          {done}
        </p>
      )}

      {p.changes.length > 0 && (
        <Changes
          vendorId={p.id}
          changes={p.changes}
          busy={pending}
          act={act}
        />
      )}

      <section className="plan-widget stack" aria-labelledby="contact-title">
        <h2 id="contact-title" className="ops-option-name">
          Contact
        </h2>
        <dl className="ops-dl">
          <dt>Legal name</dt>
          <dd>{p.legalName ?? "Not yet"}</dd>
          <dt>Phone</dt>
          <dd>
            {p.phone ?? "Not yet"}
            {p.phone && !p.phoneConfirmed && (
              <>
                {" · not confirmed yet "}
                <button
                  type="button"
                  className="chip"
                  disabled={pending}
                  onClick={() =>
                    act(() => confirmPhoneAction(p.id), "Number confirmed.")
                  }
                >
                  Number confirmed by call
                </button>
              </>
            )}
          </dd>
          {p.foundingUntil && (
            <>
              <dt>Founding pro</dt>
              <dd>No commission on parties booked until {p.foundingUntil}</dd>
            </>
          )}
          <dt>Zelle</dt>
          <dd>
            {p.zelle
              ? p.zelle === p.phone
                ? `${p.zelle} (same as phone)`
                : p.zelle
              : "Not yet"}
          </dd>
          <dt>Email</dt>
          <dd>{p.email ?? "Not yet"}</dd>
          <dt>Reach by</dt>
          <dd>
            {p.channel
              ? `${CHANNEL_WORDS[p.channel]}, and email`
              : "Not chosen yet"}
          </dd>
          <dt>City</dt>
          <dd>
            {p.city ?? "Not yet"}
            {p.homeZip ? ` ${p.homeZip}` : ""}
          </dd>
        </dl>
      </section>

      <section className="plan-widget stack" aria-labelledby="work-title">
        <h2 id="work-title" className="ops-option-name">
          Their work
        </h2>
        {p.sources.length > 0 ? (
          <ul className="stack">
            {p.sources.map((s) => (
              <li key={s.id} className="ops-option">
                <div>
                  <p>
                    {s.url ? (
                      <a href={s.url} target="_blank" rel="noopener noreferrer">
                        {s.url}
                      </a>
                    ) : (
                      s.kind
                    )}
                  </p>
                  <p className="fine">
                    {s.ownerChecked
                      ? `Confirmed theirs by ${s.ownerCheckedBy}`
                      : `Open it and check the page belongs to ${p.legalName ?? p.name}.`}
                  </p>
                </div>
                {!s.ownerChecked && (
                  <button
                    type="button"
                    className="chip"
                    disabled={pending}
                    onClick={() =>
                      act(() => confirmPageAction(s.id), "Page confirmed.")
                    }
                  >
                    Page is theirs
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="fine">
            No Instagram, Facebook or website. Check the photos are their own
            work before approving.
          </p>
        )}
        {p.photosToCheck.length > 0 && (
          <p className="hint" role="status">
            {p.photosToCheck.length === 1
              ? "1 new photo since approval is waiting for your check. Clients don't see it yet."
              : `${p.photosToCheck.length} new photos since approval are waiting for your check. Clients don't see them yet.`}
          </p>
        )}
        {p.photoIds.length > 0 && (
          <ul className="photo-grid" aria-label="Their photos">
            {p.photoIds.map((ph, i) => (
              <li key={ph}>
                <a
                  href={`/ops/media/${ph}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- private photo served to the founder */}
                  <img src={`/ops/media/${ph}`} alt={`Their photo ${i + 1}`} />
                </a>
                {p.photosToCheck.includes(ph) && (
                  <button
                    type="button"
                    className="chip"
                    disabled={pending}
                    onClick={() =>
                      act(
                        () => photoLooksFineAction(p.id, ph),
                        "Photo checked. Clients can see it.",
                      )
                    }
                  >
                    New: looks fine
                  </button>
                )}
                {p.photosToCheck.includes(ph) && (
                  <NotApproved
                    what={`photo ${i + 1}`}
                    busy={pending}
                    onSend={(note) =>
                      act(
                        () => photoNotApprovedAction(p.id, ph, note),
                        "Photo removed. The pro sees your note.",
                      )
                    }
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="fine">
          To check a photo isn&apos;t from the internet, open it and search it
          on Google Lens or images.google.com.
        </p>
        {p.documents.length > 0 && (
          <ul>
            {p.documents.map((d) => (
              <li key={d.id}>
                <a
                  href={`/ops/media/${d.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {d.kind.replace(/_/g, " ")}
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="plan-widget stack" aria-labelledby="about-title">
        <h2 id="about-title" className="ops-option-name">
          About them
        </h2>
        <dl className="ops-dl">
          <dt>Does</dt>
          <dd>{p.areas.join(", ") || "Not yet"}</dd>
          <dt>Experience</dt>
          <dd>
            {p.experience
              ? (EXPERIENCE[p.experience] ?? p.experience)
              : "Not yet"}
          </dd>
          {p.activityAges.length > 0 && (
            <>
              <dt>Ages per activity</dt>
              <dd>
                <ul className="ops-ages">
                  {p.activityAges.map((a) => (
                    <li key={a.activity}>
                      {a.activity}: {a.ages}
                    </li>
                  ))}
                </ul>
              </dd>
            </>
          )}
          {p.kidsSeating && (
            <>
              <dt>Kids&apos; tables and chairs</dt>
              <dd>{p.kidsSeating}</dd>
            </>
          )}
          <dt>In their words</dt>
          <dd>{p.story || "—"}</dd>
          <dt>Bio</dt>
          <dd>{p.bio || "—"}</dd>
          <dt>Travels to</dt>
          <dd>{p.serviceCities.join(", ") || "Not yet"}</dd>
          <dt>Weekends</dt>
          <dd>
            {p.weekends
              ? [p.weekends.sat && "Sat", p.weekends.sun && "Sun"]
                  .filter(Boolean)
                  .join(", ") || "Neither"
              : "Not yet"}
          </dd>
          {p.bakerPermit && (
            <>
              <dt>Baker permit</dt>
              <dd>{p.bakerPermit.replace(/_/g, " ")}</dd>
            </>
          )}
        </dl>
        {p.prices.length > 0 && (
          <div className="ops-table-wrap">
            <table className="ops-table">
              <thead>
                <tr>
                  <th scope="col">Area</th>
                  <th scope="col">Option</th>
                  <th scope="col">Price</th>
                </tr>
              </thead>
              <tbody>
                {p.prices.map((k, i) => (
                  <tr key={i}>
                    <td>{k.area}</td>
                    <td>
                      {k.name}
                      {!k.confirmed && <span className="fine"> (draft)</span>}
                    </td>
                    <td>{k.price}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {p.report && (
        <section className="plan-widget stack" aria-labelledby="report-title">
          <h2 id="report-title" className="ops-option-name">
            Mia&apos;s check ({p.report.overall}, {p.report.atText})
          </h2>
          <ul className="stack">
            {p.report.checks.map((c) => (
              <li key={c.name}>
                <strong>{RESULT_WORDS[c.result] ?? c.result}</strong> ·{" "}
                {CHECK_WORDS[c.name] ?? c.name.replace(/_/g, " ")}
                <br />
                <span className="fine">{c.evidence}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="plan-widget stack" aria-labelledby="thread-title">
        <h2 id="thread-title" className="ops-option-name">
          Messages
        </h2>
        {p.thread.length === 0 && <p className="fine">Nothing yet.</p>}
        <ul className="stack">
          {p.thread.map((t) => (
            <li
              key={t.id}
              className={t.author === "pro" ? "ops-note pro" : "ops-note"}
            >
              <p className="fine">
                {t.author === "pro" ? p.name : (t.authorEmail ?? "MastiPop")} ·{" "}
                {t.atText}
                {t.kind === "approved"
                  ? " · approved"
                  : t.kind === "declined"
                    ? " · declined"
                    : ""}
              </p>
              <p>{t.body}</p>
              {t.documentId && (
                <a
                  href={`/ops/media/${t.documentId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Their file
                </a>
              )}
              {t.author === "founder" && t.sentVia.length > 0 && (
                <p className="fine">
                  Sent by{" "}
                  {t.sentVia.map((v) => VIA_WORDS[v] ?? v).join(" and ")}
                  {page.textsHeld && t.sentVia.some((v) => v !== "email")
                    ? ". Texts and WhatsApp are saved, not sent, until they're set up."
                    : ""}
                </p>
              )}
            </li>
          ))}
        </ul>
      </section>

      <ProTagsPanel vendorId={p.id} />
      <Decide
        key={p.state}
        reviewing={reviewing}
        asking={asking}
        busy={pending}
        channel={p.channel}
        act={act}
        vendorId={p.id}
        presets={p.presets}
        phoneReached={!!p.channel && p.phoneConfirmed && !page.textsHeld}
        phoneNote={
          !p.channel
            ? null
            : !p.phoneConfirmed
              ? "Their mobile isn't confirmed yet, so this goes by email only."
              : page.textsHeld
                ? `${CHANNEL_WORDS[p.channel]} isn't switched on yet, so this goes by email only.`
                : null
        }
      />
      {p.removal && (
        <Remove
          name={p.name}
          mode={p.removal}
          busy={pending}
          onRemove={() =>
            start(async () => {
              const r = await removeProAction(p.id);
              if (!r.ok) {
                setError(r.error);
                return;
              }
              const what =
                r.mode === "delete"
                  ? `${p.name} is deleted.`
                  : `${p.name} is removed. Their contact details, photos and chat are gone; their past jobs and payouts stay in the ledger.`;
              setRemoved(
                r.filesLeft
                  ? `${what} ${r.filesLeft} photo files couldn't be deleted yet; there's a note in ops flags.`
                  : what,
              );
            })
          }
        />
      )}
    </div>
  );
}

/** Remove a pro: a first tap opens the confirm, and the confirm button names the pro. */
type Act = (
  fn: () => Promise<{ ok: boolean; error?: string }>,
  said: string,
  after?: () => void,
) => void;

/** Changes an approved pro made: clients see the "Was" side until Approve. */
function Changes({
  vendorId,
  changes,
  busy,
  act,
}: {
  vendorId: string;
  changes: ReviewPage["changes"];
  busy: boolean;
  act: Act;
}) {
  return (
    <section className="plan-widget stack" aria-labelledby="changes-title">
      <h2 id="changes-title" className="ops-option-name">
        Changes waiting ({changes.length})
      </h2>
      <p className="fine">
        Clients see the profile as it was until you approve a change.
      </p>
      <ul className="stack">
        {changes.map((c) => (
          <li key={c.id} className="ops-option stack">
            <div>
              <p>
                <strong>{c.label}</strong>{" "}
                <span className="fine">· {c.atText}</span>
              </p>
              <dl className="ops-dl">
                <dt>Was</dt>
                <dd>{c.was}</dd>
                <dt>Now</dt>
                <dd>{c.now}</dd>
              </dl>
            </div>
            <div className="chips">
              <button
                type="button"
                className="primary"
                disabled={busy}
                aria-label={`Approve: ${c.label}`}
                onClick={() =>
                  act(
                    () => decideChangeAction(vendorId, c.id, true, ""),
                    `Approved: ${c.label}. Clients see it now.`,
                  )
                }
              >
                Approve
              </button>
              <NotApproved
                what={c.label}
                busy={busy}
                onSend={(note) =>
                  act(
                    () => decideChangeAction(vendorId, c.id, false, note),
                    `Not approved: ${c.label}. The pro sees your note.`,
                  )
                }
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "Not approved" opens a short note box: the pro always hears why. */
function NotApproved({
  what,
  busy,
  onSend,
}: {
  what: string;
  busy: boolean;
  onSend: (note: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const id = `na-${what.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
  if (!open)
    return (
      <button
        type="button"
        className="chip"
        disabled={busy}
        aria-label={`Not approved: ${what}`}
        onClick={() => setOpen(true)}
      >
        Not approved
      </button>
    );
  return (
    <div className="stack">
      <label htmlFor={id}>Note to the pro: why not</label>
      <textarea
        id={id}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={2}
        maxLength={1000}
      />
      <div className="chips">
        <button
          type="button"
          className="primary"
          disabled={busy || !note.trim()}
          onClick={() => onSend(note)}
        >
          Send
        </button>
        <button
          type="button"
          className="linkish"
          disabled={busy}
          onClick={() => setOpen(false)}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

function Remove({
  name,
  mode,
  busy,
  onRemove,
}: {
  name: string;
  mode: "delete" | "hide";
  busy: boolean;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section className="plan-widget stack" aria-labelledby="remove-title">
      <h2 id="remove-title" className="ops-option-name">
        Remove this pro
      </h2>
      <p className="fine">
        For test sign-ups, a pro who asked to leave, or a sign-up you won&apos;t
        work with.
      </p>
      {!open ? (
        <button type="button" className="chip" disabled={busy} onClick={() => setOpen(true)}>
          Remove {name}…
        </button>
      ) : (
        <>
          <p role="alert">
            {mode === "delete"
              ? `${name} has no jobs yet, so everything about them is deleted for good: profile, photos, prices, chat and sign-ins. This can't be undone. They can sign up again with the same number later.`
              : `${name} has past jobs, so those jobs and payouts stay in the ledger. Their phone, email, Zelle, photos, chat and sign-ins are deleted, and they disappear from every board. This can't be undone.`}
          </p>
          <div className="chips">
            <button type="button" className="primary" disabled={busy} onClick={onRemove}>
              {mode === "delete" ? `Delete ${name}` : `Remove ${name}`}
            </button>
            <button type="button" className="chip" disabled={busy} onClick={() => setOpen(false)}>
              Keep them
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function Decide({
  reviewing,
  asking,
  busy,
  channel,
  act,
  vendorId,
  presets,
  phoneReached,
  phoneNote,
}: {
  reviewing: boolean;
  asking: boolean;
  busy: boolean;
  channel: "sms" | "whatsapp" | null;
  act: (
    fn: () => Promise<{ ok: boolean; error?: string }>,
    said: string,
    after?: () => void,
  ) => void;
  vendorId: string;
  presets: ReviewPage["presets"];
  /** Text or WhatsApp will really reach them: number confirmed, and sending switched on. */
  phoneReached: boolean;
  phoneNote: string | null;
}) {
  const [pick, setPick] = useState<string>(presets[0]?.id ?? "own");
  const [question, setQuestion] = useState("");
  const [note, setNote] = useState("");
  const how =
    channel && phoneReached ? `${CHANNEL_WORDS[channel]} and email` : "email";
  const own = pick === "own";
  const chosen = presets.find((p) => p.id === pick);
  return (
    <section className="plan-widget stack" aria-labelledby="decide-title">
      <h2 id="decide-title" className="ops-option-name">
        {asking ? "Ask for more" : "Send a message"}
      </h2>
      <fieldset className="stack">
        <legend className="fine">
          Pick a ready-made message (always allowed on WhatsApp), or write your
          own.
        </legend>
        {presets.map((p) => (
          <label key={p.id} className="check">
            <input
              type="radio"
              name="preset"
              checked={pick === p.id}
              onChange={() => setPick(p.id)}
            />
            {p.label}
          </label>
        ))}
        <label className="check">
          <input
            type="radio"
            name="preset"
            checked={own}
            onChange={() => setPick("own")}
          />
          Write my own
        </label>
      </fieldset>
      {chosen && (
        <p className="ops-preview" aria-live="polite">
          {chosen.text}
        </p>
      )}
      {own && (
        <>
          <label htmlFor="ask-text">
            {asking ? "Your question, in your words" : "Your message"}
          </label>
          <textarea
            id="ask-text"
            className="ops-textarea"
            rows={3}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
          <p className="fine">
            Your own words always go by email. On WhatsApp they go only once the
            own-words message is approved; until then, pick a ready-made one.
          </p>
        </>
      )}
      {phoneNote && <p className="fine">{phoneNote}</p>}
      <button
        type="button"
        className="chip"
        disabled={busy || (own && !question.trim())}
        onClick={() =>
          act(
            () =>
              askProAction(
                vendorId,
                own ? { text: question } : { presetId: pick },
              ),
            `Sent by ${how}.`,
            () => setQuestion(""),
          )
        }
      >
        Send by {how}
      </button>
      {reviewing && (
        <>
          <hr />
          <label htmlFor="decide-note">
            Note to the pro (optional, included in the message)
          </label>
          <textarea
            id="decide-note"
            className="ops-textarea"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="chips">
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() =>
                act(
                  () => approveProAction(vendorId, note),
                  "Approved. They've been told.",
                )
              }
            >
              Approve
            </button>
            <button
              type="button"
              className="chip"
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    "Decline this pro? They'll get a kind message, and this can't be undone here.",
                  )
                )
                  act(
                    () => declineProAction(vendorId, note),
                    "Declined. They've been told.",
                  );
              }}
            >
              Decline
            </button>
          </div>
        </>
      )}
    </section>
  );
}
