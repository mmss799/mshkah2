# ARCHITECTURE.md — Mishkah (مشكاة)

Last updated: end of Phase 4 (Polish, Smart Refresh Banner, QA Pass — final
planned phase). Section 11 is the Phase 4 addendum; Sections 1–10 are prior
phases' write-ups and are left as-is below since they're an accurate history
of those phases' decisions — check each section's own scope before assuming
it reflects the current state.

This file is the map for any future Claude Code session working on this
project (Phase 5+ / final cleanup, if pursued). Read this before touching
code. It's also meant to be readable by the operator at a high level — the
"For the operator" notes below skip the technical detail.

---

## 1. What kind of project this is

**Mishkah is a hand-authored static PWA — plain HTML/CSS/JS with native ES
modules, no build step, no bundler, no framework.**

This was a deliberate choice for this Phase 1 session, not the original
plan. The spec's phrasing ("Claude Code session") suggested a typical
npm/Vite/React toolchain, but this sandbox has no network access and no
locally cached copy of Vite, React tooling, or any npm registry — `npm
install` and `npm create vite` both fail immediately. Rather than blocking
on that, the app was built as a framework-free static site that:
- Runs by opening `index.html` (or serving the folder statically) with
  zero build step, so nothing about "no bundler was available in this
  sandbox" leaks into how the operator runs the app.
- Is arguably a *better* fit for an offline-first PWA than a heavier
  framework would be — smaller payload, trivial service-worker caching,
  no hydration complexity.
- Uses native browser ES modules (`<script type="module">`, `import`)
  instead of a bundler. This is well-supported on any modern
  phone/desktop browser and works completely offline once cached.

**For the operator:** you do not need Node.js, npm, or any install step to
run or test this app. Serve the `mishkah/` folder with any static file
server (or open `index.html` directly for a quick look, though installing
as a PWA requires serving over http/https, even locally) and it works.

**Open question for the next session:** if a future phase's operator
*does* have npm/Vite available in their environment, they could choose to
port this to a bundler-based setup — but there is no forcing reason to; the
current structure already satisfies every Phase 1 constraint. Don't
migrate frameworks without a concrete reason (e.g. Phase 2's Reader or
Search needs something this structure can't support), and if you do,
carry over the CSS token files verbatim and re-verify offline behavior
with the same airplane-mode test described below.

---

## 2. Folder structure

```
mishkah/
├── index.html              # Single HTML entry point
├── manifest.json            # PWA manifest
├── sw.js                     # Service worker (offline caching)
├── icons/                    # App icons (192/512/maskable — placeholder art)
├── css/
│   ├── tokens.css            # Color/spacing/motion tokens, verbatim from spec
│   ├── components.css        # Component library (.card, .portal, .nb, etc.)
│   ├── base.css               # Resets, RTL base rules, header/layout scaffolding
│   ├── home.css                # Home-screen-specific layout
│   └── drawer.css              # Side drawer layout
├── js/
│   ├── main.js                 # App bootstrap — wires shell + router + screens
│   ├── router.js                # Minimal hash router (5 tabs)
│   ├── state/
│   │   ├── context.js           # THE contextual scoping primitive (read this first)
│   │   ├── theme.js              # Dark/light toggle (localStorage)
│   │   └── storage.js             # IndexedDB UserData (reading progress, pins, settings)
│   ├── data/
│   │   └── content.js             # Loads bundled JSON content, special-occasions heuristic
│   ├── components/
│   │   ├── AppHeader.js            # Sticky header, context-aware title, theme toggle
│   │   ├── BottomNav.js             # 5-tab bottom nav
│   │   ├── Drawer.js                 # Hamburger side drawer
│   │   └── ProgressRing.js            # SVG progress ring per spec
│   ├── screens/
│   │   ├── Home.js                    # Main Phase 1 deliverable
│   │   └── StubScreen.js               # Generic "قيد التطوير" placeholder
│   └── utils/
│       └── icons.js                     # Local hand-authored icon set (Lucide-style, no CDN)
├── data/
│   ├── entries.json           # 749 canonical entries, app-ready shape (generated)
│   ├── categories.json         # 6 categories + uncategorized bucket, with counts (generated)
│   └── books.json                # 12 books with entry counts (generated)
├── scripts/
│   └── build-data.py            # Regenerates the 3 files above from canonical_entries.json
└── canonical_entries.json      # NOT present in this build (see note below) — the
                                  # operator's Phase 0.5 output; scripts/build-data.py
                                  # expects a copy of it either at the project root
                                  # or passed as an explicit path argument.
```

**Note on `canonical_entries.json`:** the file itself is 12MB of raw
Phase 0.5 output and is not needed at runtime (only `data/entries.json`,
the already-transformed output, is loaded by the app). It's listed above
because `scripts/build-data.py` needs a copy of it to regenerate
`data/*.json` whenever Phase 0.5 re-runs. Keep it out of the deployed app
bundle; it's a build-time input only.

---

## 3. Contextual Scoping — the architectural backbone

**File: `js/state/context.js`.** This is the single most important file
in the codebase and the first thing to read before changing anything about
navigation, theming, search, or favorites in Phase 2/3.

There is exactly one context value at any time:
```js
{ kind: 'global' }              // default, no category/book selected
{ kind: 'category', id: 'ziyara' }   // inside a top-level category
{ kind: 'book', id: 'mafatih-jinan' }  // inside one of the 12 books
```

- `enterCategory(id)` / `enterBook(id)` / `exitContext()` are the only
  three functions that change it.
- Changing it synchronously sets `document.documentElement`'s
  `[data-section]` attribute, which is what every CSS accent variable
  (`--ac`, `--acR`) resolves against — see `css/tokens.css`. This is how
  "enter a category → whole app re-themes" is implemented: **one DOM
  attribute change, zero per-component theming logic.**
- Every component that needs to know the current context calls
  `getContext()` or subscribes via `subscribe(fn)` — nothing passes
  context down as a prop through multiple layers, and there is no second
  copy of this state anywhere else in the app. `AppHeader.js` and
  `Drawer.js` both subscribe this way; Phase 2/3's Search and Favorites
  screens should do the same rather than re-deriving context themselves.
- Book context uses a shared neutral "books" `--ac` (see
  `[data-section="books"]` in `tokens.css`), not a category accent, per
  spec. The uncategorized bucket reuses the same neutral family for the
  same "don't imply meaning that isn't confirmed yet" reason.

**This was verified end-to-end, not just structurally**: tapping a
category tile changes `data-section`, re-colors portal tiles/header/active
states, enables the drawer's Exit Context button, and Exit Context
correctly returns to `global` — all confirmed via a headless-browser test
pass during this session (see "Testing performed" below).

---

## 4. Stable Entry Identity

**Files: `scripts/build-data.py` (`stable_key()`), `js/state/storage.js`.**

Per `06-data-model.md`, the sequential `entry_XXXX` id Phase 0.5 assigns is
**not stable** across re-runs of the dedup pipeline (e.g. once the
remaining books are added). Every entry gets a second identifier,
`stableKey`, computed once at data-build time:

```python
stable_key = sha1(sorted(mergedFromSectionIds).join('|'))  # sk_xxxxxxxxxxxxxxxx
# falls back to sha1(normalized canonicalBodyText) if mergedFromSectionIds
# is ever empty (defensive; not observed in the current 749-entry dataset)
```

`mergedFromSectionIds` reference the original per-book source sections
Phase 0.5 merged together, and are inherently more stable than a freshly
assigned sequence number — this matches the spec's own suggested approach.

**All `UserData` in `js/state/storage.js` (IndexedDB) is keyed by
`stableKey`, never by `id`.** Verified during this session: setting
reading progress against a `stableKey`, reloading the entire app, and
confirming the Resume Reading section on Home still resolves and displays
it correctly.

`id` (the sequential id) is still used for in-session routing only (e.g. a
future `#/entry/entry_0123` reader route) — it's fine there because it's
ephemeral per-build, exactly as the spec allows.

**When Phase 0.5 re-runs with more books:** re-run
`scripts/build-data.py` against the new `canonical_entries.json`. As long
as `mergedFromSectionIds` values are themselves stable (they should be,
since they reference the original per-book sections, not the merge
output), `stableKey` values will be unchanged for unaffected entries, and
existing users' `readingProgress`/pinned shortcuts will still resolve to
the right entry even if its `id` shifted.

---

## 5. Data pipeline & discrepancies from the spec (read before Phase 2)

`scripts/build-data.py` transforms Phase 0.5's `canonical_entries.json`
(749 entries) into `data/entries.json` + `data/categories.json` +
`data/books.json`, which is what the app actually loads.

**Discrepancies found between the spec and the actual data — flagged
rather than silently reshaped, per the Phase 1 prompt's instruction:**

1. **`taskMetadata` / Hijri tagging does not exist in the data at all.**
   `06-data-model.md` describes a `taskMetadata` field (recurrence,
   hijriTrigger, isSpecialOccasion) on relevant entries. The actual
   `canonical_entries.json` has no such field anywhere — Phase 0.5 did
   not populate it. This directly affects two Home-screen features:
   - **Today's Summary Widget** currently shows a static placeholder
     ("أعمال اليوم — قريبًا في المرحلة القادمة") instead of a real task
     count, because there is no task data to summarize yet. Tapping it
     still correctly navigates to the Today's Tasks tab.
   - **Special Occasions section ("أعمال مناسبات")** cannot use the
     spec's intended `isSpecialOccasion` flag (it doesn't exist), so
     Phase 1 substitutes a **conservative title-keyword heuristic**
     (`getSpecialOccasionEntries()` in `js/data/content.js` — matches
     titles containing رمضان، ليلة القدر، عرفة، الغدير، عاشوراء، etc.)
     to populate a first version of this section (currently surfaces 99
     of 749 entries this way). This is explicitly a placeholder — flagged
     in code comments too. **Phase 3, which owns the real Hijri
     calendar + task pipeline, should replace this heuristic with a real
     `taskMetadata.isSpecialOccasion` lookup once that data exists.**
   - This is a data-pipeline gap from Phase 0.5, not a Phase 1 shortcut —
     recommend the operator loop back to whichever Phase 0.5 process
     produces `canonical_entries.json` and confirm whether task/Hijri
     metadata extraction was intentionally deferred or simply missed.

