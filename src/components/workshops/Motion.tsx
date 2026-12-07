"use client";
// The hero's rotating talent word. Screen readers hear one steady word ("talent"), not a ticker,
// and nothing moves when the visitor prefers reduced motion.
import { useEffect, useState } from "react";

export const TALENTS = ["baking", "crafts", "art", "Zumba", "yoga", "guitar", "tutoring", "dance"];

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
        {TALENTS[i]}
      </span>
    </>
  );
}
