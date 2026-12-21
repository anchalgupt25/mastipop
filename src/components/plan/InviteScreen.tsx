"use client";
// The host's invite (flow 04): check the words, approve, then send each guest their own link from the
// host's own WhatsApp (recommended: we can see who opened and replied), or share one link; and see who's
// coming with adults and kids apart.
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import {
  addInviteGuest,
  approveInvite,
  guestSent,
  removeInviteGuest,
  inviteShared,
  loadInvite,
  newInviteLink,
  removeReply,
  saveInviteDesign,
  saveReply,
  type InviteDesign,
  type InviteHostView,
  type ReplyInput,
} from "@/app/plan/invite/actions";
import { InviteCard } from "@/components/invite/InviteCard";
import type { GuestReply } from "@/server/invites";
import type { HostGuest } from "@/server/invite-guests";
import { Counter } from "@/components/invite/Counter";
import { PartyFlags, useReportFlags } from "./PartyFlags";

const COLOURS: { id: InviteDesign["colour"]; label: string; swatch: string }[] = [
  { id: "pink", label: "Pink", swatch: "#D6336C" },
  { id: "marigold", label: "Marigold", swatch: "#F0A93B" },
  { id: "mint", label: "Mint", swatch: "#3FA37A" },
  { id: "sky", label: "Sky", swatch: "#4C8FD6" },
];

const people = (adults: number, kids: number) =>
  [kids ? `${kids} ${kids === 1 ? "kid" : "kids"}` : null, adults ? `${adults} ${adults === 1 ? "adult" : "adults"}` : null].filter(Boolean).join(" · ") || "No one";

const plain = (s: string | null) => !s || /^(none|no|nope|n\/?a|nil|nothing|no allergies)\.?$/i.test(s.trim());

function clock12(hhmm: string) {
  if (!/^\d\d:\d\d$/.test(hhmm)) return "";
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}

