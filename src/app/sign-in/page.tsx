import type { Metadata } from "next";
import { Suspense } from "react";
import { safeReturnPath } from "@/lib/auth/safe-return-path";
import { signIn } from "@/server/auth";

export const metadata: Metadata = { title: "Sign in · GoalPilot" };

async function GoogleSignIn({
  searchParams,
}: {
  searchParams: PageProps<"/sign-in">["searchParams"];
}) {
  // Only a same-origin relative path survives; anything else returns to "/".
  // The Auth.js redirect callback checks it again after Google.
  const redirectTo = safeReturnPath((await searchParams).callbackUrl);

  async function signInWithGoogle() {
    "use server";
    await signIn("google", { redirectTo });
  }

  return (
    <form action={signInWithGoogle}>
      <button
        type="submit"
        className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
      >
        Sign in with Google
      </button>
    </form>
  );
}

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-4 px-4 py-16">
      <h1 className="text-2xl font-semibold">Sign in to GoalPilot</h1>
      <p className="text-zinc-600 dark:text-zinc-400">
        GoalPilot asks Google only for your name, email address and profile picture.
      </p>
      <Suspense fallback={null}>
        <GoogleSignIn searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
