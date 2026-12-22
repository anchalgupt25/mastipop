// Parents' planning is off on the live site until it's switched on (src/site.ts hostPlanningOpen):
// every /plan page sends visitors to the waitlist instead. Testers with a private link (src/server/tester.ts,
// decisions 2026-12-22) can plan anyway, and every page tells them it's a test run. The check reads the
// visitor's cookies, so it sits in its own Suspense boundary and runs per visit.
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { hostPlanningOpen } from "@/site";
import { isTester } from "@/server/tester";

export default function PlanLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<p className="plan-loading">Loading…</p>}>
      <PlanGate>{children}</PlanGate>
    </Suspense>
  );
}

async function PlanGate({ children }: { children: React.ReactNode }) {
  const tester = await isTester();
  if (!hostPlanningOpen() && !tester) redirect("/");
  return (
    <>
      {tester && (
        <aside className="test-run-banner" aria-label="Test run">
          Test run. Nothing is booked or charged, and we tell the pros it&apos;s a test.
        </aside>
      )}
      {children}
    </>
  );
}
