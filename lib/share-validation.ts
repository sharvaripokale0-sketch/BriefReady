import { z } from "zod";

export const shareFeedbackSchema = z.object({
  feedback: z.string().trim().max(5000),
  action: z.enum(["feedback", "request_changes", "approve"]),
}).refine(
  (value) => value.action === "approve" || value.feedback.length > 0,
  { message: "Add feedback before requesting changes or sending a comment." }
);

export type ShareFeedbackInput = z.infer<typeof shareFeedbackSchema>;