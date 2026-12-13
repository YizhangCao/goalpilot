import { z } from "zod";
import { errorResponse, readJson } from "@/server/api/responses";
import { getCurrentOwnerId } from "@/server/auth";
import { acceptInvite, type AcceptResult } from "@/server/services/coach-links";

type Reason = Extract<AcceptResult, { ok: false }>["reason"];

// Fixed messages: nothing from the request is ever echoed back.
const FAILURES: Record<Reason, { status: number; error: string }> = {
  invalid: { status: 404, error: "This invite link isn't valid. Ask for a new one." },
  expired: { status: 410, error: "This invite link has expired. Ask for a new one." },
  used: { status: 409, error: "This invite link has already been used." },
  own_invite: { status: 400, error: "You can't accept your own invite." },
  already_coaching: { status: 409, error: "You already coach this person." },
};

// Any other field (a coach ID, say) is dropped: the coach is the signed-in user.
const bodySchema = z.object({ token: z.unknown() });

/** The signed-in user accepts a coach invite. */
export async function POST(request: Request) {
  try {
    const coachId = await getCurrentOwnerId();
    const { token } = bodySchema.parse(await readJson(request));
    const result = await acceptInvite(coachId, typeof token === "string" ? token : "");
    if (result.ok) return Response.json({ userId: result.userId });

    const { status, error } = FAILURES[result.reason];
    return Response.json({ error, reason: result.reason }, { status });
  } catch (error) {
    return errorResponse(error);
  }
}