2. **Category name spelling: "تعقيب" (singular) vs. spec's "تعقيبات"
   (plural).** The data uses `"category": "تعقيب"` (10 entries);
   `00-overview.md` Section 3's confirmed taxonomy list writes
   "تعقيبات". Both clearly refer to the same category (Ta'qibat). Mapped
   to the same internal id (`taaqib`); the UI displays the spec's plural
   form ("تعقيبات") since that's the document explicitly marked as the
   operator-confirmed final taxonomy. Flagging in case the singular form
   in the data was actually intentional and the UI should match it
   instead — a one-line change in `scripts/build-data.py`
   (`CATEGORY_LABEL_MAP`) if so.

3. **`categoryTagsSeen` / `categoryDisagreementAcrossSources`** exist in
   the raw data (metadata about how confidently Phase 0.5 assigned a
   category) but aren't surfaced anywhere in the Phase 1 UI. Not required
   by this phase's scope; flagging as available data Phase 2/3 could
   choose to expose (e.g. a subtle "category uncertain" indicator) if
   useful.

4. **Everything else matched the spec's described shape closely enough
   that no reshaping was needed**: `sources[]`, `variantMarkers[]`,
   `repetitionMarkers[]`, `mergedFromSectionIds`, `isMerged` all appear
   with the expected shape and were carried through into
   `data/entries.json` as-is (variant/repetition markers aren't rendered
   yet — that's Phase 2's Reader).

**Category counts actually shipped in this build** (from the real 749-entry
dataset, not placeholders):

| Category | Count |
|---|---|
| دعاء (dua) | 282 |
| زيارة (ziyara) | 123 |
| صلاة (salat) | 85 |
| عمل (aamal) | 112 |
| مناجاة (munajat) | 17 |
| تعقيبات (taaqib) | 10 |
| غير مصنف (uncategorized) | 120 |

12 books are represented in `data/books.json`, matching the 12 books
Phase 0.5 processed (not yet the full 16 — 4 more are pending per the
spec's own note).

---

## 6. What's built vs. stub in this phase

**Fully real and working:**
- PWA shell: manifest, service worker, offline caching (verified — see
  Testing section).
- Full Misbah design token system (dark + light, all 6 category accents +
  neutral books/uncategorized accent, motion timings, radii).
- Contextual Scoping primitive (category + book context; book context is
  wired in `context.js` but there's no Books screen yet to enter one from
  — Phase 2 will call `enterBook()`).
- Bottom Navigation (5 tabs, real routing).
- Hamburger/Side Drawer: quick-jump shortcuts (real, from the 6 real
  categories + uncategorized), Exit Context button (real, correctly
  enabled/disabled). User-defined shortcuts section renders from a real
  IndexedDB store (`pinnedShortcuts`) but there's no UI yet to *add* a
  pin — it will correctly show an empty state until Phase 2/3 adds a
  "pin this" action somewhere.
- Home screen: Categories Grid (real data/counts), Special Occasions
  (heuristic — see discrepancy #1 above), Resume Reading (real IndexedDB
  read/write, verified with an actual write+reload+read cycle), Today's
  Summary Widget (real navigation, placeholder content per discrepancy
  #1).
- Stable entry identity end-to-end (verified, not just structural).

**Stub-only (as explicitly scoped for this phase):**
- Books, Search, Favorites, Today's Tasks tabs: real navigation targets,
  correctly themed via the shared shell, "قيد التطوير" placeholder body.
  **(Superseded by Phase 2 — see Section 9. Books and Search are now fully
  real; Favorites and Tasks remain stubs, now Phase 3 scope.)**

**Explicitly not attempted (correctly, per the Phase 1 prompt):** Reader,
real search index, real Favorites data model, real Hijri calendar, task
completion/streaks, Smart Refresh Banner. **Reader and the real search
index were completed in Phase 2 (Section 9); the rest remain Phase 3/4.**

---

## 7. Testing performed this session

No automated test suite was written (not requested, and premature before
Phase 2 adds more surface area worth testing). Instead, the build was
verified with a headless-browser pass (Playwright + local Chromium) that:

1. Loaded the app fresh and confirmed the Home screen renders all 7
   category/uncategorized tiles, the special-occasions strip, and the
   resume-reading empty state, with zero console errors.
2. Tapped a category tile and confirmed `[data-section]` changes, the
   header retitles, the drawer's Exit Context button becomes enabled, and
   tapping it correctly returns to global context.
3. Tapped the uncategorized tile and confirmed it resolves to the neutral
   `#8a8578` accent, not any of the 6 category colors.
4. Toggled dark/light theme, confirmed the CSS variables actually swap to
   the spec's exact hex values, and confirmed the choice persists across
   a reload (localStorage).
5. **Installed the service worker, then went fully offline
   (`context.setOffline(true)`, i.e. real airplane-mode simulation, not
   just "didn't check") and reloaded — the app fully loaded from cache
   with correct data (all 7 tiles, correct counts, current date).** This
   is the constraint that matters most in the spec and was not just
   assumed to work — it was actually exercised.
6. Wrote reading progress against a real entry's `stableKey` via
   `storage.js`, reloaded the whole app, and confirmed the Resume Reading
   section on Home correctly resolved and displayed it — proving the
   stable-identity plumbing works, not just that it compiles.
7. Navigated through all 5 bottom-nav tabs and confirmed each renders
   (Home fully; Books/Search/Favorites/Tasks as themed stubs).

**For the operator:** you don't need to re-run any of this yourself — it's
listed so a future Claude Code session (or you, if curious) knows what's
actually been checked versus what's merely written and assumed correct.

---

## 8. Open questions / assumptions for the operator

1. **App icon art is a placeholder.** `icons/*.png` are a simple
   programmatically-generated "niche/lamp" glyph (arch + dot), not real
   design work — good enough to make the PWA installable, but the
   operator likely wants real icon art before shipping. Low priority, easy
   swap later (just replace the 3 PNGs, same filenames/sizes).
2. **Arabic body/reading fonts (Noto Naskh Arabic / Amiri) are not
   vendored yet.** `index.html` declares them via `local()` only (uses the
   font if the device already has it installed, otherwise falls back to
   system serif) specifically to avoid a Google Fonts CDN dependency,
   which would have broken the "100% offline after install" constraint.
   Getting the *exact* typeface requires vendoring the actual `.woff2`
   files into a `/fonts` folder and adding `url(...)` sources to the
   `@font-face` rules in `index.html` — a self-contained, low-risk
   follow-up whenever the operator has the font files available (both are
   open-source/Google Fonts, so no licensing blocker, just a file to add).
3. **Special Occasions section uses a heuristic, not real data** — see
   discrepancy #1 in Section 5 above. Needs the operator's decision on
   whether Phase 0.5 should be extended to populate real
   `taskMetadata`/Hijri tags before Phase 3, or whether Phase 3 computes
   this itself from scratch.
4. **Category label "تعقيب" vs "تعقيبات"** — see discrepancy #2. Currently
   resolved in favor of the spec's plural form for display; flag if the
   operator wants the data's singular form instead.
5. **This is a static/vanilla-JS app, not the npm/React-style project the
   phasing plan's tooling assumptions may have implied** — see Section 1.
   No action needed unless a future session has a concrete reason to
   introduce a build step.
6. **150 pending merge-review cases and 120 uncategorized entries** are
   handled exactly per the Phase 1 fallback rule (unmerged entries stay
   separate; uncategorized entries get the neutral "غير مصنف" bucket) —
   no operator decision needed yet, this was explicitly non-blocking for
   Phase 1 per the spec.

---

## 9. Phase 2 — Books, Search, Reader (this session)

Everything scoped in `PHASE_2_PROMPT.md` was built and verified working
end-to-end in a headless browser (Playwright + Chromium), including full
regression passes after each fix. No feature was silently dropped; the one
real scope adjustment is the repetition-marker placement fallback described
in 9.3 below, which is a data-quality response, not a scope cut.

### 9.1 What was built

**Books tab** (`js/screens/Books.js`, `css/books.css`)
- Grid of all 12 books, unified neutral theme (never a per-book accent —
  `[data-section="books"]` resolves to the same neutral tone for every
  tile, per spec's explicit "16 distinct colors would be chaotic"
  rationale).
- Sort modes: custom (drag-and-drop, persisted via `storage.js`
  `settings.bookOrder`), alphabetical (`localeCompare` with the `ar`
  locale), recently-opened (derived from `readingProgress` rows, attributed
  to a book via the read entry's `sources[]`), by-category-composition
  (new `categoryBreakdown` field added to `books.json` at build time — see
  9.2).
- Tapping a book calls the Phase-1-provided `enterBook(bookId)`, then shows
  a Book Context view: that book's entries grouped by category, using the
  same accent/dot/item-bar conventions as the rest of the app.
- **Bug fixed in Phase 1 code:** the drawer's "Exit Context" button
  unconditionally called `navigate('home')` after `exitContext()`. In
  Phase 1 this was invisible (Books/Search were stubs, so there was nowhere
  else meaningful to land), but it actively broke "exit a book context
  while staying on the Books tab" — the app would yank the user to Home
  instead. Fixed in `Drawer.js` to just close the drawer; the screen
  re-renders in place via the existing `subscribeContext` mechanism.

**Advanced Search** (`js/screens/Search.js`, `js/search/searchIndex.js`,
`css/search.css`)
- Fully offline, in-memory index built once from `data/entries.json`
  (749 entries — fast enough with no precomputed index file needed).
- Two match modes: **Exact** (query words must be contiguous) and
  **Proximity** (all query words present anywhere in the entry, any
  order/distance) — both diacritic-insensitive, normalizing the query with
  the exact same regex `scripts/build-data.py` used to produce `bodyText`,
  so results line up 1:1 with the pre-normalized shipped data.
- Target selector: titles only / body only / both.
- Scope defaults to the app's current Contextual Scoping context (global/
  category/book) and can be explicitly overridden via a scope picker
  (persisted in `settings.searchScopeOverride`); the override live-updates
  if the app's underlying context changes while Search is open and no
  override is set.
- Title-match results open the Reader at the top; body-match results
  compute a real character offset (via `tokenIndexToCharOffset`, tested
  against real data) and open the Reader jumped/scrolled to that exact
  spot, with a brief highlight flash.

**Reader** (`js/screens/Reader.js` + `js/reader/*.js`, `css/reader.css`)
Built as several small composable modules per the spec's explicit
"progressive disclosure, not everything flat" instruction, rather than one
monolithic file:
- `textRenderer.js` — merges variant markers, repetition markers, and
  (if ever populated) glossary spans into one escaped-HTML pass over
  `canonicalBodyText`, plus wraps diacritic runs in `<span class="diac">`
  so the diacritic-color control has something to actually color.
- `variantPopup.js` — the ⚠ tap sheet, listing each source book's wording
  at that spot; shows the `wordLevelDiffCaveat` banner for the 8 entries
  whose word-level diff Phase 0.5 itself flagged as unreliable.
- `tasbih.js` — the floating counter widget: opens with a preset target
  when triggered from an inline repetition chip, opens with no target when
  invoked manually (header FAB), and auto-opens for entries the app
  detects as being tasbih texts themselves (see 9.3).
- `textActions.js` — selection toolbar (highlight w/ 4 colors, note, save/
  quote, share), all four wired to real IndexedDB storage (`bookmarks`/
  `notes`/`highlights` stores, new in DB v2) per the prompt's explicit
  instruction to persist these now even though the Favorites tab UI itself
  is Phase 3 scope.
- `readabilitySheet.js` — font size (14–38px), line spacing, background
  tint variant, diacritic color, end-of-text-padding toggle; all persisted
  under `settings.readerSettings`.
- Khushu Mode — single center-tap hides the reader's own header, the
  progress bar/badge, AND the shell's bottom nav (via a `body`-level class,
  since the bottom nav lives outside the Reader's own DOM subtree in
  `main.js`); a brief exit hint fades in/out so the user is never stuck.
- Scroll-based progress (numeric % + a thin fill bar) persisted through
  Phase 1's existing `readingProgress` store — no new store needed, and
  Home's "Resume Reading" cards (previously a dead click in Phase 1) now
  actually reopen the Reader at the saved position.

### 9.2 Data pipeline fixes (in `scripts/build-data.py`, data regenerated)

1. **`wordLevelDiffReliable` / `wordLevelDiffCaveat` were being silently
   dropped** when producing `data/entries.json` from
   `canonical_entries.json`, even though Phase 0.5's raw output has them
   (8 of the 17 `variantMarkers`-bearing entries are flagged unreliable).
   The Reader needs this to de-emphasize/caveat those 8 markers per spec.
   Fixed; both fields now flow through.
2. **`books.json` had no way to know a book's category composition**,
   needed for the Books tab's "sort by category" mode and category-chip
   display. Added a `categoryBreakdown: { categoryId: count }` field,
   computed at build time from the same entry-iteration loop that already
   builds the book list (not a second pass, not client-side computation).

### 9.3 Data-quality finding: `repetitionMarkers[].charOffset` is unreliable

This was investigated in depth because it directly blocks correct inline
placement of Contextual Tasbih markers, and the finding is significant
enough that it shouldn't be silently worked around without flagging it.

**What was found**, checked directly against `canonical_entries.json`
(Phase 0.5's raw output, before any Phase 1/2 processing):
- Of all 2,110 `repetitionMarkers` across 279 entries, **52% (1,107) have
  a `charOffset` that is out of bounds** for the entry's own
  `canonicalBodyText` — sometimes by a factor of 2–3x the text's actual
  length.
- Of the ~48% that are at least in-bounds, **only ~1% actually land on or
  near the real digit/count text** they're supposed to mark. The offsets
  are not simply shifted by a constant amount (a per-entry investigation
  of `entry_0006` showed the drift between expected and actual position
  growing across the entry, not staying fixed), so no simple correction
  formula fixes them.
- What **does** reliably exist in a minority of cases: some (not all) of
  Phase 0.5's source text contains a literal `"[تكرار: N]"` bracket tag at
  the point where a repetition instruction occurs (e.g. `سبعا [تكرار: 7]`).
  Scanning for these tags directly (matching on the marker's `count`, in
  order, so repeated identical counts don't collide) reliably locates
  **25.8% of all markers** — far from complete, but 100% precise where it
  hits (never a guessed/fabricated position).

**What Phase 2 does about it:** `textRenderer.js` places a repetition chip
inline **only** where a `[تكرار: N]` tag can be found and consumes that
tag from the visible text (replacing it with the tappable chip). Markers
that can't be located this way are **not** guessed at a fallback position
— consistent with the spec's own principle for variant markers ("if data
is missing/empty, simply render no markers for it, never fabricate"),
applied here to the same category of problem. Instead, an entry with
unplaced markers shows a small "this text includes repetitions — tap to
open the tasbih manually" affordance above the body, so the reader isn't
left silently missing ~74% of the counting instructions in heavily-repeated
texts (some tasbih-style entries have 40+ repetition markers).

**This needs an operator/Phase-0.5 decision**, not a client-side
workaround: either (a) Phase 0.5 is re-run with a fix to compute
`charOffset` against the same final merged `canonicalBodyText` that ships
(most correct, but requires touching the Phase 0.5 pipeline), or (b) a
one-time data-repair pass is run over `canonical_entries.json` using a
more sophisticated text-alignment technique than the simple tag-scan used
here (e.g. matching the Arabic *spelled-out* number word, not just the
digit form, which would likely recover a meaningfully higher percentage
than 25.8%, since many repetitions are written as "ثلاثين" not "30" with no
bracket tag at all). Flagging rather than silently attempting a fragile
best-effort repair here, since a wrong-but-confident placement (e.g.
attaching "repeat 7 times" to the wrong phrase) is worse for a religious
text than visibly declining to place it.

### 9.4 Other heuristics/gaps flagged (same spirit as Phase 1's Section 5)

- **No glossary dataset was attached this session.** `MISHKAH_SPEC.md`'s
  Readability Controls and Reference/Glossary Popups sections both depend
  on "a glossary dataset mapped to specific words/terms in the content...
  built as part of content processing, not invented at runtime." No such
  file (e.g. a `glossary_draft.json`) was provided alongside
  `mishkah-phase1.zip`/`MISHKAH_SPEC.md` in this session. `textRenderer.js`
  and `readabilitySheet.js` are already wired to accept glossary terms
  (`renderEntryBody(entry, glossaryTerms)`) and will render tooltips the
  moment real data is supplied — nothing else needs to change. Until then,
  per spec's own "if data is missing/empty, simply render no markers"
  principle, no tooltips render and no placeholder/fake definitions were
  invented.
- **Standalone Tasbih detection is a title heuristic**, not a real data
  flag — same category of gap as Phase 1's Special Occasions heuristic
  (`getSpecialOccasionEntries`). `canonical_entries.json` has no "this
  entry IS a tasbih" field, so `isStandaloneTasbihEntry()` in
  `js/data/content.js` matches titles containing "تسبيح الزهراء"/"تسبيح
  فاطمة" specifically (not a blanket substring match on "تسبيح", which
  would misfire on entries that merely *mention* tasbih in passing, e.g.
  a Friday-prayer description that ends with "و تسبح تسبيح الزهراء").
  Currently matches 2 entries. A future Phase 0.5 pass adding a real
  `isStandaloneTasbih` flag would let this be replaced with a direct
  lookup.
- **Search does not do Arabic alef/hamza unification** (أ/إ/آ/ا treated as
  distinct, ة/ه treated as distinct), only diacritic stripping — matching
  exactly what `bodyText` already normalizes at build time, no more. A
  query typed with different alef/hamza forms than the source text won't
  match. This is a reasonable v1 scope (the spec only asked for
  diacritic-insensitivity explicitly), flagged here as a natural follow-up
  if search recall turns out to matter more than this session assumed.
- **Text Selection Actions' offset mapping** (`textActions.js`) computes
  character offsets by walking the rendered DOM and counting visible text,
  skipping anything inside a `<button>` (the inline markers). This is
  correct for the current marker set (variant/repetition markers are both
  `<button>` elements) but would need updating if a future marker type is
  rendered as a non-button inline element — noted as a maintenance trap
  for whoever adds the next inline annotation type.

### 9.5 Bugs found and fixed during this session's own testing

Beyond the pre-existing Phase 1 "Exit Context" bug (9.1) and the Phase
0.5 data issue (9.3), the following were caught by the Playwright
regression passes run during this session (not left for the operator to
discover):
- `Reader.js` originally imported its sibling reader modules
  (`textRenderer.js` etc.) with `./`-relative paths as if they lived in
  the same folder as `Reader.js`, when they actually live in `js/reader/`
  — a straightforward path bug that would have 404'd on every single
  Reader open. Fixed to `../reader/...`.
- The text-selection toolbar's positioning logic added `window.scrollY` to
  a `getBoundingClientRect()`-derived (viewport-relative) coordinate while
  using `position: fixed` (also viewport-relative) — a unit mismatch that
  would misplace the toolbar on any scrolled page. Also added bottom-edge
  clamping (it only clamped the top edge before), so a selection near the
  very top of the screen no longer pushes the toolbar off-screen. Fixed
  and verified with a real text selection + click-through-to-save test.
- The progress-bar CSS and the JS driving it disagreed about whether the
  fill was a `height` (vertical metaphor) or `width` (horizontal bar, what
  was actually implemented) — the CSS had a stray `height: 100% !important`
  left over from an earlier draft that would have made the fill bar always
  appear full regardless of actual progress. Removed; JS now sets
  `.style.width` to match the horizontal implementation.

### 9.6 Testing performed this session

Same "actually exercised, not just written" standard as Phase 1's Section
7, via Playwright + headless Chromium against a local static server:
1. Books tab: grid renders (12 tiles), tap-through to book context (137
   entries for مفاتيح الجنان), tap-through to Reader, back button returns
   to the same book context (not Home) with the header title preserved.
2. All 4 sort modes exercised, including confirming the chosen sort
   persists across a full page reload (IndexedDB round-trip, not just
   in-memory state).
3. Drag-and-drop custom ordering wired and functional (tested via
   synthetic dragstart/dragover/drop events).
4. Exit Context from within a book, confirmed via before/after DOM
   inspection that it returns to the books grid (12 tiles) rather than
   navigating away — this is the test that caught the bug in 9.1.
5. Search: proximity vs exact mode produce different result counts on the
   same query (100 vs 2 for a common-words query), title-only targeting
   narrows correctly, scope picker lists the expected 19 options (6
   categories + 12 books + global) and correctly narrows results when a
   category is picked.
6. Search result click opens the Reader; for a body-match result, the
   Reader received and applied the `jump` offset (verified the highlighted
   target renders in the DOM, not just that navigation occurred).
7. Reader: variant marker tap opens the sheet with the correct number of
   variant rows for a known multi-source entry; unreliable-diff caveat
   banner logic verified against the real `wordLevelDiffReliable` data.
8. Tasbih widget: manual open via header FAB, increment, close — all
   verified via real DOM state (not just "no error thrown").
9. Text selection: real `Range`/`Selection` API selection (not simulated
   clicks) against text that includes inline diacritic spans, confirmed
   the toolbar appears correctly positioned within the viewport and the
   "Save" action produces a real IndexedDB row + confirmation toast.
10. Diacritic-color control: confirmed choosing "muted" both sets the
    `data-diacritic-color` attribute AND changes the *computed* CSS color
    of an actual `.diac` span in the DOM (not just that the setting saved
    — that the visual effect is real).
11. Khushu Mode: center-tap toggles on (hides bottom nav via the
    `body.khushu-active` class, hides the reader's own header/progress
    bar) and toggles back off on a second center-tap.
12. Light theme: toggled and confirmed the new Books/Search screens
    correctly resolve to the light "parchment" palette's actual hex/rgb
    values, not leftover dark-mode-only styling.
13. Zero console errors and zero uncaught page errors across every test
    above, on the final passing run of each.

### 9.7 Open items for the operator / Phase 3

1. **The `repetitionMarkers[].charOffset` data-quality issue (9.3) is the
   single most important open item from this session** — it affects
   roughly three-quarters of all repetition-count instructions in the
   corpus. Recommend deciding between the two remediation paths described
   there before Phase 3, since Phase 3's gamification/streak features may
   also want to know "did the user complete the prescribed repetitions,"
   which is much easier to get right if the underlying marker data is
   trustworthy.
2. **No glossary dataset exists yet** (9.4) — Readability Controls'
   difficult-word tooltips and the Reference/Glossary Popups feature are
   both fully wired on the app side and waiting on this data. If a
   `glossary_draft.json` exists from an earlier phase but wasn't attached
   to this session, it can be dropped in and wired with a small change to
   `Reader.js` (pass real `glossaryTerms` into `renderEntryBody` instead of
   `[]`) plus a lookup keyed by entry/offset in `content.js`.
3. **Standalone Tasbih detection (9.4) is a 2-entry heuristic** — worth a
   real Phase 0.5 flag if more standalone tasbih texts exist in books not
   yet processed.
4. **Favorites tab itself (Phase 3) can now be built directly on top of
   the `bookmarks`/`notes`/`highlights` IndexedDB stores** added this
   session — no data migration needed, the Text Selection Actions already
   write fully-shaped rows (`stableKey`, `categoryId`, `bookIdHint`,
   timestamps, and the type-specific fields) exactly as Phase 3 will need
   to read them.
5. **Share (in Text Selection Actions) uses the platform's native share
   sheet (`navigator.share`) with a plain-text fallback (clipboard copy)**,
   per the spec's explicit "image or styled text... later-phase detail,
   don't block core functionality on the share-card visual design." A
   proper branded share-card image generator is still open for a later
   phase.

## 10. Phase 3 — Favorites, Today's Tasks, offline Hijri calendar (this session)

### 10.1 The taskMetadata data gap — READ THIS FIRST

**canonical_entries.json has no `taskMetadata` / `taskSignals` field
anywhere**, on any of the 749 entries, nested or otherwise — checked
recursively across the entire dataset this session. This is the exact same
gap Phase 1 flagged in this document ("taskMetadata / Hijri tagging does
not exist in the data at all... Phase 0.5 did not populate it") and it
remains unresolved: no Phase 0.5 re-run happened between Phase 1 and now to
add it. The Phase 3 prompt's own claim of "185 task-signal candidates with
`needsOperatorReview: true`" does not correspond to anything actually
present in this file — the closest real counts are `categoryNeedsReview`
(120) and `categoryDisagreementAcrossSources` (10), neither matching 185.
This discrepancy was flagged to the operator directly rather than silently
assumed away.

**What WAS verified and confirmed accurate**: the separate claim that
`repetitionMarkers[]` had been repaired between Phase 2 and Phase 3 checks
out exactly — 666/2110 markers (31.6%) now carry `resolutionMethod:
"bracket_tag"` with a real `charOffset`; 1444/2110 (68.4%) are
`needsManualPlacement: true, charOffset: null`. Only the taskMetadata claim
was ungrounded; the repetitionMarkers claim was not, and Section 10.2
below builds on it.

**Operator decision (this session)**: rather than deriving task/occasion
tags via an in-session keyword heuristic (which would violate the spec's
own "never invent a task... not grounded in actual content" rule the same
way Phase 1's now-removed occasion heuristic did), Today's Tasks and the
Home Special Occasions section both ship as fully real, working features
that honestly report "no task-source data yet" instead of a fabricated or
placeholder task list. See `js/data/tasks.js`'s header comment for the
exact schema a future Phase 0.5 re-run should populate, and what happens
automatically once it exists (no other file needs structural changes —
`getTodaysTasks()`, `hasTaskMetadata()`, and
`getSpecialOccasionEntries()` are the only three functions that read
`taskMetadata`, and all three are already written against the real
schema, just currently finding zero matches).

### 10.2 Offline Hijri calendar (`js/state/hijri.js`)

Implements the Kuwaiti Algorithm (a standard tabular/arithmetic Hijri
conversion, 30-year cycle with 11 leap years) — fully offline, no network
call, no dependency on a "مجلس الاستهلال" API (none exists publicly, per
spec Constraint 5). Verified against multiple independent sources for
2026-07-05: this session's implementation returns 19 Muharram 1448 AH,
matching moon-sighting-based references (which showed 19–20 Muharram,
i.e. within the expected ±1 day tabular-vs-sighting divergence — exactly
why the manual adjustment control exists). Round-trip tested (Gregorian
→Hijri→Gregorian) against 5 dates spanning 1990–2026 with zero mismatches.

The manual `hijriOffset` (+1/-1 day) persists via `storage.js`'s existing
`settings` store and is read by both Today's Tasks and Home's summary
widget from the same single source of truth (`getTodayHijri()`).

**Bug found and fixed during this session's own testing**: the
Consistency Candle streak tracker initially derived "today" from the
*offset-adjusted* Hijri date, which meant nudging the +1/-1 reconciliation
control (a pure display adjustment) got misread as a real day passing,
incrementing the streak incorrectly. Fixed by having streak logic always
use `getTodayHijri(0)` (the raw calculation, offset never applied) as its
independent clock — see the comment above `recordActiveDay()` in
`js/screens/Tasks.js`. Verified via Playwright: nudge offset, reload,
confirm streak count is unchanged.

### 10.3 Favorites (`js/screens/Favorites.js`, `css/favorites.css`)

Three sub-views read the **existing** `bookmarks`/`notes`/`highlights`
IndexedDB stores Phase 2's `textActions.js` already wrote to — no new
storage mechanism for these three. Custom folders/lists are new
(`customFolders`/`folderMembers` stores, DB bumped to v3, see
`storage.js` header comment for the full schema rationale, especially why
folder membership is its own indexed store rather than an array on the
folder row).

Contextual scoping mirrors `Search.js` exactly (default to current
context, explicit override picker, persisted the same way via
`favoritesScopeOverride`).

**Gap closed this session**: Phase 2 had no way to actually reach النجمة
(whole-entry star) — `addBookmark()` was only wired to the text-selection
toolbar's "Save" action (`textActions.js`), which is a legitimate way to
produce a whole-entry-shaped bookmark row (it stores no range, matching
spec's "user starred an entire entry"), but required first selecting text,
which is a confusing/indirect path to a whole-entry action. Added a
persistent star toggle to the Reader header (`js/screens/Reader.js`) that
calls the same `addBookmark`/`removeBookmark`/`getBookmarksForEntry`
functions directly — no new storage shape, just a more discoverable
affordance for data the schema already supported correctly.

**Bugs found and fixed during this session's own Playwright testing**
(all three below were caught by automated interaction tests, not just
static review — see 10.5):
1. The folder-picker sheet and its scrim were appended as children of the
   Favorites screen element instead of `document.body`. Since the screen
   element carries the app's `page-enter` fade-in animation (a `transform`
   in its keyframes), it creates its own CSS stacking context — trapping
   the sheet's `z-index: 500` *inside* that context, so the bottom nav bar
   (a sibling stacking context, `z-index: 300`) painted on top of it
   regardless of the z-index value, making the sheet's checkboxes
   unclickable. Fixed by appending to `document.body`, matching the
   existing convention already established in `js/reader/textActions.js`
   (its sheets/toolbars are body-appended for exactly this reason, though
   that reasoning wasn't spelled out in Phase 2's comments). Added
   explicit `.remove()` cleanup via the existing DOM-removal
   `MutationObserver` pattern so these body-appended nodes don't leak
   across tab switches.
2. Clicking any of the four Favorites sub-tabs unconditionally cleared
   `activeFolderId`, making it impossible to browse a single folder's
   bookmarks, then its notes, then its highlights in sequence — directly
   contradicting the spec's stated folder use case ("a folder for 'دعاء
   الصباح' items pulled from **across** bookmarks/notes/highlights").
   Fixed so the folder filter persists across sub-tab switches; only the
   chip's explicit "×" clear button (or picking a different folder) drops
   it.
3. (Related to the above) the active-folder chip's re-render logic was
   duplicated inline in two places with slightly different behavior;
   consolidated into one `refreshActiveFolderChip()` helper, called from
   both the folder-card click handler and `renderActiveTab()`, so it can't
   drift out of sync again — including a defensive check for "the active
   folder was deleted while filtering by it," which drops the stale
   filter instead of showing a chip for a nonexistent folder.

Share is plain-text (native share sheet via `navigator.share`, clipboard
fallback otherwise) — verified working in both branches. A styled/branded
image export is explicitly deferred per spec's own "later-phase detail,
don't block core functionality" instruction, same as Phase 2's text
actions share.

### 10.4 Today's Tasks (`js/screens/Tasks.js`, `css/tasks.css`)

Ships two independently real things: (1) a fully working Hijri calendar
display with the +1/-1 adjustment control, and (2) an honest empty-state
explaining — in plain, non-technical language — that the task list itself
has no source data yet, distinct from a generic "coming soon" stub (the
calendar above it is not a stub; only the task list is pending real data).
`hasTaskMetadata()` in `js/data/tasks.js` is what the screen (and Home's
summary widget) check to decide which state to show, so the moment
`taskMetadata` is populated by a future data pass, both surfaces switch
over automatically with no code change needed to the check itself.

Consistency Candle: tracks "active days" (opened this tab), not task
completion, since there's no real per-day task list yet to complete
against, and — even once one exists — requiring 100% completion for a
streak would work against the spec's own "warm, understated" framing for
this feature. The flame icon (`icons.candle`, hand-authored, not a stock
"fire" glyph) grows through 3 subtle opacity/glow steps rather than a
numeric arcade meter, per the operator's explicit "small glowing candle,
not a bright arcade-style streak counter" framing.

### 10.5 Testing performed this session

Static review (reading every touched file end-to-end before and after
edits) plus **live interactive testing** via Playwright + a locally-served
static build (`python3 -m http.server` + a locally available Chromium
build, since the sandbox has no network access to fetch a browser or npm
packages fresh). Covered, with zero unhandled console/page errors in the
final passing runs:
- Home → Favorites → Tasks → Home tab navigation, no stub fallbacks hit.
- Hijri date display accuracy (cross-checked against external sources)
  and round-trip conversion correctness (5 dates, 1990–2026).
- Star toggle in Reader header: add, appears in Favorites, remove.
- Highlight creation (via programmatic selection + real toolbar
  interaction) → appears in Favorites' التضليل tab with correct color.
- Note creation → appears in الملاحظات with correct quoted text + note
  body.
- Custom folder creation, adding a note to a folder, filtering Favorites
  by that folder, persistence of the filter across sub-tab switches,
  clearing the filter.
- Favorites scope override (category → global), confirming the item list
  updates and the default correctly reflects the app's current context.
- Share action (clipboard fallback path, since native share sheet isn't
  available in headless Chromium) producing the expected plain-text
  format.
- Hijri offset adjustment (+1) persisting across a full page reload, and
  the Consistency Candle streak correctly NOT incrementing from that
  adjustment alone.
- Repetition-marker rendering against the *repaired* data (a specific
  entry with `resolutionMethod: "bracket_tag"` markers) — chip renders
  with correct count, no literal `[تكرار: N]` tag leaks into visible text,
  tapping the chip opens the tasbih counter widget.
- Regression pass over Phase 2 surfaces (Books, Search, Reader body
  rendering) to confirm nothing broke.
- Service worker registration/activation with the updated (v3) precache
  list.

Three real bugs were found and fixed via this testing (not just written
and assumed correct) — see 10.2 and 10.3 above for each.

### 10.6 What's still open after this phase

1. **taskMetadata does not exist** (10.1) — this is the single blocking
   item for Today's Tasks' actual task list and a fully-populated Home
   Special Occasions section. Both surfaces are otherwise complete and
   will activate automatically once a Phase 0.5 re-run adds
   `taskMetadata: { recurrence, hijriTrigger, isSpecialOccasion }` to
   entries, per the exact shape documented in `js/data/tasks.js`.
2. **Task list rendering itself (the 4-tier priority UI, per-task
   completion checkboxes, completion percentage) is not built** — only
   the data-layer plumbing (`getTodaysTasks()`, `taskCompletion` store)
   exists, since there's no real data to render yet and building a full
   UI against zero real rows risks the same "looks done, isn't grounded"
   problem this phase was explicitly trying to avoid. This is a
   short, mechanical follow-up once 10.6.1 is resolved — the storage and
   data-sourcing layers are the parts that take design judgment, and
   those are done.
3. **Share is plain-text only** (10.3), matching Phase 2's precedent — a
   branded/styled image export remains a distinct future sub-task per
   spec's own instruction not to block on it.
4. **Glossary dataset still doesn't exist** (9.4/9.6, unchanged this
   phase) — not in this session's scope.



---

## 11. Phase 4 addendum — Polish, Smart Refresh Banner, QA Pass

### 11.1 What this phase actually found (verified by direct inspection, not
carried over from prior self-reports)

`DEFERRED_ITEMS.md` (arrived mid-session, after the Phase 4 prompt — see
11.6) named two data gaps and one operator-deferred cleanup item. All three
were checked against the live code/data before doing anything else, per
this phase's own instruction not to trust prior narration:

1. **Theming intensity was confirmed genuinely missing, not just "subtle."**
   `css/base.css`'s `.app-header` had no `background-image` rule at all;
   `.bottom-nav` had none either; `body` had no accent-based wash. Grepping
   every CSS file for `linear-gradient`/`radial-gradient` outside
   `tokens.css` returned nothing. This matched item 6's description
   exactly and was fixed this phase (11.2).
2. **`taskSignals`/`taskMetadata` confirmed absent from all 749 entries**
   in `canonical_entries.json` (checked directly: `0` entries have either
   key). The raw per-book Phase-0 files that would be needed to derive
   real task data were **not available this session** (operator confirmed).
   This gap is **still blocked** — see 11.4. `hasTaskMetadata()`'s
   always-empty-state gate (Phase 3) is untouched and still the correct
   behavior: no fabricated tasks were added anywhere.
3. **Item 6's Home→category navigation bug and Books UI mismatch were
   confirmed live** (not just in code) by scripted interaction: tapping a
   category tile changed the header title/theme but left the Categories
   Grid on screen with no routing change (`location.hash` stayed
   `#/home`) — there was no screen in the router that ever consumed
   `enterCategory()`'s context beyond re-theming. Separately, Book Context
   screens rendered category-colored dots/bars on each grouped section
   (`data-section="{cat.id}"` on inner elements), which visually
   reintroduces per-category color inside what's supposed to read as one
   calm neutral "Books" space. Both fixed this phase — see 11.3.

Repetition-marker resolution (item 1, 68.4% / 1,444 of 2,110 unresolved)
was re-checked against `canonical_entries.json` and is unchanged — still
correctly out of scope per the operator's own decision to defer it, not
silently patched or hidden.

### 11.2 Theming intensity — implementation

Per `01-design-system.md`'s "Theming intensity" section (operator feedback,
post-Phase 2: existing tints were "too subtle... should feel unmistakable
at a glance"), added to `css/base.css` and `css/components.css`:

- **`body`**: gains a two-layer radial+linear gradient wash
  (`rgba(var(--acR), .14)` / `.05`) when `html[data-section]` is set;
  no wash in the global/Home-grid state (`html` with no `data-section`
  attribute — matches `context.js`'s existing `applyToDocument()` behavior
  of clearing the attribute for `kind: 'global'`).
- **`.app-header`**: gains a top-down gradient (`.22` → `.02` → transparent)
  layered via `background-image` on top of `.glass`'s existing
  `background-color`, so the blur/opacity from `.glass` is untouched.
- **`.bottom-nav`**: same treatment, bottom-up, `.16` → `.03` → transparent.
- **`.card`**: inside an active context (`html[data-section] .card`), background
  shifts to `rgba(var(--acR), .1)` with a `rgba(var(--acR), .28)` border —
  previously `.card` had zero accent tinting of its own (only `.portal`,
  used pre-context on Home's grid tiles, had any).

All four transition on `var(--ts)` (the existing context-swap timing token)
so the wash fades in lockstep with the rest of the re-theme, not
before/after it. Verified in both dark and light mode, and verified it
correctly resolves to the **neutral "books" tone** (not a category color)
when inside Book Context, and correctly follows into Search/Favorites/
Tasks while a book or category context is active (checked via computed
`data-section` + `backgroundImage` on all three, not just visually).

**Not changed:** no dedicated "primary button" class exists in this app
(minimal-chrome design — `.ico`/`.card`/`.portal` are the tap targets), so
there was nothing analogous to "give the primary button a filled accent
background" to apply globally; the one existing `.ico.ac` instance
(Favorites' add-folder button) is untouched and is a legitimate opt-in
usage, not a pattern this phase needed to generalize.

### 11.3 Category navigation + Books UI mismatch — root cause and fix

**Category navigation.** `enterCategory(categoryId)` (in `state/context.js`)
only ever set the reactive context and re-themed `<html>` — nothing in
`router.js` had a route for a category-listing screen, and nothing
subscribed to context changes on the Home tab (only `main.js`'s Books tab
did, mirroring `enterBook`). So tapping a category tile silently re-themed
the whole app while the user kept looking at the same 7-tile grid, with no
visible feedback that anything had happened.

Fixed by adding `createCategoryContextScreen(categoryId)` to
`screens/Home.js` — same pattern as the existing `createBookContextScreen`
in `screens/Books.js`: lists that category's entries (via the already-
existing `getEntriesByCategory()`), each entry routes to the Reader on tap,
and the drawer's existing "Exit Context" control (already wired to
`exitContext()`) correctly returns to the real Home grid. `main.js`'s
context subscription was extended from `if (tab === 'books')` to also cover
`tab === 'home'`, so both tabs now react to context changes the same way.
Verified end-to-end: tile tap → correct entry count shown → entry tap →
correct Reader route → Exit Context → back to real grid, zero console
errors at each step.

**Books UI mismatch.** In `createBookContextScreen`, each category-grouped
section's title dot (`.book-ctx-dot`) and each entry's `.item-bar` had an
explicit `data-section="{cat.id}"` on the individual element, which
locally overrides `--ac`/`--acR` for that element regardless of the
ambient `html[data-section="books"]` neutral tone — so category colors
were leaking into a screen the spec explicitly calls "unified neutral...
never [colored by] content from other books." Removed the per-element
override on both; `.book-ctx-dot` and `.item-bar` already default to
`var(--ac)`, so they now correctly inherit the ambient neutral "books"
accent instead. Verified visually and via computed `backgroundColor`.

### 11.4 Today's Tasks — still blocked, not attempted

No raw per-book Phase-0 files (the ones with `taskSignals`) were available
this session — the operator confirmed this directly. Per this phase's own
instructions for exactly this situation, **no placeholder/fabricated tasks
were added**. `hasTaskMetadata()`'s gate (built in Phase 3, unchanged) still
correctly shows the honest "not available yet" empty state everywhere the
feature is surfaced (Home's summary widget, the Tasks tab itself). This
remains the single largest gap against the original vision and needs the
Phase-0 raw files (or an equivalent re-derivation pass over
`canonical_entries.json`'s existing fields, which was not attempted this
phase since it would be inventing a methodology rather than recovering
one) before it can be built for real.

### 11.5 Smart Refresh Banner — implementation

New file `js/data/refreshBanner.js`. Per `02-navigation-and-home.md`'s spec
("occasional... roughly every 3-4 app opens... never blocking... tapping
navigates to that saved item"):

- **Cadence**: a persisted `appOpenCount` (via the existing generic
  `getSetting`/`setSetting` store — no new storage primitive) is bumped
  once per boot in `main.js` (not once per Home-tab visit, so switching
  tabs back and forth doesn't inflate it). Banner shows when
  `count % 3 === 0`, skipping `count === 0` so a brand-new install with an
  empty Favorites list never sees it on the very first launch.
- **Content**: picked randomly from the union of all bookmarks, notes, and
  highlights (`getAllBookmarks`/`getAllNotes`/`getAllHighlights`, all
  pre-existing). Returns `null` (banner hidden) if the user has nothing
  saved yet — never fabricates a favorite to fill the slot.
- **Dismissal**: closing it (`.rb-close`, with `stopPropagation` so it
  doesn't also trigger the tap-to-navigate handler) hides it for the rest
  of the current session only; it can reappear on a future qualifying
  open. This is deliberate — spec frames it as a recurring occasional
  nudge, not a one-time onboarding tip.
- **Styling**: `.card`-based, tinted with the picked entry's own category
  accent (`data-section` set locally on the banner element), consistent
  with the theming-intensity work in 11.2.

Verified end-to-end via a full continuous browser session (starring a real
entry, then simulating 3 app opens by reloading with the counter staged):
banner correctly appeared only on the 3rd open, showed the actual starred
entry's title, tapping it navigated to that entry's Reader route, and
dismissing it did not trigger navigation.

### 11.6 Other fixes this phase

- **Special Occasions section label**: code still read "أعمال مناسبات"
  (an earlier working title); spec's confirmed final wording is
  "المناسبات الخاصة". Corrected in `screens/Home.js` — nobody had caught
  this drift before since it's a label-only mismatch with no functional
  symptom.
- **Service worker precache**: bumped `CACHE_VERSION` to `v4` and added
  the new `js/data/refreshBanner.js` to the precache list. Re-verified
  full offline capability after the bump (all 5 tabs, zero console errors,
  fresh service-worker install).
- **RTL audit**: spot-checked every screen's chevron/arrow icon usage
  (`chevronRight`/`arrowRight` for "back", `chevronLeft` for "forward") —
  all correct, no LTR assumptions found. Drawer confirmed anchored
  `right: 0` (correct for RTL).
- **Radius-token audit**: found three hardcoded `border-radius` values
  outside the `--r1`–`--r4` hierarchy (`.ac-chip` 10px, `.tsl` 13px,
  `.search-jump-target` 3px). All three are pill/circular shapes sized
  from their own element dimensions (e.g. `.tsl`'s 13px = half its 26px
  track height) — checked and left as-is; this is correct practice for
  fully-rounded shapes, not token drift.
- **Glossary dataset**: re-confirmed still absent (0 entries have
  glossary spans in `canonical_entries.json`; `textRenderer.js`'s
  `glossaryTerms` parameter is still always called with `[]`). Unchanged,
  not this phase's scope.

### 11.7 Process note: the missing DEFERRED_ITEMS.md

The Phase 4 prompt named `DEFERRED_ITEMS.md` as a required first read, but
it wasn't included in the initial upload. Work did not begin until it was
supplied, since proceeding without it — on a phase explicitly about
picking up deferred/open items — risked silently missing or re-litigating
things the operator had already decided on. Worth carrying forward: if a
future phase's prompt references a specific tracking file, treat its
absence from the upload as a stop condition, not an assumption to fill in.

### 11.8 For the operator — plain-language summary

- **The theming now actually pops.** Opening any section — دعاء, زيارة,
  صلاة, etc. — washes the whole screen (header, background, bottom bar,
  cards) in that section's color. Opening a book instead gives the whole
  app one calm neutral graphite look, with no stray category colors
  leaking in anymore.
- **Tapping a category on the Home screen now actually takes you
  somewhere.** Before, it just quietly changed the color and left you
  looking at the same screen. Now it shows you a real list of everything
  in that section.
- **A new "you might want to revisit this" banner** shows up every few
  times you open the app, pointing at something you've already saved,
  noted, or highlighted. It's easy to dismiss and never blocks anything.
- **Today's Tasks is still not real.** This needs the original raw book
  files from the very first data-processing phase, which weren't
  available this session. Everywhere the app would show today's tasks, it
  honestly says so isn't available yet rather than showing fake data.
- Small text label fix ("Special Occasions"), and confirmed the app still
  works 100% with the phone in airplane mode after this round of changes.
