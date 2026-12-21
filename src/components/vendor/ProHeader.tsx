// The pro app's header: the wordmark and the four places a pro goes.
import Link from "next/link";
import { Wordmark } from "@/components/Wordmark";

const LINKS = [
  { href: "/pro", label: "Chat with Mia" },
  { href: "/pro/profile", label: "My profile" },
  { href: "/pro/jobs", label: "My jobs" },
  { href: "/pro/calendar", label: "Calendar" },
] as const;

export function ProHeader({ current, signIn = false }: { current?: (typeof LINKS)[number]["href"]; signIn?: boolean }) {
  return (
    <header className="plan-head">
      <Link href="/pro">
        <Wordmark className="!text-[22px]" />
      </Link>
      <nav aria-label="Pro app" className="pro-nav">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} aria-current={l.href === current ? "page" : undefined}>
            {l.label}
          </Link>
        ))}
        {signIn && (
          <Link href="/pro/signin" className="linkish">
            Sign in
          </Link>
        )}
      </nav>
    </header>
  );
}
