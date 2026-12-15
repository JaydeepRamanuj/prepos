"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

interface JudgePrefs {
  model: "opus" | "sonnet";
  /** Attempts whose verdict chip was opened, so old scores never reappear by themselves. */
  seen: Record<string, true>;
  setModel: (m: "opus" | "sonnet") => void;
  markSeen: (attemptId: string) => void;
}

export const useJudgePrefs = create<JudgePrefs>()(
  persist(
    (set) => ({
      model: "opus",
      seen: {},
      setModel: (model) => set({ model }),
      markSeen: (id) => set((s) => (s.seen[id] ? s : { seen: { ...s.seen, [id]: true } })),
    }),
    { name: "prepos-judge-prefs", partialize: (s) => ({ model: s.model, seen: s.seen }) },
  ),
);