export function InviteScreen() {
  const [view, setView] = useState<InviteHostView | null>(null);
  const [design, setDesign] = useState<InviteDesign | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  useReportFlags(view?.flags);

  const take = (v: InviteHostView) => {
    setView(v);
    if (v.kind === "invite") setDesign(v.design);
  };
  useEffect(() => {
    start(async () => take(await loadInvite()));
  }, []);

  if (!view) return <p className="plan-loading" role="status">Loading…</p>;
  if (view.kind !== "invite" || !design) {
    return (
      <div className="pkg-empty stack">
        <p>Invites open once your party is booked.</p>
        <Link className="primary as-button" href="/plan/package">
          See my package
        </Link>
      </div>
    );
  }
  const set = (k: keyof InviteDesign, v: string) => setDesign({ ...design, [k]: v });
  const changed = JSON.stringify(design) !== JSON.stringify(view.design);
  const timeText = design.endTime ? `${clock12(design.startTime)} to ${clock12(design.endTime)}` : clock12(design.startTime);
  const shared = (channel: string) => void inviteShared(channel);
  const wa = `https://wa.me/?text=${encodeURIComponent(view.shareText)}`;
  const sms = `sms:?&body=${encodeURIComponent(view.shareText)}`;
  const c = view.count;
  const coming = view.replies.filter((r) => r.response === "yes");
  const maybe = view.replies.filter((r) => r.response === "maybe");
  const no = view.replies.filter((r) => r.response === "no");
  const diets = view.replies.filter((r) => r.response !== "no" && !plain(r.allergies));
  const notes = view.replies.filter((r) => r.note);

  return (
    <div className="stack pkg">
      <PartyFlags flags={view.flags} />
      <div>
        <h1 className="pkg-title">Your invite</h1>
        <p className="pkg-status">
          {view.approved ? "Ready to share. Guests reply on the link, no app needed." : "Mia drafted this from your plan. Change anything, then approve it."}
        </p>
      </div>

      {view.saved && (
        <p className="inv-ok" role="status">
          {view.saved}
        </p>
      )}
      {view.error && (
        <p className="inv-err" role="alert">
          {view.error}
        </p>
      )}

      <InviteCard {...design} theme={view.theme} dateText={view.dateText} timeText={timeText || view.timeText} area={view.area} rsvpByText={design.rsvpBy === view.design.rsvpBy ? view.rsvpByText : design.rsvpBy} />

      <details className="pkg-waiting" open={!view.approved}>
        <summary className="pkg-section-title">Edit the words</summary>
        <form
          className="inv-form"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => take(await saveInviteDesign(design)));
          }}
        >
          <label>
            Headline
            <input className="pkg-input" value={design.headline} maxLength={80} onChange={(e) => set("headline", e.target.value)} />
          </label>
          <label>
            Message
            <textarea className="pkg-input" value={design.message} maxLength={600} onChange={(e) => set("message", e.target.value)} />
          </label>
          <label>
            From
            <input className="pkg-input" value={design.fromLine} maxLength={80} onChange={(e) => set("fromLine", e.target.value)} />
          </label>
          <div className="inv-row2">
            <label>
              Starts
              <input className="pkg-input" type="time" value={design.startTime} onChange={(e) => set("startTime", e.target.value)} />
            </label>
            <label>
              Ends
              <input className="pkg-input" type="time" value={design.endTime} onChange={(e) => set("endTime", e.target.value)} />
            </label>
          </div>
          <label>
            RSVP by
            <input className="pkg-input" type="date" value={design.rsvpBy} min={view.rsvpRange.min} max={view.rsvpRange.max} onChange={(e) => set("rsvpBy", e.target.value)} />
            <span className="fine">At least a week before the party, so your pros get the final count.</span>
          </label>
          <div className="inv-label" role="radiogroup" aria-label="Colour">
            Colour
            <div className="chips">
              {COLOURS.map((col) => (
                <button key={col.id} type="button" role="radio" aria-checked={design.colour === col.id} className="chip" onClick={() => set("colour", col.id)}>
                  <span className="inv-swatch" style={{ background: col.swatch }} aria-hidden="true" />
                  {col.label}
                </button>
              ))}
            </div>
          </div>
          {view.approved && (
            <button type="submit" className="secondary" disabled={pending || !changed}>
              Save changes
            </button>
          )}
        </form>
      </details>

      {!view.approved && (
        <div className="inv-actions">
          <button type="button" className="primary" disabled={pending} onClick={() => start(async () => take(await approveInvite(design)))}>
            Looks good. Approve my invite
          </button>
          <p className="fine">Sharing turns on once you approve. MastiPop never messages your guests; you send the link yourself.</p>
        </div>
      )}

      <GuestSends
        guests={view.guests}
        approved={view.approved}
        pending={pending}
        onAdd={(g) => start(async () => take(await addInviteGuest(g)))}
        onSent={(id, via) => start(async () => take(await guestSent(id, via)))}
        onRemove={(id) => start(async () => take(await removeInviteGuest(id)))}
      />

      <section className="pkg-waiting" aria-labelledby="share-title">
        <h2 id="share-title" className="pkg-section-title">
          Or share one link
        </h2>
        <p>Send the same link to anyone, or post it in a group. Replies show up below, but we can&apos;t tell you who hasn&apos;t opened it.</p>
        {view.approved ? (
          <>
            <p className="inv-url">{view.url}</p>
            <div className="inv-actions">
              <a className="primary as-button" href={wa} target="_blank" rel="noopener noreferrer" onClick={() => shared("whatsapp")}>
                Send on WhatsApp
              </a>
              <a className="secondary" href={sms} onClick={() => shared("text")}>
                Send by text
              </a>
              <button
                type="button"
                className="secondary"
                onClick={async () => {
                  if (navigator.share) {
                    try {
                      await navigator.share({ text: view.shareText });
                      shared("share");
                      return;
                    } catch {
                      return;
                    }
                  }
                  await navigator.clipboard?.writeText(view.url);
                  setCopied(true);
                  shared("copy");
                }}
              >
                More ways to share
              </button>
              <button
                type="button"
                className="secondary"
                onClick={async () => {
                  await navigator.clipboard?.writeText(view.url);
                  setCopied(true);
                  shared("copy");
                }}
              >
                {copied ? "Link copied" : "Copy link"}
              </button>
            </div>
            <button
              type="button"
              className="inv-link"
              disabled={pending}
              onClick={() => {
                if (confirm("Make a new link? The old link will stop working, so you'll need to share the new one.")) start(async () => take(await newInviteLink()));
              }}
            >
              Make a new link
            </button>
          </>
        ) : (
          <div className="inv-actions">
            <button type="button" className="primary" disabled>
              Send on WhatsApp
            </button>
            <button type="button" className="secondary" disabled>
              Copy link
            </button>
          </div>
        )}
      </section>

      <section className="stack" aria-labelledby="rsvp-title">
        <h2 id="rsvp-title" className="pkg-section-title">
          Who&apos;s coming
        </h2>
        <div className="inv-tiles">
          <div className="inv-tile big">
            <strong>{c.yes.kids}</strong>
            <span>kids coming</span>
          </div>
          <div className="inv-tile big">
            <strong>{c.yes.adults}</strong>
            <span>adults coming</span>
          </div>
          <div className="inv-tile">
            <strong>{c.maybe.replies}</strong>
            <span>maybe{c.maybe.replies ? ` (${people(c.maybe.adults, c.maybe.kids)})` : ""}</span>
          </div>
          <div className="inv-tile">
            <strong>{c.no.replies}</strong>
            <span>can&apos;t make it</span>
          </div>
        </div>

        {diets.length > 0 && (
          <div className="inv-notes">
            <h3>Allergies and diet</h3>
            <ul>
              {diets.map((r) => (
                <li key={r.id}>
                  <strong>{r.guestName}:</strong> {r.allergies}
                </li>
              ))}
            </ul>
          </div>
        )}
        {notes.length > 0 && (
          <div className="inv-notes">
            <h3>Notes from guests</h3>
            <ul>
              {notes.map((r) => (
                <li key={r.id}>
                  <strong>{r.guestName}:</strong> {r.note}
                </li>
              ))}
            </ul>
          </div>
        )}

        {view.replies.length === 0 && <p className="fine">No replies yet. They show up here as soon as guests RSVP.</p>}
        <Group title={`Coming (${coming.length})`} rows={coming} onSave={(r) => start(async () => take(await saveReply(r)))} onRemove={(id) => start(async () => take(await removeReply(id)))} pending={pending} />
        <Group title={`Maybe (${maybe.length})`} rows={maybe} onSave={(r) => start(async () => take(await saveReply(r)))} onRemove={(id) => start(async () => take(await removeReply(id)))} pending={pending} />
        <Group title={`Can't make it (${no.length})`} rows={no} onSave={(r) => start(async () => take(await saveReply(r)))} onRemove={(id) => start(async () => take(await removeReply(id)))} pending={pending} />

        <details className="pkg-waiting">
          <summary className="pkg-section-title">Add a guest who replied another way</summary>
          <ReplyForm key={view.replies.length} submitLabel="Add to my list" pending={pending} onSave={(r) => start(async () => take(await saveReply(r)))} />
        </details>
      </section>
    </div>
  );
}

