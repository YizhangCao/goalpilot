import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/server/auth";

// Pages anyone can open. Every other page needs a session (deny by default).
const PUBLIC_PAGES = new Set(["/", "/sign-in"]);

/**
 * Sends signed-out visitors of protected pages to /sign-in, remembering the
 * page as `callbackUrl`. This is a convenience, not the security boundary:
 * server code checks the session itself (`getCurrentOwnerId`), and API routes
 * answer 401 instead of being redirected.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (PUBLIC_PAGES.has(pathname)) return NextResponse.next();

  const session = await auth();
  if (session?.user) return NextResponse.next();

  const signIn = new URL("/sign-in", request.url);
  signIn.searchParams.set("callbackUrl", `${pathname}${search}`);
  return NextResponse.redirect(signIn);
}

export const config = {
  // Skip API routes, Next.js internals and files with an extension.
  matcher: ["/((?!api/|_next/|.*\\.[^/]+$).*)"],
};
