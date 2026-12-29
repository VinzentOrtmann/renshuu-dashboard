/**
 * Captures today's renshuu stats and appends them to data/history.json.
 *
 * Run daily by .github/workflows/snapshot.yml, which commits the updated file
 * back to the repo. That accumulating file is the permanent archive — the whole
 * point of this project, since renshuu itself doesn't retain the daily series.
 *
 * Locally:
 *   npm run snapshot            # write the snapshot
 *   npm run snapshot -- --dry-run   # print what would be written, change nothing
 *
 * Needs RENSHUU_API_KEY, from `.env` locally or the repo secret in CI.
 *
 *
 * ## Why the timezone handling below isn't over-engineering
 *
 * `studied.today_*` resets at midnight in *renshuu's* idea of your day. GitHub
 * Actions runners are on UTC. Get this wrong and the archive is quietly
 * garbage: a cron at 00:00 UTC is 02:00 in Berlin, so it would capture a day
 * that is two hours old and record ~0 terms studied for every single day, while
 * the day that actually just ended is never captured at all.
 *
 * So: date-stamp entries in the study timezone, and schedule the cron to land
 * shortly *before* local midnight, when the day is as complete as it will get.
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { createRenshuuClient, RenshuuApiError } from '../src/api/renshuu.ts'
import { BADGE_THEMES, renderBadge } from './badge.ts'
import type { BadgeThemeName } from './badge.ts'
import { mergeSnapshot } from '../src/lib/archive.ts'
import { fillUnobservedDays } from '../src/lib/backfill.ts'
import { DEFAULT_DAY_START_HOUR, studyDate } from '../src/lib/studyDay.ts'
import { HISTORY_VERSION } from '../src/types/history.ts'
import type {
  DailySnapshot,
  History,
  ScheduleSnapshot,
} from '../src/types/history.ts'
import type { RenshuuProfile, RenshuuSchedule } from '../src/types/renshuu.ts'

/** Resolve paths relative to this file, so the script works from any cwd. */
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/**
 * The archive lives under `public/` rather than a top-level `data/`.
 *
 * Vite only ships two kinds of file to the built site: modules that something
 * imports, and the contents of `public/`. Importing the archive would bundle it
 * into the JavaScript, which gets worse every day it grows. Putting it in
 * `public/` means it's copied to `dist/` untouched and the dashboard can fetch
 * it at runtime as `<base>/data/history.json` — one small JSON request, no
 * effect on bundle size.
 */
const HISTORY_PATH = resolve(projectRoot, 'public/data/history.json')

/**
 * Where the embeddable badges are written.
 *
 * Two files rather than one because GitHub renders README images through a
 * caching proxy where CSS media queries inside an SVG are unreliable. Shipping
 * a light and a dark file and selecting between them with a <picture> element
 * is the approach GitHub actually documents.
 */
const BADGE_PATHS: Record<BadgeThemeName, string> = {
  light: resolve(projectRoot, 'public/badge-light.svg'),
  dark: resolve(projectRoot, 'public/badge-dark.svg'),
}

/**
 * Timezone whose midnight defines a "study day".
 *
 * Override with SNAPSHOT_TIMEZONE if you move or if your renshuu account is set
 * to a different zone. Must match renshuu's own reset boundary, otherwise
 * today's counts get filed under the wrong date.
 */
const TIMEZONE = process.env.SNAPSHOT_TIMEZONE ?? 'Europe/Berlin'

/**
 * Local hour at which renshuu rolls over to a new study day.
 *
 * Observed to be midnight. renshuu has a 03:00 day-change setting and this was
 * briefly set to 3 on that basis, which corrupted two days of the archive —
 * whatever that setting governs, it is not the `today_*` counters.
 *
 * Override with SNAPSHOT_DAY_START_HOUR. The attribution logic lives in
 * src/lib/studyDay.ts, and the guard that stops a wrong value here destroying
 * data lives in src/lib/archive.ts. Both are unit tested.
 */
const DAY_START_HOUR = Number(
  process.env.SNAPSHOT_DAY_START_HOUR ?? DEFAULT_DAY_START_HOUR,
)

