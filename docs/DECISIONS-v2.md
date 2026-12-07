# Purine Control v2 · Decisions log

This log continues [`v1/DEVIATIONS.md`](v1/DEVIATIONS.md), which ends at DEV-020. Each entry records what v1 did, what v2 does instead, and why. The findings that led to these decisions are in [`AUDIT-v1.md`](AUDIT-v1.md).

---

### DEV-021: Rebuild as v2

| Field | Value |
|-------|-------|
| **Date** | November 2026 |
| **v1** | React 19 + Vite 7 in JavaScript, with data in React context and one 1 MB bundle |
| **v2** | Full rewrite in TypeScript: Vite 8, zustand, lazy routes, a repository layer, and 73 unit tests |
| **Rationale** | The database had to be replaced, the core flows had bugs, and a third of the spec was never built. A rewrite cost less than patching. |
| **Impact** | v1 stays in git history. All user data moves over through the importer. |

### DEV-022: Back to Firebase

| Field | Value |
|-------|-------|
| **Date** | November 2026 |
| **v1** | InstantDB with no auth (DEV-001, DEV-002) |
| **v2** | Firebase Auth (Google) and Firestore with a persistent offline cache. Rules let only the owner read or write `users/{uid}/**`. |
| **Rationale** | Instant Cloud shuts down on Aug 31, 2027. Firebase was the original PDD's backend, has a free tier that fits one person, and gives real auth. |
| **Impact** | It needs a Firebase project (see the README). The v1 importer reads InstantDB once, and v1 data can then be deleted from the app. |

### DEV-023: One document per day

| Field | Value |
|-------|-------|
| **Date** | November 2026 |
| **v1** | One record per meal, with water in a separate table |
| **v2** | `users/{uid}/days/{YYYY-MM-DD}` holds a map of meals, `waterMl` and the ingredient keys used that day. The app keeps a live listener on the window from today −62 days to +14 days and loads older days on demand. |
| **Rationale** | A day is what every screen reads, so this means one read per day instead of one per meal. Writes merge single fields, so offline edits don't conflict. `keys` lets pantry fixes find affected meals with one `array-contains` query. |
| **Impact** | A day has a 1 MiB cap, which comfortably fits meals plus three 240 px thumbnails each. |

### DEV-024: AI through Firebase AI Logic

| Field | Value |
|-------|-------|
| **Date** | November 2026 |
| **v1** | `@google/genai` in the browser with a personal API key in `localStorage`, and `gemini-2.5-flash` hardcoded |
| **v2** | Firebase AI Logic (Gemini Developer API) protected by App Check, so no key ships in the app. Personal keys remain an option in Guarida. Models are set in config or in Guarida; the defaults are `gemini-3.8-flash` (meals, corrections, Oracle) and `gemini-3.5-flash-lite` (weekly chronicles, barcode purine estimates, the connection test). |
| **Rationale** | Takes the key out of the browser, survives model retirements, and works on any device once you sign in |
| **Impact** | App Check needs a reCAPTCHA site key, plus a debug token for local dev |

### DEV-025: One AI call per meal

| Field | Value |
|-------|-------|
| **Date** | November 2026 |
| **v1** | One call to split a meal into ingredients, then one call per uncached ingredient |
| **v2** | One call per meal with a strict JSON schema. The prompt includes the pantry (top 200 items, with learned portions) and the reference table. Corrections use an *amend* call that returns keep/update/remove/add operations, so only the items you changed are recalculated. |
| **Rationale** | Faster and cheaper, and the model sees the whole meal at once |
| **Impact** | Totals are always summed locally from per-100 g values, never taken from the model |

### DEV-026: Which value wins

