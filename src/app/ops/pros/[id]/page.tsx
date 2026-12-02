import { Suspense } from "react";
import { OpsHeader } from "@/components/ops/OpsHeader";
import { OpsPro } from "@/components/ops/OpsPro";

export default function OpsProPage() {
  return (
    <>
      <OpsHeader title="Pro" />
      <main className="plan-main ops-main">
        <Suspense fallback={<p className="plan-loading">Loading…</p>}>
          <OpsPro />
        </Suspense>
      </main>
    </>
  );
}
