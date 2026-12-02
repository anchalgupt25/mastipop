import { OpsHeader } from "@/components/ops/OpsHeader";
import { OpsBookings } from "@/components/ops/OpsBookings";

export default function OpsBookingsPage() {
  return (
    <>
      <OpsHeader title="Bookings" />
      <main className="plan-main ops-main">
        <OpsBookings />
      </main>
    </>
  );
}
