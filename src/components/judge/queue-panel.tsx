"use client";

import { useState } from "react";
import { Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ItemList } from "@/components/item-list";
import { addAttempt, deleteAttempt, TRIGGER_MESSAGE, triggerJudge } from "@/lib/judge/client";
import { useJudgePrefs } from "@/lib/judge/prefs";
import { useJudge } from "@/lib/judge/provider";
import { useAuth } from "@/lib/progress/sync";

const firstLine = (s: string) => s.split("\n").find((l) => l.trim())?.trim() ?? "";

export function QueuePanel({ titleOf }: { titleOf: (qid: string) => string }) {
  const { user } = useAuth();
  const { queued, attempts, runs } = useJudge();
  const model = useJudgePrefs((s) => s.model);
  const setModel = useJudgePrefs((s) => s.setModel);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const run = runs[0];
  const runAttempts = run ? attempts.filter((a) => a.runId === run.id) : [];
  const failedOfRun = runAttempts.filter((a) => a.status === "failed");
  const judgedOfRun = runAttempts.filter((a) => a.status === "judged").length;

  async function send() {
    if (!user) return;
    setBusy(true);
    setMsg(null);
    const r = await triggerJudge(user, model);
    setBusy(false);
    setMsg(r.ok ? null : TRIGGER_MESSAGE[r.code]);
  }

  async function retryFailed() {
    if (!user || !failedOfRun.length) return;
    setBusy(true);
    setMsg(null);
    try {
      for (const a of failedOfRun) {
        await addAttempt(user.uid, a.qid, a.answer, a.source, a.mockId);
        await deleteAttempt(user.uid, a.id);
      }
    } catch {
      setBusy(false);
      setMsg("Couldn't retry. Try again.");
      return;
    }
    const r = await triggerJudge(user, model);
    setBusy(false);
    setMsg(r.ok ? null : TRIGGER_MESSAGE[r.code]);
  }

  let banner: string | null = null;
  if (run?.status === "dispatched") banner = "Waiting for the runner";
  else if (run?.status === "running") banner = `Judging ${judgedOfRun} of ${run.attemptIds.length}`;
  else if (run?.status === "failed" && failedOfRun.length) banner = "The last run failed. Some answers weren't judged.";

  return (
    <Card className="mt-6 gap-3 px-5 py-4 shadow-none">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-[15px] font-semibold">
          Queue <span className="font-normal text-ink-3">· {queued.length} queued</span>
        </h2>
        <Select value={model} onValueChange={(v) => setModel(v as "opus" | "sonnet")}>
          <SelectTrigger aria-label="Model">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="opus">Opus</SelectItem>
            <SelectItem value="sonnet">Sonnet</SelectItem>
          </SelectContent>
        </Select>
        <Button size="lg" disabled={!queued.length || busy} onClick={send}>
          <Sparkles aria-hidden />
          {busy ? "Sending…" : "Send for review"}
        </Button>
      </div>

      <div aria-live="polite" className="space-y-1.5 text-[13.5px]">
        {banner && (
          <p className="flex flex-wrap items-center gap-2 text-ink-2">
            {banner}
            {run?.status === "failed" && failedOfRun.length > 0 && (
              <Button variant="link" size="sm" onClick={retryFailed} disabled={busy} className="text-[13.5px]">
                Retry failed
              </Button>
            )}
          </p>
        )}
        {msg && <p className="text-ink-2">{msg}</p>}
      </div>

      {queued.length > 0 && (
        <ItemList>
          {[...queued].reverse().map((a) => (
            <li key={a.id} className="flex items-center gap-2 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14.5px] font-medium">{titleOf(a.qid)}</div>
                <div className="truncate text-[13px] text-ink-3">{firstLine(a.answer)}</div>
              </div>
              <Button variant="ghost" size="icon-sm" aria-label="Delete from queue" onClick={() => user && deleteAttempt(user.uid, a.id)}>
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ItemList>
      )}
    </Card>
  );
}
