import { OpsHeader } from "@/components/ops/OpsHeader";
import { OpsWaitlist } from "@/components/ops/OpsWaitlist";

export default function OpsWaitlistPage() {
  return (
    <>
      <OpsHeader title="Waitlist" />
      <main className="plan-main ops-main">
        <OpsWaitlist />
      </main>
    </>
  );
}
