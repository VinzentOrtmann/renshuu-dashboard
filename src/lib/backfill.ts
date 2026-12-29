/**
 * Filling in days that were studied but never seen.
 *
 * The archive can only record what a snapshot run observed, and renshuu's
 * `today_*` counters are gone at local midnight. GitHub runs the workflow
 * about five times a day against the thirty-six it is asked to, and drops the
 * late-evening attempts most often, because that is the middle of its busiest
 * hours. A session after the last run of the day therefore leaves a zero.
 *
 * A zero is a claim, and in those cases a false one. renshuu's day-streak
 * settles the question: it counts consecutive days studied and resets when a
 * day is missed, so a streak that keeps climbing across a zero day proves that
 * the day was studied and the archive simply wasn't looking. Those days get a
 * plausible figure instead, marked `source: 'estimate'`.
 *
 * What this never does is invent a day that wasn't studied: without the
 * streak's corroboration a zero stays a zero.
 */

import type { DailySnapshot } from '../types/history.ts'

/** Days of history to draw the estimate from. */
const WINDOW = 30

/** Consecutive days studied, per category, as an entry records them. */
type Streaks = DailySnapshot['dayStreaks']

/**
 * Whether the streaks kept climbing from one day to the next.
 *
 * A missed day resets renshuu's streak to zero, so any category that advanced
 * across the pair means the earlier day was studied. Categories the learner
 * doesn't touch sit at zero in both and say nothing either way.
 */
function streakAdvanced(day: Streaks, next: Streaks): boolean {
  return Object.entries(next).some(([category, after]) => {
    const before = day[category as keyof Streaks] ?? 0
    return (after ?? 0) > before
  })
}

/** The middle value, or 0 for an empty list. */
function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

/**
 * A plausible figure for an unobserved day.
 *
 * Taken from the days around it rather than from the whole archive, since
 * study habits drift. A day whose lifetime total didn't move was review only,
 * and those are the smaller sessions, so it is compared against other
 * review-only days; anything else against every studied day in the window.
 */
export function estimateFor(snapshots: DailySnapshot[], index: number): number {
  const reviewOnly =
    index > 0 &&
    snapshots[index].studiedTotal.all === snapshots[index - 1].studiedTotal.all

  const window = snapshots.slice(Math.max(0, index - WINDOW), index)
  const comparable = window.filter((day, i) => {
    if (day.studiedToday.all <= 0 || day.source === 'estimate') return false
    if (!reviewOnly) return true
    const previous = window[i - 1]
    return (
      previous !== undefined &&
      day.studiedTotal.all === previous.studiedTotal.all
    )
  })

  // Too few review-only days nearby to be representative: fall back to all of
  // them rather than let one or two outliers set the figure.
  const sample =
    comparable.length >= 3
      ? comparable
      : window.filter(
          (day) => day.studiedToday.all > 0 && day.source !== 'estimate',
        )

  return median(sample.map((day) => day.studiedToday.all))
}

export interface FillResult {
  snapshots: DailySnapshot[]
  /** The dates filled in by this pass, in order. */
  filled: string[]
}

/**
 * Fills every zero day the streaks show was studied.
 *
 * The most recent day is never touched: it may still be in progress, and its
 * successor doesn't exist yet to corroborate it.
 */
export function fillUnobservedDays(snapshots: DailySnapshot[]): FillResult {
  const filled: string[] = []
  const next = [...snapshots]

  for (let i = 0; i < next.length - 1; i++) {
    const day = next[i]
    if (day.studiedToday.all !== 0 || day.source === 'estimate') continue
    if (!streakAdvanced(day.dayStreaks, next[i + 1].dayStreaks)) continue

    const estimate = estimateFor(next, i)
    if (estimate <= 0) continue

    next[i] = {
      ...day,
      // The whole figure goes to vocabulary: it is the category the streak
      // evidence comes from, and the one that dominates these sessions. The
      // split is a guess inside a guess, so it is not dressed up as detail.
      studiedToday: { ...day.studiedToday, all: estimate, vocab: estimate },
      source: 'estimate',
      note:
        `Every run that saw this day read zero — the last distinct reading was ` +
        `${day.capturedAt} — so the session fell after them and renshuu's ` +
        `counter had reset by the next one. The day-streak kept climbing into ` +
        `${next[i + 1].date}, so the day was studied. ${estimate} is the median ` +
        `of comparable days in the ${WINDOW} before it.`,
    }
    filled.push(day.date)
  }

  return { snapshots: next, filled }
}
