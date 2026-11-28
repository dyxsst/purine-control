# Audit of Purine Control v1

**Audited:** November 2026, on the last v1 commit (`9a5f4d5`, Dec 10, 2025)
**Stack:** React 19 + Vite 7, InstantDB, Gemini 2.5 Flash through `@google/genai` in the browser, and GitHub Pages deployed from the `gh-pages` branch
**Verdict:** keep the concept, the domain rules and all user data, and rebuild the code (v2)

## Platform risks

| Risk | Detail | v2 answer |
| --- | --- | --- |
| Database shutdown | Instant Cloud stops serving on **Aug 31, 2027** (backups are kept until Aug 31, 2028) because the Instant team joined OpenAI. | Firebase Auth + Firestore, with a one-time importer ([DEV-022](DECISIONS-v2.md#dev-022-back-to-firebase)) |
| Data is public | No auth and no InstantDB permissions. The App ID ships in the bundle, so anyone can read or change every meal and the profile, health conditions included. | Google sign-in; Firestore rules allow only the owner (`firestore.rules`) |
| API key in the browser | The Gemini key lives in `localStorage` (`gemini.js:17`), so any XSS can read it and every device needs its own key. | Firebase AI Logic behind App Check. Bringing your own key is optional. |
| Model retirement | Every call hardcodes `gemini-2.5-flash`, which is now limited to accounts that kept using it. | Models are configurable; the defaults are `gemini-3.8-flash` and `gemini-3.5-flash-lite` |
| Bundle | One 1.02 MB JS file with no code splitting and no offline support | 36 KB gzip main chunk, lazy routes and Firestore, installable PWA |

## Bugs in core flows

| Where | Bug | Effect |
| --- | --- | --- |
| `Diary.jsx:491` | `updateStats` is used, but only `user` and `isLoading` are taken from `useUser()` | ReferenceError right after **Save to stash**, so the stash counter never moves |
| `Diary.jsx:130` vs `useData.js:272` | Autocomplete reads `meal.meal_name`; stash items store `name` | Saved meals never show up in suggestions |
| `Diary.jsx:515` | Re-analyze passes `lookupIngredient, addIngredient` as two arguments; the function expects one `{ lookup, add, recordUsage }` object | The pantry is silently skipped: every ingredient is re-estimated and nothing is cached |
| `Diary.jsx:299` + `useData.js:340` | Photo meals call `addIngredient` for every ingredient, and an existing entry is overwritten whatever its source | One photo estimate can replace values the user corrected by hand, which breaks the spec's consistency rule |
| `gemini.js:523` | The normalizer drops every non-ASCII character, and its `-s` rule runs before its `-ies` rule | `piña` → `pia` and `jamón` → `jamn`. Spanish plurals split the pantry (`limones` ≠ `limón`). |
| `gemini.js:409` | Text meals use one parse call plus one call per uncached ingredient | 1+N requests per meal, which is slow, costly and hits rate limits on long meals |
| `Charts.jsx:33` | "This week" and "This month" are rolling 7- and 30-day windows, and averages count empty days | Weekly and monthly bars don't match the calendar, and averages read low |
| UI | `window.alert` and `window.confirm` throughout, an English UI over Spanish AI output, and fixed theme colors with unchecked contrast | Mobile friction and readability issues |

Planned in the PDD but never built: the Oracle (the page says "Coming Soon"), badges and voice input.

## What carried over to v2

- **Concept:** Ember, the dragon's lair framing, and a playful tone that stays out of the way of the numbers
- **Domain rules:** store per-100 g values; recalculate amounts locally without AI; the pantry wins over new estimates; v1's limit formulas (Mifflin-St Jeor plus the sugar, fiber and water rules); bottles for one-tap water; the stash (now *Tesoro*)
- **Screens:** Diary → Diario, Charts → Pergamino, Oracle → Oráculo, Settings → Guarida, Stash → Tesoro, Ingredient Manager → Despensa
- **Data:** everything, through the importer. Meals before the Dec 2, 2025 gram fix are flagged for review, manual pantry values become verified, and the profile, thresholds, theme, stash and bottles are kept.

## What was dropped

InstantDB, the browser-side `@google/genai` client and stored key, the React-context data layer, the English UI, `alert`/`confirm`, the 1+N AI flow, and the `gh-pages` branch deploy. v1 is still in git history (`9a5f4d5`), and its documents are in [`v1/`](v1/).
