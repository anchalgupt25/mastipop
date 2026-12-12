// The themed invite card (flow 04), the same for the host's preview and the guest page.
// Words only from the invite the host approved; no pro names or prices (hard rule 5).

export interface InviteCardProps {
  headline: string;
  message: string;
  fromLine: string;
  colour: string;
  theme: string | null;
  dateText: string;
  timeText: string;
  area: string;
  rsvpByText: string;
  /** Hide the RSVP-by line, e.g. once the guest has replied. */
  hideRsvpBy?: boolean;
}

function Bunting() {
  const flags = Array.from({ length: 9 }, (_, i) => i);
  return (
    <svg className="inv-bunting" viewBox="0 0 360 34" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path d="M0 4 Q180 18 360 4" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="1.5" />
      {flags.map((i) => {
        const x = 12 + i * 42;
        const y = 4 + 14 * Math.sin((Math.PI * (x + 9)) / 360);
        return <path key={i} d={`M${x} ${y} L${x + 18} ${y} L${x + 9} ${y + 16} Z`} fill={i % 2 ? "var(--marigold)" : "var(--inv-flag)"} />;
      })}
    </svg>
  );
}

export function InviteCard(p: InviteCardProps) {
  const theme = p.theme?.trim();
  return (
    <article className="inv-card" data-colour={p.colour} aria-label="Invite">
      <Bunting />
      <p className="inv-kicker">YOU&apos;RE INVITED</p>
      <h1 className="inv-headline">{p.headline}</h1>
      {theme && <p className="inv-theme">{/party$/i.test(theme) ? theme : `${theme} party`}</p>}
      <p className="inv-message">{p.message}</p>
      <p className="inv-when">
        {p.dateText} · {p.timeText}
      </p>
      <p className="inv-where">{p.area}</p>
      <p className="inv-from">{p.fromLine}</p>
      {!p.hideRsvpBy && <p className="inv-by">RSVP by {p.rsvpByText}</p>}
    </article>
  );
}
