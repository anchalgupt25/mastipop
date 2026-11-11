"use client";
// The hero's example conversation. Fully visible without JavaScript; the script only
// replays it, and not at all for people who prefer reduced motion. Labelled "Example":
// the prices are an illustration, not quotes.
import { useEffect, useRef } from "react";
import { ArrowIcon, BalloonIcon, CakeIcon, GiftIcon, MiaDots, PaintIcon, StarIcon } from "./Icons";

const DELAYS = [300, 1100, 1100, 900, 800, 1500];

export function ChatDemo() {
  const phone = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = phone.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const steps = [...el.querySelectorAll<HTMLElement>(".step")];
    const typing = el.querySelector<HTMLElement>(".typing");
    let timers: number[] = [];
    const run = () => {
      timers.forEach(clearTimeout);
      timers = [];
      el.classList.add("play");
      steps.forEach((s) => s.classList.remove("in"));
      if (typing) typing.hidden = false;
      let t = 0;
      steps.forEach((s, i) => {
        t += DELAYS[i] ?? 800;
        timers.push(
          window.setTimeout(() => {
            s.classList.add("in");
            if (s.classList.contains("pkg") && typing) typing.hidden = true;
          }, t),
        );
      });
      timers.push(window.setTimeout(run, t + 7000));
    };
    run();
    return () => timers.forEach(clearTimeout);
  }, []);

  return (
    <div className="stage" role="img" aria-label="Example conversation with Mia, ending in a party package for a three-year-old's truck party">
      <svg className="balloon" style={{ right: "2%", top: "-2%" }} width="58" height="92" viewBox="0 0 58 92" aria-hidden="true">
        <ellipse cx="29" cy="28" rx="26" ry="28" fill="#D6336C" />
        <ellipse cx="20" cy="18" rx="6" ry="8" fill="#fff" opacity=".35" />
        <path d="M29 56c-4 9 4 16 0 34" stroke="#2B1A12" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      </svg>
      <svg className="balloon" style={{ left: "4%", bottom: "6%" }} width="40" height="66" viewBox="0 0 40 66" aria-hidden="true">
        <ellipse cx="20" cy="19" rx="18" ry="19" fill="#F0A93B" />
        <ellipse cx="14" cy="12" rx="4" ry="6" fill="#fff" opacity=".4" />
        <path d="M20 38c-3 7 3 12 0 26" stroke="#2B1A12" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      </svg>
      <div className="phone" ref={phone} aria-hidden="true">
        <div className="ph-head">
          <div className="mia">
            <span className="ring" />
            <span>
              <MiaDots />
            </span>
          </div>
          <div>
            <div className="ph-name">Mia</div>
            <div className="ph-status">
              <i />
              Your party planner
            </div>
          </div>
          <span className="ex">Example</span>
        </div>
        <div className="chat">
          <div className="msg mia-m step">Hi! Who are we celebrating?</div>
          <div className="msg me step">Mira, she&apos;s turning 3 and loves trucks</div>
          <div className="msg mia-m step">Love it. How many guests, and what budget feels right?</div>
          <div className="chips step">
            <span>15 kids · 25 adults</span>
            <span>About $1,300</span>
          </div>
          <div className="typing step">
            <i />
            <i />
            <i />
          </div>
          <div className="pkg step">
            <div className="pkg-top">
              <span className="pkg-t">Mira&apos;s Truck Party</span>
              <span className="pkg-tag">Package ready</span>
            </div>
            <ul>
              <li>
                <span className="ico"><BalloonIcon /></span>
                <b>Balloon arch + truck backdrop</b>
                <span className="amt">$420</span>
              </li>
              <li>
                <span className="ico"><CakeIcon /></span>
                <b>Construction-theme cake</b>
                <span className="amt">$180</span>
              </li>
              <li>
                <span className="ico"><StarIcon /></span>
                <b>Build-a-truck activity</b>
                <span className="amt">$190</span>
              </li>
              <li>
                <span className="ico"><PaintIcon /></span>
                <b>Face painting, 2 hours</b>
                <span className="amt">$300</span>
              </li>
              <li>
                <span className="ico"><GiftIcon /></span>
                <b>Truck return gifts for 15</b>
                <span className="amt">$90</span>
              </li>
            </ul>
            <div className="bar">
              <i />
            </div>
            <div className="pkg-foot">
              <span style={{ color: "var(--ink-muted)" }}>$1,180 of your $1,300</span>
              <strong>$1,180</strong>
            </div>
          </div>
        </div>
        <div className="composer">
          <span>Ask Mia anything…</span>
          <span className="send">
            <ArrowIcon />
          </span>
        </div>
      </div>
    </div>
  );
}
