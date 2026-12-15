"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

/** A coach link as the client sees it (plain, serializable; never a token). */
export type CoachLinkItem = {
  id: string;
  status: "invited" | "active" | "revoked";
  coachName: string | null;
  /** ISO datetime */
  expiresAt: string;
};

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(new Date(iso));

/**
 * The user's side of coach access (#29): create a one-time invite link to
 * share yourself (no email is sent), see who coaches you, and revoke.
 */
export function CoachInvites({ links }: { links: CoachLinkItem[] }) {
  const router = useRouter();
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function createInvite() {
    startTransition(async () => {
      setError(null);
      setInviteUrl(null);
      const res = await fetch("/api/coach-links", { method: "POST" });
      if (!res.ok) {
        setError("Couldn't create an invite. Try again.");
        return;
      }
      const { invitePath } = (await res.json()) as { invitePath: string };
      setInviteUrl(`${window.location.origin}${invitePath}`);
      router.refresh();
    });
  }

  function revoke(id: string) {
    startTransition(async () => {
      setError(null);
      const res = await fetch(`/api/coach-links/${encodeURIComponent(id)}/revoke`, {
        method: "POST",
      });
      if (!res.ok) {
        setError("Couldn't revoke that link. Try again.");
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <button
          type="button"
          onClick={createInvite}
          disabled={pending}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          Create invite link
        </button>

        {inviteUrl && (
          <div className="space-y-2 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
            <label htmlFor="invite-link" className="block text-sm font-medium">
              Invite link
            </label>
            <input
              id="invite-link"
              readOnly
              value={inviteUrl}
              onFocus={(event) => event.currentTarget.select()}
              className="w-full rounded-md border border-zinc-300 px-2 py-1 font-mono text-sm dark:border-zinc-700"
            />
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Send this link to your coach yourself. It works once and expires in 7 days. Anyone who
              opens it first can accept it, so share it only with the person you mean.
            </p>
          </div>
        )}

        {error && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
      </div>

      {links.length > 0 && (
        <ul aria-label="Coach links" className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {links.map((link) => (
            <li key={link.id} className="flex items-center justify-between gap-4 py-3">
              <span className="text-sm">
                {link.status === "active" && (
                  <>
                    <span className="font-medium">{link.coachName}</span> · Active
                  </>
                )}
                {link.status === "invited" &&
                  `Invite pending · expires ${formatDate(link.expiresAt)}`}
                {link.status === "revoked" && (
                  <>
                    {link.coachName ? `${link.coachName} · ` : ""}
                    <span className="text-zinc-500">Revoked</span>
                  </>
                )}
              </span>
              {link.status !== "revoked" && (
                <button
                  type="button"
                  onClick={() => revoke(link.id)}
                  disabled={pending}
                  className="rounded-md border border-zinc-300 px-3 py-1 text-sm disabled:opacity-50 dark:border-zinc-700"
                >
                  {link.status === "active" ? `Revoke ${link.coachName}` : "Cancel invite"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