| Field | Value |
|-------|-------|
| **Date** | November 2026 |
| **v1** | The cache was overwritten by any new estimate, including from photos |
| **v2** | In order: **verified** pantry items are never changed automatically → known pantry items are reused as they are → a label or barcode upgrades items whose values came from AI, the import or the reference table → reference purines replace AI purines → AI estimates fill the gaps. Per-100 g values are clamped to plausible ranges. |
| **Rationale** | This is the PDD's consistency rule, enforced in code (`ai/resolve.ts`) and covered by tests |
| **Impact** | A pantry edit can be pushed to past meals from the last 7 days, the last 30 days, or all time, or kept for new meals only |

### DEV-027: Published purine reference

| Field | Value |
|-------|-------|
| **Date** | November 2026 |
| **v1** | Purines came only from the model |
| **v2** | About 125 foods from Kaneko et al., *Biol Pharm Bull* 2014;37(5):709–721 (HPLC, mg/100 g), with Spanish names and aliases. Matched foods take their purine value from the table. The table is browsable in Despensa. |
| **Rationale** | Model estimates of purines vary a lot; measured values are steadier and can be checked |
| **Impact** | A test checks every entry against the paper's rows |

### DEV-028: Purine limit presets

| Field | Value |
|-------|-------|
| **Date** | November 2026 |
| **v1** | Max of 400 mg by default, 200 mg with gout, 150 mg with kidney disease (no source cited) |
| **v2** | Three presets: **Guía** at 400 mg (warning at 300), the Japanese guideline for hyperuricemia and gout; **Moderado** at 300 mg (225); and **Estricto** at 200 mg (150). The default is Guía, and any value can be typed in. |
| **Rationale** | Gives a cited starting point and makes the stricter choice explicit instead of tying it to a checkbox |
| **Impact** | Imported v1 thresholds are kept exactly, so existing users see no change |

### DEV-029: Warnings, limits and goals

| Field | Value |
|-------|-------|
| **Date** | November 2026 |
| **v1** | Every nutrient was drawn as a progress bar toward a target |
| **v2** | Calories and purines have a **warning** and a **max**. Sodium and sugar are **ceilings**. Protein, carbs, fat, fiber and water are **goals**. Status is shown with an icon, a word and hatching over the max, never by color alone. |
| **Rationale** | "More" is good for fiber and bad for purines, and the UI should say so |
| **Impact** | Ember's mood follows the same statuses |

### DEV-030: Spanish UI

| Field | Value |
|-------|-------|
| **Date** | November 2026 |
| **v1** | English UI with Spanish AI output (DEV-016) |
| **v2** | All UI text is in Spanish, and dates and numbers are formatted with `es-PA`. Prompts are written in English and ask for Spanish output. |
| **Rationale** | The owner's language, and a match for the ingredient names stored in the pantry |
| **Impact** | The normalizer handles accents and Spanish plurals (`limones` → `limon`) |

### DEV-031: Theme from one color

| Field | Value |
|-------|-------|
| **Date** | November 2026 |
| **v1** | Fixed Emerald, Midnight and Crystal themes, plus a custom color without contrast checks |
| **v2** | The theme is built in OKLCH from one seed color. Light, dark and high-contrast modes each have WCAG contrast enforced. Status colors stay distinct from the seed. The v1 themes map to presets. |
| **Rationale** | Any color the user picks stays readable |
| **Impact** | Tests cover 10 seeds in each of the 3 modes |

### DEV-032: Calendar-correct history

| Field | Value |
|-------|-------|
| **Date** | November 2026 |
| **v1** | Rolling 7- and 30-day windows, averaged over every day |
| **v2** | Week-to-date, month-to-date or a custom range, grouped by day, Monday-start week or calendar month. Averages count only days with meals logged. No chart uses two axes. |
| **Rationale** | Charts should line up with how people think about weeks and months |
| **Impact** | Uric acid and flare-ups share the same timeline as a separate chart |

### DEV-033: Additions

