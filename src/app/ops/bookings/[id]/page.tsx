import { Suspense } from "react";
import { OpsHeader } from "@/components/ops/OpsHeader";
import { OpsBookingReview } from "@/components/ops/OpsBookingReview";

export default function OpsBookingPage() {
  return (
    <>
      <OpsHeader title="Bookings" />
      <main className="plan-main ops-main">
        <Suspense fallback={<p className="plan-loading">Loading…</p>}>
          <OpsBookingReview />
        </Suspense>
      </main>
    </>
  );
}
