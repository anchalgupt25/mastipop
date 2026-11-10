import { Wordmark } from "@/components/Wordmark";

// Placeholder until slice 1 ports the waitlist page (docs/flows/01-waitlist-site.md).
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-6 px-4 py-16">
      <Wordmark />
      <h1 className="font-display text-[40px] font-extrabold leading-[1.05] tracking-[-0.03em]">
        Kids&apos; parties, planned for you.
      </h1>
      <p className="text-lg text-ink-muted">
        Tell Mia about the party. She builds one package from vetted local vendors. Coming soon to the South Bay.
      </p>
      <p className="rounded-[var(--radius-card)] border border-line bg-surface p-5 font-semibold">
        You pay what vendors charge. No MastiPop fees for you.
      </p>
    </main>
  );
}
