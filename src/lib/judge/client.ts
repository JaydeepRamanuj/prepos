"use client";

import { collection, deleteDoc, doc, setDoc, writeBatch } from "firebase/firestore";
import type { User } from "firebase/auth";
import { firestore } from "@/lib/firebase/client";
import type { Attempt } from "./types";

export type TriggerCode =
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOTHING_QUEUED"
  | "RUN_FULL"
  | "DISPATCH_FAILED"
  | "NOT_CONFIGURED"
  | "NETWORK"
  | "INTERNAL";

export type TriggerResult =
  | { ok: true; runId: string; attempts: number; attached: boolean }
  | { ok: false; code: TriggerCode };

/** Fixed messages; raw server text never reaches the UI. */
export const TRIGGER_MESSAGE: Record<TriggerCode, string> = {
  RUN_FULL: "A run is already waiting, your answer is in the queue.",
  DISPATCH_FAILED: "Couldn't start Claude. Your answer is queued; try again from Attempts.",
  NOTHING_QUEUED: "Nothing is queued.",
  NOT_CONFIGURED: "Judging isn't set up on the server yet. Your answer is queued.",
  UNAUTHENTICATED: "Please sign in again.",
  FORBIDDEN: "Only the owner can send answers for review.",
  VALIDATION_ERROR: "Something went wrong. Your answer is queued.",
  NETWORK: "Network error. Your answer is queued; try again from Attempts.",
  INTERNAL: "Something went wrong. Your answer is queued; try again.",
};

export async function addAttempt(
  uid: string,
  qid: string,
  answer: string,
  source: "single" | "mock" = "single",
  mockId?: string,
): Promise<string> {
  const db = firestore();
  if (!db) throw new Error("no firestore");
  const ref = doc(collection(db, "users", uid, "attempts"));
  const data: Omit<Attempt, "runId"> = {
    qid,
    answer,
    source,
    status: "queued",
    createdAt: Date.now(),
    ...(mockId ? { mockId } : {}),
  };
  await setDoc(ref, data);
  return ref.id;
}

export async function deleteAttempt(uid: string, attemptId: string) {
  const db = firestore();
  if (!db) return;
  await deleteDoc(doc(db, "users", uid, "attempts", attemptId));
}

export async function triggerJudge(user: User, model: "opus" | "sonnet"): Promise<TriggerResult> {
  try {
    const res = await fetch("/api/judge/trigger", {
      method: "POST",
      headers: { Authorization: `Bearer ${await user.getIdToken()}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model }),
    });
    const json = (await res.json().catch(() => null)) as
      | { run_id?: string; attempts?: number; attached?: boolean; error?: { code?: TriggerCode } }
      | null;
    if (res.ok && json?.run_id) {
      return { ok: true, runId: json.run_id, attempts: json.attempts ?? 0, attached: !!json.attached };
    }
    const code = json?.error?.code;
    return { ok: false, code: code && code in TRIGGER_MESSAGE ? code : "INTERNAL" };
  } catch {
    return { ok: false, code: "NETWORK" };
  }
}

/**
 * Finish a mock round: one batch with the mock doc (finished) and one queued attempt
 * per answered question. Returns the mock id. The caller triggers the judge once.
 */
export async function finishMock(
  uid: string,
  qids: string[],
  answers: Record<string, string>,
  startedAt: number,
): Promise<string> {
  const db = firestore();
  if (!db) throw new Error("no firestore");
  const answered = qids.filter((q) => answers[q]?.trim());
  const skipped = qids.filter((q) => !answers[q]?.trim());
  const mockRef = doc(collection(db, "users", uid, "mocks"));
  const batch = writeBatch(db);
  batch.set(mockRef, {
    qids,
    ...(skipped.length ? { skippedQids: skipped } : {}),
    startedAt,
    finishedAt: Date.now(),
    status: "finished",
  });
  const now = Date.now();
  for (const q of answered) {
    batch.set(doc(collection(db, "users", uid, "attempts")), {
      qid: q,
      answer: answers[q].trim().slice(0, 8000),
      source: "mock",
      mockId: mockRef.id,
      status: "queued",
      createdAt: now,
    });
  }
  await batch.commit();
  return mockRef.id;
}
