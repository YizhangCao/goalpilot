import { z } from "zod";

export const COMMENT_MAX_LENGTH = 1000;

// Shown to users as is, so none may fall back to zod's defaults.
const body = z
  .string({ error: "Comment can't be empty" })
  .trim()
  .min(1, "Comment can't be empty")
  .max(COMMENT_MAX_LENGTH, `Comment must be ${COMMENT_MAX_LENGTH} characters or fewer`);

/**
 * A coach's comment on a goal (#30). Unknown keys are stripped: the author is
 * the signed-in coach and the goal comes from the URL, never from the body.
 */
export const commentCreateSchema = z.object({ body });

export type CommentCreateInput = z.input<typeof commentCreateSchema>;
