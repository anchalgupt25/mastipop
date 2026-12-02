import Link from "next/link";
import { Wordmark } from "@/components/Wordmark";

export function OpsHeader({ title }: { title: string }) {
  return (
    <header className="plan-head">
      <Link href="/ops">
        <Wordmark className="!text-[22px]" />
      </Link>
      <span className="plan-head-title">Ops · {title}</span>
    </header>
  );
}
