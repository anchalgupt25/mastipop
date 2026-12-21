import { Suspense } from "react";
import { OpsHeader } from "@/components/ops/OpsHeader";
import { OpsProChat } from "@/components/ops/OpsChats";

export default function Page() {
  return (
    <>
      <OpsHeader title="Pro chats" />
      <main className="plan-main ops-main">
        <Suspense fallback={<p className="plan-loading">Loading…</p>}>
          <OpsProChat />
        </Suspense>
      </main>
    </>
  );
}
