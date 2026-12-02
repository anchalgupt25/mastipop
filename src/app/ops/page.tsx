import { OpsHeader } from "@/components/ops/OpsHeader";
import { OpsPros } from "@/components/ops/OpsPros";

export default function OpsHome() {
  return (
    <>
      <OpsHeader title="Pros and prices" />
      <main className="plan-main ops-main">
        <OpsPros />
      </main>
    </>
  );
}
