# Emergency & Cyber Outage Prep Kit — Offline Phone App (PWA)

An installable, **100% offline-first Progressive Web App (PWA)** for iPhone and Android built from the *Emergency & Cyber Outage Prep Kit — Actionable Tiered Edition*. Once opened once and added to your phone's Home Screen, the entire app — personalized scenario plans, checklists, local shelters/hospitals cache, calculators, timers, private Medication Card, and all four Appendices (A–D) — works in **Airplane Mode with zero internet or cell service**.

## Features

- **Flexible Household & Scenario Builder (`Start`):**
  - **Quick-Start Presets or Custom Roster:** Pick a household preset (Just me, 2 adults, Family with baby & toddler, Family with kids 4–12, Multigenerational, Older adult, or Blank) and edit every person's age (auto-advances over time), gender, weight, feeding/diapers, pregnancy/postpartum/menstrual needs, daily & as-needed medications (with supply countdowns and cold-chain room-temp limits), allergies, health conditions, powered medical devices (CPAP, BiPAP, oxygen, nebulizer, wheelchair), mobility/sensory needs, dietary restrictions, and pets.
  - **Target Outage Length & Home Logistics:** Plan for **3, 7, 14, or 28 days** (or custom days), choose from 9 regional & cyber hazards, enter home housing/floors/fuel/well-water details, vehicles (none, EV, V2L EV, hybrid, gas), existing backup power, utility shutoff locations, and optional budget cap.
  - **ZIP Lookup & Offline Local Emergency Cache:** Enter your 5-digit US ZIP code. Even completely offline, 3-digit ZIP prefix lookup resolves your state, suggested hazards, elevation/high-altitude boil hint, and state emergency portal. When online, a single tap caches nearby **FEMA Open & Designated Shelters**, **NWS weather alerts & NOAA Weather Radio transmitter/SAME code**, **elevation**, **USGS hospitals & fire/EMS stations**, and **nearby pharmacies** strictly in on-device `localStorage`.
  - **Needs Attention & Transparent Baseline Math:** Flags medication supply shortfalls, cold-chain cooling gaps, powered-device battery gaps, and evacuation constraints; computes water, calorie, consumable, power, medication runway, and cash targets with collapsible *"How we calculated"* breakdowns and an **Offline Readiness Vault** (`navigator.storage.persist()` + iOS Safari warnings + backup reminders).
- **Personalized Tiered Shopping Checklist (`Shop`):**
  - **Tier 0 (Free)**, **Tier 1 (Must Buy)**, **Tier 2 (Nice to Buy)**, and **Tier 3 (Optional)** checklists with automatic household filtering, dynamic quantity & budget scaling, hazard priority badges, automatic promotions (e.g., Frio cooler promoted to Tier 1 for cold-chain meds), generated *"For Your Household"* items, dietary pantry callouts, custom user items, and Calm Mode (hides prices & external store links).
- **Crisis Mode (`Crisis`):**
  - **⚡ Power Just Went Out** one-tap action starts the 4-hour fridge timer plus automatic multi-day room-temperature countdown timers for every refrigerated medication.
  - Tap-to-call 24/7 emergency & disaster Rx hotlines (`911`, Poison Help, Maternal Mental Health, `988`, DMHC in CA, EPAP) plus your saved utility, doctor, and vet lines.
  - **Offline Local Shelters, Hospitals, Pharmacies & Active Alerts** with pet-friendly/ADA prioritization, distance & compass bearing, copy-address, sanitized `tel:`, map directions links, and user-pinned custom places that survive online refreshes.
  - **Household Critical Medical Sheet & Home Shutoffs Quick Reference** alongside **AAP Pediatric Fever & Pain Dosing Calculator**, **EPA/CDC Water Disinfection Calculator** (with automatic high-altitude 3-min boil toggle), **Persistent Safety Timers**, and **Personalized 15-Minute Go-Bag Checklists**.
- **Full Offline Reference Library (`Guides`):** 100% of Appendices A–D with instant cross-appendix offline search and Twice-Yearly DST / 3-Month Kid Growth maintenance trackers.
- **Private On-Device Med, Home & Meetup Card (`My Card`):** Stored strictly in your device's `localStorage` (never uploaded), with printable wallet cards, 3-tier family meetup plan, utility/insurance/shutoff dossier, saved shelter summary table, and optional medical-redacted JSON export/import compatible with both v1 and v2 backups.
- **OLED Red-Light Blackout Mode (`🔦`), Light/Dark/System Themes, Text Size Scale (100% / 115% / 130%), and US/Metric Units.**

---

## Development, Testing & Offline Build

Zero runtime or build dependencies — only Node.js ≥ 18 is required:

- **Run unit tests** (state migration, math parity, local intel normalization & offline ZIP table):
  ```bash
  npm test
  ```
- **Build self-contained single-file offline HTML** (`offline-standalone/outage-prep-kit-offline.html`):
  ```bash
  npm run build
  ```
- **Verify standalone bundle is up to date**:
  ```bash
  npm run check
  ```

---

## Deploy to GitHub Pages (Free HTTPS PWA)

1. Push the repository to GitHub on `main`.
2. In your repository on GitHub, open **Settings → Pages**.
3. Under **Build and deployment → Source**, choose **Deploy from a branch**, select **`main`** and **`/ (root)`**, and click **Save**.
4. Your live HTTPS app URL will be `https://<your-github-username>.github.io/outage-prep-kit/`.

## Install onto Your Phone (Offline Mode)

- **iPhone / iPad (Safari):** Open the HTTPS URL in Safari → tap **Share** → **Add to Home Screen** → **Add**. Open the installed icon once while online so Safari precaches all assets, enter your ZIP to cache local shelters/hospitals, and test in **Airplane Mode**.
- **Android (Chrome):** Open the HTTPS URL in Chrome → tap **Install app** (in the banner or `⋮` menu). Open once while online, cache your ZIP, and test in **Airplane Mode**.
- **USB Drive / Zero-Hosting Backup:** Copy `offline-standalone/outage-prep-kit-offline.html` onto your Kiwix USB drive or phone's Files app — it bundles HTML, CSS, data, state engine, local intel engine, and UI into one self-contained file.
