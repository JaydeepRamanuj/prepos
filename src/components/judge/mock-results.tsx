"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { ClipboardCheck } from "lucide-react";
import { useIndex } from "@/components/search";
import { ItemList } from "@/components/item-list";
import { Prose } from "@/components/prose";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { firestore } from "@/lib/firebase/client";
import { addAttempt, deleteAttempt, TRIGGER_MESSAGE, triggerJudge } from "@/lib/judge/client";
import { useJudgePrefs } from "@/lib/judge/prefs";
import { useJudge } from "@/lib/judge/provider";
import { CRITERIA, type Mock } from "@/lib/judge/types";
import { useAuth } from "@/lib/progress/sync";
import { qHref } from "@/lib/utils";
import { AttemptsSheet } from "./attempts-sheet";
import { LabelBadge } from "./status-chip";

const NAME = { accuracy: "Accuracy", understanding: "Understanding", completeness: "Completeness", communication: "Communication" } as const;

function Note({ title, text }: { title: string; text: string }) {
  return (
    <Empty className="mt-8">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ClipboardCheck aria-hidden />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{text}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

export function MockResults() {
  const id = useSearchParams().get("id");
  const { user, loading } = useAuth();
  const { enabled, isOwner, ready, attempts, inFlight } = useJudge();
  const index = useIndex();
  const model = useJudgePrefs((s) => s.model);
  const [mock, setMock] = useState<Mock | null | undefined>(undefined);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    try {
      const n = sessionStorage.getItem("prepos-mock-note");
      if (n) {
        setMsg(n);
        sessionStorage.removeItem("prepos-mock-note");
      }
    } catch {}
  }, []);

  useEffect(() => {
    const db = firestore();
    if (!db || !user || !id || !isOwner) return;
    return onSnapshot(
      doc(db, "users", user.uid, "mocks", id),
      (s) => setMock(s.exists() ? (s.data() as Mock) : null),
      () => setMock(null),
    );
  }, [user, id, isOwner]);

  const titles = useMemo(() => new Map(index?.questions.map((q) => [q.id, q.title]) ?? []), [index]);
  const titleOf = (q: string) => titles.get(q) ?? q;
  const mine = useMemo(() => attempts.filter((a) => a.mockId === id).sort((a, b) => a.createdAt - b.createdAt), [attempts, id]);

  if (!enabled || loading) return <Skeleton className="mt-8 h-40 w-full" />;
  if (!user || !isOwner) return <Note title="Owner only" text="Round results are available to the owner after signing in." />;
  if (!id) return <Note title="No round selected" text="Open results from a finished mock round." />;
  if (!ready || mock === undefined) return <Skeleton className="mt-8 h-40 w-full" />;
  if (mock === null) return <Note title="Round not found" text="It may have been removed." />;

  const judged = mine.filter((a) => a.status === "judged").length;
  const failed = mine.filter((a) => a.status === "failed");
  const terminal = mine.length > 0 && mine.every((a) => a.status === "judged" || a.status === "failed");
  const sm = mock.summary;
  const unsent = mine.some((a) => a.status === "queued");

  async function retryFailed() {
    if (!user || !failed.length) return;
    setBusy(true);
    setMsg(null);
    try {
      for (const a of failed) {
        await addAttempt(user.uid, a.qid, a.answer, "mock", id ?? undefined);
        await deleteAttempt(user.uid, a.id);
      }
    } catch {
      setBusy(false);
      return setMsg("Couldn't retry. Try again.");
    }
    const r = await triggerJudge(user, model);
    setBusy(false);
    setMsg(r.ok ? null : TRIGGER_MESSAGE[r.code]);
  }

  return (
    <div className="mt-2">
      <p className="text-[15px] text-ink-2" aria-live="polite">
        {judged} of {mine.length} judged
      </p>
      {msg && <p className="mt-2 text-[13.5px] text-ink-2">{msg}</p>}
      {unsent && inFlight.length === 0 && (
        <p className="mt-2 text-[13.5px] text-ink-2">
          Some answers are still queued.{" "}
          <Link href="/attempts" className="underline underline-offset-4">
            Send them from Attempts
          </Link>
          .
        </p>
      )}

      {sm && (
        <Card className="mt-6 gap-4 px-5 py-4 shadow-none">
          <div className="flex items-center gap-3">
            <span className="font-serif text-[30px] font-semibold leading-none">{sm.overall.toFixed(1)}</span>
            <span className="text-[13px] text-ink-3">/ 5</span>
            <LabelBadge label={sm.label} />
          </div>
          <Prose html={sm.headlineHtml} className="text-[15px]" />
          <div className="space-y-2.5">
            {CRITERIA.map((c) => (
              <div key={c}>
                <div className="mb-1 flex justify-between text-[13px]">
                  <span>{NAME[c]}</span>
                  <span className="tabular-nums">{sm.byCriterion[c].toFixed(1)}/5</span>
                </div>
                <Progress value={(sm.byCriterion[c] / 5) * 100} aria-label={`${NAME[c]} ${sm.byCriterion[c].toFixed(1)} of 5`} />
              </div>
            ))}
          </div>
          <p className="text-[14px]">
            <span className="text-ink-3">Strongest:</span> {NAME[sm.strongest]} · <span className="text-ink-3">Weakest:</span> {NAME[sm.weakest]}
          </p>
          <div>
            <h2 className="mb-1.5 font-serif text-[16px] font-semibold">Revise</h2>
            <ol className="list-decimal space-y-1.5 pl-5">
              {sm.reviseHtml.map((h, i) => (
                <li key={i}>
                  <Prose html={h} className="text-[15px]" />
                </li>
              ))}
            </ol>
          </div>
          {sm.retryQids.length > 0 && (
            <div>
              <h2 className="mb-1.5 font-serif text-[16px] font-semibold">Questions to retry</h2>
              <ul className="space-y-1 text-[14.5px]">
                {sm.retryQids.map((q) => (
                  <li key={q}>
                    <Link href={qHref(q)} className="underline underline-offset-4">
                      {titleOf(q)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {sm.failedCount > 0 && <p className="text-[13px] text-ink-3">{sm.failedCount} answer(s) weren&apos;t judged and aren&apos;t in these numbers.</p>}
        </Card>
      )}
      {!sm && terminal && inFlight.length === 0 && judged > 0 && (
        <p className="mt-4 text-[14px] text-ink-2">Summary unavailable. The next run will produce it. Per-question results are below.</p>
      )}

      {failed.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-[14px] text-ink-2">
          {failed.length} answer(s) failed.
          <Button variant="outline" size="sm" onClick={retryFailed} disabled={busy}>
            Retry failed
          </Button>
        </div>
      )}

      <ItemList className="mt-6">
        {mine.map((a) => (
          <li key={a.id}>
            <Button variant="ghost" onClick={() => setOpenId(a.id)} className="h-auto w-full justify-between gap-3 rounded-none px-4 py-3 text-left font-normal text-foreground">
              <span className="min-w-0 truncate text-[15px]">{titleOf(a.qid)}</span>
              {a.status === "judged" && a.verdict ? (
                <span className="flex shrink-0 items-center gap-2">
                  <span className="tabular-nums text-[14px]">{a.verdict.overall.toFixed(1)}/5</span>
                  <LabelBadge label={a.verdict.label} />
                </span>
              ) : (
                <Badge variant="outline">{a.status === "failed" ? "Failed" : a.status === "queued" ? "Queued" : "Judging…"}</Badge>
              )}
            </Button>
          </li>
        ))}
      </ItemList>

      {(mock.skippedQids?.length ?? 0) > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 text-[15px] font-semibold">Not answered</h2>
          <ul className="space-y-1 text-[14.5px]">
            {mock.skippedQids!.map((q) => (
              <li key={q}>
                <Link href={qHref(q)} className="underline underline-offset-4">
                  {titleOf(q)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {openId && (
        <AttemptsSheet
          open
          onOpenChange={(o) => !o && setOpenId(null)}
          attempts={mine.filter((a) => a.id === openId)}
          initialId={openId}
          title={titleOf(mine.find((a) => a.id === openId)?.qid ?? "")}
        />
      )}
    </div>
  );
}
