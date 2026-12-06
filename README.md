# Emergency & Cyber Outage Prep Kit — Offline Phone App (PWA)

An installable, **100% offline-first Progressive Web App (PWA)** for iPhone and Android built from the *Emergency & Cyber Outage Prep Kit — Actionable Tiered Edition*. Once opened once and added to your phone's Home Screen, the entire app — checklists, calculators, timers, private Medication Card, and all four Appendices (A–D) — works in **Airplane Mode with zero internet or cell service**.

## Features

- **5-Second Household Personalizer (`Start`):** Toggle Family of 4 vs. 2 Adults, Nursing vs. Formula, California Hazards, EV / V2L / Gas-Hybrid, and 9 regional/medical add-ons. Auto-recalculates water, calorie, power, and remaining budget targets.
- **Tiered Shopping Checklist (`Shop`):** Color-coded **Tier 0 (Free)**, **Tier 1 (Must Buy)**, **Tier 2 (Nice to Buy)**, and **Tier 3 (Optional)** checklists with saved on-device checkmarks, 179 verified retailer buying links (when online), `⚠️` buying traps, 2026 model updates, and 1-tap jumps into the exact offline reference guide.
- **Crisis Mode (`Crisis`):**
  - Tap-to-call 24/7 emergency & disaster Rx hotlines (`911`, Poison Help, Maternal Mental Health, `988`, DMHC, EPAP).
  - **AAP Pediatric Fever & Pain Dosing Calculator** with hard clinical safety guardrails (`<3 mo` ER warning, `<6 mo` ibuprofen lock, weight-band exact `mL` doses).
  - **EPA/CDC Water Disinfection Calculator** (bleach drops by concentration/clarity + altitude boil times).
  - **Persistent Outage Safety Timers** (Fridge 4h, RTF Formula 2h/1h, Breast Milk 4h/24h, Bleach 30m, ClO₂ 4h, Bottle Boil 5m) backed by wall-clock timestamps.
  - **15-Minute Evacuation Go-Bag Checklists** (Last-Minute Six P's, Backpack, Car Tote).
- **Full Offline Reference Library (`Guides`):** 100% of Appendices A–D with instant cross-appendix offline search and Twice-Yearly DST / 3-Month Kid Growth maintenance trackers.
- **Private On-Device Med & Meetup Card (`My Card`):** Stored strictly in your phone's local storage (never sent to any server), with 1-tap Print/PDF and offline JSON backup/transfer between family phones.
- **OLED Red-Light Blackout Mode (`🔦`):** True black OLED background + low-glare red text to conserve phone battery and protect night vision during 3 AM infant feeds.

---

## Deploy to GitHub Pages (Free HTTPS PWA)

1. Create a public GitHub repository (e.g., `outage-prep-kit`) and push the files in this folder to `main`.
2. In your repository on GitHub, open **Settings → Pages**.
3. Under **Build and deployment → Source**, choose **Deploy from a branch**, select **`main`** and **`/ (root)`**, and click **Save**.
4. Within ~60 seconds, your live HTTPS app URL will be:
   `https://<your-github-username>.github.io/outage-prep-kit/`

## Install onto Your Phone (Offline Mode)

- **iPhone / iPad (Safari):** Open the GitHub Pages URL in Safari → tap the **Share** button → tap **Add to Home Screen** → tap **Add**. Open the installed icon once while online so Safari precaches all files, then test in **Airplane Mode**.
- **Android (Chrome):** Open the GitHub Pages URL in Chrome → tap **Install app** (in the banner or `⋮` menu). Open once while online, then test in **Airplane Mode**.
- **USB Drive / Zero-Hosting Backup:** Copy `offline-standalone/outage-prep-kit-offline.html` onto your Kiwix USB drive or phone's Files app — it bundles the entire app into one self-contained HTML file with zero external dependencies.
