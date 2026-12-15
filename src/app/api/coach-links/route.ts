import { errorResponse } from "@/server/api/responses";
import { getCurrentOwnerId } from "@/server/auth";
import { createInvite } from "@/server/services/coach-links";

/**
 * Creates a coach invite for the signed-in user. The response is the only
 * place the token ever appears (inside `invitePath`), so it is never cached.
 */
export async function POST() {
  try {
    const userId = await getCurrentOwnerId();
    const { link, token } = await createInvite(userId);
    return Response.json(
      { ...link, invitePath: `/invite/${token}` },
      { status: 201, headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