| Field | Value |
|-------|-------|
| **Date** | November 2026 |
| **v1** | Not in v1 |
| **v2** | Barcode scanning (Open Food Facts), a uric acid and flare log, weekly chronicles, the Oracle, badges, voice input, CSV export, JSON backups, and an installable PWA |
| **Rationale** | Chosen with the owner. The Oracle, badges and voice were in the PDD but never built. |
| **Impact** | Open Food Facts data is ODbL. Labels don't list purines, so they come from the reference table, a light AI estimate or, offline, a reference food named in the product. Unknown values are tagged *Sin dato*, never shown as low. |

### DEV-034: Logging without a connection

| Field | Value |
|-------|-------|
| **Date** | November 2026 |
| **v1** | Logging failed if the AI call failed |
| **v2** | If the AI is unreachable, the meal is saved as **pending**, its photos and audio are kept in IndexedDB, and it's analyzed once the connection returns |
| **Rationale** | You should never lose a meal because of a bad signal |
| **Impact** | A pending meal has no ingredients yet, so it adds nothing to the day until it's analyzed |

### DEV-035: Thumbnails, not photos

| Field | Value |
|-------|-------|
| **Date** | November 2026 |
| **v1** | Photos were sent to the AI and dropped |
| **v2** | Photos still go to the AI at full size. Up to three 240 px thumbnails are kept in the meal (this can be turned off in Guarida). |
| **Rationale** | Makes meals easy to recognize later without needing Cloud Storage or storing full photos |
| **Impact** | The thumbnails count toward the day document's size |

### DEV-036: Demo mode

| Field | Value |
|-------|-------|
| **Date** | November 2026 |
| **v1** | Not in v1 |
| **v2** | Without Firebase config, or by choice on the sign-in screen, data stays in IndexedDB on that device only. Guarida can load sample data. |
| **Rationale** | Lets you try the app, and develop it, without an account |
| **Impact** | A banner shows that data isn't synced |

### DEV-037: Deploy with GitHub Actions

| Field | Value |
|-------|-------|
| **Date** | November 2026 |
| **v1** | `dist/` built by hand and pushed to `gh-pages`, with a hand-written 404 page (DEV-020) |
| **v2** | `.github/workflows/deploy.yml` runs lint, tests and the build on every push to `main` and publishes to Pages. `404.html` is a copy of `index.html`, so deep links work. |
| **Rationale** | Every deploy is tested and reproducible, and no build output is committed |
| **Impact** | *Settings → Pages → Source* must be changed to **GitHub Actions**, and `VITE_*` values go in repository Variables |

### DEV-038: Fixed local ports

| Field | Value |
|-------|-------|
| **Date** | November 2026 |
| **v1** | Vite defaults (5173) |
| **v2** | Dev runs on 5287 and preview on 5288, both with `strictPort`, so a busy port fails loudly instead of moving |
| **Rationale** | Avoids clashing with other local services |
| **Impact** | Change `vite.config.ts` if those ports are needed for something else |

### DEV-039: Pantry grounded in the reference table

| Field | Value |
|-------|-------|
| **Date** | December 2026 |
| **v2 before** | A pantry entry always beat the table (DEV-026), including the 528 entries the v1 AI had estimated without one. Onion, tomato and cabbage were 3 to 7 times too high, chicken breast was 175 mg instead of 141.2, and avocado and green pepper were too low. Separately, `putMeal` kept overwriting the day's ingredient index, so pantry fixes missed earlier meals of the same day. |
| **v2** | An entry named exactly like a reference food (or one of its aliases) takes the measured purines unless the keeper verified it. **Despensa → Revisar** lists those entries and duplicate entries for the same food, then applies both with the keeper's choice of history (all, last 30 days, or none). The day index is written in its own batch write and rebuilt once per device. |
| **Rationale** | Measured values over old estimates, one entry per food, and history that matches the pantry |
| **Impact** | On the owner's backup: 47 values fixed, 37 groups merged (537 → 490 entries), and logged purines down about 10% across 191 days. Dishes and verified entries are untouched. |