/** Converts one API schedule into the leaner archive form. */
function toScheduleSnapshot(schedule: RenshuuSchedule): ScheduleSnapshot {
  return {
    id: schedule.id,
    name: schedule.name,
    booktype: schedule.booktype,
    // The API uses 0/1; a real boolean is friendlier to read and to chart.
    isFrozen: schedule.is_frozen === 1,
    studiedCount: schedule.terms.studied_count,
    totalCount: schedule.terms.total_count,
    newToday: schedule.new_terms.today_count,
    newThisWeek: schedule.new_terms.rolling_week_count,
    dueToday: schedule.today.review,
    // `upcoming` is deliberately dropped — see src/types/history.ts.
  }
}

/** Builds a full day's entry from the two API responses. */
function buildSnapshot(
  profile: RenshuuProfile,
  schedules: RenshuuSchedule[],
  date: string,
  capturedAt: Date,
): DailySnapshot {
  const studied = profile.studied
  const levels = profile.level_progress_percs

  return {
    date,
    capturedAt: capturedAt.toISOString(),
    adventureLevel: profile.adventure_level,
    studiedToday: {
      all: studied.today_all,
      vocab: studied.today_vocab,
      kanji: studied.today_kanji,
      grammar: studied.today_grammar,
      sent: studied.today_sent,
      conj: studied.today_conj,
      aconj: studied.today_aconj,
    },
    studiedTotal: {
      all: studied.total,
      vocab: studied.total_vocab,
      kanji: studied.total_kanji,
      grammar: studied.total_grammar,
      sent: studied.total_sent,
    },
    jlptProgress: {
      vocab: levels.vocab,
      kanji: levels.kanji,
      grammar: levels.grammar,
      sent: levels.sent,
    },
    // Only the day-streak is archived. The correct-answers streak is a
    // within-session number that says little a day later.
    dayStreaks: {
      vocab: profile.streaks.vocab.days_studied_in_a_row,
      kanji: profile.streaks.kanji.days_studied_in_a_row,
      grammar: profile.streaks.grammar.days_studied_in_a_row,
      sent: profile.streaks.sent.days_studied_in_a_row,
      conj: profile.streaks.conj.days_studied_in_a_row,
      aconj: profile.streaks.aconj.days_studied_in_a_row,
    },
    schedules: schedules.map(toScheduleSnapshot),
  }
}

/**
 * Reads the existing archive, or returns an empty one on first run.
 *
 * A missing file is normal (day one). A *corrupt* file is not, and throws
 * rather than being silently replaced — overwriting would destroy exactly the
 * history this project exists to preserve.
 */
async function readHistory(): Promise<History> {
  let raw: string
  try {
    raw = await readFile(HISTORY_PATH, 'utf8')
  } catch (error) {
    const isMissing =
      error instanceof Error && 'code' in error && error.code === 'ENOENT'
    if (isMissing) {
      console.log('No history file yet — starting a new archive.')
      return { version: HISTORY_VERSION, snapshots: [] }
    }
    throw error
  }

  let parsed: History
  try {
    // Strip a leading byte-order mark. We never write one, but a Windows editor
    // (Notepad, PowerShell's Set-Content) will happily add one if the file is
    // ever touched by hand — and JSON.parse rejects it, which would otherwise
    // block every future snapshot until someone worked out why.
    parsed = JSON.parse(raw.replace(/^﻿/, '')) as History
  } catch (cause) {
    throw new Error(
      `${HISTORY_PATH} exists but is not valid JSON. Refusing to overwrite it — ` +
        `fix or restore the file first. (${String(cause)})`,
    )
  }

  if (!Array.isArray(parsed.snapshots)) {
    throw new Error(
      `${HISTORY_PATH} is missing a "snapshots" array. Refusing to overwrite it.`,
    )
  }

  return parsed
}

