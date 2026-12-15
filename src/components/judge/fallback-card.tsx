"use client";

import { useState } from "react";
import { Copy, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import type { Level, QuestionType } from "@/lib/content/types";
import { buildPrompt, openInClaudeUrl, OPEN_URL_MAX } from "@/lib/judge/prompt";
import { LIMITS } from "@/lib/judge/types";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/**
 * Signed-out and non-owner variant. The draft lives in component state only:
 * nothing is written to Firestore, localStorage or sessionStorage.
 */
export function FallbackCard({ level, type, questionMd }: { level: Level; type: QuestionType; questionMd: string }) {
  const [text, setText] = useState("");
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);

  const empty = !text.trim();
  const over = text.length > LIMITS.answerMax;
  const prompt = empty ? "" : buildPrompt({ level, type, questionMd, answer: text });
  const url = empty ? "" : openInClaudeUrl(prompt);
  const tooLong = url.length > OPEN_URL_MAX;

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
            setCopied(null);
          }}
          rows={6}
          placeholder="Type your answer the way you'd say it…"
          aria-label="Your answer"
          className="min-h-32 font-serif text-[16px] leading-relaxed"
        />
        <div className="flex items-center justify-between text-[12.5px]">
          <span className="text-ink-3">Get it judged in your own Claude. Nothing is saved.</span>
          <span className={over ? "text-destructive" : "text-ink-3"}>
            {text.length} / {LIMITS.answerMax}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="lg"
            disabled={empty || over}
            onClick={async () => setCopied((await copyText(prompt)) ? "yes" : "no")}
          >
            <Copy aria-hidden /> Copy prompt for Claude
          </Button>
          {tooLong ? (
            <span className="text-[13px] text-ink-3">Too long to open directly. Copy it instead.</span>
          ) : (
            <Button size="lg" variant="outline" asChild={!empty && !over} disabled={empty || over}>
              {!empty && !over ? (
                <a href={url} target="_blank" rel="noopener noreferrer">
                  <ExternalLink aria-hidden /> Open in Claude
                </a>
              ) : (
                <span>
                  <ExternalLink aria-hidden /> Open in Claude
                </span>
              )}
            </Button>
          )}
        </div>
        <p aria-live="polite" className="text-[13.5px] text-ink-2">
          {copied === "yes" ? "Copied" : copied === "no" ? "Couldn't copy. Select the text and copy it by hand." : ""}
        </p>
      </Card>
    </section>
  );
}
