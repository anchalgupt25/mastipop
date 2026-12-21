"use client";
// Chat logs in /ops (flow 09, decisions 2026-12-21): families with Mia, and pros with Mia, so the
// founder can read every chat in the pilot. Lists filter by name or email; one chat shows every line
// in order, what MastiPop sent in between, and for pros each job ask with the price and their answers.
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  hostChatDetail,
  hostChats,
  proChatDetail,
  proChats,
  type OpsChatLine,
  type OpsHostChat,
  type OpsHostChatRow,
  type OpsJobAsk,
  type OpsProChat,
  type OpsProChatRow,
} from "@/app/ops/actions";

const CHANNEL: Record<string, string> = { email: "Email", sms: "Text", whatsapp: "WhatsApp", web: "Chat" };
const SIZE: Record<string, string> = { full_cents: "Full set", backdrop_cents: "Backdrop and cake stand", cake_cents: "Cake" };
const ANSWER: Record<string, string> = { as_is: "Yes, as it is", with_changes: "Similar, with some changes", not_this: "No" };
const AREA: Record<string, string> = { decor: "Decor", cake: "Cake" };
const LIST_LIMIT = 200; // as in src/ops/chats.ts
const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

/** Load with a short pause after typing, and send to sign-in when the session has ended. */
function useSearch<T>(load: (q: string) => Promise<T[] | null>) {
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<T[] | null | undefined>(undefined);
  const [pending, start] = useTransition();
  const router = useRouter();
  useEffect(() => {
    const t = setTimeout(() => start(async () => setRows(await load(query))), query ? 300 : 0);
    return () => clearTimeout(t);
  }, [query, load]);
  useEffect(() => {
    if (rows === null) router.replace("/ops/signin");
  }, [rows, router]);
  return { query, setQuery, rows, pending };
}

function SearchBox({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <input id={id} type="search" value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" />
    </>
  );
}

// ---------- families ----------

