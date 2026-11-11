// Small inline icons from the prototype. Decorative: hidden from screen readers.
const base = { fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

export const Tick = ({ size = 16, width = 2.4 }: { size?: number; width?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" strokeWidth={width} {...base}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

export const BalloonIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" strokeWidth="1.9" {...base}>
    <circle cx="12" cy="9" r="6" />
    <path d="M12 15c-1 2.5 1 4 0 6" />
  </svg>
);
export const CakeIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" strokeWidth="1.9" {...base}>
    <path d="M4 20h16M5 20v-7h14v7M8 13V9h8v4M12 9V6" />
  </svg>
);
export const StarIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" strokeWidth="1.9" {...base}>
    <path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z" />
  </svg>
);
export const PaintIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" strokeWidth="1.9" {...base}>
    <path d="M12 3a9 9 0 100 18c1.1 0 1.5-.8 1.5-1.6 0-1.3-1-1.4-1-2.6 0-1 .8-1.8 1.8-1.8H17a4 4 0 004-4c0-4.4-4-8-9-8z" />
    <circle cx="7.5" cy="11" r="1" />
    <circle cx="10" cy="7" r="1" />
    <circle cx="15" cy="7.5" r="1" />
  </svg>
);
export const GiftIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" strokeWidth="1.9" {...base}>
    <path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-2-4-6-3-5 0M12 7c2-4 6-3 5 0" />
  </svg>
);
export const ArrowIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);
export const MiaDots = () => (
  <svg width="22" height="7" viewBox="0 0 26 8" aria-hidden="true">
    <circle cx="4" cy="4" r="3.2" fill="#2B1A12" />
    <circle cx="13" cy="4" r="3.2" fill="#2B1A12" />
    <circle cx="22" cy="4" r="3.2" fill="#2B1A12" />
  </svg>
);
