import { goalIdSchema } from "@/lib/schemas/goal";
import { errorResponse, invalidId, notFound, readJson } from "@/server/api/responses";
import { getCurrentOwnerId } from "@/server/auth";
import { addCoacheeComment } from "@/server/services/coaching";

type Context = { params: Promise<{ id: string }> };

/**
 * The signed-in coach comments on a goal (#30). The author is always the
 * session user; a goal without an active coach link answers 404, the same as
 * a goal that doesn't exist.
 */
export async function POST(request: Request, ctx: Context) {
  try {
    const id = goalIdSchema.safeParse((await ctx.params).id);
    if (!id.success) return invalidId();

    const coachId = await getCurrentOwnerId();
    const comment = await addCoacheeComment(coachId, id.data, await readJson(request));
    return comment ? Response.json(comment, { status: 201 }) : notFound();
  } catch (error) {
    return errorResponse(error);
  }
}