// Merge logic lives in src/lib/archive.ts, where it is unit tested — it is the
// one place a run can destroy data rather than merely record it badly.

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const apiKey = process.env.RENSHUU_API_KEY

  if (!apiKey) {
    console.error('RENSHUU_API_KEY is not set.')
    console.error('Locally: copy .env.example to .env and add your key.')
    console.error('In CI: set the RENSHUU_API_KEY repository secret.')
    process.exit(1)
  }

  const capturedAt = new Date()
  const date = studyDate(capturedAt, TIMEZONE, DAY_START_HOUR)
  console.log(
    `Snapshot for study day ${date} ` +
      `(timezone ${TIMEZONE}, day starts at ${DAY_START_HOUR}:00)`,
  )

  const client = createRenshuuClient(apiKey)

  // Fetch both endpoints together — they're independent, so there's no reason
  // to wait for one before starting the other.
  const [profile, scheduleList] = await Promise.all([
    client.getProfile(),
    client.getSchedules(),
  ])

  const snapshot = buildSnapshot(
    profile,
    scheduleList.schedules,
    date,
    capturedAt,
  )

  console.log(
    `  level ${snapshot.adventureLevel}, ` +
      `${snapshot.studiedToday.all} studied today, ` +
      `${snapshot.studiedTotal.all} lifetime, ` +
      `${snapshot.schedules.length} schedules`,
  )

  const history = await readHistory()
  const { snapshots, action } = mergeSnapshot(history.snapshots, snapshot)

  // A day the runs missed entirely records a zero it did not earn. Where
  // renshuu's streak proves otherwise, fill it in — see src/lib/backfill.ts.
  // This runs on every snapshot because yesterday only becomes judgeable once
  // today exists to corroborate it.
  const { snapshots: healed, filled } = fillUnobservedDays(snapshots)
  for (const date of filled) {
    const day = healed.find((s) => s.date === date)
    console.log(
      `Filled ${date}: never observed, but the streak shows it was studied. ` +
        `Estimated ${day?.studiedToday.all}.`,
    )
  }

  const updated = { version: HISTORY_VERSION, snapshots: healed }

  if (dryRun) {
    console.log(`\n--dry-run: nothing written. Merge action: ${action}.`)
    console.log(JSON.stringify(snapshot, null, 2))
    return
  }

  if (action === 'unchanged' && filled.length === 0) {
    // Nothing studied since the last run in this window. Leave the file alone
    // so the workflow sees a clean tree and skips the commit and the redeploy.
    console.log(`No change since the last run — ${date} left as it was.`)
    return
  }

  if (action === 'rejected-lower' && filled.length === 0) {
    // The counters have reset, so this reading belongs to a day other than the
    // one it was labelled with. Refusing it protects a completed day; the next
    // run, on the far side of the boundary, will file it correctly.
    const stored = snapshots.find((s) => s.date === date)
    console.log(
      `Refused: read ${snapshot.studiedToday.all} studied for ${date}, but ` +
        `${stored?.studiedToday.all} is already recorded. The counter has ` +
        `reset, so this reading is not for ${date}. Nothing written.`,
    )
    return
  }

  // Pretty-printed with a trailing newline: this file is committed daily, so
  // readable one-value-per-line diffs are worth the extra bytes.
  const contents = `${JSON.stringify(updated, null, 2)}\n`
  await mkdir(dirname(HISTORY_PATH), { recursive: true })
  await writeFile(HISTORY_PATH, contents, 'utf8')

  console.log(
    action === 'replaced' || action === 'appended'
      ? `${action === 'replaced' ? 'Updated' : 'Appended'} ${date} ` +
          `(${healed.length} days archived).`
      : `Filled ${filled.length} earlier day(s); ${date} itself unchanged.`,
  )

  // Regenerate the badges from the archive we just wrote, so the embeddable
  // image can never disagree with the dashboard.
  for (const name of Object.keys(BADGE_THEMES) as BadgeThemeName[]) {
    await writeFile(
      BADGE_PATHS[name],
      `${renderBadge(updated, name)}\n`,
      'utf8',
    )
  }
  console.log('Wrote badge-light.svg and badge-dark.svg.')
}

main().catch((error: unknown) => {
  if (error instanceof RenshuuApiError) {
    console.error(`\nAPI request failed: ${error.message}`)
    if (error.body) console.error(`Response body: ${error.body}`)
  } else {
    console.error('\nSnapshot failed:', error)
  }
  process.exit(1)
})
