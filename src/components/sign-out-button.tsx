import { signOut } from "@/server/auth";

/** Ends the database session and returns to the home page. */
export function SignOutButton() {
  async function signOutAction() {
    "use server";
    await signOut({ redirectTo: "/" });
  }

  return (
    <form action={signOutAction}>
      <button
        type="submit"
        className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700"
      >
        Sign out
      </button>
    </form>
  );
}
