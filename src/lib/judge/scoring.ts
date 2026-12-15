import type { Criterion, Label, Scores } from "./types";
import { CRITERIA } from "./types";

export const WEIGHTS = { accuracy: 35, understanding: 25, completeness: 20, communication: 20 } as const;

/** Overall in tenths: 10..50. All weights are multiples of 5, so S/10 ends in .0 or .5 → round half up. */
export function overall10(s: Scores): number {
  const S =
    WEIGHTS.accuracy * s.accuracy +
    WEIGHTS.understanding * s.understanding +
    WEIGHTS.completeness * s.completeness +
    WEIGHTS.communication * s.communication; // 100..500
  return Math.floor(S / 10 + 0.5);
}

export const overall = (s: Scores) => overall10(s) / 10;

export function labelFor(tenths: number): Label {
  return tenths >= 40 ? "Interview-ready" : tenths >= 30 ? "Almost" : "Needs work";
}

/** Mean of integers, in tenths, rounded half up. Used for mock summaries. */
export function meanTenths(values: number[], scale = 1): number {
  if (!values.length) return 0;
  const sum = values.reduce((a, b) => a + b, 0);
  // values are in `scale` units already (tenths for overall10, ones for criteria → scale 10)
  return Math.floor((sum * scale) / values.length + 0.5);
}

/** Per-criterion means (1 decimal) with strongest/weakest; ties go to the first in CRITERIA order. */
export function criterionStats(all: Scores[]) {
  const byCriterion = {} as Record<Criterion, number>;
  for (const c of CRITERIA) byCriterion[c] = meanTenths(all.map((s) => s[c]), 10) / 10;
  let strongest: Criterion = CRITERIA[0];
  let weakest: Criterion = CRITERIA[0];
  for (const c of CRITERIA) {
    if (byCriterion[c] > byCriterion[strongest]) strongest = c;
    if (byCriterion[c] < byCriterion[weakest]) weakest = c;
  }
  return { byCriterion, strongest, weakest };
}
