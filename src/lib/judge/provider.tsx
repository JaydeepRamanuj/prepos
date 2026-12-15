"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { collection, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { firestore } from "@/lib/firebase/client";
import { useAuth } from "@/lib/progress/sync";
import { isJudgeOwner, judgeEnabled } from "./config";
import type { Attempt, Run } from "./types";

export type AttemptDoc = Attempt & { id: string };
export type RunDoc = Run & { id: string };

interface JudgeCtx {
  enabled: boolean;
  isOwner: boolean;
  ready: boolean;
  attempts: AttemptDoc[]; // newest first
  runs: RunDoc[];
  queued: AttemptDoc[];
  inFlight: AttemptDoc[];
  byQid: (qid: string) => AttemptDoc[];
}

const empty: JudgeCtx = {
  enabled: false,
  isOwner: false,
  ready: false,
  attempts: [],
  runs: [],
  queued: [],
  inFlight: [],
  byQid: () => [],
};
const Ctx = createContext<JudgeCtx>(empty);
export const useJudge = () => useContext(Ctx);

export function JudgeProvider({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const isOwner = isJudgeOwner(user?.uid);
  const [attempts, setAttempts] = useState<AttemptDoc[]>([]);
  const [runs, setRuns] = useState<RunDoc[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const db = firestore();
    if (!db || !user || !isOwner) {
      setAttempts([]);
      setRuns([]);
      setReady(false);
      return;
    }
    const base = ["users", user.uid] as const;
    const offA = onSnapshot(
      query(collection(db, ...base, "attempts"), orderBy("createdAt", "desc"), limit(300)),
      (s) => {
        setAttempts(s.docs.map((d) => ({ id: d.id, ...(d.data() as Attempt) })));
        setReady(true);
      },
      () => setReady(true),
    );
    const offR = onSnapshot(
      query(collection(db, ...base, "runs"), orderBy("requestedAt", "desc"), limit(5)),
      (s) => setRuns(s.docs.map((d) => ({ id: d.id, ...(d.data() as Run) }))),
      () => undefined,
    );
    return () => {
      offA();
      offR();
    };
  }, [user, isOwner]);

  const value = useMemo<JudgeCtx>(
    () => ({
      enabled: judgeEnabled && !loading,
      isOwner,
      ready,
      attempts,
      runs,
      queued: attempts.filter((a) => a.status === "queued"),
      inFlight: attempts.filter((a) => a.status === "sent" || a.status === "judging"),
      byQid: (qid) => attempts.filter((a) => a.qid === qid),
    }),
    [attempts, runs, ready, isOwner, loading],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
