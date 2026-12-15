import "server-only";
import { z } from "zod";

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const capped = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .refine((s) => words(s) <= max, { message: `max ${max} words` });
const score = z.number().int().min(1).max(5);

export const VerdictInput = z
  .object({
    attempt_id: z.string().min(1).max(64),
    scores: z
      .object({ accuracy: score, understanding: score, completeness: score, communication: score })
      .strict(),
    summary: z
      .string()
      .trim()
      .min(1)
      .max(220)
      .refine((s) => !s.includes("\n"), { message: "one line" }), // plain text
    strengths: z.array(capped(30)).max(4),
    gaps: z.array(capped(30)).max(5),
    mistakes: z.array(z.object({ claim: capped(30), correction: capped(40) }).strict()).max(5),
    improved_answer: capped(150),
    extra_explanation: capped(200).optional(),
    follow_up: capped(40),
  })
  .strict();
export type VerdictInput = z.infer<typeof VerdictInput>;

export const MockSummaryInput = z
  .object({
    mock_id: z.string().min(1).max(40),
    headline: capped(25),
    revise: z.array(capped(30)).length(3),
    retry_qids: z.array(z.string().max(120)).max(10),
  })
  .strict();
export type MockSummaryInput = z.infer<typeof MockSummaryInput>;

export const SaveVerdictsInput = z.object({
  run_id: z.string().min(1).max(64),
  verdicts: z.array(z.record(z.string(), z.unknown())).max(10),
  mock_summaries: z.array(z.record(z.string(), z.unknown())).max(3).optional(),
});

export const GetPendingInput = z.object({
  run_id: z.string().min(1).max(64),
  limit: z.number().int().min(1).max(10).default(10),
});

export const TriggerInput = z.object({ model: z.enum(["opus", "sonnet"]).default("opus") }).strict();
export const RunFailedInput = z
  .object({
    run_id: z.string().min(1).max(64),
    outcome: z.enum(["success", "failure", "cancelled"]),
  })
  .strict();
