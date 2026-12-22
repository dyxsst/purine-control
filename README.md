# Purine Control 2 · La guarida de Ember 🐉

A Spanish-language meal diary for people who watch dietary purines (gout, high uric acid). You describe, dictate, photograph or scan what you ate, and Ember the dragon tracks purines, calories, macros and water against your own limits.

Live: https://dyxsst.github.io/purine-control/

v2 is a full rebuild of the 2025 prototype (kept in git history and documented in [`docs/v1/`](docs/v1/)). The reasons are in [`docs/AUDIT-v1.md`](docs/AUDIT-v1.md) and the design decisions are in [`docs/DECISIONS-v2.md`](docs/DECISIONS-v2.md).

## What it does

| Screen | What's there |
| --- | --- |
| **Diario** | Week strip with a purine status dot per day. Ember's lair: purines, calories and water against your limits, plus the day's impact on gout (purines split into high, medium and low impact, with counters for alcohol and sugary drinks). A composer that takes text, photos (food or labels), voice, barcodes or pantry picks, and one-tap chips to repeat frequent meals. **Anotar**, in the bottom nav, opens it from any tab, and what you were writing stays if you look elsewhere. Meals grouped by type, with a per-ingredient breakdown and editing (amounts, add/remove, AI correction with photos that recalculates only what changed, re-analyze, copy, move, save to the hoard). |
| **Pergamino** | Week-to-date, month-to-date or a custom range, grouped by day, calendar week or calendar month. One chart per nutrient with warning and max lines, purines by impact level, and alcohol and sugary drinks per day. Uric acid and flare-ups on the same timeline, top purine sources, a table view, and CSV exports. |
| **Oráculo** | Three meal ideas (the usual, a twist, an adventure) that fit what's left of today's budget, or of the last 6 days plus today. "Lo preparé" logs one in a tap. |
| **Guarida** | Profile, auto-calculated limits (Mifflin-St Jeor; purine presets of 400/300/200 mg), a theme built from one color (light, dark or high contrast), trophies and streaks, AI settings, backups, the v1 importer, and wipe-all. |
| Despensa | The pantry: per-100 g values and impact group for every ingredient you've eaten. Edit, verify, merge duplicates, filter by group, and push corrections to past meals. Also includes a browsable purine reference table. |
| Tesoro | Saved meals (e.g. a usual breakfast) and named bottles for one-tap water. |
| Salud | Uric acid results (typed or read from a photo of the lab report) and flare-ups. Each result shows the four weeks before it. |
| Crónicas | A weekly summary written by Ember from your numbers. |

Additions in v2 over the original spec: barcode scanning (Open Food Facts), a uric acid and flare log, weekly chronicles, a published purine reference table, an installable offline PWA, Google sign-in, backups, and a one-time import from v1.

## How the numbers work

- **One AI call per meal.** Gemini gets your pantry and the reference table and returns ingredients, weights and per-100 g values against a strict JSON schema. Totals are always computed locally.
- **Consistency rule (from the original spec).** If the pantry already knows a food, its stored values win over a new estimate. Values you verify are never overwritten by the AI or by labels.
- **Grounded purines.** When a food matches the reference table, its purines come from Kaneko et al., *Biol Pharm Bull* 2014;37(5):709–721 (HPLC, mg per 100 g), not from the model. Every value is checked against the paper's rows in [`purineReference.test.ts`](app/src/data/purineReference.test.ts).
- **Impact on gout.** Not all purines weigh the same. Purines from red meat, cold cuts, seafood and offal raised the risk of gout more than those from vegetables and legumes, alcohol of any kind raised it within a day, and one sugar-sweetened drink a day was enough. Dairy, coffee and cherries went the other way. Each ingredient gets an impact group, and alcohol counts in standard drinks (14 g) and sugary drinks in 355 ml cans, each with its own daily limit. The studies are listed in the app (Diario, the ⓘ next to *Impacto en la gota*) and in [DEV-040](docs/DECISIONS-v2.md).
- **Barcodes.** Macros come from Open Food Facts (ODbL). Labels don't list purines, so those come from the reference table or a light AI estimate. A product with no estimate shows *Sin dato* rather than a low rating.

Purine Control is a diary, not medical advice.

## Stack

React 19, TypeScript, Vite 8 and a vite-plugin-pwa service worker. Firebase handles Auth (Google), Firestore (with an offline persistent cache) and AI Logic (Gemini, with App Check, so no API key ships to the browser). Charts are hand-built SVG, and the barcode reader is native `BarcodeDetector` with a self-hosted ZXing WASM fallback.

Without Firebase config the app runs in **demo mode**, with data in IndexedDB on that device only.

## Set up Firebase (one time, about 15 minutes)

