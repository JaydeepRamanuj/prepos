import type { Metadata } from "next";
import { Suspense } from "react";
import { MockResults } from "@/components/judge/mock-results";

export const metadata: Metadata = { title: "Round results" };

export default function MockResultsPage() {
  return (
    <div className="mx-auto max-w-[720px] pt-8 md:pt-12">
      <h1 className="font-serif text-[28px] font-semibold tracking-tight md:text-[34px]">Round results</h1>
      <Suspense fallback={null}>
        <MockResults />
      </Suspense>
    </div>
  );
}
