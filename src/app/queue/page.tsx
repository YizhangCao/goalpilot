import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { QueueList, type QueueItemView } from "@/components/queue-list";
import { getCurrentOwnerId } from "@/server/auth";
import { DEMO_TIME_ZONE } from "@/server/calendar/demo";
import { listQueue, type QueueItem } from "@/server/services/approval";
import { approveSuggestionAction, rejectSuggestionAction } from "./actions";

export const metadata: Metadata = { title: "Approval queue · GoalPilot" };

function toView(item: QueueItem): QueueItemView {
  return {
    id: item.id,
    goalTitle: item.goalTitle,
    start: item.start.toISOString(),
    end: item.end.toISOString(),
    reason: item.reason,
    status: item.status,
    decidedAt: item.decidedAt?.toISOString() ?? null,
  };
}

// The queue is per owner and per request: never prerender it into the static shell.
async function Queue() {
  await connection();
  const { pending, decided } = await listQueue(await getCurrentOwnerId());
  return (
    <QueueList
      pending={pending.map(toView)}
      decided={decided.map(toView)}
      timeZone={DEMO_TIME_ZONE}
      approve={approveSuggestionAction}
      reject={rejectSuggestionAction}
    />
  );
}

export default function QueuePage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Approval queue</h1>
      <p className="mt-1 text-sm text-zinc-500">
        The planner&apos;s suggestions wait here. Nothing changes until you approve one.
      </p>
      <section aria-label="Queue" className="mt-6">
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading the queue…</p>}>
          <Queue />
        </Suspense>
      </section>
    </main>
  );
}
