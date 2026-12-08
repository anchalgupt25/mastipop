"use client";
// The hero's rotating talent word. Every word sits in the same grid cell, so the highlight is always
// as wide as the longest word and the heading never re-wraps (which used to make the form below jump).
// It doesn't move under reduced motion.
// Screen readers hear one steady word ("talent"), not a ticker.
import { useEffect, useState } from "react";

export const TALENTS = ["baking", "crafts", "art", "Zumba", "yoga", "guitar", "tutoring", "dance", "makeup"];

export function RotatingWord() {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setI((n) => (n + 1) % TALENTS.length), 1800);
    return () => clearInterval(t);
  }, []);
  return (
    <>
      <span className="sr-only">talent</span>
      <span className="ws-swap" aria-hidden="true">
        {TALENTS.map((w, n) => (
          <span key={w} className={n === i ? "ws-swap-on" : undefined}>
            {w}
          </span>
        ))}
      </span>
    </>
  );
}
