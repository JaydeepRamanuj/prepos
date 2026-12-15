import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { renderSafe } from "../render";
import { criterionStats, labelFor, meanTenths, overall, overall10 } from "../scoring";
import { MockSummaryInput, VerdictInput } from "../schema";
import type { Attempt, Mock, MockSummary, Scores, StoredVerdict } from "../types";
import { ownerRefs } from "./admin";
import { ApiError } from "./http";

type Item =
  | { attempt_id?: string; status: "saved" | "already_saved" }
  | { attempt_id?: string; status: "error"; code: string; message?: string; issues?: { path: string; message: string }[] };

const issuesOf = (e: { issues: { path: PropertyKey[]; message: string }[] }) =>
  e.issues.slice(0, 5).map((i) => ({ path: i.path.map(String).join("."), message: i.message }));

async function buildVerdict(v: VerdictInput, model: string): Promise<StoredVerdict> {
  const scores = v.scores as Scores;
  const tenths = overall10(scores);
  return {
    rubricVersion: 1,
    model,
    scores,
    overall: overall(scores),
    label: labelFor(tenths),
    summary: v.summary,
    strengthsHtml: await Promise.all(v.strengths.map(renderSafe)),
    gapsHtml: await Promise.all(v.gaps.map(renderSafe)),
    mistakes: await Promise.all(
      v.mistakes.map(async (m) => ({ claimHtml: await renderSafe(m.claim), correctionHtml: await renderSafe(m.correction) })),
    ),
    improvedHtml: await renderSafe(v.improved_answer),
    ...(v.extra_explanation ? { extraHtml: await renderSafe(v.extra_explanation) } : {}),
    followUpHtml: await renderSafe(v.follow_up),
  };
}

export async function saveVerdicts(runId: string, rawVerdicts: Record<string, unknown>[], rawMocks: Record<string, unknown>[]) {
  const { db, attempts, mocks, runs } = ownerRefs();
  const runRef = runs.doc(runId);
  const run = await runRef.get();
  if (!run.exists) throw new ApiError("NOT_FOUND");
  const runModel = (run.data() as { model: string }).model;

  const results: Item[] = [];
  const valid: VerdictInput[] = [];
  for (const raw of rawVerdicts) {
    const p = VerdictInput.safeParse(raw);
    const id = typeof raw.attempt_id === "string" ? raw.attempt_id.slice(0, 64) : undefined;
    if (p.success) valid.push(p.data);
    else results.push({ attempt_id: id, status: "error", code: "VALIDATION_ERROR", issues: issuesOf(p.error) });
  }

  const batch = db.batch();
  let batchOps = 0;
  const saved = new Set<string>();

  const snaps = valid.length ? await db.getAll(...valid.map((v) => attempts.doc(v.attempt_id))) : [];
  for (let i = 0; i < valid.length; i++) {
    const v = valid[i];
    const snap = snaps[i];
    if (!snap.exists) {
      results.push({ attempt_id: v.attempt_id, status: "error", code: "NOT_FOUND", message: "attempt not found" });
      continue;
    }
    const a = snap.data() as Attempt;
    if (a.status === "judged" && a.runId === runId) {
      results.push({ attempt_id: v.attempt_id, status: "already_saved" });
      continue;
    }
    if (!(a.status === "judging" && a.runId === runId)) {
      results.push({ attempt_id: v.attempt_id, status: "error", code: "NOT_CLAIMED", message: "attempt is not claimed by this run" });
      continue;
    }
    const verdict = await buildVerdict(v, runModel);
    batch.update(snap.ref, { status: "judged", verdict, judgedAt: Date.now(), error: FieldValue.delete() });
    batchOps++;
    results.push({ attempt_id: v.attempt_id, status: "saved" });
    saved.add(v.attempt_id);
  }

  const mockResults: (Item & { mock_id?: string })[] = [];
  for (const raw of rawMocks) {
    const id = typeof raw.mock_id === "string" ? raw.mock_id.slice(0, 40) : undefined;
    const p = MockSummaryInput.safeParse(raw);
    if (!p.success) {
      mockResults.push({ mock_id: id, status: "error", code: "VALIDATION_ERROR", issues: issuesOf(p.error) });
      continue;
    }
    const m = p.data;
    const mref = mocks.doc(m.mock_id);
    const msnap = await mref.get();
    if (!msnap.exists) {
      mockResults.push({ mock_id: m.mock_id, status: "error", code: "NOT_FOUND" });
      continue;
    }
    const mock = msnap.data() as Mock;
    if (mock.status === "summarized") {
      mockResults.push({ mock_id: m.mock_id, status: "already_saved" });
      continue;
    }
    if (mock.status !== "finished" || m.retry_qids.some((q) => !mock.qids.includes(q))) {
      mockResults.push({ mock_id: m.mock_id, status: "error", code: "VALIDATION_ERROR", issues: [{ path: "retry_qids", message: "must be a subset of the round" }] });
      continue;
    }
    const as = await attempts.where("mockId", "==", m.mock_id).get();
    const judged = as.docs.filter((d) => (d.data() as Attempt).status === "judged");
    const tenths = judged.map((d) => Math.round((d.data() as Attempt).verdict!.overall * 10));
    const scores = judged.map((d) => (d.data() as Attempt).verdict!.scores);
    if (!judged.length) {
      mockResults.push({ mock_id: m.mock_id, status: "error", code: "NOT_CLAIMED", message: "no judged attempts yet" });
      continue;
    }
    const mean = meanTenths(tenths);
    const stats = criterionStats(scores);
    const summary: MockSummary = {
      overall: mean / 10,
      label: labelFor(mean),
      ...stats,
      headlineHtml: await renderSafe(m.headline),
      reviseHtml: await Promise.all(m.revise.map(renderSafe)),
      retryQids: m.retry_qids,
      judgedCount: judged.length,
      failedCount: as.docs.length - judged.length,
    };
    batch.update(mref, { status: "summarized", summary, summarizedAt: Date.now() });
    batchOps++;
    mockResults.push({ mock_id: m.mock_id, status: "saved" });
  }

  if (batchOps) {
    try {
      batch.update(runRef, { savedCount: FieldValue.increment(saved.size) });
      await batch.commit();
    } catch {
      throw new ApiError("INTERNAL"); // atomic: nothing saved, safe to repeat
    }
    const [s, j] = await Promise.all([
      attempts.where("runId", "==", runId).where("status", "==", "sent").limit(1).get(),
      attempts.where("runId", "==", runId).where("status", "==", "judging").limit(1).get(),
    ]);
    if (s.empty && j.empty) {
      const status = (run.data() as { status: string }).status;
      if (status === "dispatched" || status === "running") {
        await runRef.update({ status: "done", finishedAt: Date.now() });
      }
    }
  }
  return { run_id: runId, results, mock_results: mockResults };
}
