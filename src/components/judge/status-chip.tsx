"use client";

import { Loader2, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AttemptDoc } from "@/lib/judge/provider";

export function LabelBadge({ label }: { label: string }) {
  return <Badge variant={label === "Interview-ready" ? "highlight" : label === "Almost" ? "secondary" : "outline"}>{label}</Badge>;
}

/** Shows only status, and for a judged attempt only the score. No answer or verdict text. */
export function StatusChip({
  attempt,
  onOpen,
  onRetry,
  busy,
}: {
  attempt: AttemptDoc;
  onOpen: () => void;
  onRetry: () => void;
  busy?: boolean;
}) {
  if (attempt.status === "sent" || attempt.status === "judging") {
    return (
      <div className="flex items-center gap-2 text-[13.5px]" aria-live="polite">
        <Badge variant="highlight">
          <Loader2 className="animate-spin" aria-hidden /> Judging…
        </Badge>
        {attempt.status === "sent" && <span className="text-ink-3">Waiting for the runner</span>}
      </div>
    );
  }
  if (attempt.status === "judged" && attempt.verdict) {
    return (
      <div className="flex items-center gap-2 text-[13.5px]" aria-live="polite">
        <Badge variant="highlight">Verdict ready · {attempt.verdict.overall.toFixed(1)}/5</Badge>
        <Button variant="link" size="sm" onClick={onOpen} className="text-[13.5px]">
          Open
        </Button>
      </div>
    );
  }
  if (attempt.status === "failed") {
    return (
      <div className="flex items-center gap-2 text-[13.5px]" aria-live="polite">
        <Badge variant="outline">
          <TriangleAlert aria-hidden /> Failed
        </Badge>
        <Button variant="link" size="sm" onClick={onRetry} disabled={busy} className="text-[13.5px]">
          Retry
        </Button>
      </div>
    );
  }
  return null;
}
