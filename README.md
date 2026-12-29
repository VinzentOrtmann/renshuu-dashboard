# Renshuu Dashboard

A personal Japanese-learning dashboard built on the
[Renshuu](https://app.renshuu.org) API.

**[View the dashboard →](https://vinzentortmann.github.io/renshuu-dashboard/)**

[![Renshuu progress](https://vinzentortmann.github.io/renshuu-dashboard/badge-light.svg)](https://vinzentortmann.github.io/renshuu-dashboard/)

## Why this exists, and not just Renshuu's stats page

Renshuu already shows level and XP, a study heatmap, and accuracy graphs. This
project deliberately doesn't re-implement any of that. It does three things
Renshuu can't:

### 1. A permanent archive

Renshuu's API exposes today's study counts and lifetime totals — but nothing
historical. There is no endpoint that answers "what did I do on 3 March". Ask it
tomorrow and today's numbers are simply gone.

So a GitHub Action snapshots the API every night and commits the result to
[`public/data/history.json`](public/data/history.json). That file is the archive,
and it only exists because something writes it down daily. Every chart here is
derived from data that Renshuu itself no longer has.

### 2. Cross-metric analysis

Renshuu tells you that you're 21% through N3 vocabulary. It doesn't tell you how
fast that number is moving, or when it lands on 100 — because working that out
needs the daily series it doesn't keep.

[`src/lib/projections.ts`](src/lib/projections.ts) fits a least-squares line over
a trailing 30-day window and projects each JLPT level to completion, with a date
range derived from the fit's own uncertainty. The same pace maths drives a
side-by-side comparison of kanji vs. vocabulary vs. grammar vs. sentences, which
Renshuu presents only as separate, unrelated screens.

### 3. A kanji wall

[`kanji.html`](https://vinzentortmann.github.io/renshuu-dashboard/kanji.html)
shows every kanji in the study schedules — 660 of them — shaded by mastery and
filterable by JLPT level. Renshuu can tell you a percentage; this shows you
*which* characters make up the gap, because unstudied kanji are drawn alongside
studied ones rather than omitted.

Refreshed weekly rather than with each snapshot: mastery moves slowly and the
file is two orders of magnitude larger than the daily archive.

Coverage is exactly the schedules that exist in Renshuu — currently N5, N4 and
N3 complete, plus whatever N1/N2 characters appear in the mining deck. Renshuu
has no endpoint that hands over a global dictionary, so adding N2 or N1 means
adding those schedules in Renshuu.

### 4. A public, embeddable badge

Renshuu's stats live behind a login. The badge above is a static SVG, regenerated
nightly, that renders anywhere — a GitHub profile, a personal site, a README.

### 5. Writing worksheets

[`worksheet.html`](https://vinzentortmann.github.io/renshuu-dashboard/worksheet.html)
makes printable tracing sheets, fixing the limits of Renshuu's own creator:
multi-kanji words go in connected boxes at any box size, the sheet runs onto
as many pages as it needs, and the last page is filled out instead of left
half-empty. Typing a word builds its practice group: `緊張` gives 緊, 張 and
緊張, kept together on one page but sharing it with other groups, and a kanji
already practised earlier on the sheet
is skipped. A line of `---` also starts a new page, and each page group is
filled out on its own. Each character gets a stroke-order build-up row — once
per page group, so a word doesn't repeat the stroke order of the kanji above
it — and each word a
meaning-and-reading line, and the kanji wall can hand its current filter
straight to a sheet.

Labels come from your own Renshuu data — the kanji collection, and a weekly
collection of the words in your vocabulary schedules (`public/data/vocab.json`,
first sense only, trimmed to what fits on one printed line) — so they read the
way Renshuu shows them. A word outside your schedules falls back to the meaning
of each of its kanji.

Kanji outside your kanji decks — 929 of the 1,615 kanji in your vocabulary —
fall back to [KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project)
(EDRDG, CC BY-SA 4.0), extracted into
[`public/data/kanjidic/`](public/data/kanjidic/) by `npm run kanjidic`. Your
Renshuu data is always used first. The two agree closely: the first meaning
matches Renshuu's on 685 of 687 kanji, since Renshuu appears to draw its kanji
meanings from the same dictionary.

The PDF comes from the browser's Print → Save as PDF, so the output is vector
and no Japanese font has to ship inside the site. Tracing uses
[Klee One](https://fonts.google.com/specimen/Klee+One), a textbook-style font,
because gothic fonts draw some shapes differently from handwriting.

Stroke order comes from [KanjiVG](https://kanjivg.tagaini.net) by Ulrich Apel
(CC BY-SA 3.0), extracted from a pinned release into
[`public/data/strokes/`](public/data/strokes/) by `npm run strokes`. Those files
are a derivative and carry KanjiVG's licence — see the LICENSE file there; the
rest of this repository is not covered by it. Because this site publishes that
data, it credits KanjiVG here, in that LICENSE file, and on the worksheet page.
Printed sheets carry the credit only if you tick the option: sheets printed for
your own use don't need it, but turn it on before sharing a PDF. The data is served from here
rather than a CDN because jsDelivr rejects the KanjiVG repository as over its
size limit and returns 403 for characters it hasn't already cached.

### 6. Kanji path

[`kanji-path.html`](https://vinzentortmann.github.io/renshuu-dashboard/kanji-path.html)
is a WaniKani-style course for the 1,026 kyōiku and 1,110 further jōyō kanji,
in 72 levels of 30 following Japanese school-grade order. Each level first
teaches the components its kanji are built from — 亻 person, 木 tree — and a
kanji unlocks only once its components reach Guru, so 休 is learned as
"person + tree" rather than as six arbitrary strokes. Reviews run on WaniKani's
intervals (4 hours up to 4 months, then Burned). Answer by revealing the card
and grading yourself, or by typing: readings take kana or romaji (けい, kei and
kyu for きゅう all pass, but けい never passes for け), meanings forgive a typo
and ask again instead of marking it wrong, and ignore what shouldn't decide an
answer (case, punctuation, a leading "to be" or article, and "3" for "three")
while still telling a wrong number from a slip, and a kanji asks for both its
meaning and a reading. Every answer, right or wrong, shows the entry and the other
spellings that would have counted, so 休 tells you キュウ, やすむ and やす all
pass. A mistype needn't cost four days: a revealed wrong
answer offers "I was right", and the last answer of either mode can be flipped
between right and wrong, which reschedules the item from how it stood before
that answer. Browse any level, or search by character, meaning,
component name or reading. A pace setting shortens the four Apprentice waits — Fast (2, 4, 8,
23 hours) roughly halves the time per level — or takes your own; switching
reschedules waiting reviews too. Level up at 90% of a level's kanji at Guru, or
skip ahead to where you already are. A kanji card also shows its stroke order and up to five words from
your own Renshuu vocabulary that use it.

It teaches words too, as WaniKani does: 2,707 of them, taken from your own
renshuu vocabulary rather than a general dictionary, about three per kanji and
shortest first (休み before 休憩). A word unlocks once every kanji in it reaches
Guru, and asks for its meaning and its one reading — which is what settles
whether 生 is せい or なま here. Words never gate a level, and the whole of
vocabulary can be switched off in the settings. 690 kanji have no word, since
your schedules don't cover them.

Progress is saved in this browser only — no account, nothing leaves your
computer — so export a backup from the settings now and then.

The course is built by `npm run course` from
[KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project) (meanings,
readings, grade, frequency) and [KRADFILE](https://www.edrdg.org/krad/kradinf.html)
(components), both EDRDG, CC BY-SA 4.0; see
[`public/data/course.LICENSE`](public/data/course.LICENSE). KRADFILE lists every
part down to single strokes, so the script keeps only the direct parts of each
kanji, and swaps its stand-in characters for the shape actually written
(KRADFILE writes the 亻 in 休 as 化). Component names are KANJIDIC meanings, overridden by
hand where a component has no kanji meaning of its own.

## What it does not claim

The dashboard is careful about the difference between *no data* and *zero*:

- A day the archive never captured is drawn as an **outline** in the heatmap; a
  day with genuinely no study is the lowest step of the colour ramp. Since the
  archive starts the day it was first run, most of the grid is honestly unknown.
- A projection is **refused** rather than guessed when there are fewer than five
  days of history, or when the trend is flat. A straight line through two points
  is exact by construction and means nothing.
- **Some levels can never reach 100%,** and are treated as finished when they
  reach the figure they actually can. Renshuu's N5 sentence deck contains 17 set
  phrases — はじめまして, ありがとう！ — whose "Structure" quiz can't be generated,
  because a fixed greeting has no structure to analyse. They stay in the
  denominator forever, capping that level at 97%. Projecting toward 100 would
  produce a date that never arrives.
- Per-schedule term counts sum higher than the lifetime total, because a term in
  two schedules is counted in both. The UI says so rather than quietly picking
  one number.
- Renshuu files hiragana and katakana under `booktype: vocab`, so kana inflate
  the vocabulary figures. Flagged in the UI rather than silently subtracted —
  removing them would make these numbers disagree with Renshuu's own.

## How it works

```
GitHub Action (cron, hourly + clusters at local 23:xx and 03:xx)
  └─ scripts/snapshot.ts   fetches /v1/profile and /v1/schedule
       ├─ upserts a dated entry into public/data/history.json
       └─ regenerates public/badge-{light,dark}.svg
            └─ commits both, then calls the deploy workflow
                 └─ the React app fetches that static JSON at runtime
```

No backend. The deployed site is static files; the only moving part is the
nightly Action.

### Notes on the pipeline

Two things about it are non-obvious and worth preserving:

- **Snapshots are attributed to a study day in local time, not UTC.** Renshuu's
  `today_*` counters reset at local midnight while Actions runners are on UTC.
  [`src/lib/studyDay.ts`](src/lib/studyDay.ts) handles this and is unit tested —
  these few lines have been wrong twice, and both times the data looked
  plausible until a number was noticed by eye.
- **A later reading may never lower a day's count.** Within one day the counter
  only climbs, so a smaller number means it has reset and the reading belongs to
  a different day. [`src/lib/archive.ts`](src/lib/archive.ts) refuses it. This
  guard exists because a run captured at 00:40 once overwrote a completed day
  with zero, destroying it; correctness no longer depends on getting the day
  boundary exactly right.
- **It runs hourly, and repeatedly in the last hour of the day.** A day is only
  as complete as its last capture before midnight, and everything after that is
  lost permanently. "Hourly" turned out to be a request rather than a promise:
  GitHub actually fires it four to eight times a day, which on 13 October 2026
  left a 21:33 reading standing as the whole of a Tuesday that had an evening
  session in it. Extra crons now cluster at 23:05, 23:20, 23:35 and 23:47 local
  — individual runs get dropped, four in a row rarely do — with a second
  cluster just after 03:00. Runs that find nothing new write nothing, so quiet
  hours cost no commit and no redeploy.
- **Two different day boundaries.** The `today_*` counters reset at local
  midnight; renshuu's own 03:00 schedule refresh governs when reviews come due,
  which is a separate thing. Assuming they were the same, and setting the
  snapshot's day start to 03:00 on that basis, corrupted two days of the
  archive. The evidence for midnight is in the archive itself: on 3 August 2026
  a run at 21:58 local read 255, and the next at 00:40 read 0.
- **A day can hold an estimate, and fills itself in.** GitHub runs the workflow
  about five times a day against the thirty-six it is asked to, and drops the
  late-evening attempts most often, since that is the middle of its busiest
  hours: over 56 days the 22:00-23:00 local window fired on 45% of them. A
  session after the last run of the day therefore leaves a zero, which is a
  claim the data elsewhere contradicts — renshuu's day-streak resets when a day
  is missed, so a streak that climbs across a zero day proves the day was
  studied and the archive was simply not looking. Each snapshot run checks for
  that and fills those days with the median of comparable nearby days, marked
  `source: "estimate"` with a note. Without the streak's corroboration a zero
  stays a zero: see [`src/lib/backfill.ts`](src/lib/backfill.ts). Nothing renders that flag — one filled-in day moves no total worth
  caring about, and marking it up cluttered the heatmap for a distinction that
  only matters when you go looking. It lives in the file so the answer to "why
  is this number 86" is written down.
- **The snapshot workflow calls the deploy workflow explicitly.** GitHub does not
  fire workflows for pushes made with the built-in `GITHUB_TOKEN`. Relying on
  `on: push` would mean the archive grew daily while the deployed site silently
  stayed frozen at day one.

## Tech stack

- React 19 + TypeScript, bundled with Vite
- Tailwind CSS v4, configured from CSS — there is no `tailwind.config.js`
- Recharts for the line and bar charts; the heatmap and badge are hand-written
- Node's built-in test runner — no test framework dependency

## Local development

```bash
npm install
npm run dev
```

| Script              | What it does                                    |
| ------------------- | ----------------------------------------------- |
| `npm run dev`       | Dev server with hot reload                      |
| `npm run build`     | Type-check, then produce a production `dist/`   |
| `npm run preview`   | Serve the built `dist/` locally                 |
| `npm test`          | Run the projection unit tests                   |
| `npm run lint`      | Lint with oxlint                                |
| `npm run snapshot`  | Fetch and archive today (`-- --dry-run` to peek) |
| `npm run kanji`     | Rebuild the kanji wall's data                   |
| `npm run ceilings`  | Recompute the reachable maximum per JLPT level  |
| `npm run vocab`     | Rebuild word readings and meanings for labels   |
| `npm run strokes`   | Rebuild stroke-order data from KanjiVG          |
| `npm run kanjidic`  | Rebuild fallback kanji labels from KANJIDIC2    |
| `npm run course`    | Rebuild the Kanji path course data              |
| `npm run check-api` | Verify the API types against your real account  |

### API access

The Renshuu API needs a key, from **Tools → Renshuu API** in Renshuu's menu.
Copy `.env.example` to `.env` and paste it in — `.env` is gitignored, and CI gets
the same value from the `RENSHUU_API_KEY` repository secret.

`npm run check-api` confirms the live API still matches
[`src/types/renshuu.ts`](src/types/renshuu.ts). Worth running before trusting a
field: the types were written from Renshuu's OpenAPI spec, which hasn't been
updated since mid-2024 and omits several fields the server actually sends —
including the lifetime totals and the per-schedule `booktype` this project
depends on.

## Using the badge

```markdown
[![Renshuu progress](https://vinzentortmann.github.io/renshuu-dashboard/badge-light.svg)](https://vinzentortmann.github.io/renshuu-dashboard/)
```

Theme-aware version, which GitHub honours:

```html
<a href="https://vinzentortmann.github.io/renshuu-dashboard/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://vinzentortmann.github.io/renshuu-dashboard/badge-dark.svg">
    <img alt="Renshuu progress" src="https://vinzentortmann.github.io/renshuu-dashboard/badge-light.svg">
  </picture>
</a>
```

To put it on a GitHub profile, paste that into the README of a repository named
after your username.

The badge is a static image with the numbers baked in, because GitHub strips
scripts and iframes from READMEs — nothing that executes can run there. Note
that GitHub serves README images through a caching proxy, so the badge can trail
the archive by a few hours there; on your own site it updates as soon as the
deploy finishes.

## Deployment

Pushing to `main` builds and publishes to GitHub Pages via
[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). One-time repo
setup: **Settings → Pages → Build and deployment → Source: GitHub Actions**, and
add `RENSHUU_API_KEY` under **Settings → Secrets and variables → Actions**.

`vite.config.ts` sets `base: '/renshuu-dashboard/'`, so the site expects to be
served from `https://<username>.github.io/renshuu-dashboard/`. Renaming the repo
means updating that value too.
