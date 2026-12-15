import type { Metadata } from "next";
import { AttemptsView } from "@/components/judge/attempts-view";

export const metadata: Metadata = { title: "Attempts" };

export default function AttemptsPage() {
  return (
    <div className="mx-auto max-w-[720px] pt-8 md:pt-12">
      <h1 className="font-serif text-[28px] font-semibold tracking-tight md:text-[34px]">Attempts</h1>
      <p className="mt-2 text-[15px] text-ink-2">Your typed answers, the queue, and Claude&apos;s verdicts.</p>
      <AttemptsView />
    </div>
  );
}
