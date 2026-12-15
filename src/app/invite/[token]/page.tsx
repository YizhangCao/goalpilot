import type { Metadata } from "next";
import { Suspense } from "react";
import { AcceptInvite } from "@/components/accept-invite";

// The URL holds a one-time token: don't leak it in a Referer header.
export const metadata: Metadata = { title: "Coach invite · GoalPilot", referrer: "no-referrer" };

async function Accept({ params }: Pick<PageProps<"/invite/[token]">, "params">) {
  // The token is only passed back on a click; this page reads nothing for it,
  // so opening or prefetching the link changes nothing.
  const { token } = await params;
  return <AcceptInvite token={token} />;
}

export default function InvitePage({ params }: PageProps<"/invite/[token]">) {
  return (
    <main className="mx-auto w-full max-w-2xl space-y-4 px-4 py-10">
      <h1 className="text-2xl font-semibold">You&apos;ve been invited to be a coach</h1>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        As a coach you&apos;ll see this person&apos;s goal titles, target dates and progress, read
        only. You won&apos;t see their calendar. They can end your access at any time.
      </p>
      <Suspense fallback={null}>
        <Accept params={params} />
      </Suspense>
    </main>
  );
}
