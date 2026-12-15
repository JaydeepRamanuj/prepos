import { Prose } from "@/components/prose";
import { Progress } from "@/components/ui/progress";
import { WEIGHTS } from "@/lib/judge/scoring";
import { CRITERIA, type StoredVerdict } from "@/lib/judge/types";
import { LabelBadge } from "./status-chip";

const NAME = { accuracy: "Accuracy", understanding: "Understanding", completeness: "Completeness", communication: "Communication" } as const;

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h3 className="mb-2 font-serif text-[16px] font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function List({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2">
      {items.map((h, i) => (
        <li key={i}>
          {/* sanitized on the server before it was stored (D-18) */}
          <Prose html={h} className="text-[15px]" />
        </li>
      ))}
    </ul>
  );
}

export function VerdictView({ v }: { v: StoredVerdict }) {
  return (
    <div>
      <div className="flex items-center gap-3">
        <span className="font-serif text-[28px] font-semibold leading-none">{v.overall.toFixed(1)}</span>
        <span className="text-[13px] text-ink-3">/ 5</span>
        <LabelBadge label={v.label} />
      </div>
      <p className="mt-2 text-[15px] leading-snug">{v.summary}</p>

      <div className="mt-4 space-y-2.5">
        {CRITERIA.map((c) => (
          <div key={c}>
            <div className="mb-1 flex justify-between text-[13px]">
              <span>
                {NAME[c]} <span className="text-ink-3">· {WEIGHTS[c]}%</span>
              </span>
              <span className="tabular-nums">{v.scores[c]}/5</span>
            </div>
            <Progress value={(v.scores[c] / 5) * 100} aria-label={`${NAME[c]} ${v.scores[c]} of 5`} />
          </div>
        ))}
      </div>

      {v.strengthsHtml.length > 0 && (
        <Block title="Strengths">
          <List items={v.strengthsHtml} />
        </Block>
      )}
      {v.gapsHtml.length > 0 && (
        <Block title="Gaps">
          <List items={v.gapsHtml} />
        </Block>
      )}
      {v.mistakes.length > 0 && (
        <Block title="Mistakes">
          <ul className="space-y-3">
            {v.mistakes.map((m, i) => (
              <li key={i} className="rounded-lg border border-border p-3">
                <Prose html={m.claimHtml} className="text-[15px]" />
                <div className="mt-1.5 border-t border-border pt-1.5 text-[14.5px]">
                  <span className="text-[12.5px] font-medium text-ink-3">Correction</span>
                  <Prose html={m.correctionHtml} className="text-[15px]" />
                </div>
              </li>
            ))}
          </ul>
        </Block>
      )}
      <Block title="Improved answer">
        <Prose html={v.improvedHtml} className="text-[15px]" />
      </Block>
      {v.extraHtml && (
        <Block title="Claude's explanation">
          <p className="mb-1 text-[12.5px] text-ink-3">Goes beyond the reference answer.</p>
          <Prose html={v.extraHtml} className="text-[15px]" />
        </Block>
      )}
      <Block title="Likely follow-up">
        <Prose html={v.followUpHtml} className="text-[15px]" />
      </Block>
    </div>
  );
}
