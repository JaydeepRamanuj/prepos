import "server-only";
import { FieldValue, type DocumentData, type QueryDocumentSnapshot } from "firebase-admin/firestore";
import { getQuestion } from "@/lib/content/load";
import { LIMITS, type Attempt, type Mock } from "../types";
import { ownerRefs } from "./admin";
import { ApiError } from "./http";

const base36 = () => Date.now().toString(36);

export async function claimPending(runIdIn: string, limit: number) {
  const { db, attempts, runs, state } = ownerRefs();
  const now = Date.now();
  const manual = runIdIn === "manual";
  const runId = manual ? `manual-${base36()}` : runIdIn;
  const runRef = runs.doc(runId);

  const { picked, missing } = await db.runTransaction(async (tx) => {
    const run = await tx.get(runRef);
    if (!manual) {
      const status = (run.data() as { status?: string } | undefined)?.status;
      if (!run.exists || (status !== "dispatched" && status !== "running")) throw new ApiError("NOT_FOUND");
    }
    const st = manual ? undefined : await tx.get(state);

    const picked: QueryDocumentSnapshot<DocumentData>[] = [];
    const seen = new Set<string>();
    const take = async (q: FirebaseFirestore.Query) => {
      const room = limit - picked.length;
      if (room <= 0) return;
      for (const d of (await tx.get(q.limit(room))).docs) {
        if (!seen.has(d.id)) {
          seen.add(d.id);
          picked.push(d);
        }
      }
    };
    if (!manual) await take(attempts.where("status", "==", "sent").where("runId", "==", runId).orderBy("createdAt"));
    await take(attempts.where("status", "==", "judging").where("claimedAt", "<", now - LIMITS.staleClaimMs).orderBy("claimedAt"));
    if (manual) await take(attempts.where("status", "==", "queued").orderBy("createdAt"));

    const missing: string[] = [];
    const ok: QueryDocumentSnapshot<DocumentData>[] = [];
    for (const d of picked) {
      const [track, slug] = String((d.data() as Attempt).qid).split("/");
      if (track && slug && getQuestion(track, slug)) ok.push(d);
      else missing.push(d.id);
    }
    if (manual) {
      tx.set(runRef, { requestedAt: now, startedAt: now, attemptIds: ok.map((d) => d.id), model: "manual", status: "running", savedCount: 0 });
    }
    for (const d of ok) tx.update(d.ref, { status: "judging", runId, claimedAt: now });
    for (const id of missing) tx.update(attempts.doc(id), { status: "failed", error: "QUESTION_NOT_FOUND" });

    if (!manual && run.exists && (run.data() as { status: string }).status === "dispatched") {
      tx.update(runRef, { status: "running", startedAt: now });
    }
    if (!manual && (st?.data() as { waitingRunId?: string } | undefined)?.waitingRunId === runId) {
      tx.set(state, { waitingRunId: FieldValue.delete() }, { merge: true });
    }
    return { picked: ok, missing };
  });
  void missing;

  const trim = (s: string) => (s.length > LIMITS.explanationMax ? s.slice(0, LIMITS.explanationMax) + "…[truncated]" : s);
  const outAttempts = picked.map((d) => {
    const a = d.data() as Attempt;
    const [track, slug] = a.qid.split("/");
    const q = getQuestion(track, slug)!;
    return {
      attempt_id: d.id,
      qid: a.qid,
      title: q.title,
      level: q.level,
      type: q.type,
      tags: q.tags,
      question_md: q.question,
      reference_answer_md: q.answer,
      reference_explanation_md: trim(q.explanation),
      user_answer: a.answer,
    };
  });

  const stillSent = (
    await attempts.where("status", "==", "sent").where("runId", "==", runId).count().get()
  ).data().count;

  const mock_summaries = await pendingMockSummaries();
  return {
    run_id: runId,
    attempts: outAttempts,
    mock_summaries,
    still_sent: stillSent,
    done: outAttempts.length === 0 && mock_summaries.length === 0,
  };
}

/** Up to 3 finished mocks whose attempts are all judged/failed with at least one judged. */
async function pendingMockSummaries() {
  const { attempts, mocks } = ownerRefs();
  const finished = await mocks.where("status", "==", "finished").limit(10).get();
  const out: unknown[] = [];
  for (const m of finished.docs) {
    if (out.length >= 3) break;
    const mock = m.data() as Mock;
    const as = await attempts.where("mockId", "==", m.id).get();
    const all = as.docs.map((d) => ({ id: d.id, ...(d.data() as Attempt) }));
    if (!all.length || all.some((a) => a.status !== "judged" && a.status !== "failed")) continue;
    const judged = all.filter((a) => a.status === "judged" && a.verdict);
    if (!judged.length) continue;
    out.push({
      mock_id: m.id,
      total_questions: mock.qids.length,
      skipped: mock.skippedQids?.length ?? 0,
      results: judged.map((a) => ({
        attempt_id: a.id,
        qid: a.qid,
        title: titleOf(a.qid),
        overall: a.verdict!.overall,
        label: a.verdict!.label,
        scores: a.verdict!.scores,
        summary: a.verdict!.summary,
      })),
    });
  }
  return out;
}

function titleOf(qid: string) {
  const [track, slug] = qid.split("/");
  return getQuestion(track, slug)?.title ?? qid;
}
