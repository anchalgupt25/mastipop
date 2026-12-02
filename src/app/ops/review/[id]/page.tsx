import { Suspense } from "react";
import { OpsHeader } from "@/components/ops/OpsHeader";
import { OpsReviewPro } from "@/components/ops/OpsReviewPro";

export default function OpsReviewProPage() {
  return (
    <>
      <OpsHeader title="New pros" />
      <main className="plan-main ops-main">
        <Suspense fallback={<p className="plan-loading">Loading…</p>}>
          <OpsReviewPro />
        </Suspense>
      </main>
    </>
  );
}
