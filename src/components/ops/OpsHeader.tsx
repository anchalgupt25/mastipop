import Link from "next/link";
import { Wordmark } from "@/components/Wordmark";

export function OpsHeader({ title }: { title: string }) {
  return (
    <header className="plan-head">
      <Link href="/ops">
        <Wordmark className="!text-[22px]" />
      </Link>
      <nav className="ops-nav" aria-label="Ops">
        <Link href="/ops/review" aria-current={title === "New pros" ? "page" : undefined}>
          New pros
        </Link>
        <Link href="/ops" aria-current={title === "Pros and prices" ? "page" : undefined}>
          Pros and prices
        </Link>
        <Link href="/ops/bookings" aria-current={title === "Bookings" ? "page" : undefined}>
          Bookings
        </Link>
      </nav>
    </header>
  );
}
