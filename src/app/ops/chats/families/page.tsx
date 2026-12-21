import { Suspense } from "react";
import { OpsHeader } from "@/components/ops/OpsHeader";
import { OpsHostChats } from "@/components/ops/OpsChats";

export default function Page() {
  return (
    <>
      <OpsHeader title="Family chats" />
      <main className="plan-main ops-main">
        <Suspense fallback={<p className="plan-loading">Loading…</p>}>
          <OpsHostChats />
        </Suspense>
      </main>
    </>
  );
}
