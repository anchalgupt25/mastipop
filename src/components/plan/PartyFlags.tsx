"use client";
// The party's progress as bunting flags (host prototype garland). The full garland sits at the top of
// the chat and the package; small flags in the header mirror it on every screen.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Flag } from "@/package/progress";

const COLOURS = ["#F0A93B", "#D6336C", "#F7B6CB", "#FFD98A"];

function look(f: Flag, i: number) {
  const c = COLOURS[i % COLOURS.length];
  return {
    fill: f.state === "done" ? c : f.state === "active" ? `${c}55` : "#FFFFFF",
    stroke: f.state === "todo" ? "#D6CBBB" : c,
    dash: f.state === "todo" ? "4 4" : undefined,
  };
}

const WORDS = { done: "done", active: "in progress", todo: "to come" } as const;

export function PartyFlags({ flags }: { flags: Flag[] }) {
  return (
    <section className="garland" aria-label="Your party so far">
      <svg className="garland-string" viewBox="0 0 320 20" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 4 Q160 18 320 4" fill="none" stroke="#C9BFAF" strokeWidth="1.4" />
      </svg>
      <ol className="garland-flags">
        {flags.map((f, i) => {
          const l = look(f, i);
          return (
            <li key={f.label} className={`garland-flag ${f.state}`} aria-current={f.state === "active" ? "step" : undefined}>
              <span className="garland-pennant" aria-hidden="true">
                <svg width="46" height="52" viewBox="0 0 46 52">
                  <path d="M3 3h40L23 49z" fill={l.fill} stroke={l.stroke} strokeWidth="2" strokeDasharray={l.dash} strokeLinejoin="round" />
                </svg>
                {f.state === "done" && (
                  <svg className="garland-tick" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#2B1A12" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12l5 5L20 7" />
                  </svg>
                )}
              </span>
              <span className="garland-label">{f.label}</span>
              <span className="garland-sub">{f.sub}</span>
              <span className="sr-only">, {WORDS[f.state]}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function MiniFlags({ flags }: { flags: Flag[] }) {
  if (!flags.length) return null;
  return (
    <span className="mini-flags" aria-hidden="true">
      {flags.map((f, i) => {
        const l = look(f, i);
        return (
          <svg key={f.label} width="14" height="18" viewBox="0 0 14 18">
            <path d="M1 1h12L7 17z" fill={l.fill} stroke={l.stroke} strokeWidth="1.4" strokeDasharray={l.dash ? "2 2" : undefined} strokeLinejoin="round" />
          </svg>
        );
      })}
    </span>
  );
}

// ---------- the header's small flags follow whatever screen is open ----------

const Ctx = createContext<{ flags: Flag[]; set: (f: Flag[]) => void }>({ flags: [], set: () => {} });

export function FlagsProvider({ children }: { children: ReactNode }) {
  const [flags, set] = useState<Flag[]>([]);
  return <Ctx.Provider value={{ flags, set }}>{children}</Ctx.Provider>;
}

export function HeaderFlags() {
  return <MiniFlags flags={useContext(Ctx).flags} />;
}

/** A screen reports its flags so the header can show them. */
export function useReportFlags(flags: Flag[] | undefined) {
  const { set } = useContext(Ctx);
  const key = JSON.stringify(flags ?? []);
  useEffect(() => {
    if (flags) set(flags);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, set]);
}
