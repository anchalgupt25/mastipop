import { Suspense } from "react";
import { OpsHeader } from "@/components/ops/OpsHeader";
import { OpsProChats } from "@/components/ops/OpsChats";

export default function Page() {
  return (
    <>
      <OpsHeader title="Pro chats" />
      <main className="plan-main ops-main">
        <Suspense fallback={<p className="plan-loading">Loading…</p>}>
          <OpsProChats />
        </Suspense>
      </main>
    </>
  );
}
