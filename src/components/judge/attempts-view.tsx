"use client";

import { useMemo, useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { useIndex } from "@/components/search";
import { ItemList } from "@/components/item-list";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { useJudge, type AttemptDoc } from "@/lib/judge/provider";
import { useAuth } from "@/lib/progress/sync";
import { AttemptsSheet } from "./attempts-sheet";
import { QueuePanel } from "./queue-panel";
import { LabelBadge } from "./status-chip";

type Tab = "judged" | "weak" | "progress";
type Sort = "new" | "high" | "low";
const LABELS = ["All", "Interview-ready", "Almost", "Needs work"] as const;

const when = (ms: number) => new Date(ms).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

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

export function AttemptsView() {
  const { user, loading, signIn } = useAuth();
  const { enabled, isOwner, ready, attempts } = useJudge();
  const index = useIndex();
  const [tab, setTab] = useState<Tab>("judged");
  const [track, setTrack] = useState("all");
  const [label, setLabel] = useState<(typeof LABELS)[number]>("All");
  const [sort, setSort] = useState<Sort>("new");
  const [openId, setOpenId] = useState<string | null>(null);

  const titles = useMemo(() => new Map(index?.questions.map((q) => [q.id, q.title]) ?? []), [index]);
  const trackOf = (qid: string) => qid.split("/")[0];
  const trackShort = useMemo(() => new Map(index?.tracks.map((t) => [t.id, t.short]) ?? []), [index]);
  const titleOf = (qid: string) => titles.get(qid) ?? qid;

  const judged = useMemo(() => {
    let list = attempts.filter((a) => a.status === "judged" && a.verdict);
    if (track !== "all") list = list.filter((a) => trackOf(a.qid) === track);
    if (label !== "All") list = list.filter((a) => a.verdict!.label === label);
    const o = (a: AttemptDoc) => a.verdict!.overall;
    return [...list].sort((a, b) => (sort === "high" ? o(b) - o(a) : sort === "low" ? o(a) - o(b) : b.createdAt - a.createdAt));
  }, [attempts, track, label, sort]);
  const weak = useMemo(
    () => attempts.filter((a) => a.status === "judged" && a.verdict && a.verdict.overall < 3).sort((a, b) => a.verdict!.overall - b.verdict!.overall),
    [attempts],
  );
  const inProgress = useMemo(() => attempts.filter((a) => a.status === "sent" || a.status === "judging" || a.status === "failed"), [attempts]);

  if (!enabled) {
    if (loading) return <Skeleton className="mt-8 h-40 w-full" />;
    return <Note title="Not configured" text="Answer judging isn't set up for this app." />;
  }
  if (loading) return <Skeleton className="mt-8 h-40 w-full" />;
  if (!user)
    return (
      <Note title="Sign in to see your attempts" text="Judged answers are saved to your account." />
    );
  if (!isOwner) return <Note title="Owner only" text="Judging runs on the owner's Claude subscription, so Attempts is only available to them." />;
  if (!ready) return <Skeleton className="mt-8 h-40 w-full" />;

  const rows = tab === "judged" ? judged : tab === "weak" ? weak : inProgress;
  const emptyText = { judged: "No judged answers yet", weak: "No weak answers", progress: "Nothing in progress" }[tab];

  return (
    <>
      <QueuePanel titleOf={titleOf} />

      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="mt-6">
        <TabsList>
          <TabsTrigger value="judged">Judged</TabsTrigger>
          <TabsTrigger value="weak">
            Weak answers{weak.length > 0 && <span className="ml-1.5 tabular-nums text-ink-3">{weak.length}</span>}
          </TabsTrigger>
          <TabsTrigger value="progress">
            In progress{inProgress.length > 0 && <span className="ml-1.5 tabular-nums text-ink-3">{inProgress.length}</span>}
          </TabsTrigger>
        </TabsList>

        <TabsContent value={tab}>
          {tab === "judged" && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Select value={track} onValueChange={setTrack}>
                <SelectTrigger aria-label="Track">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All tracks</SelectItem>
                  {index?.tracks.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.short}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={label} onValueChange={(v) => setLabel(v as (typeof LABELS)[number])}>
                <SelectTrigger aria-label="Label">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LABELS.map((l) => (
                    <SelectItem key={l} value={l}>
                      {l === "All" ? "All labels" : l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
                <SelectTrigger aria-label="Sort">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="new">Newest</SelectItem>
                  <SelectItem value="high">Score high → low</SelectItem>
                  <SelectItem value="low">Score low → high</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {rows.length === 0 ? (
            <Note title={emptyText} text={tab === "judged" ? "Send queued answers for review and they appear here." : "Nothing to show here right now."} />
          ) : (
            <ItemList className="mt-4">
              {rows.map((a) => (
                <li key={a.id}>
                  <Button variant="ghost" onClick={() => setOpenId(a.id)} className="h-auto w-full justify-between gap-3 rounded-none px-4 py-3 text-left font-normal text-foreground">
                    <span className="min-w-0">
                      <span className="block truncate text-[15px]">{titleOf(a.qid)}</span>
                      <span className="block text-[12.5px] text-ink-3">
                        {trackShort.get(trackOf(a.qid)) ?? trackOf(a.qid)} · {when(a.createdAt)}
                      </span>
                    </span>
                    {a.status === "judged" && a.verdict ? (
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="tabular-nums text-[14px]">{a.verdict.overall.toFixed(1)}/5</span>
                        <LabelBadge label={a.verdict.label} />
                      </span>
                    ) : (
                      <Badge variant="outline">{a.status === "failed" ? "Failed" : a.status === "sent" ? "Waiting" : "Judging…"}</Badge>
                    )}
                  </Button>
                </li>
              ))}
            </ItemList>
          )}
        </TabsContent>
      </Tabs>

      {openId && (
        <AttemptsSheet
          open
          onOpenChange={(o) => !o && setOpenId(null)}
          attempts={attempts.filter((a) => a.id === openId)}
          initialId={openId}
          title={titleOf(attempts.find((a) => a.id === openId)?.qid ?? "")}
        />
      )}
    </>
  );
}
