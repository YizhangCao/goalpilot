"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";
import { COMMENT_MAX_LENGTH } from "@/lib/schemas/comment";

/** A coach adds a comment to one of the user's goals (#30). */
export function CoachCommentForm({ goalId, goalTitle }: { goalId: string; goalTitle: string }) {
  const router = useRouter();
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const boxId = `${id}-body`;
  const errorId = `${id}-error`;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const body = String(new FormData(form).get("body") ?? "");

    startTransition(async () => {
      const res = await fetch(`/api/goals/${goalId}/comments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body }),
      });

      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as {
          fields?: { body?: string[] };
        };
        const message = json.fields?.body?.[0] ?? null;
        setFieldError(message);
        setFormError(message ? null : "Could not add the comment");
        return;
      }

      setFieldError(null);
      setFormError(null);
      form.reset();
      router.refresh();
    });
  }

  // The goal title is in sr-only text (after a plain space: name computation
  // trims the span's own text), so each goal's form, box and button have
  // distinct names while the visible labels stay short (WCAG 2.5.3).
  return (
    <form
      aria-label={`Comment on ${goalTitle}`}
      onSubmit={onSubmit}
      noValidate
      className="mt-2 flex flex-col gap-2"
    >
      <label htmlFor={boxId} className="text-sm font-medium">
        Comment <span className="sr-only">on {goalTitle}</span>
      </label>
      <textarea
        id={boxId}
        name="body"
        rows={2}
        maxLength={COMMENT_MAX_LENGTH}
        aria-invalid={Boolean(fieldError)}
        aria-describedby={fieldError ? errorId : undefined}
        className="w-full rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
      />
      {fieldError && (
        <p id={errorId} className="text-sm text-red-600">
          {fieldError}
        </p>
      )}
      <div className="flex items-center gap-2">
        {/* aria-disabled, not disabled: a disabled button drops focus to <body> while saving. */}
        <button
          type="submit"
          aria-disabled={pending}
          className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm aria-disabled:opacity-60 dark:border-zinc-700"
        >
          Add comment <span className="sr-only">on {goalTitle}</span>
        </button>
        {formError && (
          <p role="alert" className="text-sm text-red-600">
            {formError}
          </p>
        )}
      </div>
    </form>
  );
}
