import { errorResponse } from "@/server/api/responses";
import { getCurrentOwnerId } from "@/server/auth";
import { revokeCoachLink } from "@/server/services/coach-links";

type Context = { params: Promise<{ id: string }> };

/** Revokes one of the signed-in user's coach links or pending invites. */
export async function POST(_request: Request, ctx: Context) {
  try {
    const userId = await getCurrentOwnerId();
    const revoked = await revokeCoachLink(userId, (await ctx.params).id);
    return revoked
      ? new Response(null, { status: 204 })
      : Response.json({ error: "Coach link not found" }, { status: 404 });
  } catch (error) {
    return errorResponse(error);
  }
}
