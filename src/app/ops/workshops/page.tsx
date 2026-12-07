import { OpsHeader } from "@/components/ops/OpsHeader";
import { OpsWorkshops } from "@/components/ops/OpsWorkshops";

export default function OpsWorkshopsPage() {
  return (
    <>
      <OpsHeader title="Workshops" />
      <main className="plan-main ops-main">
        <OpsWorkshops />
      </main>
    </>
  );
}
