/**
 * Tests for filling in days that were studied but never observed.
 */

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { estimateFor, fillUnobservedDays } from './backfill.ts'
import type { DailySnapshot } from '../types/history.ts'

/** A day, with only the fields this logic reads spelled out. */
function day(
  date: string,
  studied: number,
  streak: number,
  total = 1000,
  extra: Partial<DailySnapshot> = {},
): DailySnapshot {
  return {
    date,
    capturedAt: `${date}T18:00:00.000Z`,
    adventureLevel: 1,
    studiedToday: {
      all: studied,
      vocab: studied,
      kanji: 0,
      grammar: 0,
      sent: 0,
      conj: 0,
      aconj: 0,
    },
    studiedTotal: { all: total, vocab: total, kanji: 0, grammar: 0, sent: 0 },
    jlptProgress: { vocab: {}, kanji: {}, grammar: {}, sent: {} },
    dayStreaks: { vocab: streak },
    schedules: [],
    ...extra,
  }
}

/** Fifteen ordinary days, so a window of comparable days exists. */
function history(studied = 100): DailySnapshot[] {
  return Array.from({ length: 15 }, (_, i) =>
    day(`2026-11-${String(i + 1).padStart(2, '0')}`, studied, i + 1),
  )
}

describe('fillUnobservedDays', () => {
  it('fills a zero day the streak shows was studied', () => {
    const snapshots = history()
    snapshots[10] = day('2026-11-11', 0, 11)

    const { snapshots: filled, filled: dates } = fillUnobservedDays(snapshots)
    assert.deepEqual(dates, ['2026-11-11'])
    assert.equal(filled[10].studiedToday.all, 100)
    assert.equal(filled[10].studiedToday.vocab, 100)
    assert.equal(filled[10].source, 'estimate')
    assert.match(filled[10].note ?? '', /streak kept climbing/)
  })

  it('leaves a genuine rest day alone, where the streak reset', () => {
    const snapshots = history()
    snapshots[10] = day('2026-11-11', 0, 10)
    // The streak restarts after the missed day.
    snapshots[11] = day('2026-11-12', 100, 1)

    const { snapshots: filled, filled: dates } = fillUnobservedDays(snapshots)
    assert.deepEqual(dates, [])
    assert.equal(filled[10].studiedToday.all, 0)
    assert.equal(filled[10].source, undefined)
  })

  it('never touches the most recent day, which may still be in progress', () => {
    const snapshots = history()
    snapshots[14] = day('2026-11-15', 0, 15)

    const { filled: dates } = fillUnobservedDays(snapshots)
    assert.deepEqual(dates, [])
  })

  it('does not estimate twice', () => {
    const snapshots = history()
    snapshots[10] = day('2026-11-11', 0, 11)

    const once = fillUnobservedDays(snapshots)
    const twice = fillUnobservedDays(once.snapshots)
    assert.deepEqual(twice.filled, [])
    assert.equal(twice.snapshots[10].studiedToday.all, 100)
  })

  it('counts a streak in any category as evidence', () => {
    const snapshots = history()
    snapshots[10] = {
      ...day('2026-11-11', 0, 11),
      dayStreaks: { vocab: 11, kanji: 3 },
    }
    snapshots[11] = {
      ...day('2026-11-12', 100, 11),
      // Vocabulary stalled, kanji advanced: the day was still studied.
      dayStreaks: { vocab: 11, kanji: 4 },
    }

    assert.deepEqual(fillUnobservedDays(snapshots).filled, ['2026-11-11'])
  })

  it('writes nothing when there is no history to judge by', () => {
    const snapshots = [day('2026-11-01', 0, 1), day('2026-11-02', 50, 2)]
    assert.deepEqual(fillUnobservedDays(snapshots).filled, [])
  })
})

describe('estimateFor', () => {
  it('takes the median of nearby studied days', () => {
    const snapshots = [
      day('2026-11-01', 10, 1),
      day('2026-11-02', 300, 2),
      day('2026-11-03', 50, 3),
      day('2026-11-04', 0, 4),
    ]
    assert.equal(estimateFor(snapshots, 3), 50)
  })

  it('compares a review-only day against other review-only days', () => {
    // Lifetime total climbs on the big days and holds on the review days.
    const snapshots = [
      day('2026-11-01', 400, 1, 1000),
      day('2026-11-02', 420, 2, 1100),
      day('2026-11-03', 440, 3, 1200),
      day('2026-11-04', 30, 4, 1200),
      day('2026-11-05', 40, 5, 1200),
      day('2026-11-06', 50, 6, 1200),
      // Nothing new learned, so this is a review day: the 30-50 band fits it,
      // not the 400s.
      day('2026-11-07', 0, 7, 1200),
    ]
    assert.equal(estimateFor(snapshots, 6), 40)
  })

  it('ignores days that are themselves estimates', () => {
    const snapshots = [
      day('2026-11-01', 60, 1),
      day('2026-11-02', 999, 2, 1000, { source: 'estimate' }),
      day('2026-11-03', 80, 3),
      day('2026-11-04', 0, 4),
    ]
    assert.equal(estimateFor(snapshots, 3), 80)
  })
})