export function OpsHostChats() {
  const { query, setQuery, rows, pending } = useSearch<OpsHostChatRow>(hostChats);
  return (
    <section className="plan-widget stack" aria-labelledby="hc-title">
      <h1 id="hc-title" className="ops-title">
        Family chats{rows ? ` (${rows.length >= LIST_LIMIT ? `latest ${LIST_LIMIT}` : rows.length})` : ""}
      </h1>
      <p className="fine">Every family&apos;s chat with Mia, latest first. Open one to read it in full.</p>
      <SearchBox id="hc-search" label="Search by parent's name, email or booking #" value={query} onChange={setQuery} />
      {rows === undefined ? (
        <p className="plan-loading" role="status">
          Loading…
        </p>
      ) : !rows?.length ? (
        <p className="fine">{query ? "No chats match." : "No family chats yet."}</p>
      ) : (
        <div className="ops-table-wrap" aria-busy={pending}>
          <table className="ops-table">
            <thead>
              <tr>
                <th scope="col">Parent</th>
                <th scope="col">Booking</th>
                <th scope="col">Party</th>
                <th scope="col">Messages</th>
                <th scope="col">Last message</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.sessionId}>
                  <td>
                    <Link href={`/ops/chats/families/${r.sessionId}`}>{r.name || r.email || "Anonymous"}</Link>
                    {r.name && r.email && <span className="fine ops-block">{r.email}</span>}
                  </td>
                  <td>
                    #{r.ref}
                    <span className="fine ops-block">{r.bookingState}</span>
                  </td>
                  <td>{r.partyDate ?? ""}</td>
                  <td>{r.messages}</td>
                  <td>{r.lastAt}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function OpsHostChat() {
  const { id } = useParams<{ id: string }>();
  const [chat, setChat] = useState<OpsHostChat | null | "signin" | undefined>(undefined);
  const [, start] = useTransition();
  const router = useRouter();
  useEffect(() => start(async () => setChat(await hostChatDetail(id))), [id]);
  useEffect(() => {
    if (chat === "signin") router.replace("/ops/signin");
  }, [chat, router]);
  if (chat === undefined || chat === "signin")
    return (
      <p className="plan-loading" role="status">
        Loading…
      </p>
    );
  if (chat === null) return <p className="fine">We couldn&apos;t find that chat.</p>;
  return (
    <div className="stack">
      <Link className="linkish" href="/ops/chats/families">
        All family chats
      </Link>
      <section className="plan-widget stack" aria-labelledby="chat-title">
        <h1 id="chat-title" className="ops-title">
          {chat.name || chat.email || "Anonymous"}
        </h1>
        <p className="fine">
          {[chat.email, `Booking #${chat.ref}`, chat.bookingState, chat.partyDate ? `Party ${chat.partyDate}` : null].filter(Boolean).join(" · ")}
          {" · "}
          <Link href={`/ops/bookings/${chat.bookingId}`}>Open the booking</Link>
        </p>
        <Transcript lines={chat.lines} them="Parent" />
      </section>
    </div>
  );
}

// ---------- pros ----------

export function OpsProChats() {
  const { query, setQuery, rows, pending } = useSearch<OpsProChatRow>(proChats);
  return (
    <section className="plan-widget stack" aria-labelledby="pc-title">
      <h1 id="pc-title" className="ops-title">
        Pro chats{rows ? ` (${rows.length >= LIST_LIMIT ? `latest ${LIST_LIMIT}` : rows.length})` : ""}
      </h1>
      <p className="fine">Every pro who chatted with Mia or was asked about a job, latest first: sign-up chat, job asks with the price sent, and their answers.</p>
      <SearchBox id="pc-search" label="Search by pro's name, email or phone" value={query} onChange={setQuery} />
      {rows === undefined ? (
        <p className="plan-loading" role="status">
          Loading…
        </p>
      ) : !rows?.length ? (
        <p className="fine">{query ? "No pros match." : "No pro chats yet."}</p>
      ) : (
        <div className="ops-table-wrap" aria-busy={pending}>
          <table className="ops-table">
            <thead>
              <tr>
                <th scope="col">Pro</th>
                <th scope="col">Status</th>
                <th scope="col">Chat messages</th>
                <th scope="col">Job asks</th>
                <th scope="col">Last activity</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.vendorId}>
                  <td>
                    <Link href={`/ops/chats/pros/${r.vendorId}`}>{r.name}</Link>
                    <span className="fine ops-block">{[r.contactName, r.email, r.phone].filter(Boolean).join(" · ")}</span>
                  </td>
                  <td>{r.state}</td>
                  <td>{r.chatMessages}</td>
                  <td>{r.jobAsks}</td>
                  <td>{r.lastAt ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function OpsProChat() {
  const { id } = useParams<{ id: string }>();
  const [chat, setChat] = useState<OpsProChat | null | "signin" | undefined>(undefined);
  const [, start] = useTransition();
  const router = useRouter();
  useEffect(() => start(async () => setChat(await proChatDetail(id))), [id]);
  useEffect(() => {
    if (chat === "signin") router.replace("/ops/signin");
  }, [chat, router]);
  if (chat === undefined || chat === "signin")
    return (
      <p className="plan-loading" role="status">
        Loading…
      </p>
    );
  if (chat === null) return <p className="fine">We couldn&apos;t find that pro.</p>;
  return (
    <div className="stack">
      <Link className="linkish" href="/ops/chats/pros">
        All pro chats
      </Link>
      <section className="plan-widget stack" aria-labelledby="chat-title">
        <h1 id="chat-title" className="ops-title">
          {chat.name}
        </h1>
        <p className="fine">
          {[chat.contactName, chat.email, chat.phone, chat.state].filter(Boolean).join(" · ")}
          {" · "}
          <Link href={chat.sheetId ? `/ops/pros/${encodeURIComponent(chat.sheetId)}` : `/ops/review/${chat.vendorId}`}>Open the pro</Link>
        </p>
      </section>

      <section className="plan-widget stack" aria-labelledby="asks-title">
        <h2 id="asks-title" className="ops-title">
          Job asks ({chat.asks.length})
        </h2>
        {chat.asks.length === 0 ? <p className="fine">Not asked about a job yet.</p> : chat.asks.map((a) => <JobAsk key={a.requestId} a={a} />)}
      </section>

      <section className="plan-widget stack" aria-labelledby="log-title">
        <h2 id="log-title" className="ops-title">
          Chat with Mia and messages sent
        </h2>
        <Transcript lines={chat.lines} them="Pro" />
      </section>
    </div>
  );
}

function JobAsk({ a }: { a: OpsJobAsk }) {
  return (
    <article className="ops-ask stack" aria-label={`${AREA[a.area] ?? a.area} job, booking #${a.ref}`}>
      <h3 className="ops-subtitle">
        {AREA[a.area] ?? a.area} job · <Link href={`/ops/bookings/${a.bookingId}`}>#{a.ref}</Link> · {a.state}
      </h3>
      <p className="fine">
        Sent {a.sentAt} · reply by {a.replyBy}
        {a.confirmedAt ? ` · confirmed ${a.confirmedAt}` : ""}
      </p>
      {a.offerSizes.length > 0 && (
        <ul className="ops-tag-list">
          {a.offerSizes.map((s) => (
            <li key={s.key}>
              <strong>{SIZE[s.key] ?? s.key}: {money(s.cents)}</strong> <span className="fine">
                from their setup &ldquo;{s.setup}&rdquo;, matched by {s.by === "mia" ? "Mia" : "the code rule"}
                {s.listCents != null && s.listCents !== s.cents ? `; you changed it from ${money(s.listCents)} (${s.note})` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
      {a.freeThatDay !== null && <p>Free that day: {a.freeThatDay ? "Yes" : "No"}</p>}
      {a.answers.map((x, i) => (
        <div key={i} className="ops-answer">
          <p>
            Picture {i + 1}: <strong>{ANSWER[x.answer] ?? x.answer}</strong>
            {x.changeSize ? ` · ${x.changeSize} changes` : ""}
          </p>
          {x.changes && <p className="ops-quote">Their words: &ldquo;{x.changes}&rdquo;</p>}
          {x.familyWords && <p className="fine">Mia&apos;s words for the family: {x.familyWords}</p>}
        </div>
      ))}
      {a.steps.length > 0 && (
        <details>
          <summary>Every step ({a.steps.length})</summary>
          <ol className="ops-steps">
            {a.steps.map((s, i) => (
              <li key={i}>
                {s.at}: {s.from} → {s.to} by {s.actor}
                {s.reason ? ` (${s.reason})` : ""}
              </li>
            ))}
          </ol>
        </details>
      )}
    </article>
  );
}

function Transcript({ lines, them }: { lines: OpsChatLine[]; them: string }) {
  if (!lines.length) return <p className="fine">No messages yet.</p>;
  return (
    <ol className="ops-transcript">
      {lines.map((l, i) =>
        l.kind === "chat" ? (
          <li key={i} className={l.from === "mia" ? "ops-line mia" : "ops-line them"}>
            <span className="fine">
              {l.from === "mia" ? "Mia" : them} · {l.at}
            </span>
            <p>{l.text}</p>
          </li>
        ) : (
          <li key={i} className="ops-line sent">
            <span className="fine">
              {CHANNEL[l.channel] ?? l.channel} sent{l.template ? ` (${l.template})` : ""} · {l.at}
              {l.mode === "log" ? " · test mode, not really sent" : ""}
            </span>
            {l.subject && <p className="ops-subject">{l.subject}</p>}
            <p>{l.text}</p>
          </li>
        ),
      )}
    </ol>
  );
}
