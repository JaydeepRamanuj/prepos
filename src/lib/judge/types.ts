export type AttemptStatus = "queued" | "sent" | "judging" | "judged" | "failed";
export type Label = "Interview-ready" | "Almost" | "Needs work";
export const CRITERIA = ["accuracy", "understanding", "completeness", "communication"] as const;
export type Criterion = (typeof CRITERIA)[number];
export type Scores = Record<Criterion, 1 | 2 | 3 | 4 | 5>;
export type JudgeModel = "opus" | "sonnet" | "manual";

/** users/{uid}/attempts/{attemptId}   (attemptId = Firestore auto id, 20 chars) */
export interface Attempt {
  qid: string; // "<track>/<slug>"
  answer: string; // plain text, 1..8000 chars
  source: "single" | "mock";
  mockId?: string; // present iff source == "mock"
  status: AttemptStatus;
  createdAt: number;
  runId?: string; // set on queued → sent
  claimedAt?: number; // set on → judging; used for the 20-minute re-claim
  verdict?: StoredVerdict; // server only
  judgedAt?: number; // server only
  error?: string; // server only; short fixed code, never model output
}

export interface StoredVerdict {
  rubricVersion: 1;
  model: string;
  scores: Scores;
  overall: number; // 1.0–5.0, one decimal, computed by the server
  label: Label; // computed by the server from `overall`
  summary: string; // plain text, one line (rendered as text, not HTML)
  strengthsHtml: string[]; // sanitized HTML
  gapsHtml: string[];
  mistakes: { claimHtml: string; correctionHtml: string }[];
  improvedHtml: string;
  extraHtml?: string;
  followUpHtml: string;
}

/** users/{uid}/mocks/{mockId} */
export interface Mock {
  qids: string[]; // every question in the round (≤20)
  skippedQids?: string[];
  startedAt: number;
  finishedAt?: number;
  status: "open" | "finished" | "summarized";
  summary?: MockSummary; // server only
  summarizedAt?: number; // server only
}

export interface MockSummary {
  overall: number;
  label: Label;
  byCriterion: Record<Criterion, number>;
  strongest: Criterion;
  weakest: Criterion;
  headlineHtml: string;
  reviseHtml: string[];
  retryQids: string[];
  judgedCount: number;
  failedCount: number;
}

/** users/{uid}/runs/{runId}   (read-only for the client) */
export interface Run {
  requestedAt: number;
  attemptIds: string[]; // ≤30
  model: JudgeModel;
  status: "dispatched" | "running" | "done" | "failed";
  startedAt?: number;
  finishedAt?: number;
  error?: string;
  savedCount?: number;
}

/** users/{uid}/judge/state   (server only) */
export interface JudgeState {
  waitingRunId?: string | null;
}

export const LIMITS = {
  answerMax: 8000,
  mockQuestionsMax: 20,
  attemptsPerRun: 30,
  claimMax: 10,
  staleClaimMs: 20 * 60_000,
  staleRunMs: 30 * 60_000,
  explanationMax: 6000,
} as const;
