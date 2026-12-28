import { connection } from "next/server";
import { Suspense } from "react";
import { DashboardView } from "@/components/dashboard";
import { dashboard } from "@/lib/server/monitor";

async function Live() {
  await connection();
  // eslint-disable-next-line react-hooks/purity -- rendered once per request, after connection()
  return <DashboardView initial={dashboard()} renderedAt={Date.now()} />;
}

export default function Page() {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-muted">Loading your wallets…</p>}>
      <Live />
    </Suspense>
  );
}
