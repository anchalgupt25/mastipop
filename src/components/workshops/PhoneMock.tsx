// The sample kids' workshop page in a phone frame (hero, right-hand side).

function Cupcake({ x, y, color, scale = 1 }: { x: number; y: number; color: string; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} style={{ color }}>
      <polygon points="-16,8 16,8 12,30 -12,30" fill="#2b1a12" />
      <path d="M-19,8 Q-20,-8 0,-12 Q20,-8 19,8 Z" fill="currentColor" />
      <circle cx="0" cy="-16" r="5" fill="#ff3d7f" />
      <circle cx="-7" cy="0" r="2" fill="#ffd23f" />
      <circle cx="6" cy="-2" r="2" fill="#2de1a6" />
      <circle cx="1" cy="3" r="2" fill="#fff" />
    </g>
  );
}

export function PhoneMock() {
  // 8 seats booked, the 9th pulsing, the 10th free.
  const seats = Array.from({ length: 10 }, (_, i) => (i < 8 ? "ws-seat" : i === 8 ? `ws-seat ws-seat-pulse` : `ws-seat ws-seat-free`));
  return (
    <div>
      <div
        className="ws-phone"
        role="img"
        aria-label="Sample kids' workshop page: Kids' Cupcake Decorating, Sunday 10 am at Niles Park Pavilion, Fremont, $28, ages 4 to 8, nut-free, 8 of 10 booked"
      >
        <div className="ws-scr" aria-hidden="true">
          <div className="ws-bar">
            <span>9:41</span>
            <span>mastipop.com</span>
          </div>
          <svg className="ws-art" viewBox="0 0 300 136" preserveAspectRatio="xMidYMid slice">
            <defs>
              <linearGradient id="ws-phone-art" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#ffd23f" />
                <stop offset="1" stopColor="#ff3d7f" />
              </linearGradient>
            </defs>
            <rect width="300" height="136" fill="url(#ws-phone-art)" />
            <circle cx="150" cy="40" r="65" fill="#ffffff26" />
            <Cupcake x={78} y={68} color="#fff" />
            <Cupcake x={150} y={60} color="#fff6d6" scale={1.15} />
            <Cupcake x={222} y={68} color="#d7faee" />
          </svg>
          <div className="ws-pb">
            <p className="ws-pt">Kids&apos; Cupcake Decorating</p>
            <p className="ws-pm">Sun 10 am · Niles Park Pavilion, Fremont · $28</p>
            <div className="ws-tags">
              <span className="ws-tag">Ages 4–8</span>
              <span className={`ws-tag ws-tag-mint`}>✓ Nut-Free</span>
            </div>
            <div className="ws-vo">
              <b>Neighbor vouch · Mission Hills</b>&ldquo;Neha baked my son&apos;s birthday cake—so warm &amp; patient with little ones!&rdquo;
            </div>
            <div className="ws-seats">
              {seats.map((c, i) => (
                <i key={i} className={c} />
              ))}
            </div>
            <p className="ws-sl">
              <span>8 of 10 booked</span>
              <span>Waitlist ready</span>
            </p>
            <div className="ws-ap">
              <span>Pay with Apple Pay · $28</span>
            </div>
          </div>
        </div>
      </div>
      <p className="ws-cap">Sample kids&apos; workshop page</p>
    </div>
  );
}
