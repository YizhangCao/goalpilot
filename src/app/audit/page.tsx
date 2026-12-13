import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { AuditList, type AuditEntryView } from "@/components/audit-list";
import { auditEventTypeSchema } from "@/lib/schemas/audit";
import { getCurrentOwnerId } from "@/server/auth";
import { list, type AuditEvent } from "@/server/services/audit";

export const metadata: Metadata = { title: "Audit log · GoalPilot" };

function toView(event: AuditEvent): AuditEntryView {
  return {
    id: event.id,
    type: event.type,
    createdAt: event.createdAt.toISOString(),
    summary: event.summary,
  };
}

// Entries are per owner and per request: never prerender them into the static
// shell. connection() comes first because the session lookup uses crypto
// random values, which Next refuses while prerendering.
async function Entries({ searchParams }: Pick<PageProps<"/audit">, "searchParams">) {
  await connection();
  const parsed = auditEventTypeSchema.safeParse((await searchParams).type);
  const type = parsed.success ? parsed.data : null;
  const events = await list(await getCurrentOwnerId(), type ? { type } : {});
  return <AuditList entries={events.map(toView)} type={type} />;
}

export default function AuditPage(props: PageProps<"/audit">) {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Audit log</h1>
      <p className="mt-1 text-sm text-zinc-500">
        What the planner read and suggested, and what you decided. Entries can&apos;t be changed.
      </p>
      <section aria-label="Audit entries" className="mt-6">
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading audit log…</p>}>
          <Entries searchParams={props.searchParams} />
        </Suspense>
      </section>
    </main>
  );
}
