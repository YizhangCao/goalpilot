"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

/**
 * The coach's side of an invite (#29). Accepting takes a click (a POST), so
 * opening or prefetching the link never accepts it by itself.
 */
export function AcceptInvite({ token }: { token: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function accept() {
    startTransition(async () => {
      setError(null);
      const res = await fetch("/api/invites/accept", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const body = (await res.json().catch(() => ({}))) as { userId?: string; error?: string };
      if (res.ok && body.userId) {
        router.push(`/coach/${encodeURIComponent(body.userId)}`);
        return;
      }
      setError(body.error ?? "Couldn't accept the invite. Try again.");
    });
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={accept}
        disabled={pending}
        className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
      >
        Accept invite
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