1. **Project.** Create a Firebase project (Analytics isn't needed).
2. **Web app.** In *Project settings → Your apps*, add a **Web** app. Copy the six values from its `firebaseConfig` (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`).
3. **Authentication.** Open **Authentication**, then *Sign-in method*, and enable **Google**. Under *Settings → Authorized domains*, add `dyxsst.github.io`.
4. **Firestore.**
   - Open **Firestore Database**, choose **Create database** and pick **production mode**. Choose a region close to you; it can't be changed later.
   - On the **Rules** tab, replace everything with the contents of [`firestore.rules`](firestore.rules), then click **Publish**. Running `firebase deploy --only firestore:rules` does the same.
5. **AI Logic (Gemini).** Open **AI Services → AI Logic**, click **Get started** and choose **Gemini Developer API**, which has a no-cost tier. The wizard enables the APIs and **turns on App Check enforcement for AI Logic**. Until you finish step 6, every AI call is rejected.
6. **App Check (reCAPTCHA).** This proves AI requests come from your site, so no Gemini key has to ship in the app.
   1. In the Google Cloud console for the same project, open the **Fraud Defense** page (reCAPTCHA) and enable the reCAPTCHA Enterprise API if asked.
   2. Create a key of type **Web** with domain `dyxsst.github.io`. Leave **Use checkbox challenge** off, and don't add `localhost`.
   3. In the Firebase console, open **Security → App Check → Apps**. Register the web app with **reCAPTCHA Enterprise**, paste the key, then **Save**.
   4. Under **Security → App Check → APIs**, check that AI Logic shows **Enforced**.

   If Cloud asks for billing, register a **reCAPTCHA v3** key from the reCAPTCHA admin console instead, and set `VITE_APPCHECK_PROVIDER=v3`.

The app reads these values at build time:

| Variable | Value |
| --- | --- |
| `VITE_FIREBASE_API_KEY` … `VITE_FIREBASE_APP_ID` | the six config values from step 2 |
| `VITE_APPCHECK_SITE_KEY` | the reCAPTCHA key from step 6 |
| `VITE_APPCHECK_PROVIDER` | `enterprise` (or `v3`) |
| `VITE_AI_MODEL`, `VITE_AI_MODEL_LITE` | `gemini-3.8-flash`, `gemini-3.5-flash-lite` |

### Local development

```bash
cd app
cp .env.example .env.local   # fill in the variables above
npm install
npm run dev                  # http://localhost:5287/purine-control/  (strict port: fails instead of picking another)
npm test && npm run lint
npm run build && npm run preview   # http://localhost:5288/purine-control/
```

In dev, App Check uses a debug token instead of reCAPTCHA. The browser console prints it on first load. Register it under *Security → App Check → Apps → ⋮ → Manage debug tokens*, and never commit it.

### Deploy to GitHub Pages

1. Under *Settings → Pages*, set **Source** to **GitHub Actions** (v1 deployed from the `gh-pages` branch).
2. Under *Settings → Secrets and variables → Actions*, open the **Variables** tab and add each variable from the table above. They're public identifiers, not secrets: the data is protected by the Firestore rules and App Check.
3. Merge `v2` into `main`. [`deploy.yml`](.github/workflows/deploy.yml) runs lint, tests and the build, then publishes `app/dist`. After that, every push to `main` redeploys, and *Actions → Deploy to GitHub Pages → Run workflow* redeploys by hand (for example, after changing a variable).

Firebase Hosting works too: build with `VITE_BASE=/` and run `firebase deploy --only hosting`. That gives you `https://<project>.web.app`. Serving the app from the same domain as `authDomain` also keeps the redirect sign-in fallback working in browsers that block third-party storage.

## Moving from v1

Open **Guarida → Tus datos → Importar desde la versión 1**. It reads the old InstantDB app (Instant Cloud shuts down on Aug 31, 2027), saves a JSON copy of the original to your device, and maps everything:

- meals and water
- pantry, with your manual values kept as verified
- saved meals and bottles
- profile, limits and theme

Meals logged before Dec 2, 2025, the v1 gram-weight fix, are flagged for review. Once you've checked the import, delete the v1 data from the same screen. v1 had no login, so that data is public until it's deleted.

## Data model

```
users/{uid}                  profile, limits, settings (theme, badges, AI models)
users/{uid}/days/{date}      one doc per local day: meals map, waterMl, ingredient keys
users/{uid}/library/{key}    pantry item: per-100 g values, source, portions, verified flag, impact group, % alcohol
users/{uid}/hoard/{id}       saved meal or bottle
users/{uid}/health/{id}      uric acid result or flare-up
users/{uid}/reports/{week}   weekly chronicle (ISO week id)
```

The app keeps a live listener on the last ~60 days and fetches older days on demand, which keeps Firestore reads low as the history grows.
