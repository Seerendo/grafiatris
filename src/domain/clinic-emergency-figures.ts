import { LEVELS, type Level, type Scale } from "./clinic-emergency.ts";

/** How an emergency service goes, in numbers and of nobody (docs/EMERGENCY.md). */
export type FigureRow = {
  level: Level | null;
  arrivedAt: number;
  firstTriageAt: number | null;
  careAt: number | null;
  leftAt: number | null;
  observedAt: number | null;
  triages: number;
  /** They went without being seen. */
  unseen: boolean;
};
export type Waited = {
  count: number;
  /** In minutes; null when there is nobody to say it of. */
  median: number | null;
  longest: number | null;
  /** Of those whose time came, how many were seen in it. Null where the time is none. */
  due: number | null;
  inTime: number | null;
};
export type Figures = {
  arrivals: number;
  triage: Waited;
  levels: Record<Level, Waited>;
  again: number;
  unseen: number;
  observed: number;
  left: number;
  /** From their arrival until they left, in minutes. */
  stay: { median: number | null; longest: number | null };
};

const middle = (sorted: readonly number[]): number | null => {
  if (!sorted.length) return null;
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2;
};
const spread = (all: readonly number[]) => {
  const sorted = [...all].sort((one, other) => one - other);
  return { median: middle(sorted), longest: sorted.at(-1) ?? null };
};
/** `to` is when what they waited for came. Whoever still waits counts once their time is over. */
function waited(
  all: readonly { from: number; to: number | null }[],
  minutes: number,
  now: number,
): Waited {
  const limit = minutes * 60_000;
  const due = all.filter(({ from, to }) => to !== null || now - from > limit);
  return {
    count: all.length,
    ...spread(all.flatMap(({ from, to }) => (to === null ? [] : [(to - from) / 60_000]))),
    // At once is not a time that can be kept to the minute: how long it took says it.
    ...(minutes === 0
      ? { due: null, inTime: null }
      : {
          due: due.length,
          inTime: due.filter(({ from, to }) => to !== null && to - from <= limit).length,
        }),
  };
}

export function figuresOf(rows: readonly FigureRow[], scale: Scale, now: number): Figures {
  const stayed = rows.filter(({ unseen }) => !unseen);
  return {
    arrivals: rows.length,
    triage: waited(
      // Whoever left or was seen before having a level was not waiting for it any more.
      rows
        .filter((one) => one.firstTriageAt !== null || (!one.leftAt && !one.careAt))
        .map((one) => ({ from: one.arrivedAt, to: one.firstTriageAt })),
      scale.triage,
      now,
    ),
    levels: Object.fromEntries(
      LEVELS.map((level) => [
        level,
        waited(
          stayed
            .filter((one) => one.level === level && (one.careAt !== null || one.leftAt === null))
            .map((one) => ({ from: one.arrivedAt, to: one.careAt })),
          scale.minutes[level - 1]!,
          now,
        ),
      ]),
    ) as Record<Level, Waited>,
    again: rows.filter(({ triages }) => triages > 1).length,
    unseen: rows.length - stayed.length,
    observed: rows.filter(({ observedAt }) => observedAt !== null).length,
    left: rows.filter(({ leftAt }) => leftAt !== null).length,
    stay: spread(
      stayed.flatMap(({ arrivedAt, leftAt }) =>
        leftAt === null ? [] : [(leftAt - arrivedAt) / 60_000],
      ),
    ),
  };
}

/** How many triages of somebody are looked at again: 2 in 100, and 10 at least. */
export const AUDIT_PART = 0.02;
export const AUDIT_LEAST = 10;
export const toReview = (made: number): number =>
  Math.min(made, Math.max(AUDIT_LEAST, Math.ceil(made * AUDIT_PART)));
/** What is looked at together: a quarter, and a little more for the clocks. */
export const MOST_SPAN_MS = 93 * 86_400_000;
