"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { addAttempt, deleteAttempt, TRIGGER_MESSAGE, triggerJudge } from "@/lib/judge/client";
import { useJudgePrefs } from "@/lib/judge/prefs";
import { useJudge } from "@/lib/judge/provider";
import { LIMITS } from "@/lib/judge/types";
import { useAuth } from "@/lib/progress/sync";
import { useProgress } from "@/lib/progress/store";
import { readMock, setMockAnswer, useMockFor } from "@/lib/progress/mock";
import { toKey, type Level, type QuestionType } from "@/lib/content/types";
import { FallbackCard } from "./fallback-card";
import { AttemptsSheet } from "./attempts-sheet";
import { StatusChip } from "./status-chip";

type Phase = "idle" | "saving" | "sending";

/**
 * Receives only the question text, never the reference answer or explanation.
 * Owner variant here; everyone else gets FallbackCard (copy prompt, no reference answer).
 */
export function JudgeAnswerCard({
  id,
  title,
  level,
  type,
  questionMd,
}: {
  id: string;
  title: string;
  level: Level;
  type: QuestionType;
  questionMd: string;
}) {
  const { user } = useAuth();
  const { enabled, isOwner, ready, byQid, queued } = useJudge();
  const hydrated = useProgress((s) => s.hydrated);
  const model = useJudgePrefs((s) => s.model);
  const seen = useJudgePrefs((s) => s.seen);
  const markSeen = useJudgePrefs((s) => s.markSeen);

  const mock = useMockFor(id);
  const draftKey = `prepos-draft:${toKey(id)}`;
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [note, setNote] = useState<string | null>(null);
  const [sheet, setSheet] = useState<{ open: boolean; id: string | null }>({ open: false, id: null });

  useEffect(() => {
    try {
      setText(sessionStorage.getItem(draftKey) ?? "");
    } catch {}
  }, [draftKey]);

  if (!enabled) return null;
  // Signed-out and non-owner: copy-prompt fallback (nothing saved). Hidden during a mock round.
  if (!isOwner || !user) return mock ? null : <FallbackCard level={level} type={type} questionMd={questionMd} />;
  if (!hydrated) return null;
  if (mock) return <MockAnswerBox id={id} />;

  const mine = byQid(id); // newest first
  const latest = mine[0];
  const chipAttempt =
    latest && (latest.status === "sent" || latest.status === "judging" || ((latest.status === "judged" || latest.status === "failed") && !seen[latest.id]))
      ? latest
      : undefined;

  const len = text.length;
  const over = len > LIMITS.answerMax;
  const blocked = !text.trim() || over || phase !== "idle";

  const onChange = (v: string) => {
    setText(v);
    try {
      sessionStorage.setItem(draftKey, v);
    } catch {}
  };
  const clear = () => {
    setText("");
    try {
      sessionStorage.removeItem(draftKey);
    } catch {}
  };

  async function save(send: boolean) {
    if (!user) return;
    setNote(null);
    setPhase("saving");
    try {
      await addAttempt(user.uid, id, text.trim());
    } catch {
      setPhase("idle");
      setNote("Couldn't save your answer. Check your connection and try again.");
      return;
    }
    clear();
    if (!send) {
      setPhase("idle");
      setNote("added");
      return;
    }
    setPhase("sending");
    const r = await triggerJudge(user, model);
    setPhase("idle");
    setNote(r.ok ? null : TRIGGER_MESSAGE[r.code]);
  }

  async function retry() {
    if (!user || !latest || latest.status !== "failed") return;
    setPhase("sending");
    setNote(null);
    try {
      await addAttempt(user.uid, id, latest.answer);
      await deleteAttempt(user.uid, latest.id);
    } catch {
      setPhase("idle");
      setNote("Couldn't retry. Try again.");
      return;
    }
    const r = await triggerJudge(user, model);
    setPhase("idle");
    setNote(r.ok ? null : TRIGGER_MESSAGE[r.code]);
  }

  return (
    <section aria-labelledby="your-answer" className="mt-8">
      <Card className="gap-3 px-5 py-4 shadow-none">
        <h2 id="your-answer" className="text-[15px] font-semibold">
          Your answer
        </h2>
        <Textarea
          value={text}
          onChange={(e) => onChange(e.target.value)}
          rows={6}
          placeholder="Type your answer the way you'd say it…"
          aria-label="Your answer"
          className="min-h-32 font-serif text-[16px] leading-relaxed"
        />
        <div className="flex items-center justify-between text-[12.5px]">
          <span className={over ? "text-destructive" : "text-ink-3"} aria-live="polite">
            {len} / {LIMITS.answerMax}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="lg" disabled={blocked} onClick={() => save(true)}>
            <Sparkles aria-hidden />
            {phase === "saving" ? "Saving…" : phase === "sending" ? "Sending…" : "Check with Claude"}
          </Button>
          <Button size="lg" variant="outline" disabled={blocked} onClick={() => save(false)}>
            {phase === "saving" ? "Saving…" : "Add to queue"}
          </Button>
          {mine.length > 0 && (
            <Button variant="link" onClick={() => setSheet({ open: true, id: null })} className="text-[13.5px]">
              Past attempts ({mine.length})
            </Button>
          )}
        </div>

        <div aria-live="polite" className="space-y-2 text-[13.5px]">
          {note === "added" && (
            <p className="text-ink-2">
              Added to queue · {queued.length} queued ·{" "}
              <Link href="/attempts" className="underline underline-offset-4">
                Attempts
              </Link>
            </p>
          )}
          {note && note !== "added" && <p className="text-ink-2">{note}</p>}
          {ready && chipAttempt && (
            <StatusChip
              attempt={chipAttempt}
              busy={phase !== "idle"}
              onRetry={retry}
              onOpen={() => {
                markSeen(chipAttempt.id);
                setSheet({ open: true, id: chipAttempt.id });
              }}
            />
          )}
        </div>
      </Card>
      <AttemptsSheet
        open={sheet.open}
        onOpenChange={(o) => setSheet((s) => ({ ...s, open: o }))}
        attempts={mine}
        initialId={sheet.id}
        title={title}
      />
    </section>
  );
}

/** During a mock round: textarea only. Answers stay in the session until Finish. */
function MockAnswerBox({ id }: { id: string }) {
  const [text, setText] = useState(() => readMock()?.answers?.[id] ?? "");
  const over = text.length > LIMITS.answerMax;
  return (
    <section aria-labelledby="your-answer" className="mt-8">
      <Card className="gap-3 px-5 py-4 shadow-none">
        <h2 id="your-answer" className="text-[15px] font-semibold">
          Your answer
        </h2>
        <Textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setMockAnswer(id, e.target.value); // synchronous: nothing is lost if you hit Next immediately
          }}
          rows={6}
          placeholder="Type your answer the way you'd say it…"
          aria-label="Your answer"
          className="min-h-32 font-serif text-[16px] leading-relaxed"
        />
        <div className="flex items-center justify-between text-[12.5px]">
          <span className="text-ink-3">Saved for review when you finish</span>
          <span className={over ? "text-destructive" : "text-ink-3"} aria-live="polite">
            {text.length} / {LIMITS.answerMax}
          </span>
        </div>
      </Card>
    </section>
  );
}
