"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Trash2 } from "lucide-react";
import { qHref } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { deleteAttempt } from "@/lib/judge/client";
import { useJudgePrefs } from "@/lib/judge/prefs";
import { useJudge, type AttemptDoc } from "@/lib/judge/provider";
import { useAuth } from "@/lib/progress/sync";
import { LabelBadge } from "./status-chip";
import { VerdictView } from "./verdict-view";

const when = (ms: number) =>
  new Date(ms).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** List view shows date, score and label only. An answer is visible only after a row is opened. */
export function AttemptsSheet({
  open,
  onOpenChange,
  attempts,
  initialId,
  title,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  attempts: AttemptDoc[];
  initialId?: string | null;
  title: string;
}) {
  const { user } = useAuth();
  const { attempts: all } = useJudge();
  const markSeen = useJudgePrefs((s) => s.markSeen);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    if (open) setOpenId(initialId ?? null);
  }, [open, initialId]);

  useEffect(() => {
    if (open && openId) markSeen(openId);
  }, [open, openId, markSeen]);

  const current = openId ? all.find((a) => a.id === openId) : undefined;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{current ? "Attempt" : "Past attempts"}</SheetTitle>
          <SheetDescription className="line-clamp-1">{title}</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {current ? (
            <div>
              <Button variant="ghost" size="sm" onClick={() => setOpenId(null)} className="-ml-2 mb-3">
                <ChevronLeft aria-hidden /> All attempts
              </Button>
              <p className="text-[12.5px] text-ink-3">
                Your answer · {when(current.createdAt)} ·{" "}
                <Link href={qHref(current.qid)} className="underline underline-offset-4">
                  Go to question
                </Link>
              </p>
              <blockquote className="mt-1.5 whitespace-pre-wrap rounded-lg border-l-2 border-line-strong bg-sunken px-3 py-2.5 font-serif text-[15px] leading-relaxed">
                {current.answer}
              </blockquote>
              <div className="mt-5">
                {current.status === "judged" && current.verdict ? (
                  <VerdictView v={current.verdict} />
                ) : (
                  <p className="text-[14px] text-ink-3" aria-live="polite">
                    {current.status === "failed" ? "This attempt failed." : current.status === "queued" ? "Queued." : "Judging…"}
                  </p>
                )}
              </div>
            </div>
          ) : attempts.length === 0 ? (
            <p className="text-[14px] text-ink-3">No attempts yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {attempts.map((a) => (
                <li key={a.id} className="flex items-center gap-2 py-1.5">
                  <Button variant="ghost" onClick={() => setOpenId(a.id)} className="h-11 min-w-0 flex-1 justify-between px-2 font-normal text-foreground">
                    <span className="text-[14px]">{when(a.createdAt)}</span>
                    {a.status === "judged" && a.verdict ? (
                      <span className="flex items-center gap-2">
                        <span className="tabular-nums text-[14px]">{a.verdict.overall.toFixed(1)}/5</span>
                        <LabelBadge label={a.verdict.label} />
                      </span>
                    ) : (
                      <Badge variant="outline">
                        {a.status === "failed" ? "Failed" : a.status === "queued" ? "Queued" : "Judging…"}
                      </Badge>
                    )}
                  </Button>
                  {(a.status === "queued" || a.status === "judged" || a.status === "failed") && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Delete attempt"
                      onClick={() => user && deleteAttempt(user.uid, a.id)}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