function Group({ title, rows, onSave, onRemove, pending }: { title: string; rows: GuestReply[]; onSave: (r: ReplyInput) => void; onRemove: (id: string) => void; pending: boolean }) {
  const [editing, setEditing] = useState<string | null>(null);
  if (!rows.length) return null;
  return (
    <div className="inv-group">
      <h3>{title}</h3>
      <ul className="inv-list">
        {rows.map((r) => (
          <li key={r.id} className="inv-guest">
            {editing === r.id ? (
              <ReplyForm
                initial={r}
                submitLabel="Save"
                pending={pending}
                onSave={(x) => {
                  onSave({ ...x, id: r.id });
                  setEditing(null);
                }}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <>
                <div className="inv-guest-head">
                  <span className="inv-guest-name">{r.guestName}</span>
                  {r.response !== "no" && <span className="inv-guest-count">{people(r.adults, r.kids)}</span>}
                </div>
                {r.response !== "no" && !plain(r.allergies) && <p className="inv-allergy">Allergies or diet: {r.allergies}</p>}
                {r.note && <p>Note: {r.note}</p>}
                <p className="fine">
                  {r.source === "host_entered" ? "Added by you" : "Replied on the link"} · {r.updatedText}
                </p>
                <div className="inv-guest-tools">
                  <button type="button" className="inv-link" onClick={() => setEditing(r.id)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className="inv-link"
                    disabled={pending}
                    onClick={() => {
                      if (confirm(`Remove ${r.guestName} from your list?`)) onRemove(r.id);
                    }}
                  >
                    Remove
                  </button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReplyForm({ initial, submitLabel, pending, onSave, onCancel }: { initial?: GuestReply; submitLabel: string; pending: boolean; onSave: (r: ReplyInput) => void; onCancel?: () => void }) {
  const [r, setR] = useState<ReplyInput>({
    guestName: initial?.guestName ?? "",
    response: initial?.response ?? "yes",
    adults: initial?.adults ?? 1,
    kids: initial?.kids ?? 1,
    allergies: initial?.allergies ?? "",
    note: initial?.note ?? "",
  });
  return (
    <form
      className="inv-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(r);
      }}
    >
      <label>
        Name
        <input className="pkg-input" value={r.guestName} maxLength={80} onChange={(e) => setR({ ...r, guestName: e.target.value })} />
      </label>
      <div className="chips" role="radiogroup" aria-label="Reply">
        {(
          [
            ["yes", "Coming"],
            ["maybe", "Maybe"],
            ["no", "Can't make it"],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" className="chip" role="radio" aria-checked={r.response === k} onClick={() => setR({ ...r, response: k })}>
            {label}
          </button>
        ))}
      </div>
      {r.response !== "no" && (
        <>
          <Counter label="Adults" value={r.adults} onChange={(n) => setR({ ...r, adults: n })} />
          <Counter label="Kids" value={r.kids} onChange={(n) => setR({ ...r, kids: n })} />
          <label>
            Allergies or diet
            <input className="pkg-input" value={r.allergies} maxLength={200} onChange={(e) => setR({ ...r, allergies: e.target.value })} />
          </label>
        </>
      )}
      <label>
        Note
        <input className="pkg-input" value={r.note} maxLength={300} onChange={(e) => setR({ ...r, note: e.target.value })} />
      </label>
      <button type="submit" className="primary" disabled={pending || !r.guestName.trim()}>
        {submitLabel}
      </button>
      {onCancel && (
        <button type="button" className="inv-link" onClick={onCancel}>
          Cancel
        </button>
      )}
    </form>
  );
}

const STATUS: Record<HostGuest["status"], string> = {
  not_sent: "Not sent yet",
  sent: "Sent, not opened",
  opened: "Opened, no reply yet",
  yes: "Coming",
  maybe: "Maybe",
  no: "Can't make it",
};

/**
 * Flow 04 (decisions 2026-12-15): the host adds guests' numbers and sends each their own link from their
 * own WhatsApp (or a text). MastiPop doesn't message the guest; it only sees opens and replies.
 */
function GuestSends({
  guests,
  approved,
  pending,
  onAdd,
  onSent,
  onRemove,
}: {
  guests: HostGuest[];
  approved: boolean;
  pending: boolean;
  onAdd: (g: { name: string; phone: string }) => void;
  onSent: (id: string, via: "whatsapp" | "text") => void;
  onRemove: (id: string) => void;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const replied = guests.filter((g) => ["yes", "maybe", "no"].includes(g.status)).length;
  const waiting = guests.filter((g) => g.status === "sent" || g.status === "opened").length;
  const toSend = guests.filter((g) => g.status === "not_sent").length;
  return (
    <section className="pkg-waiting stack" aria-labelledby="guests-title">
      <div className="inv-head-row">
        <h2 id="guests-title" className="pkg-section-title">
          Send each guest their own link
        </h2>
        <span className="pkg-badge pkg-ourpick">Recommended</span>
      </div>
      <p>Add your guests&apos; numbers, then tap Send by each name. Your WhatsApp opens with the message ready, so it comes from you. You&apos;ll see who opened it and who replied, so you know who to nudge.</p>
      {guests.length > 0 && (
        <p className="fine" role="status">
          {replied} of {guests.length} replied{waiting ? ` · ${waiting} waiting for a reply` : ""}
          {toSend ? ` · ${toSend} to send` : ""}
        </p>
      )}
      {guests.length > 0 && (
        <ul className="inv-guests">
          {guests.map((g) => (
            <li key={g.id} className="inv-guest">
              <div>
                <strong>{g.name}</strong>
                <span className="fine"> {g.phoneText}</span>
                <p className={`inv-status inv-status-${g.status}`}>{STATUS[g.status]}</p>
              </div>
              <div className="inv-guest-actions">
                {approved ? (
                  <>
                    <a className={g.status === "not_sent" ? "primary as-button" : "secondary"} href={g.links.whatsapp} target="_blank" rel="noopener noreferrer" onClick={() => onSent(g.id, "whatsapp")} aria-label={`${g.status === "not_sent" ? "Send" : "Send again"} on WhatsApp to ${g.name}`}>
                      {g.status === "not_sent" ? "Send on WhatsApp" : "Send again"}
                    </a>
                    <a className="inv-link" href={g.links.text} onClick={() => onSent(g.id, "text")} aria-label={`Not on WhatsApp? Text instead, to ${g.name}`}>
                      Not on WhatsApp? Text instead
                    </a>
                  </>
                ) : (
                  <button type="button" className="primary" disabled>
                    Send on WhatsApp
                  </button>
                )}
                <button type="button" className="inv-link" disabled={pending} onClick={() => onRemove(g.id)} aria-label={`Remove ${g.name}`}>
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <form
        className="stack inv-add"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim() || !phone.trim()) return;
          onAdd({ name, phone });
          setName("");
          setPhone("");
        }}
      >
        <label htmlFor="guest-name">Guest&apos;s name</label>
        <input id="guest-name" value={name} maxLength={80} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        <label htmlFor="guest-phone">Their WhatsApp or mobile number</label>
        <input id="guest-phone" type="tel" inputMode="tel" value={phone} maxLength={30} autoComplete="off" placeholder="(408) 555-1234" onChange={(e) => setPhone(e.target.value)} />
        <button type="submit" className="secondary" disabled={pending || !name.trim() || !phone.trim()}>
          Add guest
        </button>
      </form>
      {!approved && <p className="fine">Sending turns on once you approve your invite.</p>}
      <p className="fine">We use these numbers only to open your WhatsApp. MastiPop never messages your guests unless they ask us to.</p>
    </section>
  );
}
