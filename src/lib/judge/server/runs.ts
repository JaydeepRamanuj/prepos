import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { LIMITS, type JudgeModel } from "../types";
import { ApiError } from "./http";
import { ownerRefs } from "./admin";

/** Mark a run's unfinished attempts failed and close the run. Idempotent. */
export async function failRun(
  runId: string,
  outcome: "success" | "failure" | "cancelled",
  codeOverride?: string,
) {
  const { db, attempts, runs, state } = ownerRefs();
  const runRef = runs.doc(runId);
  return db.runTransaction(async (tx) => {
    const run = await tx.get(runRef);
    if (!run.exists) throw new ApiError("NOT_FOUND");
    const [sent, judging, st] = await Promise.all([
      tx.get(attempts.where("runId", "==", runId).where("status", "==", "sent")),
      tx.get(attempts.where("runId", "==", runId).where("status", "==", "judging")),
      tx.get(state),
    ]);
    const left = [...sent.docs, ...judging.docs];
    const attemptCode =
      codeOverride ?? (outcome === "cancelled" ? "RUN_CANCELLED" : outcome === "success" ? "RUN_INCOMPLETE" : "RUN_FAILED");
    for (const d of left) tx.update(d.ref, { status: "failed", error: attemptCode });

    const data = run.data() as { status: string };
    const open = data.status === "dispatched" || data.status === "running";
    let status = data.status;
    if (open) {
      const ok = outcome === "success" && left.length === 0;
      status = ok ? "done" : "failed";
      tx.update(runRef, {
        status,
        finishedAt: Date.now(),
        ...(ok ? {} : { error: codeOverride ?? attemptCode }),
      });
    }
    if ((st.data() as { waitingRunId?: string } | undefined)?.waitingRunId === runId) {
      tx.set(state, { waitingRunId: FieldValue.delete() }, { merge: true });
    }
    return { failed: left.length, status };
  });
}

/** Fail runs stuck in dispatched/running for over 30 minutes (e.g. cancelled while pending). */
export async function sweepStale() {
  const { runs } = ownerRefs();
  const cutoff = Date.now() - LIMITS.staleRunMs;
  const [a, b] = await Promise.all([
    runs.where("status", "==", "dispatched").get(),
    runs.where("status", "==", "running").get(),
  ]);
  for (const d of [...a.docs, ...b.docs]) {
    if ((d.data() as { requestedAt: number }).requestedAt < cutoff) {
      await failRun(d.id, "failure", "RUN_STALE").catch(() => undefined);
    }
  }
}

export interface TriggerResult {
  runId: string;
  attempts: number;
  attached: boolean;
  model: JudgeModel;
  created: boolean;
}

/** Attach queued attempts to the waiting run, or create a new run. Throws NOTHING_QUEUED / RUN_FULL. */
export async function createOrAttachRun(model: "opus" | "sonnet"): Promise<TriggerResult> {
  const { db, attempts, runs, state } = ownerRefs();
  return db.runTransaction(async (tx) => {
    const st = await tx.get(state);
    const waitingId = (st.data() as { waitingRunId?: string } | undefined)?.waitingRunId;
    let waiting: { id: string; model: JudgeModel; attemptIds: string[] } | undefined;
    if (waitingId) {
      const w = await tx.get(runs.doc(waitingId));
      const wd = w.data() as { status: string; model: JudgeModel; attemptIds: string[] } | undefined;
      if (w.exists && wd?.status === "dispatched") waiting = { id: w.id, model: wd.model, attemptIds: wd.attemptIds };
    }
    const room = LIMITS.attemptsPerRun - (waiting?.attemptIds.length ?? 0);
    const q = await tx.get(attempts.where("status", "==", "queued").orderBy("createdAt").limit(Math.max(room, 1)));
    if (q.empty) throw new ApiError("NOTHING_QUEUED");
    if (room <= 0) throw new ApiError("RUN_FULL");
    const ids = q.docs.map((d) => d.id);

    if (waiting) {
      for (const d of q.docs) tx.update(d.ref, { status: "sent", runId: waiting.id });
      tx.update(runs.doc(waiting.id), { attemptIds: FieldValue.arrayUnion(...ids) });
      return { runId: waiting.id, attempts: ids.length, attached: true, model: waiting.model, created: false };
    }
    const runRef = runs.doc();
    tx.set(runRef, { requestedAt: Date.now(), attemptIds: ids, model, status: "dispatched", savedCount: 0 });
    for (const d of q.docs) tx.update(d.ref, { status: "sent", runId: runRef.id });
    tx.set(state, { waitingRunId: runRef.id }, { merge: true });
    return { runId: runRef.id, attempts: ids.length, attached: false, model, created: true };
  });
}

/** Undo a failed dispatch: attempts back to queued, run failed, waiting cleared. */
export async function revertDispatch(runId: string) {
  const { db, attempts, runs, state } = ownerRefs();
  const snap = await attempts.where("runId", "==", runId).where("status", "==", "sent").get();
  const batch = db.batch();
  for (const d of snap.docs) batch.update(d.ref, { status: "queued", runId: FieldValue.delete() });
  batch.update(runs.doc(runId), { status: "failed", finishedAt: Date.now(), error: "DISPATCH_FAILED" });
  batch.set(state, { waitingRunId: FieldValue.delete() }, { merge: true });
  await batch.commit();
}

export async function countQueued(): Promise<number> {
  const { attempts } = ownerRefs();
  return (await attempts.where("status", "==", "queued").count().get()).data().count;
}
