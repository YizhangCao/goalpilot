import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { CoachInvites, type CoachLinkItem } from "@/components/coach-invites";
import { getCurrentOwnerId } from "@/server/auth";
import { listCoachLinks } from "@/server/services/coach-links";

export const metadata: Metadata = { title: "Coaching · GoalPilot" };

async function Links() {
  // Links are per user and per request: never prerender them into the static shell.
  await connection();
  const links = await listCoachLinks(await getCurrentOwnerId());
  const items: CoachLinkItem[] = links.map((link) => ({
    id: link.id,
    status: link.status,
    coachName: link.coachName,
    expiresAt: link.expiresAt.toISOString(),
  }));
  return <CoachInvites links={items} />;
}

export default function CoachingPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Coaching</h1>
        <Link href="/goals" className="text-sm underline">
          Back to goals
        </Link>
      </div>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
        A coach you invite sees your goal titles, target dates and progress. They never see your
        calendar, suggestions or audit log, and they can&apos;t change anything. You can revoke
        access at any time.
      </p>

      <section aria-label="Your coaches" className="mt-6">
        <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
          <Links />
        </Suspense>
      </section>

      <p className="mt-10 text-sm">
        <Link href="/coach" className="underline">
          People you coach
        </Link>
      </p>
    </main>
  );
}
