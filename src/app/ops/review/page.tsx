import { OpsHeader } from "@/components/ops/OpsHeader";
import { OpsReviewBoard } from "@/components/ops/OpsReviewBoard";

export default function OpsReviewPage() {
  return (
    <>
      <OpsHeader title="New pros" />
      <main className="plan-main ops-main">
        <OpsReviewBoard />
      </main>
    </>
  );
}
