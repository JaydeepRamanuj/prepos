"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, X } from "lucide-react";
import { useState } from "react";
import { isJudgeOwner } from "@/lib/judge/config";
import { finishMock, TRIGGER_MESSAGE, triggerJudge } from "@/lib/judge/client";
import { useJudgePrefs } from "@/lib/judge/prefs";
import { LIMITS } from "@/lib/judge/types";
import { useAuth } from "@/lib/progress/sync";
import { readMock, useMockFor, writeMock } from "@/lib/progress/mock";
import { qHref } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export function MockBar({ id }: { id: string }) {
  const mock = useMockFor(id);
  const router = useRouter();
  const { user } = useAuth();
  const model = useJudgePrefs((s) => s.model);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!mock) return null;
  const { session, index } = mock;
  const last = index === session.ids.length - 1;

  return (
    <Card className="sticky top-16 z-30 mb-5 gap-0 border-primary bg-accent py-0 shadow-none">
      <CardContent className="flex items-center gap-3 px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] text-ink-2">Mock round</div>
          <div className="text-[14px] font-medium tabular-nums">
            Question {index + 1} of {session.ids.length}
          </div>
        </div>
        <Button
          disabled={busy}
          onClick={async () => {
            if (!last) return router.push(qHref(session.ids[index + 1]));
            // Owner with at least one typed answer: save the round and send it to Claude.
            const latest = readMock() ?? session;
            const answers = latest.answers ?? {};
            const typed = latest.ids.some((q) => answers[q]?.trim());
            if (user && isJudgeOwner(user.uid) && typed && latest.ids.length <= LIMITS.mockQuestionsMax) {
              setBusy(true);
              setError(null);
              let mockId: string;
              try {
                mockId = await finishMock(user.uid, latest.ids, answers, latest.startedAt);
              } catch {
                setBusy(false);
                return setError("Couldn't save your round. Check your connection and try Finish again.");
              }
              writeMock(null);
              const r = await triggerJudge(user, model);
              if (!r.ok) sessionStorage.setItem("prepos-mock-note", TRIGGER_MESSAGE[r.code]);
              router.push(`/mock/results?id=${mockId}`);
              return;
            }
            writeMock({ ...session, finished: true });
            router.push("/mock?done=1");
          }}
        >
          {busy ? "Sending…" : last ? "Finish" : "Next"} <ArrowRight aria-hidden />
        </Button>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button asChild variant="ghost" size="icon" aria-label="End mock round">
              <Link href="/mock" onClick={() => writeMock(null)}>
                <X />
              </Link>
            </Button>
          </TooltipTrigger>
          <TooltipContent>End mock round</TooltipContent>
        </Tooltip>
      </CardContent>
      {error && <p className="px-4 pb-2.5 text-[13px] text-ink-2" role="alert">{error}</p>}
    </Card>
  );
}
