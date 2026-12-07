/**
 * kit-extras.js — Crisis Playbooks, Maintenance Calendar (.ics),
 * Printable Fridge / Babysitter Sheet Data, Local Photo Store (IndexedDB),
 * and Native Share / Backup Helper.
 *
 * Pure JS UMD module: `window.PREP_EXTRAS` in browsers and `module.exports` in Node 22.
 * Zero external dependencies; safe DOM / IndexedDB feature guards for headless environments.
 */
(function (root) {
  'use strict';

  /* ==================== HELPERS ==================== */
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const str = (v, max = 500) => {
    if (v === null || v === undefined) return '';
    const s = typeof v === 'string' ? v : String(v);
    return s.trim().slice(0, max);
  };

  function deepFreeze(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    Object.freeze(obj);
    for (const key of Object.keys(obj)) {
      const val = obj[key];
      if (val && typeof val === 'object' && !Object.isFrozen(val)) {
        deepFreeze(val);
      }
    }
    return obj;
  }

  function todayISO(d = new Date()) {
    const dt = d instanceof Date && !Number.isNaN(d.getTime()) ? d : new Date();
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  /* ==================== 1. FIRST 15 MINUTES PLAYBOOKS ==================== */
  const PLAYBOOKS = deepFreeze([
    {
      id: 'power_cyber',
      icon: '⚡',
      title: 'Power or Cyber Outage',
      subtitle: 'First 15 minutes when grid power, cell networks, or internet go down',
      sourceLabel: 'Ready.gov / FCC / USDA / CDC / NFPA',
      sourceUrl: 'https://www.ready.gov/power-outages',
      hazardKeys: ['psps', 'cyber_comms'],
      steps: [
        {
          id: 'pc-1',
          text: 'Use the 4–8 hr cell tower battery window NOW',
          detail: 'Cell towers typically run 4–8 hrs on backup battery (FCC/CISA). Send a brief SMS (less bandwidth than voice) to your out-of-state contact, verify offline maps/app, and turn on Low Power Mode.',
          urgent: true,
          timerAction: null
        },
        {
          id: 'pc-2',
          text: 'Keep fridge & freezer doors closed',
          detail: 'Unopened food stays safe ~4 hrs in a fridge, 24 hrs in a half-full freezer, and 48 hrs in a full freezer (USDA / FoodSafety.gov).',
          urgent: false,
          timerAction: {
            label: 'Start 4h Fridge Timer',
            timerName: 'Fridge closed (4h safe)',
            durationMin: 240
          }
        },
        {
          id: 'pc-3',
          text: 'Unplug electronics & switch off stove/heaters (leave 1 lamp on)',
          detail: 'Turn off oven, cooktop, and space heaters and unplug sensitive gear to prevent restoration fires and surges; leave ONE light switched on so you know when power returns (Ready.gov / NFPA).',
          urgent: false,
          timerAction: null
        },
        {
          id: 'pc-4',
          text: 'Check CO alarms & backup-power placement',
          detail: 'Verify UL 2034 CO alarms on every floor; keep portable generators ≥20 ft from doors, windows, and vents; NEVER run gas stoves, grills, or hybrid cars in a garage (CDC / CPSC).',
          urgent: true,
          timerAction: null
        },
        {
          id: 'pc-5',
          text: 'When power returns: Restoration Safety Check',
          detail: 'Wait 10–15 min for voltage to stabilize before plugging electronics back in; check fridge thermometer (discard perishables >40°F for >2 hrs); verify stove/heaters are clear; recharge power stations & EVs (Ready.gov / USDA).',
          urgent: false,
          timerAction: null
        }
      ]
    },
    {
      id: 'earthquake',
      icon: '🌎',
      title: 'Earthquake (After Shaking Stops)',
      subtitle: 'Immediate injury check, gas/water shutoff decisions, hazards & check-in',
      sourceLabel: 'USGS / Earthquake Country Alliance / FEMA / PG&E',
      sourceUrl: 'https://www.earthquakecountry.org/step5/',
      hazardKeys: ['earthquake'],
      steps: [
        {
          id: 'eq-1',
          text: 'Check injuries & put on bedside shoes, gloves, and headlamp',
          detail: 'Put on closed-toe shoes and leather gloves before walking through broken glass. Expect strong aftershocks (USGS / Earthquake Country Alliance).',
          urgent: true,
          timerAction: null
        },
        {
          id: 'eq-2',
          text: 'Sniff & listen for gas BEFORE touching switches or flames',
          detail: 'Shut off the gas main ONLY if you smell gas, hear hissing, or see a broken line/fast-spinning dial; once shut off, only the utility can restore service (PG&E / SoCalGas).',
          urgent: true,
          timerAction: null
        },
        {
          id: 'eq-3',
          text: 'Hold toilet flushing & check water pipes',
          detail: 'Do not flush toilets until sewer lines are confirmed intact; shut house water main only if pipes break; remember tank water heaters hold 40–50 gal of backup water (FEMA).',
          urgent: false,
          timerAction: null
        },
        {
          id: 'eq-4',
          text: 'Check for structural, electrical & fire hazards',
          detail: 'Look for chimney cracks, leaning walls, downed/sparking wires, or chemical spills; keep your ABC fire extinguisher ready and exit outside if the structure looks unsafe.',
          urgent: false,
          timerAction: null
        },
        {
          id: 'eq-5',
          text: 'Text out-of-state contact & tune NOAA/AM radio',
          detail: 'Keep 911 clear for life-threatening emergencies; send one short SMS to your out-of-state check-in contact and monitor local emergency broadcasts.',
          urgent: false,
          timerAction: null
        }
      ]
    },
    {
      id: 'wildfire_evac',
      icon: '🔥',
      title: 'Wildfire Smoke & Evacuation',
      subtitle: 'Leave early on warning, stage vehicle, seal indoor air & grab the Six P’s',
      sourceLabel: 'CAL FIRE / EPA / CARB / AAP',
      sourceUrl: 'https://www.readyforwildfire.org/prepare-for-wildfire/go-evacuation-guide',
      hazardKeys: ['wildfire_smoke'],
      steps: [
        {
          id: 'wf-1',
          text: 'Evacuation Warning = LEAVE EARLY with kids, elders, or pets',
          detail: 'Gridlock and heavy smoke shut routes fast; do not wait for a Mandatory Evacuation Order if you have young children, medical devices, or mobility needs (CAL FIRE).',
          urgent: true,
          timerAction: null
        },
        {
          id: 'wf-2',
          text: 'Back vehicle into driveway facing out & keep keys on you',
          detail: 'Keep car windows/doors shut, verify the garage manual-release cord if power fails, and load your Go-Bag + Car Tote.',
          urgent: false,
          timerAction: null
        },
        {
          id: 'wf-3',
          text: 'Seal indoor air & run HEPA on High (Ion OFF)',
          detail: 'Close all windows, doors, and HVAC fresh-air intakes while sheltering or packing; run your CARB-certified HEPA purifier on High in the clean-air bedroom (EPA / CARB).',
          urgent: false,
          timerAction: null
        },
        {
          id: 'wf-4',
          text: 'Grab the Six P’s & Last-Minute Medicals',
          detail: 'People & Pets, Papers (Recovery Folder/IDs), Prescriptions (incl. cold-chain meds in cooler/Frio), Pictures/drives, Personal computers, Plastic/Cash.',
          urgent: false,
          timerAction: null
        },
        {
          id: 'wf-5',
          text: 'Mask safely (never <2 yr) & set car A/C to Recirculate',
          detail: 'Wear NIOSH N95 (adults) or petite KF94 (ages 2+ for brief transfers; NEVER masks under age 2 — AAP/EPA); drive pre-mapped primary or backup routes.',
          urgent: false,
          timerAction: null
        }
      ]
    },
    {
      id: 'boil_water',
      icon: '💧',
      title: 'Boil-Water / Unsafe Tap Notice',
      subtitle: 'Bottled/RTF swap, rolling boil times, ≥158°F formula rule & bleach/ClO₂ backup',
      sourceLabel: 'CDC / EPA',
      sourceUrl: 'https://www.cdc.gov/water-emergency/about/index.html',
      hazardKeys: ['earthquake', 'hurricane_flood', 'psps'],
      steps: [
        {
          id: 'bw-1',
          text: 'Switch immediately to sealed bottled water or RTF formula',
          detail: 'Use bottled water for drinking, brushing teeth, ice, and food prep; discard any ice made after the notice began (CDC / EPA).',
          urgent: true,
          timerAction: null
        },
        {
          id: 'bw-2',
          text: 'Rolling boil 1 min (3 min at ≥5,000–6,500 ft)',
          detail: 'Bring clear water to a full rolling boil for 1 full minute (or 3 full minutes at elevations ≥5,000 ft EPA / ≥6,500 ft CDC), then cool covered in clean sanitized containers.',
          urgent: false,
          timerAction: null
        },
        {
          id: 'bw-3',
          text: 'Infant formula (<2 mo / high-risk): ≥158°F hot-mix rule',
          detail: 'For infants <2 months, premature, or immunocompromised using powdered formula, mix with water heated to ≥158°F (70°C) to kill Cronobacter, then cool to body temp before feeding (CDC). Never use Sawyer filter alone for infant formula.',
          urgent: true,
          timerAction: null
        },
        {
          id: 'bw-4',
          text: 'No-heat backup: pre-filter + unscented bleach or ClO₂ tabs',
          detail: 'Filter cloudy water through clean cloth or Sawyer first, then disinfect with unscented 6% or 8.25% bleach (use Crisis Water Calc, wait 30 min) or ClO₂ tablets (kills viruses + Cryptosporidium) (EPA / CDC).',
          urgent: false,
          timerAction: null
        },
        {
          id: 'bw-5',
          text: 'Use boiled/bottled water for hands & baby bottles',
          detail: 'Wash hands with soap + boiled/bottled water (or ≥60% alcohol sanitizer when visibly clean); wash and sanitize baby bottles & pump parts with boiled or bottled water only (CDC).',
          urgent: false,
          timerAction: null
        }
      ]
    },
    {
      id: 'storm_temp',
      icon: '🌡️',
      title: 'Extreme Heat, Freeze, Flood & Storm',
      subtitle: 'Pre-impact fueling/water, infant heat & cold rules, CO alarms & downed power lines',
      sourceLabel: 'Ready.gov / AAP / CDC / NFPA / NWS',
      sourceUrl: 'https://www.ready.gov/severe-weather',
      hazardKeys: ['extreme_heat', 'freeze_cold', 'winter_storm', 'hurricane_flood', 'tornado'],
      steps: [
        {
          id: 'st-1',
          text: 'Charge, fuel & fill water BEFORE peak impact',
          detail: 'Top EVs to 90–100%, gas/hybrid to ≥½ tank, charge power stations & phones, and fill WaterBOB/clean tubs if power or a well pump may fail (Ready.gov).',
          urgent: true,
          timerAction: null
        },
        {
          id: 'st-2',
          text: 'Extreme Heat (>90°F indoor): move to AC, no hot fan on kids',
          detail: 'Relocate infants, elders, and pregnant/medical members to air-conditioned Plan A / cooling center. Above ~90°F avoid blowing hot fan air directly on children; offer infants <6 mo extra breast milk/formula feeds (ZERO plain water) (AAP / CDC).',
          urgent: false,
          timerAction: null
        },
        {
          id: 'st-3',
          text: 'Extreme Cold / Freeze: 1 interior room & safe infant sleep',
          detail: 'Consolidate everyone in one interior room, layer dry clothes/hats, and drip faucets/protect pipes; move infants <1 yr to heated shelter if indoor temps drop unsafe (safe sleep: firm flat surface, NO loose blankets in cribs — AAP).',
          urgent: false,
          timerAction: null
        },
        {
          id: 'st-4',
          text: 'Heating & CO safety: NEVER use ovens, camp stoves, or grills indoors',
          detail: 'Verify UL 2034 CO alarms on every floor; never use gas ovens, camp stoves, charcoal grills, or outdoor heaters inside; vent and supervise any indoor-rated propane heater (NFPA / CPSC).',
          urgent: true,
          timerAction: null
        },
        {
          id: 'st-5',
          text: 'Flood, wind & downed lines: Turn Around, Don’t Drown',
          detail: 'Never walk or drive into floodwater; stay ≥35 ft away from downed power lines; unplug sensitive electronics ahead of lightning surges (Ready.gov / NWS).',
          urgent: false,
          timerAction: null
        }
      ]
    }
  ]);

  /* ==================== 2. PLAYBOOK SORTING ==================== */
  function extractHazardSet(profile) {
    const src = profile?.hazards ?? profile?.H ?? [];
    if (src instanceof Set) return src;
    if (Array.isArray(src)) return new Set(src);
    if (src && typeof src[Symbol.iterator] === 'function') return new Set(src);
    return new Set();
  }

  function sortPlaybooksForProfile(profile) {
    const hazardSet = extractHazardSet(profile);
    const relevantList = [];
    const otherList = [];
    for (const pb of PLAYBOOKS) {
      const relevant = pb.hazardKeys.some((hk) => hazardSet.has(hk));
      const augmented = { ...pb, relevant };
      if (relevant) relevantList.push(augmented);
      else otherList.push(augmented);
    }
    return [...relevantList, ...otherList];
  }

  /* ==================== 3. MAINTENANCE SUMMARY & RFC 5545 .ICS ==================== */
  function resolveNow(nowInput) {
    if (typeof nowInput === 'string') {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(nowInput.trim());
      if (m) {
        const y = Number(m[1]);
        const mo = Number(m[2]);
        const d = Number(m[3]);
        return { y, m: mo, d, dt: new Date(Date.UTC(y, mo - 1, d, 12, 0, 0)) };
      }
      const parsed = new Date(nowInput);
      if (!Number.isNaN(parsed.getTime())) {
        return { y: parsed.getFullYear(), m: parsed.getMonth() + 1, d: parsed.getDate(), dt: parsed };
      }
    }
    if (nowInput instanceof Date && !Number.isNaN(nowInput.getTime())) {
      return { y: nowInput.getFullYear(), m: nowInput.getMonth() + 1, d: nowInput.getDate(), dt: nowInput };
    }
    const dt = new Date();
    return { y: dt.getFullYear(), m: dt.getMonth() + 1, d: dt.getDate(), dt };
  }

  const ymdInt = (y, m, d) => y * 10000 + m * 100 + d;

  function nthWeekdayOfMonth(year, month1to12, weekday0to6, nth) {
    const firstDow = new Date(year, month1to12 - 1, 1).getDay();
    const offset = (weekday0to6 - firstDow + 7) % 7;
    const day = 1 + offset + (nth - 1) * 7;
    return { y: year, m: month1to12, d: day };
  }

  function nextNthWeekdayOnOrAfter(nowParts, month1to12, weekday0to6, nth) {
    const nowKey = ymdInt(nowParts.y, nowParts.m, nowParts.d);
    const candThisYear = nthWeekdayOfMonth(nowParts.y, month1to12, weekday0to6, nth);
    if (ymdInt(candThisYear.y, candThisYear.m, candThisYear.d) >= nowKey) {
      return candThisYear;
    }
    return nthWeekdayOfMonth(nowParts.y + 1, month1to12, weekday0to6, nth);
  }

  function addMonthsLocal(y, m, d, deltaMonths) {
    const total = y * 12 + (m - 1) + deltaMonths;
    const ny = Math.floor(total / 12);
    const nm = (total % 12) + 1;
    const maxDay = new Date(ny, nm, 0).getDate();
    return { y: ny, m: nm, d: Math.min(d, maxDay) };
  }

  const pad2 = (n) => String(n).padStart(2, '0');

  function formatFloating10am(parts) {
    return `${parts.y}${pad2(parts.m)}${pad2(parts.d)}T100000`;
  }

  function formatDtStampUTC(dt) {
    return (
      `${dt.getUTCFullYear()}${pad2(dt.getUTCMonth() + 1)}${pad2(dt.getUTCDate())}` +
      `T${pad2(dt.getUTCHours())}${pad2(dt.getUTCMinutes())}${pad2(dt.getUTCSeconds())}Z`
    );
  }

  function escapeIcsText(val) {
    return String(val ?? '')
      .replace(/\\/g, '\\\\')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .replace(/\n/g, '\\n')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,');
  }

  const textEncoder = typeof TextEncoder === 'function' ? new TextEncoder() : null;

  function charUtf8Length(ch) {
    if (textEncoder) return textEncoder.encode(ch).length;
    const cp = ch.codePointAt(0);
    if (cp <= 0x7f) return 1;
    if (cp <= 0x7ff) return 2;
    if (cp <= 0xffff) return 3;
    return 4;
  }

  /**
   * RFC 5545 Section 3.1 byte-safe line folding:
   * Every physical line is <= 75 UTF-8 octets; continuation lines start with a single SPACE (' ').
   */
  function foldIcsLine(line) {
    const raw = String(line ?? '');
    const out = [];
    let current = '';
    let currentBytes = 0;
    let limit = 75;

    for (const ch of raw) {
      const chBytes = charUtf8Length(ch);
      if (currentBytes + chBytes > limit) {
        out.push(current);
        current = ' ' + ch;
        currentBytes = 1 + chBytes;
        limit = 75;
      } else {
        current += ch;
        currentBytes += chBytes;
      }
    }
    if (current.length > 0 || out.length === 0) {
      out.push(current);
    }
    return out.join('\r\n');
  }

  function getMaintenanceSpecs(profile, opts = {}) {
    const hasKids = Boolean(profile?.hasKids || opts.includeKids);
    const nowParts = resolveNow(opts.now);

    const springDate = nextNthWeekdayOnOrAfter(nowParts, 3, 0, 2); // 2nd Sun March
    const fallDate = nextNthWeekdayOnOrAfter(nowParts, 11, 0, 1); // 1st Sun November
    const bleachDate = addMonthsLocal(nowParts.y, nowParts.m, nowParts.d, 12);
    const kidDate = addMonthsLocal(nowParts.y, nowParts.m, nowParts.d, 3);

    return [
      {
        id: 'dst-spring',
        uid: 'outage-prep-kit-dst-spring@local',
        title: 'Spring DST Outage Kit Sweep (15–30 min)',
        cadence: 'Yearly · 2nd Sunday of March',
        included: true,
        reason: 'All households — test smoke & CO alarms, top off power stations, rotate stored water & snacks, verify cash/docs.',
        dtStart: formatFloating10am(springDate),
        duration: 'PT30M',
        rrule: 'FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
        description:
          'Spring Outage Prep Kit Sweep:\n' +
          '1. Test smoke & UL 2034 CO alarms on every floor.\n' +
          '2. Recharge LiFePO4 power stations, headlamps, lanterns & NOAA radio.\n' +
          '3. Rotate untreated stored tap water (every 6 mo; Reliance manual 90d) or verify Water Preserver (5 yr), check pantry/Rx expirations, and test garage manual release.'
      },
      {
        id: 'dst-fall',
        uid: 'outage-prep-kit-dst-fall@local',
        title: 'Fall DST Outage Kit Sweep (15–30 min)',
        cadence: 'Yearly · 1st Sunday of November',
        included: true,
        reason: 'All households — test smoke & CO alarms, inspect winter/storm & heating safety gear, rotate stored water & Rx.',
        dtStart: formatFloating10am(fallDate),
        duration: 'PT30M',
        rrule: 'FREQ=YEARLY;BYMONTH=11;BYDAY=1SU',
        description:
          'Fall Outage Prep Kit Sweep:\n' +
          '1. Test smoke & UL 2034 CO alarms on every floor before winter heating season.\n' +
          '2. Recharge power stations, headlamps & NOAA radio; inspect extra blankets, pipe insulation & camp fuel.\n' +
          '3. Rotate water & food staples, check Rx buffers & extinguishers.'
      },
      {
        id: 'bleach-annual',
        uid: 'outage-prep-kit-bleach-annual@local',
        title: 'Replace Unscented Bleach for Water Disinfection',
        cadence: 'Yearly (1-yr shelf life)',
        included: true,
        reason: 'Clorox / plain unscented sodium hypochlorite loses potency after ~1 year (EPA / Ready.gov).',
        dtStart: formatFloating10am(bleachDate),
        duration: 'PT30M',
        rrule: 'FREQ=YEARLY',
        description:
          'Annual Water Bleach Replacement:\n' +
          'Plain unscented liquid sodium hypochlorite (6% or 8.25% — never scented, splashless, or color-safe) loses disinfection strength after 1 year. Replace bottle and verify 1 mL eyedropper is intact.'
      },
      {
        id: 'kid-growth',
        uid: 'outage-prep-kit-kid-growth@local',
        title: 'Quarterly Kid Weight, Dosing Card & Diaper Check',
        cadence: 'Every 3 months',
        included: hasKids,
        reason: hasKids
          ? 'Children in household — update child weights for mL fever dosing, diaper/clothing sizes, formula/snacks & Go-Bag.'
          : 'Included automatically when children are in your household.',
        dtStart: formatFloating10am(kidDate),
        duration: 'PT30M',
        rrule: 'FREQ=MONTHLY;INTERVAL=3',
        description:
          'Quarterly Kid Growth & Dosing Check:\n' +
          '1. Weigh each child and update weight in My Card so pediatric acetaminophen/ibuprofen mL doses stay accurate.\n' +
          '2. Rotate diapers/pull-ups & Go-Bag spare outfits to the next size up.\n' +
          '3. Check formula/pouch/OTC expiration dates.'
      }
    ];
  }

  function getMaintenanceSummary(profile, opts = {}) {
    return getMaintenanceSpecs(profile, opts).map(({ id, title, cadence, included, reason }) => ({
      id,
      title,
      cadence,
      included,
      reason
    }));
  }

  function buildMaintenanceICS(profile, opts = {}) {
    const nowParts = resolveNow(opts.now);
    const dtStamp = formatDtStampUTC(nowParts.dt);
    const events = getMaintenanceSpecs(profile, opts).filter((ev) => ev.included);

    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Outage Prep Kit//Offline Maintenance Reminders//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH'
    ];

    for (const ev of events) {
      lines.push(
        'BEGIN:VEVENT',
        `UID:${ev.uid}`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART:${ev.dtStart}`,
        `DURATION:${ev.duration}`,
        `RRULE:${ev.rrule}`,
        `SUMMARY:${escapeIcsText(ev.title)}`,
        `DESCRIPTION:${escapeIcsText(ev.description)}`,
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeIcsText(`Tomorrow: ${ev.title}`)}`,
        'TRIGGER:-P1D',
        'END:VALARM',
        'END:VEVENT'
      );
    }

    lines.push('END:VCALENDAR');
    return lines.map(foldIcsLine).join('\r\n') + '\r\n';
  }

  function downloadBlobInBrowser(blob, filename) {
    if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      return false;
    }
    const url = URL.createObjectURL(blob);
    let clicked = false;
    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      if (document.body && typeof document.body.appendChild === 'function') {
        document.body.appendChild(a);
      }
      a.click();
      clicked = true;
      if (typeof a.remove === 'function') a.remove();
      return true;
    } finally {
      if (typeof URL.revokeObjectURL === 'function') {
        if (clicked && typeof setTimeout === 'function') {
          setTimeout(() => { try { URL.revokeObjectURL(url); } catch (_) {} }, 1500);
        } else {
          try { URL.revokeObjectURL(url); } catch (_) {}
        }
      }
    }
  }

  function downloadMaintenanceICS(profile, opts = {}) {
    const ics = buildMaintenanceICS(profile, opts);
    const filename = opts.filename || 'outage-prep-kit-reminders.ics';
    const blob = typeof Blob === 'function'
      ? new Blob([ics], { type: 'text/calendar;charset=utf-8' })
      : null;

    if (typeof opts.downloadFn === 'function') {
      opts.downloadFn(blob, filename, ics);
      return { downloaded: true, filename, ics };
    }
    if (blob && downloadBlobInBrowser(blob, filename)) {
      return { downloaded: true, filename, ics };
    }
    return { downloaded: false, filename, ics };
  }

  /* ==================== 4. PRINTABLE FRIDGE / CAREGIVER SHEET ==================== */
  function formatAgeLabel(months) {
    if (months === null || months === undefined || !Number.isFinite(Number(months))) return '';
    const m = Math.max(0, Number(months));
    if (m < 24) return `${Math.floor(m)} mo`;
    return `${Math.floor(m / 12)} y`;
  }

  function buildHouseholdTitle(state, P) {
    const members = Array.isArray(P?.members) ? P.members : (Array.isArray(state?.household?.members) ? state.household.members : []);
    const total = Number.isFinite(Number(P?.people)) ? Number(P.people) : members.length;
    const counts = isObj(P?.counts) ? P.counts : { infant: 0, toddler: 0, child: 0, teen: 0, adult: 0, senior: 0 };
    if (!isObj(P?.counts)) {
      for (const m of members) {
        const g = m?.group || m?.ageGroup || 'adult';
        counts[g] = (counts[g] || 0) + 1;
      }
    }
    const parts = [];
    const adults = counts.adult || 0;
    const seniors = counts.senior || 0;
    const teens = counts.teen || 0;
    const children = counts.child || 0;
    const toddlers = counts.toddler || 0;
    const infants = counts.infant || 0;

    if (adults > 0) parts.push(`${adults} ${adults === 1 ? 'Adult' : 'Adults'}`);
    if (seniors > 0) parts.push(`${seniors} ${seniors === 1 ? 'Older Adult' : 'Older Adults'}`);
    if (teens > 0) parts.push(`${teens} ${teens === 1 ? 'Teen' : 'Teens'}`);
    if (children > 0) parts.push(`${children} ${children === 1 ? 'Child' : 'Children'}`);
    if (toddlers > 0) parts.push(`${toddlers} ${toddlers === 1 ? 'Toddler' : 'Toddlers'}`);
    if (infants > 0) parts.push(`${infants} ${infants === 1 ? 'Infant' : 'Infants'}`);

    const head = `${total} ${total === 1 ? 'Person' : 'People'}`;
    return parts.length ? `${head} · ${parts.join(', ')}` : head;
  }

  function findDosingBand(bands, weightLb) {
    if (!Array.isArray(bands) || weightLb === null) return null;
    const exact = bands.find((b) => weightLb >= b.minLb && weightLb <= b.maxLb);
    if (exact) return exact;
    if (weightLb >= 12 && weightLb <= 95) {
      const floored = Math.floor(weightLb);
      return bands.find((b) => floored >= b.minLb && floored <= b.maxLb) || null;
    }
    return null;
  }

  function computeKidDosing(pm, bands) {
    const months = Number(pm?.months);
    const ageLabel = formatAgeLabel(months);
    const rawW = pm?.weightLb;
    const weightLb = (rawW !== null && rawW !== undefined && rawW !== '' && Number.isFinite(Number(rawW)))
      ? Number(rawW)
      : null;
    const band = weightLb !== null ? findDosingBand(bands, weightLb) : null;
    const name = str(pm?.name) || 'Child';

    if (months < 3) {
      return {
        name,
        ageLabel,
        weightLb,
        bandLabel: band ? band.label : (weightLb !== null ? `${weightLb} lb` : 'No weight'),
        acetDose: 'Call MD / ER first',
        ibuDose: 'NEVER (<6 mo)',
        ibuInfantDose: 'NEVER (<6 mo)',
        ibuChildDose: 'NEVER (<6 mo)',
        warning: 'Under 3 mo: rectal temp ≥100.4°F = immediate ER/pediatrician BEFORE fever meds'
      };
    }

    if (months < 6) {
      return {
        name,
        ageLabel,
        weightLb,
        bandLabel: band ? band.label : (weightLb !== null ? `${weightLb} lb` : 'No weight'),
        acetDose: band ? band.acet : 'Weigh child',
        ibuDose: 'NEVER (<6 mo)',
        ibuInfantDose: 'NEVER (<6 mo)',
        ibuChildDose: 'NEVER (<6 mo)',
        warning: 'NO ibuprofen under 6 mo · NO plain water under 6 mo'
      };
    }

    if (weightLb === null) {
      return {
        name,
        ageLabel,
        weightLb: null,
        bandLabel: 'Weight needed',
        acetDose: 'Add weight in My Card',
        ibuDose: 'Add weight in My Card',
        ibuInfantDose: 'Add weight in My Card',
        ibuChildDose: 'Add weight in My Card',
        warning: months < 12
          ? 'NO honey under 12 mo · Confirm dose <2 yr with MD'
          : (months < 24 ? 'Confirm dose <2 yr with pediatrician' : '')
      };
    }

    if (weightLb < 12) {
      return {
        name,
        ageLabel,
        weightLb,
        bandLabel: '<12 lb',
        acetDose: 'Call MD (<12 lb)',
        ibuDose: 'Call MD (<12 lb)',
        ibuInfantDose: 'Call MD (<12 lb)',
        ibuChildDose: 'Call MD (<12 lb)',
        warning: months < 12
          ? 'Under 12 lb — call pediatrician for exact mL dose · NO honey <12 mo'
          : 'Under 12 lb — call pediatrician for exact mL dose'
      };
    }

    if (weightLb > 95) {
      return {
        name,
        ageLabel,
        weightLb,
        bandLabel: '>95 lb',
        acetDose: 'Adult / MD dose (>95 lb)',
        ibuDose: 'Adult / MD dose (>95 lb)',
        ibuInfantDose: '—',
        ibuChildDose: 'Adult / MD dose (>95 lb)',
        warning: 'Weight >95 lb — use package label / adult or MD dosing'
      };
    }

    if (!band) {
      return {
        name,
        ageLabel,
        weightLb,
        bandLabel: `${weightLb} lb`,
        acetDose: 'Confirm with MD',
        ibuDose: 'Confirm with MD',
        ibuInfantDose: 'Confirm with MD',
        ibuChildDose: 'Confirm with MD',
        warning: 'Verify exact weight band with pediatrician'
      };
    }

    const ibuDose = band.ibuInfant && band.ibuInfant !== '—'
      ? `${band.ibuChild} (Child 100mg/5mL) / ${band.ibuInfant} (Infant 50mg/1.25mL)`
      : band.ibuChild;

    let warning = 'Max 5 acet doses / 4 ibu doses in 24h · Never mix concentrations';
    if (months < 12) {
      warning = 'Under 12 mo: NO honey · Confirm dose <2 yr with MD';
    } else if (months < 24) {
      warning = 'Confirm dose <2 yr with pediatrician · Use exact syringe for bottle';
    } else if (months < 48) {
      warning = 'Max 5 acet / 4 ibu doses in 24h · NO masks <2 yr · NO choking foods <4 yr';
    }

    return {
      name,
      ageLabel,
      weightLb,
      bandLabel: band.label,
      acetDose: band.acet,
      ibuDose,
      ibuInfantDose: band.ibuInfant,
      ibuChildDose: band.ibuChild,
      warning
    };
  }

  function extractLocalPlaces(intel) {
    const shelters = [];
    const hospitals = [];
    const seenShelters = new Set();
    const seenHospitals = new Set();

    const addUnique = (target, seen, p) => {
      if (!p || typeof p !== 'object') return;
      const idKey = str(p.id) || `${str(p.name).toLowerCase()}|${str(p.address).toLowerCase()}`;
      if (!idKey || seen.has(idKey)) return;
      seen.add(idKey);
      target.push(p);
    };

    const getCat = (p) => str(p?.kind || p?.category).toLowerCase();

    if (Array.isArray(intel?.pinned)) {
      for (const p of intel.pinned) {
        const c = getCat(p);
        if (c === 'shelter' || c === 'shelters' || c === 'cooling') addUnique(shelters, seenShelters, p);
        else if (c === 'hospital' || c === 'hospitals') addUnique(hospitals, seenHospitals, p);
      }
    }

    if (Array.isArray(intel?.shelters?.items)) {
      for (const p of intel.shelters.items) addUnique(shelters, seenShelters, p);
    }
    if (Array.isArray(intel?.hospitals?.items)) {
      for (const p of intel.hospitals.items) addUnique(hospitals, seenHospitals, p);
    }

    if (Array.isArray(intel?.places)) {
      for (const p of intel.places) {
        const c = getCat(p);
        if (c === 'shelter' || c === 'shelters' || c === 'cooling') addUnique(shelters, seenShelters, p);
        else if (c === 'hospital' || c === 'hospitals') addUnique(hospitals, seenHospitals, p);
      }
    }

    return {
      shelters: shelters.slice(0, 2),
      hospitals: hospitals.slice(0, 2)
    };
  }

  function buildFridgeSheetData(state, P, intel, DATA, today) {
    const st = isObj(state) ? state : {};
    const prof = isObj(P) ? P : {};
    const generatedDate = str(today) || str(prof.today) || todayISO();

    // Location label (supports local-intel.js `intel.place` + `intel.zip`, plus fallback `intel.location` / `state.scenario.stateAbbr`)
    const pl = isObj(intel?.place) ? intel.place : (isObj(intel?.location) ? intel.location : {});
    const city = str(pl.city);
    const stateAbbr = (str(pl.stateAbbr || pl.state || st.scenario?.stateAbbr || prof.stateAbbr)).toUpperCase();
    const zip = str(intel?.zip || pl.zip || prof.zip);
    const cityState = [city, stateAbbr].filter(Boolean).join(', ');
    const locationLabel = [cityState, zip].filter(Boolean).join(' ') || '';

    // Hotlines
    const hotlines = [
      {
        name: 'Emergency Services',
        number: '911',
        note: prof.postpartumCount > 0
          ? 'Up to 1 yr postpartum? Say immediately: "I had a baby in the last year."'
          : 'Life-threatening medical, fire, or police emergency',
        urgent: true
      },
      {
        name: 'Poison Help (US Poison Control)',
        number: '1-800-222-1222',
        note: '24/7 — call immediately for iron/vitamin or medication ingestion',
        urgent: true
      },
      {
        name: 'Suicide & Crisis Lifeline',
        number: '988',
        note: 'Free 24/7 call or text',
        urgent: false
      }
    ];

    const utils = st.home?.utilities || {};
    if (str(utils.outagePhone)) {
      hotlines.push({
        name: str(utils.electricName) ? `${str(utils.electricName)} Outage` : 'Electric Utility Outage',
        number: str(utils.outagePhone),
        note: str(utils.electricAccount) ? `Acct: ${str(utils.electricAccount)}` : '24/7 outage reporting line',
        urgent: false
      });
    }
    if (str(utils.gasPhone)) {
      hotlines.push({
        name: 'Gas Utility Emergency',
        number: str(utils.gasPhone),
        note: 'Gas leak / shutoff emergency line',
        urgent: true
      });
    }
    if (str(utils.waterPhone)) {
      hotlines.push({
        name: 'Water Utility',
        number: str(utils.waterPhone),
        note: 'Water main / boil-water agency line',
        urgent: false
      });
    }

    // Kids dosing
    const members = Array.isArray(prof.members) ? prof.members : [];
    const dosingBands = Array.isArray(DATA?.dosing?.bands) ? DATA.dosing.bands : [];
    const kids = members
      .filter((pm) => Number.isFinite(Number(pm?.months)) && Number(pm.months) < 216)
      .map((pm) => computeKidDosing(pm, dosingBands));

    // Allergies (anaphylaxis -> severe -> mild -> unknown)
    const sevRank = { anaphylaxis: 0, severe: 1, mild: 2, '': 3 };
    const allergySourceMembers = members.length
      ? members
      : (Array.isArray(st.household?.members) ? st.household.members : []);
    const rawAllergies = [];
    for (const pm of allergySourceMembers) {
      const mName = str(pm?.name) || 'Member';
      const memAllergies = Array.isArray(pm?.ref?.allergies)
        ? pm.ref.allergies
        : (Array.isArray(pm?.allergies) ? pm.allergies : []);
      const memMeds = Array.isArray(pm?.ref?.meds)
        ? pm.ref.meds
        : (Array.isArray(pm?.meds) ? pm.meds : []);
      const hasEpiMed = memMeds.some((m) => /epi|auvi|adrenaclick|neffy/i.test(str(m?.name)));

      for (const a of memAllergies) {
        const allergen = str(a?.name || a?.allergen);
        if (!allergen) continue;
        const severity = str(a?.severity).toLowerCase();
        rawAllergies.push({
          memberName: mName,
          allergen,
          kind: str(a?.kind) || 'unknown',
          severity,
          reaction: str(a?.reaction),
          hasEpi: Boolean(a?.epinephrine || (severity === 'anaphylaxis' && hasEpiMed))
        });
      }
    }
    const allergies = rawAllergies.sort((a, b) => {
      const ra = sevRank[a.severity] ?? 3;
      const rb = sevRank[b.severity] ?? 3;
      return ra - rb;
    });

    // Critical or Cold-Chain Meds (human + pet)
    const medSources = [];
    if (Array.isArray(prof.meds) || Array.isArray(prof.petMeds)) {
      for (const entry of (prof.meds || [])) medSources.push(entry);
      for (const entry of (prof.petMeds || [])) medSources.push(entry);
    } else {
      for (const m of (st.household?.members || [])) {
        for (const med of (m?.meds || [])) medSources.push({ ownerName: str(m.name) || 'Member', med });
      }
      for (const p of (st.household?.pets || [])) {
        for (const med of (p?.meds || [])) medSources.push({ ownerName: str(p.name) || str(p.type) || 'Pet', med });
      }
    }

    const criticalMeds = [];
    for (const entry of medSources) {
      const med = isObj(entry?.med) ? entry.med : entry;
      if (!med || (!med.critical && !med.coldChain)) continue;
      criticalMeds.push({
        ownerName: str(entry?.ownerName),
        name: str(med.name) || (med.coldChain ? 'Cold-chain medication' : 'Critical medication'),
        strength: str(med.strength),
        schedule: str(med.schedule),
        coldChain: Boolean(med.coldChain),
        roomTempLimitDays: med.roomTempLimitDays ?? null,
        roomTempMaxF: med.roomTempMaxF ?? null,
        critical: Boolean(med.critical),
        notes: str(med.notes)
      });
    }

    // Shutoffs
    const h = st.home || {};
    const shutoffs = {
      gas: str(h.gasShutoff?.location),
      gasTool: str(h.gasShutoff?.toolLocation),
      water: str(h.waterMain?.location),
      breaker: str(h.breakerPanel?.location),
      docs: str(h.documents?.location),
      spareKey: str(h.spareKey)
    };

    // Contacts
    const c = st.contacts || {};
    const contacts = {
      pediatrician: str(c.pediatrician),
      obDoctor: str(c.obDoctor),
      pcp: str(c.pcp),
      pharmacy: str(c.pharmacy),
      outOfStateContact: str(c.outOfStateContact),
      neighbor: str(c.neighbor),
      evacRide: str(c.evacRide),
      meetupHome: str(c.meetupHome),
      meetupNeighborhood: str(c.meetupNeighborhood),
      meetupOutOfArea: str(c.meetupOutOfArea),
      evacRoutes: Array.isArray(c.evacRoutes) ? c.evacRoutes.map((r) => str(r)).filter(Boolean) : []
    };

    // Local places
    const localPlaces = extractLocalPlaces(intel);

    // Top 4 bans
    const bans = (Array.isArray(DATA?.dosing?.bans) ? DATA.dosing.bans : []).slice(0, 4);

    return {
      generatedDate,
      householdTitle: buildHouseholdTitle(st, prof),
      locationLabel,
      hotlines,
      kids,
      allergies,
      criticalMeds,
      shutoffs,
      contacts,
      localPlaces,
      bans
    };
  }

  /* ==================== 5. LOCAL PHOTO STORE (INDEXEDDB) ==================== */
  const PHOTO_DB_NAME = 'prep_kit_photos_v1';
  const PHOTO_STORE_NAME = 'photos';
  const PHOTO_SLOTS = deepFreeze([
    { key: 'gas', label: 'Gas Shutoff', hint: 'Valve + wrench location' },
    { key: 'water', label: 'Water Main', hint: 'Main shutoff valve' },
    { key: 'breaker', label: 'Electrical Panel', hint: 'Main breaker + labels' },
    { key: 'docs', label: 'Docs & Meetup Map', hint: 'Recovery folder / route map' }
  ]);
  const VALID_PHOTO_SLOTS = new Set(PHOTO_SLOTS.map((s) => s.key));

  function assertValidPhotoSlot(slot) {
    if (typeof slot !== 'string' || !VALID_PHOTO_SLOTS.has(slot)) {
      throw new Error(`Invalid photo slot "${String(slot)}". Expected one of: ${[...VALID_PHOTO_SLOTS].join(', ')}`);
    }
  }

  function resolveIndexedDB(opts = {}) {
    if (opts && opts.indexedDB !== undefined) return opts.indexedDB;
    try {
      if (typeof indexedDB !== 'undefined' && indexedDB) return indexedDB;
    } catch (_) {
      return null;
    }
    return null;
  }

  function isPhotoStoreSupported(opts = {}) {
    return Boolean(resolveIndexedDB(opts));
  }

  function openPhotoDB(idbFactory) {
    return new Promise((resolve, reject) => {
      let req;
      try {
        req = idbFactory.open(PHOTO_DB_NAME, 1);
      } catch (err) {
        reject(err);
        return;
      }
      req.onupgradeneeded = (ev) => {
        const db = (ev && ev.target && ev.target.result) || req.result;
        if (db && !db.objectStoreNames.contains(PHOTO_STORE_NAME)) {
          db.createObjectStore(PHOTO_STORE_NAME, { keyPath: 'slot' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        if (db && typeof db === 'object') {
          db.onversionchange = () => {
            try { db.close(); } catch (_) {}
          };
        }
        resolve(db);
      };
      req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB photo store'));
      req.onblocked = () => reject(new Error('IndexedDB photo store open blocked'));
    });
  }

  function idbRequestPromise(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB request failed'));
    });
  }

  async function withPhotoStore(mode, opts, fn) {
    const idbFactory = resolveIndexedDB(opts);
    if (!idbFactory) {
      throw new Error('IndexedDB is not supported in this environment');
    }
    const db = await openPhotoDB(idbFactory);
    try {
      const tx = db.transaction(PHOTO_STORE_NAME, mode);
      const store = tx.objectStore(PHOTO_STORE_NAME);
      const txDone = new Promise((resolve, reject) => {
        if ('oncomplete' in tx || typeof tx.oncomplete !== 'undefined') {
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
          tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
        } else {
          resolve();
        }
      });
      const [result] = await Promise.all([fn(store), txDone]);
      return result;
    } finally {
      try { db.close(); } catch (_) {}
    }
  }

  async function blobToArrayBuffer(blob) {
    if (!blob) return null;
    if (typeof blob.arrayBuffer === 'function') {
      return await blob.arrayBuffer();
    }
    if (typeof FileReader === 'function') {
      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error || new Error('Failed reading image blob'));
        reader.readAsArrayBuffer(blob);
      });
    }
    return null;
  }

  function hydratePhotoRecord(rec) {
    if (!isObj(rec)) return null;
    const mimeType = str(rec.mimeType, 80) || 'image/jpeg';
    if (rec.bytes && (rec.bytes instanceof ArrayBuffer || ArrayBuffer.isView(rec.bytes))) {
      const blob = typeof Blob === 'function' ? new Blob([rec.bytes], { type: mimeType }) : rec.blob;
      const out = { ...rec, mimeType, blob };
      if (!out.sizeBytes) out.sizeBytes = rec.bytes.byteLength;
      return out;
    }
    return rec;
  }

  async function savePhoto(slot, record, opts = {}) {
    assertValidPhotoSlot(slot);
    if (!isObj(record)) {
      throw new Error('Photo record must be an object');
    }
    const mimeType = str(record.mimeType || record.blob?.type, 80) || 'image/jpeg';
    const rawBlob = record.blob;
    const bytes = (typeof Blob === 'function' && rawBlob instanceof Blob)
      ? await blobToArrayBuffer(rawBlob)
      : (record.bytes instanceof ArrayBuffer || ArrayBuffer.isView(record.bytes) ? record.bytes : null);

    const storedRecord = {
      ...record,
      slot,
      mimeType,
      updatedAt: str(record.updatedAt, 40) || new Date().toISOString()
    };
    if (bytes) {
      storedRecord.bytes = bytes;
      storedRecord.sizeBytes = storedRecord.sizeBytes || bytes.byteLength;
      delete storedRecord.blob; // Store ArrayBuffer instead of Blob for full Safari / WebKit IDB compatibility
    }

    return withPhotoStore('readwrite', opts, async (store) => {
      await idbRequestPromise(store.put(storedRecord));
      return hydratePhotoRecord(storedRecord);
    });
  }

  async function getPhoto(slot, opts = {}) {
    assertValidPhotoSlot(slot);
    if (!isPhotoStoreSupported(opts)) return null;
    try {
      return await withPhotoStore('readonly', opts, async (store) => {
        const rec = await idbRequestPromise(store.get(slot));
        return rec ? hydratePhotoRecord(rec) : null;
      });
    } catch (_) {
      return null;
    }
  }

  async function getAllPhotos(opts = {}) {
    if (!isPhotoStoreSupported(opts)) return {};
    try {
      return await withPhotoStore('readonly', opts, async (store) => {
        const list = await idbRequestPromise(store.getAll());
        const out = {};
        for (const rec of (Array.isArray(list) ? list : [])) {
          if (rec && VALID_PHOTO_SLOTS.has(rec.slot)) {
            out[rec.slot] = hydratePhotoRecord(rec);
          }
        }
        return out;
      });
    } catch (_) {
      return {};
    }
  }

  async function deletePhoto(slot, opts = {}) {
    assertValidPhotoSlot(slot);
    if (!isPhotoStoreSupported(opts)) return false;
    try {
      await withPhotoStore('readwrite', opts, async (store) => {
        await idbRequestPromise(store.delete(slot));
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  async function clearAllPhotos(opts = {}) {
    if (!isPhotoStoreSupported(opts)) return false;
    try {
      await withPhotoStore('readwrite', opts, async (store) => {
        await idbRequestPromise(store.clear());
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  async function decodeImageViaImgElement(file, opts = {}) {
    const ImgCtor = opts.Image || (typeof Image === 'function' ? Image : null);
    const urlApi = opts.URL || (typeof URL !== 'undefined' ? URL : null);
    if (!ImgCtor || !urlApi || typeof urlApi.createObjectURL !== 'function') {
      throw new Error('Image decoding is unavailable in this environment');
    }
    const objUrl = urlApi.createObjectURL(file);
    let revoked = false;
    const revoke = () => {
      if (revoked) return;
      revoked = true;
      if (typeof urlApi.revokeObjectURL === 'function') {
        try { urlApi.revokeObjectURL(objUrl); } catch (_) {}
      }
    };
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new ImgCtor();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to decode image file'));
        el.src = objUrl;
      });
      return {
        source: img,
        width: img.naturalWidth || img.width || 0,
        height: img.naturalHeight || img.height || 0,
        cleanup: revoke
      };
    } catch (err) {
      revoke();
      throw err;
    }
  }

  async function compressImageFile(file, opts = {}) {
    if (!file) {
      throw new Error('No image file provided');
    }
    const maxEdge = Math.max(1, Number(opts.maxEdge || opts.maxDim) || 1200);
    const quality = Number.isFinite(Number(opts.quality)) ? Math.min(1, Math.max(0.05, Number(opts.quality))) : 0.78;
    const mimeType = 'image/jpeg';

    const bitmapFn = opts.createImageBitmap !== undefined
      ? opts.createImageBitmap
      : (typeof createImageBitmap === 'function' ? createImageBitmap : null);
    let decoded = null;

    if (bitmapFn) {
      try {
        const bitmap = await bitmapFn(file);
        decoded = {
          source: bitmap,
          width: bitmap.width || 0,
          height: bitmap.height || 0,
          cleanup: () => {
            if (typeof bitmap.close === 'function') {
              try { bitmap.close(); } catch (_) {}
            }
          }
        };
      } catch (_) {
        decoded = null;
      }
    }

    if (!decoded) {
      decoded = await decodeImageViaImgElement(file, opts);
    }

    try {
      const srcW = decoded.width;
      const srcH = decoded.height;
      if (!srcW || !srcH) {
        throw new Error('Decoded image has invalid dimensions');
      }

      let width = srcW;
      let height = srcH;
      if (srcW > maxEdge || srcH > maxEdge) {
        if (srcW >= srcH) {
          width = maxEdge;
          height = Math.max(1, Math.round((srcH * maxEdge) / srcW));
        } else {
          height = maxEdge;
          width = Math.max(1, Math.round((srcW * maxEdge) / srcH));
        }
      }

      let canvas;
      if (typeof opts.createCanvas === 'function') {
        canvas = opts.createCanvas(width, height);
      } else if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
        canvas = document.createElement('canvas');
      } else if (typeof OffscreenCanvas === 'function') {
        canvas = new OffscreenCanvas(width, height);
      } else {
        throw new Error('Canvas is unavailable in this environment');
      }

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not initialize 2D canvas context');
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(decoded.source, 0, 0, width, height);

      let blob;
      if (typeof canvas.toBlob === 'function') {
        blob = await new Promise((resolve, reject) => {
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error('Canvas JPEG encoding returned null'))),
            mimeType,
            quality
          );
        });
      } else if (typeof canvas.convertToBlob === 'function') {
        blob = await canvas.convertToBlob({ type: mimeType, quality });
      } else {
        throw new Error('Canvas blob export is unavailable');
      }

      return {
        blob,
        width,
        height,
        sizeBytes: blob.size,
        mimeType
      };
    } finally {
      if (decoded && typeof decoded.cleanup === 'function') {
        decoded.cleanup();
      }
    }
  }

  const photoStore = {
    DB_NAME: PHOTO_DB_NAME,
    STORE_NAME: PHOTO_STORE_NAME,
    SLOTS: PHOTO_SLOTS,
    isSupported: isPhotoStoreSupported,
    compressImageFile,
    savePhoto,
    getPhoto,
    getAllPhotos,
    deletePhoto,
    clearAllPhotos
  };

  /* ==================== 6. NATIVE SHARE / BACKUP HELPER ==================== */
  async function sharePlanBundle(bundle, opts = {}) {
    const dateStr = str(opts.date) || todayISO();
    const filename = str(opts.filename) || `outage-prep-kit-plan-${dateStr}.json`;
    const title = str(opts.title) || 'Outage Prep Kit Plan';
    const text = str(opts.text) || 'Offline emergency plan backup (.json)';
    const json = JSON.stringify(bundle ?? {}, null, 2);

    const blob = typeof Blob === 'function'
      ? new Blob([json], { type: 'application/json' })
      : null;

    const file = (typeof File === 'function' && blob)
      ? new File([blob], filename, { type: 'application/json' })
      : blob;

    const nav = opts.navigator !== undefined
      ? opts.navigator
      : (typeof navigator !== 'undefined' ? navigator : null);

    let canShareFiles = false;
    if (nav && typeof nav.share === 'function' && typeof nav.canShare === 'function' && file) {
      try {
        canShareFiles = Boolean(nav.canShare({ files: [file] }));
      } catch (_) {
        canShareFiles = false;
      }
    }

    if (canShareFiles) {
      try {
        await nav.share({ title, text, files: [file] });
        return { method: 'share', shared: true, cancelled: false, filename };
      } catch (err) {
        if (err && (err.name === 'AbortError' || /abort/i.test(String(err.name || '')))) {
          return { method: 'share', shared: false, cancelled: true, filename };
        }
        // Non-abort error falls through cleanly to Blob download fallback
      }
    }

    if (typeof opts.downloadFn === 'function') {
      await opts.downloadFn(blob, filename, json);
      return { method: 'download', shared: true, filename };
    }

    if (blob && downloadBlobInBrowser(blob, filename)) {
      return { method: 'download', shared: true, filename };
    }

    return { method: 'download', shared: false, filename };
  }

  /* ==================== EXPORTS (UMD) ==================== */
  const PREP_EXTRAS = {
    PLAYBOOKS,
    sortPlaybooksForProfile,
    getMaintenanceSummary,
    buildMaintenanceICS,
    downloadMaintenanceICS,
    buildFridgeSheetData,
    photoStore,
    sharePlanBundle
  };

  if (root) root.PREP_EXTRAS = PREP_EXTRAS;
  if (typeof window !== 'undefined') window.PREP_EXTRAS = PREP_EXTRAS;
  if (typeof module !== 'undefined' && module.exports) module.exports = PREP_EXTRAS;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);
