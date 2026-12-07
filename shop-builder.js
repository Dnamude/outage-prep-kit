/**
 * shop-builder.js — Granular Shopping & Task Catalog, Selection Engine,
 * AI Shopping Agent Prompt Generator (Zero-PII), and Human Store Checklist.
 *
 * Pure JS UMD module: `window.PREP_SHOP_BUILDER` in browsers and `module.exports` in Node 22.
 * Zero DOM dependencies.
 */
(function (root) {
  'use strict';

  /* ==================== HELPERS ==================== */
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const str = (v, max = 1000) => {
    if (v === null || v === undefined) return '';
    return String(v).trim().slice(0, max);
  };
  const num = (v, def = null) => {
    if (v === '' || v === null || v === undefined || typeof v === 'boolean') return def;
    const n = Number(v);
    return Number.isFinite(n) ? n : def;
  };
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const posInt = (v, def = 1) => {
    const n = num(v);
    if (n === null || n <= 0) return def;
    return clamp(Math.round(n), 1, 999);
  };

  function deepFreeze(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    Object.freeze(obj);
    for (const k of Object.keys(obj)) {
      const v = obj[k];
      if (v && typeof v === 'object' && !Object.isFrozen(v)) {
        deepFreeze(v);
      }
    }
    return obj;
  }

  function hasDiet(P, key) {
    if (!P || !P.diets) return false;
    if (typeof P.diets.has === 'function') return P.diets.has(key);
    if (Array.isArray(P.diets)) return P.diets.includes(key);
    return false;
  }

  function hasHazard(P, key) {
    if (!P) return false;
    if (P.H && typeof P.H.has === 'function') return P.H.has(key);
    if (Array.isArray(P.hazards)) return P.hazards.includes(key);
    return false;
  }

  function getPrepState() {
    if (root && root.PrepState) return root.PrepState;
    if (typeof window !== 'undefined' && window.PrepState) return window.PrepState;
    if (typeof require === 'function') {
      try { return require('./state-engine.js'); } catch (_) { return null; }
    }
    return null;
  }

  function formatMoneyRange(lo, hi) {
    const L = Math.round(Number(lo) || 0);
    const H = Math.round(Number(hi) || 0);
    if (!L && !H) return '$0';
    if (L === H) return '$' + L.toLocaleString('en-US');
    return '$' + L.toLocaleString('en-US') + '–$' + H.toLocaleString('en-US');
  }

  function extractSelectedMap(buyListOrSelected) {
    if (!isObj(buyListOrSelected)) return {};
    if (isObj(buyListOrSelected.selected)) return buyListOrSelected.selected;
    return buyListOrSelected;
  }

  /* ==================== 1. STORE GROUPS & PREFERRED STORES ==================== */
  const STORE_GROUPS = deepFreeze({
    tier0: { key: 'tier0', label: 'Free Online Prep & Forms ($0)', icon: '🟣' },
    grocery: { key: 'grocery', label: 'Grocery / Target / Walmart', icon: '🛒' },
    pharmacy: { key: 'pharmacy', label: 'Pharmacy / CVS / Target', icon: '🩺' },
    hardware: { key: 'hardware', label: 'Hardware / Home Depot / Lowe’s', icon: '🔧' },
    outdoor: { key: 'outdoor', label: 'Outdoor / REI / Direct', icon: '🏕️' }
  });

  const STORE_GROUP_ORDER = Object.freeze(['tier0', 'grocery', 'pharmacy', 'hardware', 'outdoor']);

  const PREFERRED_STORES = deepFreeze([
    { key: 'verified', label: 'Verified guide links' },
    { key: 'target', label: 'Target' },
    { key: 'walmart', label: 'Walmart' },
    { key: 'amazon', label: 'Amazon' },
    { key: 'homedepot', label: 'Home Depot' },
    { key: 'rei', label: 'REI' },
    { key: 'costco', label: 'Costco' },
    { key: 'cvs', label: 'CVS / Walgreens' }
  ]);

  const STORE_LABEL_BY_KEY = Object.fromEntries(PREFERRED_STORES.map((s) => [s.key, s.label]));

  /* ==================== 2. TIER 0 AGENT ACTIONS (STRICTLY 7 ITEMS) ==================== */
  const TIER0_AGENT_ACTIONS = deepFreeze({
    't0-03': {
      parentId: 't0-03',
      name: 'County Emergency Alert Signup Lookup',
      skus: [
        {
          skuId: 't0-03',
          parentId: 't0-03',
          name: 'County Emergency Alert Signup Lookup',
          agentName: 'County Emergency Alert Signup Lookup (CalAlerts / State EM + MyShake)',
          defaultQty: 1,
          unit: 'lookup',
          spec: 'Look up the official county/municipal emergency alert signup page (CalAlerts in CA, or state emergency management alert portal for the user\'s ZIP/state) plus MyShake earthquake early-warning app links.',
          guardrail: 'Prepare official signup link/form only — NEVER submit personal info (names, phone numbers, emails, or street addresses) without explicit human approval.',
          storeGroup: 'tier0',
          links: [
            { label: 'MyShake', url: 'https://myshake.berkeley.edu/' },
            { label: 'CalAlerts', url: 'https://www.calalerts.caloes.ca.gov/signup.html' }
          ],
          defaultSelect: true
        }
      ]
    },
    't0-05': {
      parentId: 't0-05',
      name: 'Kiwix Offline ZIM Library Downloads',
      skus: [
        {
          skuId: 't0-05:wikimed',
          parentId: 't0-05',
          name: 'WikiMed medical encyclopedia ZIM (~1.7–2.1 GiB)',
          agentName: 'Kiwix ZIM Download Link: WikiMed Medical Encyclopedia (~1.7–2.1 GiB)',
          defaultQty: 1,
          unit: 'ZIM file',
          spec: 'Locate the official current English WikiMed (.zim) download link + SHA-256 checksum & file size on library.kiwix.org (plus Kiwix app link on kiwix.org).',
          guardrail: 'Use official kiwix.org / library.kiwix.org URLs only — no third-party mirrors; format USB storage exFAT for ZIM files >4 GB.',
          storeGroup: 'tier0',
          links: [
            { label: 'Library', url: 'https://library.kiwix.org/' },
            { label: 'Kiwix', url: 'https://kiwix.org' }
          ],
          defaultSelect: true
        },
        {
          skuId: 't0-05:ifixit',
          parentId: 't0-05',
          name: 'iFixit repair manuals ZIM (~3.3 GiB)',
          agentName: 'Kiwix ZIM Download Link: iFixit Repair Manuals (~3.3 GiB)',
          defaultQty: 1,
          unit: 'ZIM file',
          spec: 'Locate the official current English iFixit (.zim) download link + file size on library.kiwix.org.',
          guardrail: 'Use official kiwix.org / library.kiwix.org URLs only — no third-party mirrors; format USB storage exFAT for ZIM files >4 GB.',
          storeGroup: 'tier0',
          links: [
            { label: 'Library', url: 'https://library.kiwix.org/' },
            { label: 'Kiwix', url: 'https://kiwix.org' }
          ],
          defaultSelect: true
        },
        {
          skuId: 't0-05:disaster',
          parentId: 't0-05',
          name: 'Disaster Prep Pack ZIM (~3.1 GiB)',
          agentName: 'Kiwix ZIM Download Link: Disaster Prep Pack (~3.1 GiB)',
          defaultQty: 1,
          unit: 'ZIM file',
          spec: 'Locate the official current Ready.gov / Preparedness / Disaster Prep Pack (.zim) download link + file size on library.kiwix.org.',
          guardrail: 'Use official kiwix.org / library.kiwix.org URLs only — no third-party mirrors; format USB storage exFAT for ZIM files >4 GB.',
          storeGroup: 'tier0',
          links: [
            { label: 'Library', url: 'https://library.kiwix.org/' },
            { label: 'Kiwix', url: 'https://kiwix.org' }
          ],
          defaultSelect: true
        },
        {
          skuId: 't0-05:wiki',
          parentId: 't0-05',
          name: 'Wikipedia Offline ZIM (mini 13 GiB / nopic 49 GiB, optional)',
          agentName: 'Kiwix ZIM Download Link: Wikipedia Offline (mini 13 GiB / nopic 49 GiB, optional)',
          defaultQty: 1,
          unit: 'ZIM file',
          spec: 'Locate official English Wikipedia mini (~13 GiB) and nopic (~49 GiB) .zim download links + exact file sizes on library.kiwix.org.',
          guardrail: 'Use official kiwix.org / library.kiwix.org URLs only; requires exFAT drive (FAT32 fails on files >4 GB).',
          storeGroup: 'tier0',
          links: [
            { label: 'Library', url: 'https://library.kiwix.org/' },
            { label: 'Kiwix', url: 'https://kiwix.org' }
          ],
          defaultSelect: false
        }
      ]
    },
    't0-06': {
      parentId: 't0-06',
      name: 'Credit-Freeze & Offline Recovery Portal Links Prep',
      skus: [
        {
          skuId: 't0-06',
          parentId: 't0-06',
          name: 'Credit-Freeze & Offline Recovery Portal Links Prep',
          agentName: 'Credit-Freeze & Offline Recovery Portal Links Prep',
          defaultQty: 1,
          unit: 'guide',
          spec: 'Gather official security-freeze URLs and phone numbers for Equifax, Experian, and TransUnion, plus step-by-step instructions for printing a password manager Emergency Kit and 2FA recovery codes.',
          guardrail: 'NEVER ask for, enter, view, or store passwords, SSNs, PINs, account numbers, or 2FA backup codes.',
          storeGroup: 'tier0',
          links: [],
          defaultSelect: true
        }
      ]
    },
    't0-08': {
      parentId: 't0-08',
      name: '90-Day Rx Buffer Refill Message Draft & Open Pharmacy Lookup',
      skus: [
        {
          skuId: 't0-08',
          parentId: 't0-08',
          name: '90-Day Rx Buffer Refill Message Draft & Open Pharmacy Lookup',
          agentName: '90-Day Rx Buffer Refill Message Draft & Open Pharmacy Lookup',
          defaultQty: 1,
          unit: 'draft + lookup',
          spec: 'Draft a ready-to-paste prescriber/pharmacy portal message requesting 90-day fills and early-refill readiness (citing CA BPC §4064.5 if in California), and list nearby 24-hr pharmacies plus rxopen.org emergency open-pharmacy lookup for the user\'s ZIP/city.',
          guardrail: 'NEVER log into medical/pharmacy portals, request Rx numbers, or ask for specific medication names or patient details. Use [MEDICATION] / [PHARMACY] placeholders only.',
          storeGroup: 'tier0',
          links: [
            { label: 'Rx Open', url: 'https://rxopen.org' }
          ],
          defaultSelect: true
        }
      ]
    },
    't0-09': {
      parentId: 't0-09',
      name: 'Pediatrician Eczema Flare Plan Message Draft',
      skus: [
        {
          skuId: 't0-09',
          parentId: 't0-09',
          name: 'Pediatrician Eczema Flare Plan Message Draft',
          agentName: 'Pediatrician Eczema Flare Plan Message Draft',
          defaultQty: 1,
          unit: 'draft',
          spec: 'Draft a polite, ready-to-paste pediatrician portal message asking for a written eczema flare action plan (safe vs prescription barrier/steroid steps, especially for <2 yr dosing rules) plus a 30–90 day Rx buffer.',
          guardrail: 'Prepare message template with [CHILD NAME] / [DOB] placeholders ONLY — NEVER log into patient portals or ask for names, DOBs, or medical record numbers.',
          storeGroup: 'tier0',
          links: [],
          defaultSelect: true
        }
      ]
    },
    't0-10': {
      parentId: 't0-10',
      name: 'Utility Medical Baseline / DDAR Application Lookup',
      skus: [
        {
          skuId: 't0-10',
          parentId: 't0-10',
          name: 'Utility Medical Baseline / DDAR Application Lookup',
          agentName: 'Utility Medical Baseline / DDAR Application Lookup',
          defaultQty: 1,
          unit: 'lookup',
          spec: 'Locate the electric utility\'s official Medical Baseline / DDAR (in CA) or critical-care / life-support customer enrollment form/PDF and eligibility checklist for the user\'s ZIP/state.',
          guardrail: 'Provide official utility enrollment form/PDF links only — NEVER ask for utility account numbers, medical diagnosis details, or submit enrollment forms.',
          storeGroup: 'tier0',
          links: [],
          defaultSelect: true
        }
      ]
    },
    't0-15': {
      parentId: 't0-15',
      name: 'Cooling Center & Clean-Air Plan A Lookup',
      skus: [
        {
          skuId: 't0-15',
          parentId: 't0-15',
          name: 'Cooling Center & Clean-Air Plan A Lookup',
          agentName: 'Cooling Center & Clean-Air Plan A Lookup',
          defaultQty: 1,
          unit: 'lookup',
          spec: 'Find the 3 nearest air-conditioned public libraries, official county/city cooling centers / clean-air centers, and PG&E Community Resource Centers (CRCs, if in CA) near the user\'s ZIP/city with hours and backup-power status.',
          guardrail: 'Verify official municipal/county/utility cooling center and CRC pages only — never enter or request home street addresses.',
          storeGroup: 'tier0',
          links: [
            { label: 'AirNow', url: 'https://www.airnow.gov/aqi/aqi-basics/' },
            { label: 'PG&E CRCs', url: 'https://www.pge.com/en/outages-and-safety/outage-preparedness-and-support/general-outage-resources/community-resource-centers.html' }
          ],
          defaultSelect: true
        }
      ]
    }
  });

  /* ==================== 3. GRANULAR BUNDLE_SPECS ==================== */
  const BUNDLE_SPECS = deepFreeze({
    't1-02': [
      {
        skuId: 't1-02:bleach',
        parentId: 't1-02',
        name: 'Plain unscented liquid bleach (6% or 8.25% sodium hypochlorite, ~43 oz)',
        defaultQty: 1,
        unit: 'bottle',
        spec: 'Regular plain unscented sodium hypochlorite (6% or 8.25%) for emergency water disinfection.',
        guardrail: 'MUST be plain unscented 6% or 8.25% sodium hypochlorite ONLY — NEVER buy scented, splashless, gel, or color-safe bleach; replace yearly.',
        storeGroup: 'grocery',
        links: [{ label: 'Clorox: Target', url: 'https://www.target.com/p/clorox-disinfecting-bleach-regular-43oz/-/A-77787196' }],
        defaultSelect: true,
        costShare: 0.6
      },
      {
        skuId: 't1-02:dropper',
        parentId: 't1-02',
        name: '1 mL graduated glass eye/ear droppers (2-ct)',
        defaultQty: 1,
        unit: 'pack (2-ct)',
        spec: 'Graduated 1 mL glass dropper for measuring exact bleach drops per gallon.',
        guardrail: 'Glass 1 mL graduated dropper preferred for chemical compatibility and accurate drop dosing.',
        storeGroup: 'pharmacy',
        links: [{ label: 'Dropper: Target', url: 'https://www.target.com/p/ezy-dose-1-ml-glass-eye-ear-droppers-2-ea/-/A-1002208856' }],
        defaultSelect: true,
        costShare: 0.4
      }
    ],

    't1-04': [
      {
        skuId: 't1-04:nu25',
        parentId: 't1-04',
        name: 'Nitecore NU25 MCT USB-C rechargeable headlamp (with red mode)',
        defaultQty: 2,
        unit: 'headlamps',
        spec: 'Lightweight USB-C rechargeable headlamp with dedicated red-light mode.',
        guardrail: 'MUST have USB-C charging AND red-light mode — avoid BioLite Range 300 (no red light) and legacy Micro-USB HeadLamp 325.',
        storeGroup: 'outdoor',
        links: [{ label: 'NU25: Nitecore', url: 'https://nitecorestore.com/products/nu25-mct-multi-color-temperature-usbc-headlamp' }],
        choiceGroup: 'headlamp',
        recommended: true,
        defaultSelect: true,
        costShare: 1.0
      },
      {
        skuId: 't1-04:range400',
        parentId: 't1-04',
        name: 'BioLite Range 400 USB-C rechargeable headlamp (with red mode)',
        defaultQty: 2,
        unit: 'headlamps',
        spec: 'USB-C rechargeable headlamp with red mode (replaces discontinued HeadLamp 325).',
        guardrail: 'MUST be Range 400 (USB-C + red light) — NEVER buy Range 300 (no red light) or discontinued Micro-USB 325.',
        storeGroup: 'outdoor',
        links: [{ label: 'Range 400: BioLite', url: 'https://www.bioliteenergy.com/products/range-400' }],
        choiceGroup: 'headlamp',
        recommended: false,
        defaultSelect: false,
        costShare: 1.0
      }
    ],

    't1-05': [
      {
        skuId: 't1-05:lt1s',
        parentId: 't1-05',
        name: 'Sofirn LT1S USB-C warm/red LED lantern',
        defaultQty: 1,
        unit: 'lantern(s)',
        spec: 'Warm-light + red night-feed mode LED lantern with replaceable 21700 cell, USB-C charging, and power-bank output.',
        guardrail: 'MUST use USB-C charging — avoid legacy Barebones Beacon (USB-A) and AlpenGlow 250/500 (Micro-USB).',
        storeGroup: 'outdoor',
        links: [{ label: 'LT1S: Sofirn', url: 'https://us.sofirnlight.com/products/sofirn-lt1s-usb-c-rechargeable-lantern-red-white-light' }],
        choiceGroup: 'lantern',
        recommended: true,
        defaultSelect: true,
        costShare: 1.0
      },
      {
        skuId: 't1-05:alpenglow',
        parentId: 't1-05',
        name: 'BioLite AlpenGlow Mini USB-C LED lantern',
        defaultQty: 1,
        unit: 'lantern(s)',
        spec: 'Compact warm-light USB-C rechargeable LED lantern.',
        guardrail: 'MUST be AlpenGlow Mini (USB-C) — avoid legacy Micro-USB AlpenGlow 250/500.',
        storeGroup: 'outdoor',
        links: [{ label: 'AlpenGlow Mini', url: 'https://www.bioliteenergy.com/products/alpenglow-mini' }],
        choiceGroup: 'lantern',
        recommended: false,
        defaultSelect: false,
        costShare: 1.0
      },
      {
        skuId: 't1-05:luci',
        parentId: 't1-05',
        name: 'BioLite Luci Original Matte inflatable solar lantern',
        defaultQty: 1,
        unit: 'lantern(s)',
        spec: 'Lightweight inflatable solar warm-light lantern.',
        guardrail: 'Solar rechargeable; choose USB-C if selecting wired lanterns (no Micro-USB/USB-A legacy models).',
        storeGroup: 'outdoor',
        links: [{ label: 'Luci', url: 'https://www.bioliteenergy.com/products/luci-original-matte' }],
        choiceGroup: 'lantern',
        recommended: false,
        defaultSelect: false,
        costShare: 1.0
      }
    ],

    't1-06': [
      {
        skuId: 't1-06:kidde',
        parentId: 't1-06',
        name: 'Kidde COB10 10-year sealed lithium CO alarm',
        defaultQty: 1,
        unit: 'alarm(s)',
        spec: 'Electrochemical carbon monoxide alarm with 10-year sealed lithium battery (1 per floor).',
        guardrail: 'MUST be UL 2034-listed with 10-year sealed lithium battery.',
        storeGroup: 'hardware',
        links: [{ label: 'COB10: Walmart', url: 'https://www.walmart.com/ip/Kidde-COB10-Year-Battery-Powered-Electrochemical-Carbon-Monoxide-Alarm/19995465891' }],
        choiceGroup: 'co_alarm',
        recommended: true,
        defaultSelect: true,
        costShare: 1.0
      },
      {
        skuId: 't1-06:firstalert',
        parentId: 't1-06',
        name: 'First Alert CO710 10-year sealed lithium CO alarm',
        defaultQty: 1,
        unit: 'alarm(s)',
        spec: 'Carbon monoxide alarm with 10-year sealed battery and digital temperature display (1 per floor).',
        guardrail: 'MUST be UL 2034-listed with 10-year sealed lithium battery.',
        storeGroup: 'hardware',
        links: [{ label: 'CO710: First Alert', url: 'https://www.firstalert.com/products/carbon-monoxide-alarm-with-10-year-battery-and-digital-temperature-display' }],
        choiceGroup: 'co_alarm',
        recommended: false,
        defaultSelect: false,
        costShare: 1.0
      }
    ],

    't1-08': [
      {
        skuId: 't1-08:can_openers',
        parentId: 't1-08',
        name: 'Manual can openers (e.g., OXO Soft-Handled)',
        defaultQty: 2,
        unit: 'openers',
        spec: 'Heavy-duty manual hand-crank can openers (keep 1 in kitchen, 1 backup).',
        guardrail: 'Manual hand-crank only (no electric openers).',
        storeGroup: 'grocery',
        links: [{ label: 'Can opener: OXO', url: 'https://www.oxo.com/soft-handled-can-opener-433.html' }],
        defaultSelect: true,
        costShare: 0.14
      },
      {
        skuId: 't1-08:pot_spoon',
        parentId: 't1-08',
        name: '3–4 qt lidded cooking pot + long-handled spoon',
        defaultQty: 1,
        unit: 'set',
        spec: '3–4 qt stainless steel pot with snug lid + long stirring spoon for boiling water/quick meals.',
        guardrail: '',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.16
      },
      {
        skuId: 't1-08:disposables',
        parentId: 't1-08',
        name: '1-week disposable paper plates, cups & utensils',
        defaultQty: 1,
        unit: 'week supply',
        spec: 'Disposable plates, cups, and cutlery to save dishwashing water during outage.',
        guardrail: '',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.10
      },
      {
        skuId: 't1-08:wash_kit',
        parentId: 't1-08',
        name: 'Biodegradable dish soap + 2 wash basins + scrubber + paper towels',
        defaultQty: 1,
        unit: 'set',
        spec: 'Concentrated biodegradable soap (e.g., Campsuds 2 oz), 2 collapsible/plastic dish basins, sponge scrubber, and paper towel rolls.',
        guardrail: '',
        storeGroup: 'grocery',
        links: [{ label: 'Campsuds: REI', url: 'https://www.rei.com/product/407166/campsuds-biodegradable-concentrated-soap-2-oz' }],
        defaultSelect: true,
        costShare: 0.12
      },
      {
        skuId: 't1-08:trash_bags',
        parentId: 't1-08',
        name: '13-gal kitchen trash bags',
        defaultQty: 1,
        unit: 'box',
        spec: 'Sturdy drawstring 13-gal kitchen garbage bags for regular food/trash waste.',
        guardrail: 'For general trash ONLY — never substitute thin 13-gal kitchen bags for heavy 2.5-mil toilet compactor bags.',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.08
      },
      {
        skuId: 't1-08:ziplocs',
        parentId: 't1-08',
        name: 'Gallon & quart heavy-duty Ziploc freezer bags',
        defaultQty: 1,
        unit: 'combo pack',
        spec: 'Resealable gallon and quart freezer bags for dry storage, ice packs, and waterproofing.',
        guardrail: '',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.06
      },
      {
        skuId: 't1-08:foil',
        parentId: 't1-08',
        name: 'Heavy-duty aluminum foil roll',
        defaultQty: 1,
        unit: 'roll',
        spec: 'Heavy-duty aluminum foil for camp stove windscreens, lids, and wrapping.',
        guardrail: '',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.05
      },
      {
        skuId: 't1-08:duct_tape',
        parentId: 't1-08',
        name: 'Heavy-duty duct tape',
        defaultQty: 1,
        unit: 'roll',
        spec: 'All-weather cloth duct tape for emergency seals, repairs, and securing plastic.',
        guardrail: '',
        storeGroup: 'hardware',
        links: [],
        defaultSelect: true,
        costShare: 0.06
      },
      {
        skuId: 't1-08:multitool',
        parentId: 't1-08',
        name: 'Multitool or heavy-duty utility scissors',
        defaultQty: 1,
        unit: 'tool',
        spec: 'Folding multitool with pliers/knife/screwdriver or heavy-duty trauma/kitchen shears.',
        guardrail: '',
        storeGroup: 'hardware',
        links: [],
        defaultSelect: true,
        costShare: 0.08
      },
      {
        skuId: 't1-08:gloves',
        parentId: 't1-08',
        name: 'Leather work gloves (utility kit)',
        defaultQty: 1,
        unit: 'pair',
        spec: 'Puncture-resistant leather work gloves for handling debris or hot cookware.',
        guardrail: '',
        storeGroup: 'hardware',
        links: [],
        defaultSelect: true,
        costShare: 0.08
      },
      {
        skuId: 't1-08:thermometers',
        parentId: 't1-08',
        name: '2-pack fridge & freezer thermometers (e.g., Taylor Classic)',
        defaultQty: 1,
        unit: '2-pack',
        spec: 'Analog/suction-cup refrigerator & freezer thermometers to verify ≤40°F food safety.',
        guardrail: 'Keep 1 in fridge and 1 in freezer; discard perishables held >40°F for >2 hours.',
        storeGroup: 'grocery',
        links: [{ label: 'Thermometers: Walmart', url: 'https://www.walmart.com/ip/Taylor-Classic-Freezer-Refrigerator-Thermometer-with-Suction-cups-2-piece-Set/839310608' }],
        defaultSelect: true,
        costShare: 0.07
      }
    ],

    't1-09': [
      {
        skuId: 't1-09:nut_butter',
        parentId: 't1-09',
        name: 'Smooth nut butter (peanut or almond, creamy)',
        defaultQty: 2,
        unit: 'jars',
        spec: 'High-calorie no-cook protein spread; smooth/creamy texture.',
        guardrail: 'NO whole nuts, chunky nut butter, or spoonfuls of nut butter under age 4 (choking hazard).',
        storeGroup: 'grocery',
        links: [
          { label: 'Target', url: 'https://www.target.com/c/pantry-grocery/-/N-5xt13' },
          { label: 'Walmart', url: 'https://www.walmart.com/cp/pantry/976794' }
        ],
        defaultSelect: true,
        costShare: 0.12
      },
      {
        skuId: 't1-09:canned_meals',
        parentId: 't1-09',
        name: 'Ready-to-eat canned chili & hearty soups',
        defaultQty: 6,
        unit: 'cans',
        spec: 'Pop-top or canned ready-to-eat chili and hearty soups (safe no-cook if needed).',
        guardrail: 'No glass jars (quake shatter risk).',
        storeGroup: 'grocery',
        links: [
          { label: 'Target', url: 'https://www.target.com/c/pantry-grocery/-/N-5xt13' },
          { label: 'Walmart', url: 'https://www.walmart.com/cp/pantry/976794' }
        ],
        defaultSelect: true,
        costShare: 0.20
      },
      {
        skuId: 't1-09:canned_protein',
        parentId: 't1-09',
        name: 'Canned/pouch tuna, salmon & chicken',
        defaultQty: 6,
        unit: 'cans/pouches',
        spec: 'Shelf-stable ready-to-eat lean protein pouches or cans.',
        guardrail: '',
        storeGroup: 'grocery',
        links: [
          { label: 'Target', url: 'https://www.target.com/c/pantry-grocery/-/N-5xt13' },
          { label: 'Walmart', url: 'https://www.walmart.com/cp/pantry/976794' }
        ],
        defaultSelect: true,
        costShare: 0.20
      },
      {
        skuId: 't1-09:beans',
        parentId: 't1-09',
        name: 'Canned low-sodium beans (black, kidney, chickpeas)',
        defaultQty: 6,
        unit: 'cans',
        spec: 'Low-sodium ready-to-eat canned beans for no-cook protein and fiber.',
        guardrail: 'Choose low-sodium cans so eating without rinsing doesn\'t spike thirst.',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.12
      },
      {
        skuId: 't1-09:tofu',
        parentId: 't1-09',
        name: 'Shelf-stable aseptic silken/firm tofu cartons',
        defaultQty: 3,
        unit: 'cartons',
        spec: 'Shelf-stable Tetra Pak tofu (no refrigeration needed until opened).',
        guardrail: '',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.10
      },
      {
        skuId: 't1-09:canned_fruit',
        parentId: 't1-09',
        name: 'Canned fruit in 100% juice (peaches, pears, mandarin)',
        defaultQty: 6,
        unit: 'cans/cups',
        spec: 'Canned fruit packed in 100% juice or water (no heavy syrup).',
        guardrail: '',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.13
      },
      {
        skuId: 't1-09:crackers',
        parentId: 't1-09',
        name: 'Crackers (whole grain / saltines, sealed packs)',
        defaultQty: 3,
        unit: 'boxes',
        spec: 'Individually sleeved crackers to pair with spread and canned meals.',
        guardrail: 'NO whole nuts, trail mix, popcorn, whole grapes, or dense chewy bars under age 4.',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.13
      },
      {
        skuId: 't1-09:toddler_milk',
        parentId: 't1-09',
        name: 'Shelf-stable 1% milk boxes (8-oz aseptic)',
        defaultQty: 28,
        unit: 'boxes (8-oz)',
        spec: '28 × 8-oz shelf-stable aseptic milk boxes for toddlers (1–3 yrs).',
        guardrail: 'Single-serve aseptic cartons (no refrigeration before opening); never give cow/plant milk to infants under 12 months.',
        storeGroup: 'grocery',
        links: [],
        showIf: (P) => Boolean(P && P.hasToddler),
        defaultSelect: true,
        costShare: 0.15
      },
      {
        skuId: 't1-09:toddler_pouches',
        parentId: 't1-09',
        name: 'Unsweetened toddler fruit & veggie puree pouches',
        defaultQty: 24,
        unit: 'pouches',
        spec: '20–30 no-added-sugar fruit/veggie pouches (no-cook hydration + calories).',
        guardrail: 'Unsweetened only; check cap safety around under-3s.',
        storeGroup: 'grocery',
        links: [],
        showIf: (P) => Boolean(P && P.hasToddler),
        defaultSelect: true,
        costShare: 0.14
      },
      {
        skuId: 't1-09:toddler_cereal',
        parentId: 't1-09',
        name: 'O-shaped toasted oat cereal / dissolvable baby puffs',
        defaultQty: 3,
        unit: 'boxes/canisters',
        spec: 'Quick-dissolving O-shaped oat cereal or puffs for safe toddler snacking.',
        guardrail: 'NO whole nuts, popcorn, whole grapes, dense chewy bars, or spoonfuls of nut butter under age 4 (choking hazard).',
        storeGroup: 'grocery',
        links: [],
        showIf: (P) => Boolean(P && P.hasToddler),
        defaultSelect: true,
        costShare: 0.08
      }
    ],

    't1-13': [
      {
        skuId: 't1-13:pedialyte',
        parentId: 't1-13',
        name: 'Pedialyte electrolyte powder packets (variety pack, 8-ct)',
        defaultQty: 2,
        unit: 'boxes (8-ct)',
        spec: 'Pediatric/adult oral rehydration powder packets to mix with safe water.',
        guardrail: '',
        storeGroup: 'pharmacy',
        links: [{ label: 'Pedialyte', url: 'https://www.cvs.com/shop/pedialyte-electrolyte-powder-packets-variety-pack-8-ct-prodid-806594' }],
        defaultSelect: true,
        costShare: 0.10
      },
      {
        skuId: 't1-13:who_ors',
        parentId: 't1-13',
        name: 'Trioral WHO-formula Oral Rehydration Salts (ORS) packets',
        defaultQty: 1,
        unit: 'box',
        spec: 'WHO-reduced-osmolarity ORS packets for severe dehydration / GI illness.',
        guardrail: 'Mix strictly per packet volume instructions using purified or boiled safe water.',
        storeGroup: 'pharmacy',
        links: [{ label: 'WHO-ORS', url: 'https://trioralors.com/' }],
        defaultSelect: true,
        costShare: 0.08
      },
      {
        skuId: 't1-13:ped_acetaminophen',
        parentId: 't1-13',
        name: 'Pediatric liquid acetaminophen 160 mg/5 mL (dye-free)',
        defaultQty: 1,
        unit: 'bottle',
        spec: 'Standard-concentration 160 mg/5 mL pediatric liquid acetaminophen with syringe.',
        guardrail: 'Verify 160 mg/5 mL concentration; dose by weight, and consult a clinician for fever under 3 months.',
        storeGroup: 'pharmacy',
        links: [{ label: 'Kids\' Tylenol', url: 'https://www.tylenol.com/products/children-infants/infants-tylenol-oral-suspension' }],
        showIf: (P) => Boolean(P && P.hasKids),
        defaultSelect: true,
        costShare: 0.07
      },
      {
        skuId: 't1-13:child_ibuprofen',
        parentId: 't1-13',
        name: 'Children\'s liquid ibuprofen 100 mg/5 mL (dye-free)',
        defaultQty: 1,
        unit: 'bottle',
        spec: 'Children\'s oral suspension ibuprofen 100 mg/5 mL (for ages 2–11 yrs / ≥6 mo).',
        guardrail: 'For ages ≥6 months ONLY — NEVER give ibuprofen to infants under 6 months; different strength from Infants\' concentrated drops.',
        storeGroup: 'pharmacy',
        links: [{ label: 'Kids\' Motrin', url: 'https://www.motrin.com/products/childrens-motrin' }],
        showIf: (P) => Boolean(P && P.hasKids),
        defaultSelect: true,
        costShare: 0.07
      },
      {
        skuId: 't1-13:infant_ibuprofen',
        parentId: 't1-13',
        name: 'Infants\' concentrated ibuprofen drops 50 mg/1.25 mL (dye-free)',
        defaultQty: 1,
        unit: 'bottle',
        spec: 'Concentrated infant ibuprofen oral drops 50 mg/1.25 mL (ages 6–23 mo).',
        guardrail: 'For ages ≥6 months ONLY; concentrated 50 mg/1.25 mL strength — NEVER confuse or swap mL dosing with Children\'s 100 mg/5 mL liquid.',
        storeGroup: 'pharmacy',
        links: [{ label: 'Infants\' Motrin (6 mo+)', url: 'https://www.motrin.com/products/infants-motrin-dye-free' }],
        showIf: (P) => Boolean(P && P.hasKids),
        defaultSelect: true,
        costShare: 0.07
      },
      {
        skuId: 't1-13:adult_tylenol',
        parentId: 't1-13',
        name: 'Adult acetaminophen 500 mg caplets (pressed tablets)',
        defaultQty: 1,
        unit: 'bottle',
        spec: 'Extra-strength acetaminophen 500 mg caplets in child-resistant bottle.',
        guardrail: 'Pressed tablets/caplets (not gummies); keep locked in medication box away from children.',
        storeGroup: 'pharmacy',
        links: [{ label: 'Adult Tylenol', url: 'https://www.cvs.com/shop/tylenol-extra-strength-acetaminophen-500-mg-caplets-prodid-1080178' }],
        defaultSelect: true,
        costShare: 0.08
      },
      {
        skuId: 't1-13:adult_ibuprofen',
        parentId: 't1-13',
        name: 'Adult ibuprofen 200 mg tablets',
        defaultQty: 1,
        unit: 'bottle',
        spec: 'Ibuprofen 200 mg coated tablets.',
        guardrail: 'Pressed tablets (not gummies); keep locked in medication box away from children.',
        storeGroup: 'pharmacy',
        links: [{ label: 'Advil', url: 'https://advil.com/products/advil-pain/advil-tablets' }],
        defaultSelect: true,
        costShare: 0.08
      },
      {
        skuId: 't1-13:loperamide',
        parentId: 't1-13',
        name: 'Loperamide 2 mg anti-diarrheal caplets (Imodium A-D)',
        defaultQty: 1,
        unit: 'box',
        spec: 'Adult anti-diarrheal loperamide HCl 2 mg caplets.',
        guardrail: 'NO loperamide for children under age 2 (and avoid in children with bloody stool/high fever).',
        storeGroup: 'pharmacy',
        links: [{ label: 'Imodium', url: 'https://www.imodium.com/anti-diarrhea-medicine/ad-diarrhea-oral-solution-caplets' }],
        defaultSelect: true,
        costShare: 0.07
      },
      {
        skuId: 't1-13:thermometer',
        parentId: 't1-13',
        name: 'Digital rectal/oral thermometer + spare coin battery',
        defaultQty: 1,
        unit: 'kit',
        spec: 'Quick-read flexible-tip digital thermometer + replacement button battery.',
        guardrail: 'Rectal reading is clinical gold standard for infants <3 months.',
        storeGroup: 'pharmacy',
        links: [{ label: 'Thermometer', url: 'https://frida.com/products/quick-read-digital-rectal-thermometer' }],
        defaultSelect: true,
        costShare: 0.08
      },
      {
        skuId: 't1-13:oral_syringes',
        parentId: 't1-13',
        name: 'Oral dosing syringes (1 mL, 5 mL, 10 mL)',
        defaultQty: 1,
        unit: 'set',
        spec: 'Graduated oral medication syringes in 1 mL, 5 mL, and 10 mL sizes.',
        guardrail: 'Always dose liquid meds in mL with an oral syringe — never household teaspoons.',
        storeGroup: 'pharmacy',
        links: [{ label: 'Syringes', url: 'https://www.cvs.com/shop/cvs-oral-syringe-2-tsp-10-ml-prodid-715154' }],
        defaultSelect: true,
        costShare: 0.05
      },
      {
        skuId: 't1-13:saline_drops',
        parentId: 't1-13',
        name: 'Infant/pediatric sterile saline nasal spray/drops',
        defaultQty: 1,
        unit: 'bottle',
        spec: 'Non-medicated sterile saline nasal drops safe for newborns & toddlers.',
        guardrail: 'Drug-free isotonic saline ONLY (no decongestants for young children).',
        storeGroup: 'pharmacy',
        links: [{ label: 'Saline', url: 'https://www.target.com/p/little-remedies-saline-spray-and-drops-safe-for-newborn-babies-1-fl-oz/-/A-52654995' }],
        showIf: (P) => Boolean(P && P.hasKids),
        defaultSelect: true,
        costShare: 0.05
      },
      {
        skuId: 't1-13:nosefrida',
        parentId: 't1-13',
        name: 'Nasal aspirator (e.g., FridaBaby NoseFrida + hygiene filters)',
        defaultQty: 1,
        unit: 'kit',
        spec: 'Manual suction nasal aspirator with disposable hygiene filters (works without power).',
        guardrail: '',
        storeGroup: 'pharmacy',
        links: [{ label: 'NoseFrida', url: 'https://frida.com/products/nosefrida' }],
        showIf: (P) => Boolean(P && P.hasKids),
        defaultSelect: true,
        costShare: 0.07
      },
      {
        skuId: 't1-13:bandages',
        parentId: 't1-13',
        name: 'Assorted flexible fabric bandages + sterile gauze pads + medical tape',
        defaultQty: 1,
        unit: 'pack',
        spec: 'Assorted adhesive bandages, non-stick sterile gauze squares, and paper/cloth medical tape.',
        guardrail: '',
        storeGroup: 'pharmacy',
        links: [{ label: 'Bandages', url: 'https://www.cvs.com/shop/band-aid-brand-flexible-fabric-adhesive-bandages-assorted-sizes-prodid-926262' }],
        defaultSelect: true,
        costShare: 0.08
      },
      {
        skuId: 't1-13:vaseline',
        parentId: 't1-13',
        name: 'Plain petroleum jelly (Vaseline Original, fragrance-free)',
        defaultQty: 1,
        unit: 'jar/tube',
        spec: '100% pure white petrolatum wound barrier ointment.',
        guardrail: 'MUST be plain petroleum jelly — DO NOT buy neomycin "triple antibiotic" ointment (worsens eczema & top contact allergen).',
        storeGroup: 'pharmacy',
        links: [{ label: 'Vaseline', url: 'https://www.vaseline.com/us/en/p/vaseline-healing-jelly-original.html/00305212352009' }],
        defaultSelect: true,
        costShare: 0.05
      }
    ],

    't1-14': [
      {
        skuId: 't1-14:gloves',
        parentId: 't1-14',
        name: 'Cowhide leather work gloves (bedside quake bag)',
        defaultQty: 2,
        unit: 'pairs',
        spec: 'Puncture- and cut-resistant leather work gloves for broken glass after a quake.',
        guardrail: '',
        storeGroup: 'hardware',
        links: [{ label: 'Gloves: Walmart', url: 'https://www.walmart.com/ip/Wells-Lamont-Men-s-Cowhide-Leather-Work-Gloves-Adjustable-Wrist-Puncture-and-Cut-Resistant-Large/538258310' }],
        defaultSelect: true,
        costShare: 0.35
      },
      {
        skuId: 't1-14:whistle',
        parentId: 't1-14',
        name: 'Fox 40 Classic pealess safety whistle',
        defaultQty: 2,
        unit: 'whistles',
        spec: 'High-decibel pealess emergency whistle (works wet, no moving ball to jam).',
        guardrail: '',
        storeGroup: 'outdoor',
        links: [{ label: 'Whistle: REI', url: 'https://www.rei.com/product/881344/fox-40-classic-safety-whistle' }],
        defaultSelect: true,
        costShare: 0.15
      },
      {
        skuId: 't1-14:flashlight',
        parentId: 't1-14',
        name: 'Compact bedside LED flashlight',
        defaultQty: 2,
        unit: 'flashlights',
        spec: 'Compact durable LED flashlight for immediate bedside reach after shaking.',
        guardrail: '',
        storeGroup: 'hardware',
        links: [],
        defaultSelect: true,
        costShare: 0.30
      },
      {
        skuId: 't1-14:bag',
        parentId: 't1-14',
        name: 'Bedside zip/drawstring bag (ties to bed frame)',
        defaultQty: 2,
        unit: 'bags',
        spec: 'Sturdy bag with loop/drawstring to tie securely to each bed frame with shoes, gloves, whistle, flashlight & spare glasses.',
        guardrail: '',
        storeGroup: 'outdoor',
        links: [],
        defaultSelect: true,
        costShare: 0.20
      }
    ],

    't1-19': [
      {
        skuId: 't1-19:pump',
        parentId: 't1-19',
        name: 'Medela Harmony manual breast pump',
        defaultQty: 1,
        unit: 'pump',
        spec: 'Non-electric manual breast pump for power outages and Go-Bag.',
        guardrail: '',
        storeGroup: 'pharmacy',
        links: [{ label: 'Pump', url: 'https://www.target.com/p/medela-harmony-manual-breast-pump/-/A-80126438' }],
        defaultSelect: true,
        costShare: 0.22
      },
      {
        skuId: 't1-19:haakaa',
        parentId: 't1-19',
        name: 'Haakaa silicone breast pump / collector (4 oz with suction base)',
        defaultQty: 1,
        unit: 'collector',
        spec: 'Single-piece food-grade silicone milk collector.',
        guardrail: '',
        storeGroup: 'pharmacy',
        links: [{ label: 'Haakaa', url: 'https://haakaausa.com/products/haakaa-silicone-breast-pump-with-suction-base-4-oz-1-pk' }],
        defaultSelect: true,
        costShare: 0.12
      },
      {
        skuId: 't1-19:milk_bags',
        parentId: 't1-19',
        name: 'Breast milk storage bags (100-ct)',
        defaultQty: 1,
        unit: 'box (100-ct)',
        spec: 'Pre-sterilized leakproof breast milk storage bags.',
        guardrail: '',
        storeGroup: 'pharmacy',
        links: [{ label: 'Milk bags', url: 'https://www.target.com/p/lansinoh-breast-milk-storage-bags-100ct/-/A-14009925' }],
        defaultSelect: true,
        costShare: 0.08
      },
      {
        skuId: 't1-19:cooler_balm',
        parentId: 't1-19',
        name: 'Small soft cooler + ice packs + nursing pads & nipple balm',
        defaultQty: 1,
        unit: 'set',
        spec: 'Insulated mini cooler with reusable gel ice packs, disposable/washable nursing pads, and fragrance-free nipple balm.',
        guardrail: '',
        storeGroup: 'pharmacy',
        links: [],
        defaultSelect: true,
        costShare: 0.14
      },
      {
        skuId: 't1-19:vit_d',
        parentId: 't1-19',
        name: 'Infant Vitamin D 400 IU drops (single-drop formula)',
        defaultQty: 1,
        unit: 'bottle',
        spec: '400 IU/day infant Vitamin D liquid supplement.',
        guardrail: 'Verify dosing on label: Mommy\'s Bliss = 1 drop (400 IU) vs Enfamil D-Vi-Sol = 1 mL — NEVER mix them up.',
        storeGroup: 'pharmacy',
        links: [{ label: 'Vitamin D', url: 'https://mommysbliss.com/products/organic-vitamin-d-drops' }],
        defaultSelect: true,
        costShare: 0.08
      },
      {
        skuId: 't1-19:rtf_insurance',
        parentId: 't1-19',
        name: 'Ready-to-feed (RTF) 8-oz infant formula single-feed bottles (3–5 day insurance)',
        defaultQty: 16,
        unit: 'bottles (8-oz)',
        spec: '12–20 × 8-oz sterile single-feed RTF infant formula bottles as emergency backup.',
        guardrail: 'MUST be sealed ready-to-feed (RTF) liquid — never dilute, make homemade formula, or give cow/plant milk under 12 mo.',
        storeGroup: 'grocery',
        links: [{ label: 'RTF bottles', url: 'https://www.target.com/p/enfamil-neuropro-ready-to-feed-infant-formula-bottles-8-fl-oz-each-12ct/-/A-94964399' }],
        defaultSelect: true,
        costShare: 0.24
      },
      {
        skuId: 't1-19:cleaning_kit',
        parentId: 't1-19',
        name: 'Dedicated baby bottle-cleaning kit (wash basin, baby-only brush, fragrance-free soap)',
        defaultQty: 1,
        unit: 'kit',
        spec: 'Dedicated infant-only basin, bottle brush, and fragrance-free dish soap (CDC Cronobacter/hygiene prevention).',
        guardrail: 'Use ONLY for infant feeding parts; never wash in shared kitchen sinks with contaminated dishes.',
        storeGroup: 'grocery',
        links: [{ label: 'Bottle brush', url: 'https://www.oxo.com/oxo-tot-bottle-brush.html' }],
        defaultSelect: true,
        costShare: 0.12
      }
    ],

    't1-20': [
      {
        skuId: 't1-20:rtf_bottles',
        parentId: 't1-20',
        name: 'Single-feed 2–8 oz ready-to-feed (RTF) infant formula bottles (~448 oz)',
        defaultQty: 56,
        unit: 'bottles (8-oz)',
        spec: 'Sterile single-feed 2–8 oz RTF infant formula bottles (ready to feed with zero water or boiling).',
        guardrail: 'NEVER dilute formula, make homemade formula, or substitute cow/plant milk, juice, or toddler formula.',
        storeGroup: 'grocery',
        links: [
          { label: 'RTF: Target', url: 'https://www.target.com/p/enfamil-neuropro-ready-to-feed-infant-formula-bottles-8-fl-oz-each-12ct/-/A-94964399' },
          { label: 'Similac: Walmart', url: 'https://www.walmart.com/ip/Similac-360-Total-Care-Ready-to-Feed-Baby-Formula-8-fl-oz-Bottle-Pack-of-6/503786377' }
        ],
        defaultSelect: true,
        costShare: 0.55
      },
      {
        skuId: 't1-20:nipples',
        parentId: 't1-20',
        name: 'Pre-sterilized standard-flow bottle nipples & rings (10-packs)',
        defaultQty: 3,
        unit: 'packs (10-ct)',
        spec: 'Ready-to-use individually sealed pre-sterilized standard-flow nipples & collars.',
        guardrail: 'Match standard-flow collar thread to chosen RTF bottle brand.',
        storeGroup: 'pharmacy',
        links: [{ label: 'Nipples', url: 'https://www.walmart.com/ip/Similac-Infant-Nipples-Rings-Standard-Flow-Ready-to-Use-Pack-of-10-0-12-Months/913457761' }],
        defaultSelect: true,
        costShare: 0.12
      },
      {
        skuId: 't1-20:powder_water',
        parentId: 't1-20',
        name: 'Powdered infant formula backup tubs (~20–30 oz) + 4–5 gal sealed bottled water',
        defaultQty: 2,
        unit: 'tubs + sealed water',
        spec: '2 backup powdered formula tubs plus 4–5 gal of dedicated sealed bottled water.',
        guardrail: 'Mix powdered formula ONLY with sealed bottled water or water boiled 1 min and cooled; NEVER Sawyer-filter-only water.',
        storeGroup: 'grocery',
        links: [{ label: 'Powder', url: 'https://www.target.com/p/enfamil-neuropro-powder-infant-formula-20-7oz/-/A-53180233' }],
        defaultSelect: true,
        costShare: 0.23
      },
      {
        skuId: 't1-20:cleaning_kit',
        parentId: 't1-20',
        name: 'Dedicated baby bottle-cleaning kit (wash basin, baby-only brush, fragrance-free soap)',
        defaultQty: 1,
        unit: 'kit',
        spec: 'Dedicated infant-only wash basin, bottle brush, and fragrance-free dish soap.',
        guardrail: 'Use ONLY for infant feeding parts; air-dry on clean paper towels.',
        storeGroup: 'grocery',
        links: [{ label: 'Bottle brush', url: 'https://www.oxo.com/oxo-tot-bottle-brush.html' }],
        defaultSelect: true,
        costShare: 0.10
      }
    ],

    't1-21': [
      {
        skuId: 't1-21:infant_diapers',
        parentId: 't1-21',
        name: 'Infant diapers (stock next size up, ~150-ct)',
        defaultQty: 1,
        unit: 'box (~150-ct)',
        spec: '2-week supply of infant diapers stocked in the next size up.',
        guardrail: '',
        storeGroup: 'grocery',
        links: [{ label: 'Diapers', url: 'https://www.target.com/s/huggies+training+diapers' }],
        showIf: (P) => Boolean(P && P.hasInfant),
        defaultSelect: true,
        costShare: 0.34
      },
      {
        skuId: 't1-21:toddler_diapers',
        parentId: 't1-21',
        name: 'Toddler diapers / pull-ups (~100-ct)',
        defaultQty: 1,
        unit: 'box (~100-ct)',
        spec: '2-week supply of toddler diapers or pull-ups.',
        guardrail: '',
        storeGroup: 'grocery',
        links: [{ label: 'Diapers', url: 'https://www.target.com/s/huggies+training+diapers' }],
        showIf: (P) => Boolean(P && (P.hasToddler || (Array.isArray(P.diaperKids) && P.diaperKids.some((k) => k.months >= 12)))),
        defaultSelect: true,
        costShare: 0.30
      },
      {
        skuId: 't1-21:wipes',
        parentId: 't1-21',
        name: 'Fragrance-free baby wipes (e.g., WaterWipes, ~500-ct)',
        defaultQty: 1,
        unit: 'pack (~500-ct)',
        spec: 'Unscented/fragrance-free gentle wipes (doubles for hand/body hygiene without running water).',
        guardrail: 'Fragrance-free only (gentle on sensitive/eczema skin).',
        storeGroup: 'grocery',
        links: [{ label: 'WaterWipes', url: 'https://www.waterwipes.com/products/newborn/waterwipes-original-baby-wipes' }],
        defaultSelect: true,
        costShare: 0.18
      },
      {
        skuId: 't1-21:zinc_paste',
        parentId: 't1-21',
        name: 'Fragrance-free zinc oxide diaper rash paste (Boudreaux\'s Sensitive or Triple Paste)',
        defaultQty: 2,
        unit: 'tubes',
        spec: 'Fragrance-free zinc-oxide barrier paste (Boudreaux\'s Butt Paste Sensitive or Triple Paste).',
        guardrail: 'MUST be fragrance-free zinc oxide — NEVER buy Desitin Max (fragrance), Boudreaux\'s Original (Peruvian balsam), talc/baby powder, or OTC hydrocortisone for diaper rash.',
        storeGroup: 'pharmacy',
        links: [
          { label: 'Boudreaux\'s Sensitive', url: 'https://www.target.com/p/boudreaux-39-s-butt-paste-baby-diaper-rash-cream-for-sensitive-skin-4oz/-/A-77594294' },
          { label: 'Triple Paste', url: 'https://www.target.com/p/triple-paste-diaper-rash-ointment-10-0oz/-/A-11253088' }
        ],
        defaultSelect: true,
        costShare: 0.12
      },
      {
        skuId: 't1-21:sacks_soda',
        parentId: 't1-21',
        name: 'Diaper disposal sacks + baking soda box',
        defaultQty: 1,
        unit: 'set',
        spec: 'Odor-sealing disposable diaper sacks + baking soda for the sealed Gamma-lid diaper pail.',
        guardrail: '',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.06
      }
    ],

    't1-22': [
      {
        skuId: 't1-22:play_yard',
        parentId: 't1-22',
        name: 'CPSC-compliant portable play yard (e.g., Graco Pack \'n Play)',
        defaultQty: 1,
        unit: 'play yard',
        spec: 'CPSC-certified portable travel crib / play yard for safe infant/toddler sleep during evacuation.',
        guardrail: 'Must meet current CPSC play yard safety standard; skip if already owned.',
        storeGroup: 'grocery',
        links: [{ label: 'Graco play yard', url: 'https://www.gracobaby.com/shop/home-and-gear/pack-n-play-playards/classic-pack-n-play-playards/pack-n-play-portable-playard/SP_92301.html' }],
        defaultSelect: true,
        costShare: 0.45
      },
      {
        skuId: 't1-22:carrier',
        parentId: 't1-22',
        name: 'Soft structured ergonomic baby carrier (e.g., Ergobaby Omni 360)',
        defaultQty: 1,
        unit: 'carrier',
        spec: 'Hands-free structured infant/toddler evacuation carrier.',
        guardrail: 'Safe carry rules: baby face always visible, airway clear, chin off chest; skip if already owned.',
        storeGroup: 'grocery',
        links: [{ label: 'Ergobaby carrier', url: 'https://www.target.com/p/ergobaby-omni-360-all-carry-positions-baby-carrier-newborn-to-toddler-with-lumbar-support/-/A-85383111' }],
        defaultSelect: true,
        costShare: 0.55
      }
    ],

    't2-01': [
      {
        skuId: 't2-01:bottled_40pk',
        parentId: 't2-01',
        name: '16.9-oz sealed purified bottled water, 40-pack',
        defaultQty: 6,
        unit: 'cases (40-pk)',
        spec: 'Factory-sealed 16.9-oz bottled water cases (~32 gal for 6 cases; zero rotation needed before best-by; ready for formula & car tote).',
        guardrail: 'Store indoors under 85°F — NEVER in a hot garage.',
        storeGroup: 'grocery',
        links: [
          { label: '40-pk: Walmart', url: 'https://www.walmart.com/ip/Great-Value-Purified-Drinking-Water-16-9-Fl-Oz-40-Count/992524020' },
          { label: 'Target', url: 'https://www.target.com/s/water+bottles+40+pack' }
        ],
        choiceGroup: 'water_block_b',
        recommended: true,
        defaultSelect: true,
        costShare: 1.0
      },
      {
        skuId: 't2-01:aquatainer',
        parentId: 't2-01',
        name: 'Reliance AquaTainer 7-gal rigid water container',
        defaultQty: 4,
        unit: 'jugs',
        spec: '7-gallon BPA-free rigid water storage jugs (~28 gal for 4 jugs).',
        guardrail: 'Not stackable when full; rotate every 90 days unless treated with Water Preserver (5 yr).',
        storeGroup: 'outdoor',
        links: [{ label: 'AquaTainer: REI', url: 'https://www.rei.com/product/618168/reliance-aqua-tainer-7-gal' }],
        choiceGroup: 'water_block_b',
        recommended: false,
        defaultSelect: false,
        costShare: 1.0
      }
    ],

    't2-04': [
      {
        skuId: 't2-04:river3plus',
        parentId: 't2-04',
        name: 'EcoFlow RIVER 3 Plus LiFePO4 power station (286 Wh, 600 W AC)',
        defaultQty: 1,
        unit: 'station',
        spec: 'LFP portable power station (286 Wh, 600 W AC pure sine output, fast solar input).',
        guardrail: 'LFP (LiFePO4) only WITH AC outlets — NEVER buy Anker C300 DC (no AC outlets), Jackery 300D, or legacy NMC Jackery 300/500.',
        storeGroup: 'outdoor',
        links: [{ label: 'RIVER 3 Plus', url: 'https://www.bestbuy.com/product/ecoflow-river-3-plus-wireless-portable-power-station-286-wh-capacity-black/J36C7V4HG8/sku/6645811' }],
        choiceGroup: 't1station',
        recommended: true,
        defaultSelect: true,
        costShare: 0.65
      },
      {
        skuId: 't2-04:solix_c300',
        parentId: 't2-04',
        name: 'Anker SOLIX C300 LiFePO4 power station (288 Wh, 300 W AC)',
        defaultQty: 1,
        unit: 'station',
        spec: 'LFP portable power station (288 Wh, 300 W AC outlets).',
        guardrail: 'LFP (LiFePO4) only WITH AC outlets — NEVER buy Anker C300 DC (no AC outlets) or legacy NMC Jackery 300/500.',
        storeGroup: 'outdoor',
        links: [{ label: 'SOLIX C300', url: 'https://www.ankersolix.com/products/c300' }],
        choiceGroup: 't1station',
        recommended: false,
        defaultSelect: false,
        costShare: 0.65
      },
      {
        skuId: 't2-04:jackery300v2',
        parentId: 't2-04',
        name: 'Jackery Explorer 300 v2 LiFePO4 power station',
        defaultQty: 1,
        unit: 'station',
        spec: '2026 LFP Explorer 300 v2 with AC outlets (replaces discontinued 300 Plus).',
        guardrail: 'LFP (LiFePO4) only WITH AC outlets — NEVER buy Jackery 300D (DC-only), legacy NMC Jackery 300, or Anker C300 DC.',
        storeGroup: 'outdoor',
        links: [{ label: 'Jackery 300 v2', url: 'https://www.jackery.com/products/jackery-explorer-300-v2-portable-power-station' }],
        choiceGroup: 't1station',
        recommended: false,
        defaultSelect: false,
        costShare: 0.65
      },
      {
        skuId: 't2-04:jackery500v2',
        parentId: 't2-04',
        name: 'Jackery Explorer 500 v2 LiFePO4 power station (512 Wh)',
        defaultQty: 1,
        unit: 'station',
        spec: '512 Wh LFP power station (500 W AC, 200 W solar input).',
        guardrail: 'MUST be 500 v2 (LFP) — NEVER buy legacy NMC Jackery Explorer 500 or Anker C300 DC.',
        storeGroup: 'outdoor',
        links: [{ label: '500 v2', url: 'https://outboundpower.com/products/jackery-explorer-500-v2-portable-power-station-512wh-500w-200w-solar-input' }],
        choiceGroup: 't1station',
        recommended: false,
        defaultSelect: false,
        costShare: 0.65
      },
      {
        skuId: 't2-04:solar_100w',
        parentId: 't2-04',
        name: '100 W foldable portable solar panel (e.g., Jackery SolarSaga 100 Air)',
        defaultQty: 1,
        unit: 'panel',
        spec: '100 W weather-resistant foldable solar panel to recharge Tier 1 station off-grid.',
        guardrail: 'Verify cable/adapter connector (MC4 / XT60 / DC8020) matches selected power station.',
        storeGroup: 'outdoor',
        links: [{ label: '100 W panel', url: 'https://www.jackery.com/products/jackery-solarsaga-100-air' }],
        defaultSelect: true,
        costShare: 0.35
      }
    ],

    't2-06': [
      {
        skuId: 't2-06:butane',
        parentId: 't2-06',
        name: '8-oz butane fuel canisters with safety release device (12-pack)',
        defaultQty: 1,
        unit: '12-pack',
        spec: '12 × 8-oz notched-collar butane canisters for GS-3400P stove.',
        guardrail: 'Store in a shaded, ventilated outdoor box — NEVER in any garage, on an overhead shelf, or near a water heater.',
        storeGroup: 'hardware',
        links: [{ label: 'Butane 12-pk', url: 'https://www.homedepot.com/p/GASONE-8-oz-Butane-Fuel-Canister-Cartridge-with-Safety-Release-Device-12-Pack-GAS-1-12/313442042' }],
        defaultSelect: true,
        costShare: 0.62
      },
      {
        skuId: 't2-06:lighters',
        parentId: 't2-06',
        name: 'BIC Classic pocket lighters (multi-pack)',
        defaultQty: 1,
        unit: 'pack',
        spec: '3–5 classic flint pocket lighters distributed across kitchen kit & Go-Bag.',
        guardrail: 'Keep out of reach of children; store under 120°F.',
        storeGroup: 'grocery',
        links: [{ label: 'BIC', url: 'https://www.walmart.com/ip/BIC-Classic-Pocket-Lighter-Assorted-Colors-Pack-of-5-Lighters-Colors-May-Vary/24705330' }],
        defaultSelect: true,
        costShare: 0.16
      },
      {
        skuId: 't2-06:matches',
        parentId: 't2-06',
        name: 'UCO Stormproof waterproof match kit',
        defaultQty: 1,
        unit: 'kit',
        spec: 'Windproof & waterproof emergency matches in sealed case with strikers.',
        guardrail: '',
        storeGroup: 'outdoor',
        links: [{ label: 'UCO matches', url: 'https://www.rei.com/product/255936/uco-stormproof-match-kit' }],
        defaultSelect: true,
        costShare: 0.22
      }
    ],

    't2-08': [
      {
        skuId: 't2-08:rice',
        parentId: 't2-08',
        name: 'White rice (long-grain or jasmine)',
        defaultQty: 2,
        unit: '5-lb bags',
        spec: 'Quick-cooking shelf-stable white rice (2+ year shelf life when kept cool/dry).',
        guardrail: 'Store in rodent-resistant bins under 85°F.',
        storeGroup: 'grocery',
        links: [
          { label: 'Target', url: 'https://www.target.com/c/pantry-grocery/-/N-5xt13' },
          { label: 'Walmart', url: 'https://www.walmart.com/cp/pantry/976794' }
        ],
        defaultSelect: true,
        costShare: 0.16
      },
      {
        skuId: 't2-08:oats',
        parentId: 't2-08',
        name: 'Instant or quick-rolled oats',
        defaultQty: 2,
        unit: 'canisters',
        spec: 'Fast-cooking oats for hot breakfast using minimal fuel.',
        guardrail: '',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.12
      },
      {
        skuId: 't2-08:lentils',
        parentId: 't2-08',
        name: 'Dried red lentils',
        defaultQty: 2,
        unit: '1-lb bags',
        spec: 'Split red lentils (no soaking required; cooks in ~10–12 minutes to conserve stove fuel).',
        guardrail: '',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.10
      },
      {
        skuId: 't2-08:pasta',
        parentId: 't2-08',
        name: 'Dried pasta / orzo',
        defaultQty: 4,
        unit: 'boxes',
        spec: 'Small/fast-boiling pasta shapes (orzo, angel hair, elbow macaroni).',
        guardrail: '',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.14
      },
      {
        skuId: 't2-08:marinara',
        parentId: 't2-08',
        name: 'Canned or aseptic carton marinara pasta sauce',
        defaultQty: 4,
        unit: 'cans/cartons',
        spec: 'Ready-to-heat marinara in metal cans or Tetra Pak cartons.',
        guardrail: 'MUST be cans or Tetra Pak cartons — NO glass jars in earthquake country.',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.18
      },
      {
        skuId: 't2-08:oil',
        parentId: 't2-08',
        name: 'Olive oil in metal tin or BPA-free plastic bottle',
        defaultQty: 1,
        unit: 'tin/bottle',
        spec: 'Calorie-dense cooking oil in shatter-safe packaging.',
        guardrail: 'Metal tin or plastic container ONLY — avoid glass bottles in earthquake zones.',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.16
      },
      {
        skuId: 't2-08:coffee_spices',
        parentId: 't2-08',
        name: 'Instant coffee/tea + iodized salt + spices + bouillon',
        defaultQty: 1,
        unit: 'set',
        spec: 'Instant coffee/tea packets, iodized salt, basic seasonings, and bouillon cubes/powder.',
        guardrail: '',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.14
      }
    ],

    't2-09': [
      {
        skuId: 't2-09:luggable_loo',
        parentId: 't2-09',
        name: 'Reliance Luggable Loo 5-gal bucket + snap-on seat',
        defaultQty: 1,
        unit: 'unit',
        spec: '5-gallon portable emergency toilet bucket with snap-on hinged seat (220 lb limit).',
        guardrail: 'NEVER add bleach to urine or feces (releases toxic chloramine & chlorine gases).',
        storeGroup: 'outdoor',
        links: [{ label: 'Luggable Loo', url: 'https://www.rei.com/product/223884/reliance-luggable-loo-portable-toilet-with-metal-handle' }],
        defaultSelect: true,
        costShare: 0.22
      },
      {
        skuId: 't2-09:compactor_bags',
        parentId: 't2-09',
        name: 'Heavy 2.5-mil 15-in / 18-gal trash-compactor bags (15-ct)',
        defaultQty: 1,
        unit: 'pack (15-ct)',
        spec: 'Extra-thick 2.5-mil trash compactor liner bags for solid waste bucket.',
        guardrail: 'MUST be heavy 2.5-mil trash-compactor bags (labeled 15-in / 18-gal) — NEVER substitute thin 13-gal kitchen bags.',
        storeGroup: 'hardware',
        links: [{ label: 'Compactor bags', url: 'https://www.homedepot.com/p/Whirlpool-15-in-Plastic-Compactor-Bags-15-Pack-W10165295RP/202102787' }],
        defaultSelect: true,
        costShare: 0.12
      },
      {
        skuId: 't2-09:pine_pellets',
        parentId: 't2-09',
        name: 'Pine wood stall-bedding pellets (40-lb bag)',
        defaultQty: 1,
        unit: '40-lb bag',
        spec: 'Compressed pine sawdust pellets to absorb moisture and odor in the bucket toilet.',
        guardrail: '',
        storeGroup: 'hardware',
        links: [{ label: 'Pellets', url: 'https://www.tractorsupply.com/tsc/product/tractor-supply-pine-pellet-stall-bedding-40-lb-2181006' }],
        defaultSelect: true,
        costShare: 0.08
      },
      {
        skuId: 't2-09:contractor_bags',
        parentId: 't2-09',
        name: 'Husky 42-gal 3-mil heavy-duty contractor bags (32-ct)',
        defaultQty: 1,
        unit: 'box (32-ct)',
        spec: '3-mil thick contractor bags for double-bagging sealed waste bags outdoors.',
        guardrail: '',
        storeGroup: 'hardware',
        links: [{ label: 'Husky bags', url: 'https://www.homedepot.com/p/Husky-42-Gal-Heavy-Duty-Clean-Up-Bags-32-Count-HK42WC032B/100063659' }],
        defaultSelect: true,
        costShare: 0.22
      },
      {
        skuId: 't2-09:second_bucket',
        parentId: 't2-09',
        name: '5-gallon heavy-duty utility bucket (2nd bucket for urine/diaper pail)',
        defaultQty: 1,
        unit: 'bucket',
        spec: 'Second 5-gal bucket separating liquids from solids for odor control.',
        guardrail: 'Open liquid buckets are a toddler drowning hazard — ALWAYS keep Gamma Seal lid screwed shut.',
        storeGroup: 'hardware',
        links: [{ label: 'Bucket', url: 'https://www.homedepot.com/p/The-Home-Depot-5-Gallon-Orange-Homer-Bucket-05GLHD2/100087613' }],
        defaultSelect: true,
        costShare: 0.07
      },
      {
        skuId: 't2-09:gamma_lids',
        parentId: 't2-09',
        name: 'Gamma Seal screw-on bucket lids',
        defaultQty: 2,
        unit: 'lids',
        spec: 'Airtight screw-top bucket lids (1 for urine bucket, 1 for sealed diaper/waste pail).',
        guardrail: 'Keep Gamma lid screwed shut at all times to prevent toddler drowning and odors.',
        storeGroup: 'hardware',
        links: [{ label: 'Gamma lid', url: 'https://www.lowes.com/pd/ePackageSupply-Gamma-Seal-Lids-for-3-7-Gallon-Buckets-Black/5013974939' }],
        defaultSelect: true,
        costShare: 0.20
      },
      {
        skuId: 't2-09:hygiene_extras',
        parentId: 't2-09',
        name: 'Extra toilet paper + disposable nitrile gloves + liquid pump soap',
        defaultQty: 1,
        unit: 'set',
        spec: 'Extra TP rolls, box of nitrile gloves, and pump hand soap for sanitation station.',
        guardrail: '',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.09
      }
    ],

    't2-10': [
      {
        skuId: 't2-10:potty',
        parentId: 't2-10',
        name: 'OXO Tot 2-in-1 Go Potty (50 lb limit)',
        defaultQty: 1,
        unit: 'potty',
        spec: 'Folding travel/stand-alone toddler potty (doubles for home bucket backup & car tote).',
        guardrail: '',
        storeGroup: 'grocery',
        links: [{ label: 'Potty: Target', url: 'https://www.target.com/p/oxo-tot-2-in-1-go-potty-gray/-/A-78861993' }],
        defaultSelect: true,
        costShare: 0.62
      },
      {
        skuId: 't2-10:liners',
        parentId: 't2-10',
        name: 'OXO Tot Go Potty disposable refill bags (30-pack)',
        defaultQty: 1,
        unit: 'pack (30-ct)',
        spec: 'Absorbent-pad leakproof refill bags fitting the OXO Tot Go Potty.',
        guardrail: '',
        storeGroup: 'grocery',
        links: [{ label: 'Liners', url: 'https://www.target.com/p/oxo-tot-go-potty-replacement-bags-30pk/-/A-78861996' }],
        defaultSelect: true,
        costShare: 0.38
      }
    ],

    't2-11': [
      {
        skuId: 't2-11:levoit300sp',
        parentId: 't2-11',
        name: 'Levoit Core 300S-P HEPA air purifier (CADR 141)',
        defaultQty: 1,
        unit: 'purifier',
        spec: 'CARB-certified True HEPA air purifier for clean-air bedroom (low power draw ~45 W).',
        guardrail: 'MUST be CARB low-ozone certified True HEPA (smoke CADR ≥ ⅔ of room sq ft).',
        storeGroup: 'grocery',
        links: [{ label: 'Levoit 300S-P', url: 'https://levoit.com/products/core-300s-p-smart-air-purifier' }],
        choiceGroup: 'hepa',
        recommended: true,
        defaultSelect: true,
        costShare: 1.0
      },
      {
        skuId: 't2-11:coway1512',
        parentId: 't2-11',
        name: 'Coway AP-1512HH Mighty HEPA air purifier (CADR 233)',
        defaultQty: 1,
        unit: 'purifier',
        spec: 'High-CADR True HEPA air purifier for larger clean-air bedroom.',
        guardrail: 'CARB low-ozone certified — MUST turn Coway Ionizer button OFF (especially in kids\' rooms).',
        storeGroup: 'grocery',
        links: [{ label: 'Coway', url: 'https://cowaymega.com/products/mighty-ap-1512hh' }],
        choiceGroup: 'hepa',
        recommended: false,
        defaultSelect: false,
        costShare: 1.0
      }
    ],

    't2-12': [
      {
        skuId: 't2-12:levoit_filter',
        parentId: 't2-12',
        name: 'Levoit Core 300-P genuine replacement HEPA filter',
        defaultQty: 1,
        unit: 'filter',
        spec: 'Genuine manufacturer replacement True HEPA + activated carbon filter for Levoit Core 300S-P.',
        guardrail: 'Buy genuine OEM filter matching your chosen HEPA purifier model.',
        storeGroup: 'grocery',
        links: [{ label: 'Levoit filter', url: 'https://levoit.com/products/core300-p-air-purifier-replacement-filter' }],
        choiceGroup: 'hepa_filter',
        recommended: true,
        defaultSelect: true,
        costShare: 1.0
      },
      {
        skuId: 't2-12:coway_filter',
        parentId: 't2-12',
        name: 'Coway AP-1512HH genuine replacement HEPA + carbon filter set',
        defaultQty: 1,
        unit: 'filter set',
        spec: 'Genuine manufacturer replacement filter pack for Coway AP-1512HH Mighty.',
        guardrail: 'Buy genuine OEM filter matching your chosen HEPA purifier model.',
        storeGroup: 'grocery',
        links: [{ label: 'Coway filter', url: 'https://cowaymega.com/products/airmega-200m-ap-1512hh-filter-set' }],
        choiceGroup: 'hepa_filter',
        recommended: false,
        defaultSelect: false,
        costShare: 1.0
      }
    ],

    't2-15': [
      {
        skuId: 't2-15:clip_fans',
        parentId: 't2-15',
        name: 'USB-C rechargeable stroller/clip fans (mounted out of reach)',
        defaultQty: 2,
        unit: 'fans',
        spec: '3-speed USB-C rechargeable flexible tripod/clip fans.',
        guardrail: 'Above ~90°F room temp, DO NOT blow hot air directly on children; mount out of reach of small fingers.',
        storeGroup: 'grocery',
        links: [{ label: 'Clip fan', url: 'https://www.target.com/p/portable-stroller-fan-3-speed-rechargeable-flexible-tripod-clip-on-fan-with-rotatable-design-for-car-seat-crib-bike-treadmill-usb-c-wire-included/-/A-1001141176' }],
        defaultSelect: true,
        costShare: 0.45
      },
      {
        skuId: 't2-15:mister',
        parentId: 't2-15',
        name: 'Water spray mister bottle',
        defaultQty: 1,
        unit: 'bottle',
        spec: 'Fine-mist pump water sprayer for evaporative cooling.',
        guardrail: '',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.12
      },
      {
        skuId: 't2-15:cooling_towels',
        parentId: 't2-15',
        name: 'Evaporative cooling towels (e.g., Frogg Toggs Chilly Pad)',
        defaultQty: 2,
        unit: 'towels',
        spec: 'Reusable evaporative cooling towels (wet with cool water, snap to activate).',
        guardrail: '',
        storeGroup: 'outdoor',
        links: [{ label: 'Cooling towel', url: 'https://www.froggtoggs.com/products/chilly-pad-cp100' }],
        defaultSelect: true,
        costShare: 0.25
      },
      {
        skuId: 't2-15:thermometer',
        parentId: 't2-15',
        name: 'Digital indoor thermometer / hygrometer (e.g., TempPro TP50)',
        defaultQty: 1,
        unit: 'thermometer',
        spec: 'Battery-powered indoor room temperature & humidity monitor.',
        guardrail: 'Monitor indoor heat: move to A/C Plan A if indoor temp climbs toward ≥85–90°F.',
        storeGroup: 'hardware',
        links: [{ label: 'Thermometer', url: 'https://temppro.com/products/tp50-digital-indoor-hygrometer-thermometer' }],
        defaultSelect: true,
        costShare: 0.18
      }
    ],

    't2-16': [
      {
        skuId: 't2-16:backpack',
        parentId: 't2-16',
        name: '30–40 L Go-Bag evacuation backpack',
        defaultQty: 1,
        unit: 'backpack',
        spec: 'Durable 30–40 L zip backpack for pre-packed Go-Bag essentials.',
        guardrail: '',
        storeGroup: 'outdoor',
        links: [],
        defaultSelect: true,
        costShare: 0.30
      },
      {
        skuId: 't2-16:doc_bag',
        parentId: 't2-16',
        name: 'SentrySafe fireproof & waterproof document pouch',
        defaultQty: 1,
        unit: 'bag',
        spec: 'Zippered fire-resistant and water-resistant pouch (holds vital paper copies + cash stash).',
        guardrail: '',
        storeGroup: 'hardware',
        links: [{ label: 'Doc pouch: SentrySafe', url: 'https://www.walmart.com/ip/SentrySafe-FBWLZ0-Fire-Resistant-and-Water-Resistant-Safe-Bag-with-Zipper-for-Documents-Interior-1-5in-D-x-11in-W-x-15in-H/218642753' }],
        defaultSelect: true,
        costShare: 0.25
      },
      {
        skuId: 't2-16:power_bank',
        parentId: 't2-16',
        name: 'Anker 10,000 mAh USB-C PD power bank',
        defaultQty: 1,
        unit: 'power bank',
        spec: '22.5 W USB-C PD portable charger with built-in USB-C cable.',
        guardrail: '',
        storeGroup: 'grocery',
        links: [{ label: 'Power bank', url: 'https://www.target.com/p/anker-10000-mah-power-delivery-22-5w-built-in-c-cable/-/A-94682255' }],
        defaultSelect: true,
        costShare: 0.20
      },
      {
        skuId: 't2-16:whistle',
        parentId: 't2-16',
        name: 'Fox 40 safety whistle (Go-Bag)',
        defaultQty: 1,
        unit: 'whistle',
        spec: 'Pealess high-visibility emergency whistle attached to Go-Bag.',
        guardrail: '',
        storeGroup: 'outdoor',
        links: [],
        defaultSelect: true,
        costShare: 0.05
      },
      {
        skuId: 't2-16:first_aid_mini',
        parentId: 't2-16',
        name: 'Mini travel first-aid kit + ≥60% alcohol hand sanitizer',
        defaultQty: 1,
        unit: 'set',
        spec: 'Pocket trauma/bandage pack + ≥60% ethanol/isopropanol hand sanitizer.',
        guardrail: 'Keep alcohol sanitizer securely stowed away from young children.',
        storeGroup: 'pharmacy',
        links: [],
        defaultSelect: true,
        costShare: 0.10
      },
      {
        skuId: 't2-16:blanket',
        parentId: 't2-16',
        name: 'Compact emergency thermal/fleece blanket',
        defaultQty: 1,
        unit: 'blanket',
        spec: 'Packable Mylar/fleece emergency blanket for Go-Bag or car tote.',
        guardrail: '',
        storeGroup: 'outdoor',
        links: [],
        defaultSelect: true,
        costShare: 0.10
      },
      {
        skuId: 't2-16:kid_comfort',
        parentId: 't2-16',
        name: 'Spill-proof toddler cup + duplicate comfort toy & 2 small board books',
        defaultQty: 1,
        unit: 'set',
        spec: 'Familiar low-mess car-tote / Go-Bag comfort items for young children.',
        guardrail: '',
        storeGroup: 'grocery',
        links: [],
        showIf: (P) => Boolean(P && P.hasKids),
        defaultSelect: true,
        costShare: 0.12
      }
    ],

    't2-17': [
      {
        skuId: 't2-17:sack_light',
        parentId: 't2-17',
        name: '0.5-TOG arms-out wearable sleep sack (e.g., Halo SleepSack)',
        defaultQty: 1,
        unit: 'sleep sack',
        spec: 'Lightweight breathable 0.5-TOG wearable blanket for warm/PSPS nights.',
        guardrail: 'Arms-out wearable sleep sack ONLY — NEVER buy weighted sleep sacks/swaddles; stop swaddling at any sign of rolling.',
        storeGroup: 'grocery',
        links: [{ label: 'Light sack', url: 'https://www.halosleep.com/collections/0-5-tog-sleepsack-wearable-blanket' }],
        defaultSelect: true,
        costShare: 0.22
      },
      {
        skuId: 't2-17:sack_warm',
        parentId: 't2-17',
        name: '2.5-TOG arms-out wearable sleep sack (e.g., Woolino)',
        defaultQty: 1,
        unit: 'sleep sack',
        spec: 'Warm merino/insulated 2.5-TOG wearable sleep sack for cold unheated nights.',
        guardrail: 'Arms-out wearable sleep sack ONLY — NEVER buy weighted sleep sacks.',
        storeGroup: 'grocery',
        links: [{ label: '2.5-TOG sack', url: 'https://www.woolino.com/collections/4-season-baby-sleep-sacks' }],
        defaultSelect: true,
        costShare: 0.36
      },
      {
        skuId: 't2-17:pacifiers',
        parentId: 't2-17',
        name: 'Clipless silicone pacifiers (e.g., Philips Avent Soothie, 3+ pacifiers)',
        defaultQty: 2,
        unit: '2-packs',
        spec: 'One-piece clipless pacifiers (store 3+ spare sterilized pacifiers in kit).',
        guardrail: 'Clipless ONLY — NEVER attach pacifier clips, cords, or stuffed toys in sleep space.',
        storeGroup: 'pharmacy',
        links: [{ label: 'Pacifiers', url: 'https://www.target.com/p/philips-avent-soothie-0-3m-green-2pk/-/A-13956486' }],
        defaultSelect: true,
        costShare: 0.10
      },
      {
        skuId: 't2-17:hushh2',
        parentId: 't2-17',
        name: 'Yogasleep Hushh 2 USB-C portable white-noise machine',
        defaultQty: 1,
        unit: 'sound machine',
        spec: 'USB-C rechargeable travel white-noise sound machine.',
        guardrail: 'Place ≥7 ft from crib/sleep space at the lowest effective volume (AAP ≤50 dBA).',
        storeGroup: 'grocery',
        links: [{ label: 'Hushh 2', url: 'https://yogasleep.com/products/hushh-2' }],
        choiceGroup: 'whitenoise',
        recommended: true,
        defaultSelect: true,
        costShare: 0.22
      },
      {
        skuId: 't2-17:hatchgo',
        parentId: 't2-17',
        name: 'Hatch Go USB-C portable white-noise machine',
        defaultQty: 1,
        unit: 'sound machine',
        spec: 'USB-C portable white-noise machine (replaces Hatch Rest Go).',
        guardrail: 'Place ≥7 ft from crib/sleep space at the lowest effective volume (AAP ≤50 dBA).',
        storeGroup: 'grocery',
        links: [{ label: 'Hatch Go', url: 'https://www.hatch.co/go' }],
        choiceGroup: 'whitenoise',
        recommended: false,
        defaultSelect: false,
        costShare: 0.22
      },
      {
        skuId: 't2-17:toddler_quiet',
        parentId: 't2-17',
        name: 'Quiet toddler comfort kit (lovey, board books, crayons, kid flashlight)',
        defaultQty: 1,
        unit: 'kit',
        spec: 'Screen-free quiet activities & comfort items for outages and shelters.',
        guardrail: '',
        storeGroup: 'grocery',
        links: [],
        showIf: (P) => Boolean(P && P.hasToddler),
        defaultSelect: true,
        costShare: 0.12
      }
    ],

    't2-18': [
      {
        skuId: 't2-18:aquaphor',
        parentId: 't2-18',
        name: 'Aquaphor Healing Ointment 14 oz jar',
        defaultQty: 2,
        unit: 'jars (14 oz)',
        spec: 'Thick fragrance-free petrolatum barrier ointment (2 large tubs).',
        guardrail: 'MUST be explicitly "fragrance-free" (NOT merely "unscented"); note Vanicream Ointment is out of stock/reformulating.',
        storeGroup: 'pharmacy',
        links: [{ label: 'Aquaphor', url: 'https://www.aquaphorus.com/products/aquaphor-repairing-ointment/aquaphor-healing-ointment-14oz' }],
        choiceGroup: 'eczema_oint',
        recommended: true,
        defaultSelect: true,
        costShare: 0.55
      },
      {
        skuId: 't2-18:cerave',
        parentId: 't2-18',
        name: 'CeraVe Healing Ointment 12 oz jar',
        defaultQty: 2,
        unit: 'jars (12 oz)',
        spec: 'Fragrance-free ceramide + petrolatum skin protectant ointment (2 large tubs).',
        guardrail: 'MUST be explicitly "fragrance-free" (NOT merely "unscented"); note Vanicream Ointment is out of stock/reformulating.',
        storeGroup: 'pharmacy',
        links: [{ label: 'CeraVe', url: 'https://www.cerave.com/skincare/moisturizers/healing-ointment' }],
        choiceGroup: 'eczema_oint',
        recommended: false,
        defaultSelect: false,
        costShare: 0.55
      },
      {
        skuId: 't2-18:vanicream_cream',
        parentId: 't2-18',
        name: 'Vanicream Moisturizing Cream 16 oz tub',
        defaultQty: 2,
        unit: 'tubs (16 oz)',
        spec: 'Fragrance-free thick barrier moisturizing cream (replaces Vanicream Ointment while reformulating).',
        guardrail: 'MUST be explicitly "fragrance-free" (NOT merely "unscented"); Vanicream Ointment is out of stock/reformulating — buy Vanicream Moisturizing Cream, CeraVe, or Aquaphor.',
        storeGroup: 'pharmacy',
        links: [{ label: 'Vanicream Cream', url: 'https://www.vanicream.com/product/vanicream-moisturizing-cream' }],
        choiceGroup: 'eczema_oint',
        recommended: false,
        defaultSelect: false,
        costShare: 0.55
      },
      {
        skuId: 't2-18:cleanser',
        parentId: 't2-18',
        name: 'Vanicream Gentle Body Wash fragrance-free cleanser (12 oz)',
        defaultQty: 1,
        unit: 'bottle (12 oz)',
        spec: 'Dye-free, fragrance-free sensitive-skin cleanser.',
        guardrail: 'Fragrance-free only (no botanical oils/fragrances).',
        storeGroup: 'pharmacy',
        links: [{ label: 'Cleanser', url: 'https://www.cvs.com/shop/vanicream-gentle-body-wash-12-oz-prodid-652363' }],
        defaultSelect: true,
        costShare: 0.20
      },
      {
        skuId: 't2-18:cotton_layers',
        parentId: 't2-18',
        name: '100% cotton soft base layers / pajamas',
        defaultQty: 2,
        unit: 'sets',
        spec: 'Breathable 100% cotton long-sleeve base layers for flare protection.',
        guardrail: '100% cotton only — avoid irritating wool or rough synthetics directly on eczema skin.',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.25
      }
    ],

    't2-19': [
      {
        skuId: 't2-19:pads',
        parentId: 't2-19',
        name: 'Disposable menstrual / postpartum pads or tampons (Always Infinity FlexFoam)',
        defaultQty: 2,
        unit: 'packs',
        spec: '2+ cycles of disposable pads/tampons (requires zero washing water).',
        guardrail: '',
        storeGroup: 'pharmacy',
        links: [{ label: 'Pads', url: 'https://www.always.com/en-us/shop-products/menstrual-pads/infinity-pads-with-flexfoam' }],
        defaultSelect: true,
        costShare: 0.45
      },
      {
        skuId: 't2-19:prenatal',
        parentId: 't2-19',
        name: 'Prenatal / postnatal multivitamin with DHA (2–3 month supply)',
        defaultQty: 1,
        unit: 'bottle (60–90 ct)',
        spec: 'Nature Made Prenatal Multi + DHA softgels (or equivalent 2–3 mo reserve).',
        guardrail: 'Iron-containing prenatal vitamins MUST be stored inside the lockable medication box — leading fatal poisoning risk under age 6.',
        storeGroup: 'pharmacy',
        links: [{ label: 'Prenatal', url: 'https://www.naturemade.com/products/nature-made-prenatal-multi-dha-softgels' }],
        defaultSelect: true,
        costShare: 0.55
      }
    ],

    't2-20': [
      {
        skuId: 't2-20:l1_charger',
        parentId: 't2-20',
        name: 'Level 1 (120 V NEMA 5-15) portable EV mobile connector',
        defaultQty: 1,
        unit: 'charger(s)',
        spec: 'Standard 120 V household-outlet trickle charger (~3–4 mi/hr anywhere 120 V exists); skip if already in trunk.',
        guardrail: 'UL/ETL-listed Level 1 mobile EVSE; never use lightweight household extension cords.',
        storeGroup: 'hardware',
        links: [{ label: 'L1 charger: Lectron', url: 'https://ev-lectron.com/products/j1772-nema-5-15-plug-15-amp-electric-vehicle-ev-charger-48-amp-tesla-to-j1772-adapter-bundle' }],
        defaultSelect: true,
        costShare: 0.65
      },
      {
        skuId: 't2-20:ev_adapter',
        parentId: 't2-20',
        name: 'Directional NACS ↔ J1772 AC EV charging adapter',
        defaultQty: 1,
        unit: 'adapter(s)',
        spec: 'Trunk charging adapter so EVs can use either NACS or J1772 Level 2 destination plugs during evacuation.',
        guardrail: 'Adapters are DIRECTIONAL — verify vehicle port vs charger plug BEFORE buying (A2Z Stellar / Lectron UL 2252 = NACS→J1772 for J1772 cars; Tesla adapter = J1772→NACS for Teslas).',
        storeGroup: 'hardware',
        links: [{ label: 'Adapter: A2Z', url: 'https://a2zev.com/products/nacs-j1772-stellar' }],
        defaultSelect: true,
        costShare: 0.35
      }
    ],

    't3-02': [
      {
        skuId: 't3-02:c1000g2',
        parentId: 't3-02',
        name: 'Anker SOLIX C1000 Gen 2 LiFePO4 power station (1,024 Wh)',
        defaultQty: 1,
        unit: 'station',
        spec: '1,024 Wh LFP power station capable of running a refrigerator + HEPA purifier.',
        guardrail: 'LFP (LiFePO4) only — skip Tier 2 power station entirely if an EV already has native V2L.',
        storeGroup: 'outdoor',
        links: [{ label: 'C1000 Gen 2', url: 'https://www.ankersolix.com/products/c1000-gen2' }],
        choiceGroup: 't2station',
        recommended: true,
        defaultSelect: true,
        costShare: 0.65
      },
      {
        skuId: 't3-02:delta3plus',
        parentId: 't3-02',
        name: 'EcoFlow DELTA 3 Plus LiFePO4 power station (1,024 Wh)',
        defaultQty: 1,
        unit: 'station',
        spec: '1,024 Wh LFP power station with dual solar input and UPS switchover.',
        guardrail: 'LFP (LiFePO4) only — skip Tier 2 power station entirely if an EV already has native V2L.',
        storeGroup: 'outdoor',
        links: [{ label: 'DELTA 3 Plus', url: 'https://us.ecoflow.com/products/delta-3-plus-portable-power-station' }],
        choiceGroup: 't2station',
        recommended: false,
        defaultSelect: false,
        costShare: 0.65
      },
      {
        skuId: 't3-02:jackery1000v2',
        parentId: 't3-02',
        name: 'Jackery Explorer 1000 v2 LiFePO4 power station (1,070 Wh)',
        defaultQty: 1,
        unit: 'station',
        spec: '1,070 Wh LFP power station for fridge & clean-air bedroom.',
        guardrail: 'MUST be 1000 v2 (LFP); skip Tier 2 power station entirely if an EV already has native V2L.',
        storeGroup: 'outdoor',
        links: [{ label: '1000 v2', url: 'https://www.jackery.com/products/jackery-solar-generator-1000-v2' }],
        choiceGroup: 't2station',
        recommended: false,
        defaultSelect: false,
        costShare: 0.65
      },
      {
        skuId: 't3-02:jackery2000v2',
        parentId: 't3-02',
        name: 'Jackery Explorer 2000 v2 LiFePO4 power station (2,042 Wh)',
        defaultQty: 1,
        unit: 'station',
        spec: '2,042 Wh high-capacity LFP power station for extended fridge/medical/smoke autonomy.',
        guardrail: 'MUST be 2000 v2 (LFP); skip Tier 2 power station entirely if an EV already has native V2L.',
        storeGroup: 'outdoor',
        links: [{ label: '2000 v2', url: 'https://www.jackery.com/products/jackery-solar-generator-2000-v2' }],
        choiceGroup: 't2station',
        recommended: false,
        defaultSelect: false,
        costShare: 0.65
      },
      {
        skuId: 't3-02:solar_200_400w',
        parentId: 't3-02',
        name: '200–400 W foldable solar panel(s) for Tier 2 station',
        defaultQty: 1,
        unit: 'panel set (200–400 W)',
        spec: '200–400 W portable foldable solar panel array (or matching station+solar bundle).',
        guardrail: 'Verify Voc / amp limits and solar plug compatibility with chosen Tier 2 station.',
        storeGroup: 'outdoor',
        links: [],
        defaultSelect: true,
        costShare: 0.35
      }
    ],

    't3-03': [
      {
        skuId: 't3-03:eneloop',
        parentId: 't3-03',
        name: 'Panasonic Eneloop AA/AAA rechargeable NiMH 8-pack',
        defaultQty: 1,
        unit: '8-pack',
        spec: 'Low-self-discharge NiMH rechargeables (retains 70% charge for 10 years).',
        guardrail: '',
        storeGroup: 'grocery',
        links: [{ label: 'Eneloop', url: 'https://www.bhphotovideo.com/c/product/1047690-REG/panasonic_bk_3mcca8ba_eneloop_aa_8_pack_2100.html' }],
        defaultSelect: true,
        costShare: 0.34
      },
      {
        skuId: 't3-03:xtar_charger',
        parentId: 't3-03',
        name: 'XTAR VC2SL USB-C NiMH / Li-ion battery charger',
        defaultQty: 1,
        unit: 'charger',
        spec: 'USB-C powered smart AA/AAA/Li-ion charger (works off power stations and solar).',
        guardrail: '',
        storeGroup: 'outdoor',
        links: [{ label: 'XTAR charger', url: 'https://xtardirect.com/products/xtar-vc2sl-upgraded-usb-c-li-ion-nimh-battery-charger' }],
        defaultSelect: true,
        costShare: 0.33
      },
      {
        skuId: 't3-03:lithium_aa',
        parentId: 't3-03',
        name: 'Energizer Ultimate Lithium AA 8-pack',
        defaultQty: 1,
        unit: '8-pack',
        spec: '25-year shelf life, −40°F to 140°F extreme-temp primary AA batteries (radio bay + flashlights).',
        guardrail: 'Non-rechargeable primary lithium — do NOT put in XTAR battery charger.',
        storeGroup: 'grocery',
        links: [{ label: 'Lithium AA', url: 'https://www.target.com/p/energizer-ultimate-lithium-aa-batteries-8pk-lithium-battery/-/A-86672244' }],
        defaultSelect: true,
        costShare: 0.33
      }
    ],

    't3-05': [
      {
        skuId: 't3-05:bricks',
        parentId: 't3-05',
        name: 'WaterBrick Standard 3.5-gal stackable water containers',
        defaultQty: 16,
        unit: 'containers',
        spec: 'Easy-lift 3.5-gal containers (30 lb full vs 60 lb AquaTainer; fits under beds, replaces Blocks A+B).',
        guardrail: 'Cross-stack max 4 ft high; strap stacks in earthquake zones.',
        storeGroup: 'outdoor',
        links: [{ label: 'WaterBrick', url: 'https://www.waterbrick.org/product/waterbrick-standard-3-5-gallon-blue/' }],
        defaultSelect: true,
        costShare: 0.95
      },
      {
        skuId: 't3-05:spigot',
        parentId: 't3-05',
        name: 'WaterBrick ventless spigot assembly',
        defaultQty: 1,
        unit: 'spigot',
        spec: 'Easy-pour ventless spigot cap for WaterBrick containers.',
        guardrail: '',
        storeGroup: 'outdoor',
        links: [{ label: 'Spigot', url: 'https://www.waterbrick.org/product/ventless-spigot-assembly/' }],
        defaultSelect: true,
        costShare: 0.05
      }
    ],

    't3-10': [
      {
        skuId: 't3-10:frs',
        parentId: 't3-10',
        name: 'Midland T51VP3 FRS walkie-talkie 2-pack (license-free)',
        defaultQty: 1,
        unit: '2-pack',
        spec: 'License-free FRS two-way radios for 2-car evacuation caravans.',
        guardrail: '',
        storeGroup: 'outdoor',
        links: [{ label: 'FRS: Midland', url: 'https://midlandusa.com/products/t51vp3-x-talker-frs-walkie-talkie-2-pack' }],
        choiceGroup: 'caravan_radio',
        recommended: true,
        defaultSelect: true,
        costShare: 1.0
      },
      {
        skuId: 't3-10:gmrs',
        parentId: 't3-10',
        name: 'Midland GXT1000VP4 GMRS walkie-talkie 2-pack (+ $35 FCC family license)',
        defaultQty: 1,
        unit: '2-pack',
        spec: 'Higher-power GMRS two-way radio pair for longer caravan range.',
        guardrail: 'Requires $35 10-year FCC GMRS family license (no exam) before transmitting on GMRS channels.',
        storeGroup: 'outdoor',
        links: [{ label: 'GMRS: Midland', url: 'https://midlandusa.com/products/gxt1000vp4-gmrs-walkie-talkie-2-pack' }],
        choiceGroup: 'caravan_radio',
        recommended: false,
        defaultSelect: false,
        costShare: 1.0
      }
    ],

    't3-12': [
      {
        skuId: 't3-12:pediatric_card',
        parentId: 't3-12',
        name: 'American Red Cross Pediatric First Aid/CPR/AED Ready Reference Card',
        defaultQty: 1,
        unit: 'card',
        spec: 'Water-resistant laminated pediatric CPR/choking/first-aid quick-reference card (r.25 edition).',
        guardrail: '',
        storeGroup: 'pharmacy',
        links: [{ label: 'Pediatric', url: 'https://www.redcross.org/store/pediatric-first-aid-cpr-aed-ready-reference-card/754202.html' }],
        defaultSelect: true,
        costShare: 0.5
      },
      {
        skuId: 't3-12:adult_card',
        parentId: 't3-12',
        name: 'American Red Cross Adult First Aid/CPR/AED Ready Reference Card',
        defaultQty: 1,
        unit: 'card',
        spec: 'Water-resistant laminated adult CPR/choking/first-aid quick-reference card (r.25 edition).',
        guardrail: '',
        storeGroup: 'pharmacy',
        links: [{ label: 'Adult', url: 'https://www.redcross.org/store/adult-first-aid-cpr-aed-ready-reference-card/754203.html' }],
        defaultSelect: true,
        costShare: 0.5
      }
    ],

    't3-20': [
      {
        skuId: 't3-20:gas_can',
        parentId: 't3-20',
        name: 'CARB-compliant No-Spill 5-gal gas can',
        defaultQty: 1,
        unit: 'can (5-gal)',
        spec: 'EPA/CARB-compliant 5-gallon auto-shutoff fuel container.',
        guardrail: 'Homeowners with yard/detached shed ONLY — NEVER store in apartments or living spaces; store upright outdoors in shade and rotate every 6–12 months.',
        storeGroup: 'hardware',
        links: [{ label: 'No-Spill: Tractor Supply', url: 'https://www.tractorsupply.com/tsc/product/5-gallon-no-spill-gas-can' }],
        defaultSelect: true,
        costShare: 0.75
      },
      {
        skuId: 't3-20:stabil',
        parentId: 't3-20',
        name: 'STA-BIL 360° Protection ethanol fuel stabilizer (12 fl oz)',
        defaultQty: 1,
        unit: 'bottle',
        spec: 'Fuel stabilizer to keep stored gasoline fresh up to 12 months.',
        guardrail: 'Keep locked away from children; treat fuel at fill time.',
        storeGroup: 'hardware',
        links: [{ label: 'STA-BIL', url: 'https://www.walmart.com/ip/STA-BIL-22284-360-Protection-Ethanol-Fuel-Treatment-and-Stabilizer-12-fl-oz/36142641' }],
        defaultSelect: true,
        costShare: 0.25
      }
    ],

    't3-25': [
      {
        skuId: 't3-25:propane',
        parentId: 't3-25',
        name: '1-lb propane fuel cylinders (2-pack)',
        defaultQty: 2,
        unit: '2-packs',
        spec: 'Cold-weather 1-lb propane fuel (boils at −44°F; butane loses pressure <40°F).',
        guardrail: 'Store outdoors in shaded ventilated box — never inside living spaces or near water heaters.',
        storeGroup: 'hardware',
        links: [],
        defaultSelect: true,
        costShare: 0.15
      },
      {
        skuId: 't3-25:wool_layers',
        parentId: 't3-25',
        name: 'Merino wool thermal base layers & warm socks',
        defaultQty: 2,
        unit: 'sets',
        spec: 'Insulating wool base layers and socks for unheated indoor nights.',
        guardrail: '',
        storeGroup: 'outdoor',
        links: [],
        defaultSelect: true,
        costShare: 0.30
      },
      {
        skuId: 't3-25:sleeping_bags',
        parentId: 't3-25',
        name: '0–20°F cold-weather sleeping bags',
        defaultQty: 2,
        unit: 'bags',
        spec: 'Cold-rated sleeping bags (0–20°F comfort rating) for adults/older kids.',
        guardrail: 'NO loose blankets or adult sleeping bags in infant cribs.',
        storeGroup: 'outdoor',
        links: [],
        defaultSelect: true,
        costShare: 0.40
      },
      {
        skuId: 't3-25:infant_pjs',
        parentId: 't3-25',
        name: 'Warm infant/toddler footed cotton/fleece pajamas',
        defaultQty: 2,
        unit: 'pairs',
        spec: 'Footed sleepwear paired safely under a 2.5-TOG wearable sleep sack.',
        guardrail: '',
        storeGroup: 'grocery',
        links: [],
        showIf: (P) => Boolean(P && (P.hasInfant || P.hasToddler)),
        defaultSelect: true,
        costShare: 0.15
      },
      {
        skuId: 't3-25:big_buddy',
        parentId: 't3-25',
        name: 'Mr. Heater Big Buddy portable propane heater (NF no-fan model — optional)',
        defaultQty: 1,
        unit: 'heater',
        spec: 'Optional portable propane heater (current NF no-fan model).',
        guardrail: 'LEGAL/SAFETY BAN: Official manual PROHIBITS dwelling-home use in California, Massachusetts & Canada; requires 18 sq in fresh-air vent at BOTH ceiling & floor + UL 2034 CO alarm on every floor; NEVER run unattended or while sleeping; ODS may shut off >7,000 ft.',
        storeGroup: 'hardware',
        links: [{ label: 'Mr. Heater Big Buddy', url: 'https://mrheater.com/products/big-buddy-portable-heater-nf' }],
        defaultSelect: false,
        costShare: 0.30
      }
    ],

    't3-26': [
      {
        skuId: 't3-26:waterproof_totes',
        parentId: 't3-26',
        name: 'Heavy-duty waterproof gasketed storage totes',
        defaultQty: 2,
        unit: 'totes',
        spec: 'Watertight storage totes to keep emergency kit elevated off flood-prone floors.',
        guardrail: '',
        storeGroup: 'hardware',
        links: [],
        defaultSelect: true,
        costShare: 0.35
      },
      {
        skuId: 't3-26:doc_bag',
        parentId: 't3-26',
        name: 'Waterproof zippered document pouch',
        defaultQty: 1,
        unit: 'pouch',
        spec: 'Watertight pouch for vital records, deeds, insurance & IDs.',
        guardrail: '',
        storeGroup: 'hardware',
        links: [],
        defaultSelect: true,
        costShare: 0.20
      },
      {
        skuId: 't3-26:battery_fans',
        parentId: 't3-26',
        name: 'Battery / USB-C rechargeable portable cooling fans',
        defaultQty: 2,
        unit: 'fans',
        spec: 'Rechargeable airflow fans for humid post-storm outages.',
        guardrail: '',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.25
      },
      {
        skuId: 't3-26:repellent',
        parentId: 't3-26',
        name: 'EPA-registered insect repellent (DEET or picaridin)',
        defaultQty: 2,
        unit: 'bottles',
        spec: 'EPA-registered mosquito repellent for post-flood standing water.',
        guardrail: 'For ages >2 months ONLY — NEVER apply DEET or picaridin to infants under 2 months.',
        storeGroup: 'pharmacy',
        links: [],
        defaultSelect: true,
        costShare: 0.20
      },
      {
        skuId: 't3-26:mosquito_net',
        parentId: 't3-26',
        name: 'Infant stroller/play-yard mosquito netting',
        defaultQty: 1,
        unit: 'net',
        spec: 'Fine mesh mosquito netting covering stroller or play yard for infants under 2 months.',
        guardrail: 'Ensure tight breathable fit with zero loose fabric inside infant sleep area.',
        storeGroup: 'grocery',
        links: [],
        showIf: (P) => Boolean(P && P.hasInfant),
        defaultSelect: true,
        costShare: 0.15
      }
    ],

    't3-27': [
      {
        skuId: 't3-27:wr120',
        parentId: 't3-27',
        name: 'Midland WR120 S.A.M.E. bedside NOAA weather alert radio',
        defaultQty: 1,
        unit: 'radio',
        spec: 'County-specific S.A.M.E. tornado/severe weather alarm radio for bedroom.',
        guardrail: 'Program local county FIPS/S.A.M.E. code and install AA backup batteries.',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.55
      },
      {
        skuId: 't3-27:shelter_bag',
        parentId: 't3-27',
        name: 'Interior shelter tote + sturdy closed-toe shoes stash',
        defaultQty: 1,
        unit: 'set',
        spec: 'Dedicated grab tote stored in interior storm room/basement with hard-soled shoes.',
        guardrail: '',
        storeGroup: 'outdoor',
        links: [],
        defaultSelect: true,
        costShare: 0.45
      }
    ],

    't3-28': [
      {
        skuId: 't3-28:extra_water',
        parentId: 't3-28',
        name: 'Extra sealed bottled water cases (doubles target to 2 gal/person/day)',
        defaultQty: 4,
        unit: 'cases (40-pk)',
        spec: 'Additional bottled water cases for extreme heat / desert outages.',
        guardrail: 'Store indoors under 85°F — NEVER store water, food, or fuel in a hot garage (>85°F).',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.75
      },
      {
        skuId: 't3-28:hydration_electrolytes',
        parentId: 't3-28',
        name: 'Additional oral rehydration / electrolyte packets',
        defaultQty: 2,
        unit: 'boxes',
        spec: 'Extra Pedialyte / ORS packets for extreme heat hydration.',
        guardrail: '',
        storeGroup: 'pharmacy',
        links: [],
        defaultSelect: true,
        costShare: 0.25
      }
    ],

    't3-29': [
      {
        skuId: 't3-29:extra_fuel',
        parentId: 't3-29',
        name: 'Extra 1-lb propane / IsoPro cooking fuel canisters',
        defaultQty: 4,
        unit: 'canisters',
        spec: 'Extra fuel reserve for extended rural/high-altitude cooking & water boiling.',
        guardrail: 'IsoPro/propane works reliably at high altitude and cold temps; store outdoors in shaded ventilated box.',
        storeGroup: 'hardware',
        links: [],
        defaultSelect: true,
        costShare: 0.40
      },
      {
        skuId: 't3-29:well_water_jugs',
        parentId: 't3-29',
        name: 'Extra 7-gal water storage containers (well-pump outage reserve)',
        defaultQty: 4,
        unit: 'jugs',
        spec: 'Additional stored water since well pumps stop immediately during blackouts.',
        guardrail: '',
        storeGroup: 'outdoor',
        links: [],
        defaultSelect: true,
        costShare: 0.60
      },
      {
        skuId: 't3-29:transfer_pump',
        parentId: 't3-29',
        name: 'Transfer-switch generator interlock or manual well-pump kit (optional)',
        defaultQty: 1,
        unit: 'kit',
        spec: 'Licensed transfer switch/interlock hardware or manual hand well pump accessory.',
        guardrail: 'NEVER backfeed a portable generator into a household wall outlet (lethal electrocution hazard to utility lineworkers).',
        storeGroup: 'hardware',
        links: [],
        defaultSelect: false,
        costShare: 0.50
      }
    ],

    't3-30': [
      {
        skuId: 't3-30:waterbricks',
        parentId: 't3-30',
        name: 'WaterBrick 3.5-gal stackable containers (apartment under-bed fit)',
        defaultQty: 8,
        unit: 'containers',
        spec: 'Compact 30-lb stackable water storage for closets and under beds.',
        guardrail: 'NO gasoline cans in apartments/condos; verify lease/HOA rules for 1-lb butane/propane camp stoves.',
        storeGroup: 'outdoor',
        links: [],
        defaultSelect: true,
        costShare: 0.50
      },
      {
        skuId: 't3-30:stair_gobag',
        parentId: 't3-30',
        name: 'Hands-free backpack Go-Bag (for multi-story stairs without elevator)',
        defaultQty: 1,
        unit: 'backpack',
        spec: 'Ergonomic evacuation backpack when elevators are offline.',
        guardrail: '',
        storeGroup: 'outdoor',
        links: [],
        defaultSelect: true,
        costShare: 0.30
      },
      {
        skuId: 't3-30:lidded_buckets',
        parentId: 't3-30',
        name: '2 × 5-gal buckets with airtight Gamma Seal screw lids',
        defaultQty: 1,
        unit: '2-bucket set',
        spec: 'Odor-sealed two-bucket sanitation setup sized for compact apartment closets.',
        guardrail: 'Keep Gamma Seal lids screwed tight; never add bleach to urine/feces.',
        storeGroup: 'hardware',
        links: [],
        defaultSelect: true,
        costShare: 0.20
      }
    ],

    't3-31': [
      {
        skuId: 't3-31:pet_food',
        parentId: 't3-31',
        name: '2–4 weeks dry pet food / kibble (sealed airtight)',
        defaultQty: 1,
        unit: 'bag/supply',
        spec: 'Shelf-stable regular pet food supply stored in airtight rodent-proof bin.',
        guardrail: 'Match your pet\'s regular food/formula to avoid sudden GI distress.',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.45
      },
      {
        skuId: 't3-31:pet_bowls',
        parentId: 't3-31',
        name: 'Collapsible silicone pet food & water bowls',
        defaultQty: 2,
        unit: 'bowls',
        spec: 'Lightweight packable food and water bowls for evacuation go-bag.',
        guardrail: '',
        storeGroup: 'outdoor',
        links: [],
        defaultSelect: true,
        costShare: 0.15
      },
      {
        skuId: 't3-31:pet_carrier',
        parentId: 't3-31',
        name: 'Sturdy pet carrier / spare leash & harness',
        defaultQty: 1,
        unit: 'carrier/leash',
        spec: 'Ventilated rigid or soft-sided evacuation carrier + sturdy spare leash/collar.',
        guardrail: 'Most emergency shelters require pets to be crated or leashed.',
        storeGroup: 'outdoor',
        links: [],
        defaultSelect: true,
        costShare: 0.30
      },
      {
        skuId: 't3-31:pet_waste',
        parentId: 't3-31',
        name: 'Pet waste bags or unscented cat litter + disposable litter trays',
        defaultQty: 1,
        unit: 'pack',
        spec: 'Waste cleanup bags and/or disposable litter pans for indoor shelter-in-place.',
        guardrail: '',
        storeGroup: 'grocery',
        links: [],
        defaultSelect: true,
        costShare: 0.10
      }
    ],

    't3-32': [
      {
        skuId: 't3-32:dc_adapter',
        parentId: 't3-32',
        name: '12V DC adapter cord for powered medical equipment',
        defaultQty: 1,
        unit: 'cord',
        spec: '12V DC power cable (avoids inverter conversion losses on battery stations).',
        guardrail: 'Verify exact device voltage and barrel-plug polarity before ordering.',
        storeGroup: 'outdoor',
        links: [],
        defaultSelect: true,
        costShare: 0.30
      },
      {
        skuId: 't3-32:incontinence',
        parentId: 't3-32',
        name: 'Disposable adult incontinence briefs & waterproof bed pads',
        defaultQty: 1,
        unit: 'pack',
        spec: 'No-laundry disposable briefs and underpads for multi-day power/water outages.',
        guardrail: '',
        storeGroup: 'pharmacy',
        links: [],
        defaultSelect: true,
        costShare: 0.35
      },
      {
        skuId: 't3-32:hearing_batteries',
        parentId: 't3-32',
        name: 'Hearing-aid replacement batteries (or spare USB-C charging cable)',
        defaultQty: 2,
        unit: 'packs',
        spec: 'Multi-pack hearing-aid cells (check zinc-air size tab: 10, 13, 312, or 675).',
        guardrail: 'Keep button batteries locked away from toddlers/infants (fatal ingestion hazard).',
        storeGroup: 'pharmacy',
        links: [],
        defaultSelect: true,
        costShare: 0.20
      },
      {
        skuId: 't3-32:glasses_case',
        parentId: 't3-32',
        name: 'Protective spare eyeglasses hard case + lens cleaner + repair kit',
        defaultQty: 1,
        unit: 'kit',
        spec: 'Hard-shell glasses case & micro-screw repair kit for bedside/Go-Bag spare pair.',
        guardrail: '',
        storeGroup: 'pharmacy',
        links: [],
        defaultSelect: true,
        costShare: 0.15
      }
    ],

    't3-33': [
      {
        skuId: 't3-33:box_fan',
        parentId: 't3-33',
        name: '20-inch UL-listed box fan (secondary daytime smoke backup)',
        defaultQty: 1,
        unit: 'fan',
        spec: 'UL-listed 20-inch box fan (manufactured ≥2012 with fused plug) for DIY Corsi-Rosenthal filter shroud.',
        guardrail: 'SECONDARY DAYTIME BACKUP ONLY — NEVER run unattended or while sleeping; ALWAYS use a CARB-certified True HEPA purifier where children sleep.',
        storeGroup: 'hardware',
        links: [],
        defaultSelect: true,
        costShare: 0.55
      },
      {
        skuId: 't3-33:merv13',
        parentId: 't3-33',
        name: '20×20×1 MERV-13 pleated furnace air filters (2-pack)',
        defaultQty: 2,
        unit: 'filters',
        spec: 'MERV-13 (FPR 10 / MPR 1900+) pleated filters to tape onto box fan intake for PM2.5 smoke.',
        guardrail: 'MUST be MERV-13 rated for wildfire PM2.5 smoke; do not block fan motor vents.',
        storeGroup: 'hardware',
        links: [],
        defaultSelect: true,
        costShare: 0.45
      }
    ]
  });

  /* ==================== 4. DYNAMIC ADAPTATION & FALLBACK METADATA ==================== */
  const SINGLE_ITEM_META = {
    't1-01': {
      storeGroup: 'outdoor',
      unit: 'jugs',
      defaultQty: (P) => posInt(P?.water?.blockAJugs, 4),
      spec: (P) => `Water Block A (${posInt(P?.water?.blockAJugs, 4) * 7} gal rigid BPA-free storage for first week).`,
      guardrail: 'Not stackable when full; rotate every 90 days unless treated with Water Preserver (5 yr).'
    },
    't1-03': {
      storeGroup: 'outdoor',
      unit: 'pack (30-ct)',
      defaultQty: () => 1,
      spec: () => 'Katadyn Micropur MP1 or Potable Aqua ClO₂ chlorine-dioxide water purifier tablets (kills viruses + Cryptosporidium).',
      guardrail: 'MUST be chlorine-dioxide (ClO₂) tablets — NOT Aquamira drops and NOT iodine tablets.'
    },
    't1-07': {
      storeGroup: 'hardware',
      unit: 'extinguishers',
      defaultQty: (P) => Math.max(2, posInt(P?.floors, 2)),
      spec: () => '4-lb rechargeable/UL-listed ABC fire extinguisher rated 2-A:10-B:C (kitchen exit + garage/bedrooms).',
      guardrail: 'MUST be rated 2-A:10-B:C Class ABC — skip small disposable kitchen aerosol cans.'
    },
    't1-10': {
      storeGroup: 'outdoor',
      unit: 'radio',
      defaultQty: () => 1,
      spec: () => 'Midland ER310 AM/FM/NOAA emergency crank + solar weather radio with Li-ion + 6×AA backup bay.',
      guardrail: 'Charges via Micro-USB — ensure a Micro-USB cable is packed with it.'
    },
    't1-11': {
      storeGroup: 'outdoor',
      unit: 'map(s)',
      defaultQty: (P) => Math.max(1, Array.isArray(P?.vehicles) ? P.vehicles.length : 1),
      name: (P) => P?.stateAbbr ? `Folded ${P.stateAbbr}/regional paper road map (e.g., Rand McNally)` : 'Folded state/regional paper road map (e.g., Rand McNally)',
      spec: () => 'Waterproof/folded state & regional paper road atlas (1 per vehicle glovebox).',
      guardrail: ''
    },
    't1-12': {
      storeGroup: 'pharmacy',
      unit: 'box',
      defaultQty: () => 1,
      spec: () => 'Deep 5 × 7 × 5.25 in Vaultz locking medicine box with combination lock (fits upright liquid bottles).',
      guardrail: 'MUST be the deep 5 × 7 × 5.25 in box (NEVER the slim 0.91-in VZ00266); mandatory with kids around iron-containing vitamins & meds.'
    },
    't1-15': {
      storeGroup: 'hardware',
      unit: 'wrench',
      defaultQty: () => 1,
      spec: () => '12–15 in adjustable crescent wrench for emergency natural-gas meter shutoff.',
      guardrail: 'Store NEAR (never hanging ON) the gas meter; shut off ONLY if you smell gas, hear hissing, or see a broken line.'
    },
    't1-16': {
      storeGroup: 'hardware',
      unit: 'kit',
      defaultQty: () => 1,
      spec: () => 'Heavy-duty steel seismic water-heater strap kit (up to 80-gal tank).',
      guardrail: 'Required for tank water heaters in earthquake zones; skip if tankless or already strapped.'
    },
    't1-17': {
      storeGroup: 'hardware',
      unit: 'set',
      defaultQty: () => 1,
      spec: () => 'Wall-stud furniture, dresser & flat-screen TV anti-tip safety straps/anchors.',
      guardrail: 'Anchor into wall studs (not drywall alone); keep cribs and beds away from windows and heavy wall art.'
    },
    't1-18': {
      storeGroup: 'hardware',
      unit: 'pry bar',
      defaultQty: () => 1,
      spec: () => '24–30 in forged steel ripping/wrecking pry bar for quake-racked doors.',
      guardrail: ''
    },
    't2-02': {
      storeGroup: 'outdoor',
      unit: 'filter',
      defaultQty: () => 1,
      spec: () => 'Sawyer Squeeze 0.1-micron hollow-fiber water filter system.',
      guardrail: 'Does NOT remove viruses — always pair with bleach or ClO₂; replace if ever frozen wet or dropped hard; NEVER Sawyer-only for infant formula.'
    },
    't2-03': {
      storeGroup: 'outdoor',
      unit: 'bottle (22 mL)',
      defaultQty: () => 1,
      spec: () => 'Water Preserver Concentrate (1 × 22 mL treats 55 gal of tap water for 5 years).',
      guardrail: 'Corrosive concentrate — store locked away from children.'
    },
    't2-05': {
      storeGroup: 'hardware',
      unit: 'stove',
      defaultQty: () => 1,
      spec: () => 'Gas One GS-3400P dual-fuel portable camp stove (runs on 8-oz butane or 1-lb propane).',
      guardrail: 'Outdoors ONLY — NEVER run indoors, in a garage, or beside an open door/window (CO hazard).'
    },
    't2-07': {
      storeGroup: 'hardware',
      unit: 'bins',
      defaultQty: () => 3,
      spec: () => 'Sterilite Gasket Box (32–54 qt) or IRIS WeatherPro rodent-resistant latching storage bins.',
      guardrail: 'Keep stored food indoors under 85°F — never in a hot garage.'
    },
    't2-13': {
      storeGroup: 'hardware',
      unit: '10-pack(s)',
      defaultQty: (P) => posInt(P?.consumables?.masks?.n95Packs, 1),
      spec: () => 'NIOSH-approved particulate N95 respirators (e.g., 3M Aura 9205+) for wildfire smoke.',
      guardrail: 'MUST be NIOSH-approved N95 — not cloth masks or uncertified ear-loop masks.'
    },
    't2-14': {
      storeGroup: 'pharmacy',
      unit: '10-pack(s)',
      defaultQty: (P) => posInt(P?.consumables?.masks?.kf94Packs, 1),
      spec: () => 'Petite/child-size adjustable KF94 respirators (brief outdoor/car-walk smoke protection for ages 2+).',
      guardrail: 'NO masks EVER on children under age 2 (suffocation risk).'
    },
    't3-01': {
      storeGroup: 'hardware',
      unit: 'cord',
      defaultQty: () => 1,
      spec: () => 'Heavy-duty 12-gauge (12/3 SJTW) 50-ft outdoor extension cord for V2L EV backup.',
      guardrail: 'MUST be 12-gauge outdoor cord; ONLY for native V2L EVs (stop vehicle discharge at 20–30%).'
    },
    't3-04': {
      storeGroup: 'hardware',
      unit: 'bladder',
      defaultQty: () => 1,
      spec: () => 'WaterBOB 100-gallon food-grade emergency bathtub water containment bladder.',
      guardrail: 'Bonus hygiene/backup only — requires a bathtub and live tap pressure prior to outage.'
    },
    't3-06': {
      storeGroup: 'outdoor',
      unit: 'stove',
      defaultQty: () => 1,
      spec: () => 'Iwatani 35FW / VA-30 CSA ANSI Z83.11 commercial-rated portable butane stove.',
      guardrail: 'Homeowners: cook outdoors ONLY (NOT certified for residential home indoor use); no flames after a quake until checked for gas leaks.'
    },
    't3-07': {
      storeGroup: 'outdoor',
      unit: 'packs',
      defaultQty: () => 2,
      spec: () => '1-lb propane cylinders or IsoPro fuel canisters for sub-40°F cold or high-altitude cooking.',
      guardrail: 'Store outdoors in shaded ventilated box — never indoors or near ignition sources.'
    },
    't3-08': {
      storeGroup: 'outdoor',
      unit: 'radio',
      defaultQty: () => 1,
      spec: () => 'Midland ER310 Pro emergency crank/solar NOAA radio with bidirectional USB-C + 10,000 mAh power bank.',
      guardrail: 'Drops the AA battery backup bay compared to standard ER310.'
    },
    't3-09': {
      storeGroup: 'outdoor',
      unit: 'radio',
      defaultQty: () => 1,
      spec: () => 'Midland WR120 county-specific S.A.M.E. bedside NOAA weather alert radio.',
      guardrail: 'Program local county S.A.M.E./FIPS code and install fresh AA backup batteries.'
    },
    't3-11': {
      storeGroup: 'grocery',
      unit: 'flash drive',
      defaultQty: () => 1,
      spec: () => '256 GB dual USB-C / USB-A flash drive (SanDisk or Samsung) for Kiwix offline libraries.',
      guardrail: 'MUST format exFAT (FAT32 fails on ZIM files larger than 4 GB).'
    },
    't3-13': { storeGroup: 'outdoor', unit: 'book', defaultQty: () => 1 },
    't3-14': { storeGroup: 'outdoor', unit: 'book', defaultQty: () => 1 },
    't3-15': { storeGroup: 'outdoor', unit: 'book', defaultQty: () => 1 },
    't3-16': { storeGroup: 'outdoor', unit: 'book', defaultQty: () => 1 },
    't3-17': { storeGroup: 'outdoor', unit: 'book', defaultQty: () => 1 },
    't3-18': { storeGroup: 'outdoor', unit: 'book', defaultQty: () => 1 },
    't3-19': { storeGroup: 'outdoor', unit: 'book', defaultQty: () => 1 },
    't3-21': {
      storeGroup: 'hardware',
      unit: 'jump starter',
      defaultQty: () => 1,
      spec: () => 'NOCO Boost Plus GB40 1000A 12V lithium jump starter for gas/hybrid vehicle trunk.',
      guardrail: 'NEVER use an EV to jump-start another car.'
    },
    't3-22': {
      storeGroup: 'pharmacy',
      unit: 'unit(s)',
      defaultQty: (P) => Math.max(1, (P?.coldChainMeds || []).length || 1),
      name: () => 'FRIO evaporative cooling wallet or 12 V / insulated cooler (36–46°F)',
      agentName: () => 'FRIO evaporative cooling wallet or 12 V / insulated medical cooler (36–46°F)',
      spec: () => 'FRIO evaporative wallet protects against heat spikes in dry/moderate air (ineffective >80% humidity); use 12 V compressor cooler or insulated cooler + indirect ice packs + min/max thermometer for true 36–46°F cooling.',
      guardrail: 'FRIO needs open air — NEVER seal in plastic; evaporative cooling does NOT refrigerate to 36–46°F or extend room-temp day limits.'
    },
    't3-23': {
      storeGroup: 'pharmacy',
      unit: 'kit',
      defaultQty: () => 1,
      spec: () => 'Generic backup supplies for personal devices (CGM/pump sets, spacer, DC adapter, spare eyewear, hearing-aid cells).',
      guardrail: 'Verify exact device compatibility.'
    },
    't3-24': {
      storeGroup: 'pharmacy',
      unit: 'bottle',
      defaultQty: () => 1,
      spec: () => 'Optional psyllium fiber capsules/powder (Metamucil) for extended low-fiber pantry weeks.',
      guardrail: 'FDA choking warning when water is rationed — take ONLY with a full 8-oz glass of safe water.'
    }
  };

  function resolveQtyDynamic(skuId, baseQty, P) {
    const D = posInt(P?.D, 14);
    const people = posInt(P?.people, 2);
    const adultsTeens = Math.max(1, num(P?.adultsTeens, 1));
    const evCount = Math.max(1, num(P?.evCount, 1));

    switch (skuId) {
      case 't1-04:nu25':
      case 't1-04:range400':
        return Math.max(2, num(P?.ageFourPlus, 2));
      case 't1-05:lt1s':
      case 't1-05:alpenglow':
      case 't1-05:luci':
        return Math.max(1, Math.ceil(people / 4));
      case 't1-06:kidde':
      case 't1-06:firstalert':
        return Math.max(1, num(P?.floors, 1));
      case 't1-14:gloves':
      case 't1-14:whistle':
      case 't1-14:flashlight':
      case 't1-14:bag':
        return adultsTeens;
      case 't1-19:rtf_insurance': {
        const list = P?.consumables?.rtfInsurance || [];
        const total = list.reduce((s, x) => s + (num(x.bottlesHi, 16) || 16), 0);
        return list.length ? clamp(total, 12, 48) : 16;
      }
      case 't1-20:rtf_bottles': {
        const oz = num(P?.consumables?.formulaTotalOz, 448) || 448;
        return Math.max(24, Math.ceil(oz / 8));
      }
      case 't1-21:wipes': {
        const w = num(P?.consumables?.diapers?.wipes, 500) || 500;
        return Math.max(1, Math.ceil(w / 500));
      }
      case 't2-01:bottled_40pk':
        return posInt(P?.water?.blockBCases, 6);
      case 't2-01:aquatainer':
        return posInt(P?.water?.blockBJugs, 4);
      case 't2-08:rice':
      case 't2-08:oats':
      case 't2-08:lentils': {
        const weeks = Math.max(1, Math.ceil(Math.max(1, D - 7) / 7));
        const fam = Math.max(1, Math.ceil(people / 4));
        return Math.max(1, Math.round(baseQty * (weeks / 1) * fam * 0.5) || baseQty);
      }
      case 't2-19:pads':
        return Math.max(2, num(P?.consumables?.menstrual?.cycles, 2) || 2);
      case 't2-20:l1_charger':
      case 't2-20:ev_adapter':
        return evCount;
      case 't3-25:wool_layers':
        return Math.max(2, people);
      case 't3-25:sleeping_bags':
        return adultsTeens;
      case 't3-28:extra_water': {
        const target = num(P?.water?.targetGal, 56) || 56;
        return Math.max(4, Math.ceil((target / 2) / 5.28));
      }
      case 't3-31:pet_carrier':
        return Math.max(1, num(P?.petCounts?.total, 1) || 1);
      default:
        return posInt(baseQty, 1);
    }
  }

  function applyProfileAdaptations(sku, P) {
    const out = { ...sku };
    out.defaultQty = resolveQtyDynamic(sku.skuId, sku.defaultQty, P);

    // Diet adaptations on t1-09 and t2-08
    const isNutFree = hasDiet(P, 'nut_allergy');
    const isGF = hasDiet(P, 'gluten_free');
    const isVeg = hasDiet(P, 'vegan') || hasDiet(P, 'vegetarian');
    const isVegan = hasDiet(P, 'vegan');
    const isDairyFree = hasDiet(P, 'dairy_free');
    const isLowSodium = hasDiet(P, 'low_sodium');
    const isDiabetic = hasDiet(P, 'diabetic');
    const isHalal = hasDiet(P, 'halal');
    const isKosher = hasDiet(P, 'kosher');

    if (out.parentId === 't1-09') {
      if (out.skuId === 't1-09:nut_butter' && isNutFree) {
        out.name = 'Sunflower seed butter (e.g., SunButter, smooth/creamy)';
        out.spec = 'Nut-free shelf-stable sunflower seed protein spread (smooth texture).';
        out.guardrail = 'MUST be 100% nut-free (sunflower seed spread ONLY — check facility labels); smooth texture only, NO spoonfuls under age 4.';
      }
      if (out.skuId === 't1-09:canned_meals') {
        if (isVeg) {
          out.name = `Plant-based canned chili & vegetable/lentil soups${isLowSodium ? ' (low-sodium)' : ''}`;
          out.spec = 'Vegetarian/vegan ready-to-eat canned chili and hearty soups (100% meat-free).';
        } else if (isLowSodium || isHalal || isKosher) {
          const quals = [isLowSodium && 'low-sodium', isHalal && 'Halal-certified', isKosher && 'Kosher-certified'].filter(Boolean).join(', ');
          out.name = `Ready-to-eat canned chili & hearty soups (${quals})`;
        }
      }
      if (out.skuId === 't1-09:canned_protein') {
        if (isVeg) {
          out.name = `Shelf-stable plant protein pouches, lentil bowls & extra legumes${isLowSodium ? ' (low-sodium)' : ''}`;
          out.spec = 'Vegan/vegetarian ready-to-eat plant protein (shelf-stable legume bowls & lentils — 100% meat-free & fish-free).';
        } else if (isLowSodium || isHalal || isKosher) {
          const quals = [isLowSodium && 'low-sodium', isHalal && 'Halal-certified', isKosher && 'Kosher-certified'].filter(Boolean).join(', ');
          out.name = `Canned/pouch tuna, salmon & chicken (${quals})`;
        }
      }
      if (out.skuId === 't1-09:beans' && isLowSodium) {
        out.name = 'No-salt-added / low-sodium canned beans (black, kidney, chickpeas)';
      }
      if (out.skuId === 't1-09:canned_fruit' && isDiabetic) {
        out.name = 'Unsweetened canned fruit in water or 100% juice (no added sugar)';
        out.guardrail = 'Diabetic-friendly: no syrup or added sugars.';
      }
      if (out.skuId === 't1-09:crackers' && isGF) {
        out.name = 'Certified gluten-free crackers & plain rice cakes';
        out.spec = 'Sealed certified gluten-free crackers and rice cakes.';
        out.guardrail = 'MUST be certified gluten-free; NO whole nuts, popcorn, or dense bars under age 4.';
      }
      if (out.skuId === 't1-09:toddler_milk' && (isDairyFree || isVegan)) {
        out.name = 'Shelf-stable soy or oat milk boxes (8-oz aseptic, dairy-free)';
        out.spec = '28 × 8-oz fortified dairy-free shelf-stable soy or oat milk boxes.';
        out.guardrail = 'MUST be dairy-free (fortified soy or oat aseptic cartons — NO dairy milk); never give plant milk to infants <12 mo.';
      }
      if (out.skuId === 't1-09:toddler_cereal' && isGF) {
        out.name = 'Certified gluten-free O-shaped oat cereal / rice baby puffs';
      }
    }

    if (out.parentId === 't2-08') {
      if (out.skuId === 't2-08:oats' && isGF) {
        out.name = 'Certified gluten-free instant or rolled oats';
        out.guardrail = 'MUST be certified gluten-free oats.';
      }
      if (out.skuId === 't2-08:pasta' && isGF) {
        out.name = 'Certified gluten-free dried pasta / orzo (rice, corn, or chickpea)';
        out.guardrail = 'MUST be certified gluten-free.';
      }
      if (out.skuId === 't2-08:marinara' && isLowSodium) {
        out.name = 'Low-sodium canned or aseptic carton marinara pasta sauce';
      }
      if (out.skuId === 't2-08:coffee_spices' && isLowSodium) {
        out.name = 'Instant coffee/tea + herbs/spices + low-sodium bouillon';
      }
    }

    // Tier 0 dynamic state / CA / ZIP notes (still zero PII)
    if (out.parentId === 't0-03' && P && !P.isCA && P.stateAbbr) {
      out.spec = `Look up official ${P.stateAbbr} state emergency management and county alert signup portal for user's ZIP/county (plus MyShake where available).`;
    }
    if (out.parentId === 't0-08' && P && !P.isCA) {
      out.spec = 'Draft a ready-to-paste prescriber/pharmacy portal message requesting 90-day fills and early-refill disaster readiness, and list nearby 24-hr pharmacies plus rxopen.org open-pharmacy lookup for the user\'s ZIP/city.';
    }
    if (out.parentId === 't0-10' && P && !P.isCA) {
      out.spec = `Locate the electric utility's official medical certificate / critical-care / life-support customer program enrollment form or PDF in ${P.stateAbbr || 'the user\'s state'} for their ZIP.`;
    }
    if (out.parentId === 't0-15' && P && !P.isCA) {
      out.spec = 'Find the 3 nearest air-conditioned public libraries and official municipal/county cooling centers or clean-air resilience centers near the user\'s ZIP/city with hours and backup-power status.';
    }

    out.agentName = out.agentName || out.name;
    return out;
  }

  /* ==================== 5. FALLBACK SINGLE-SKU BUILDER ==================== */
  function inferStoreGroup(item) {
    const id = item?.id || '';
    if (SINGLE_ITEM_META[id]?.storeGroup) return SINGLE_ITEM_META[id].storeGroup;
    if (id.startsWith('g-hearing-') || id.startsWith('g-glasses-') || id === 'g-menstrual' || id === 'g-postpartum' || id === 'g-incontinence') {
      return 'pharmacy';
    }
    if (id.startsWith('g-cpap-') || id.startsWith('g-pet-')) {
      return id.startsWith('g-cpap-') ? 'outdoor' : 'grocery';
    }
    if (id === 'g-evac-chair' || id === 'g-alerts-visual' || id === 'g-well-flush') {
      return 'hardware';
    }
    if (id === 'g-formula-water') {
      return 'grocery';
    }
    const text = `${item?.title || ''} ${(item?.runs || []).map((r) => r.t).join(' ')}`.toLowerCase();
    if (/\b(rx|med|pharm|vitamin|bandage|pad|tampon|diaper|wipe|ointment|cream|glasses|hearing|incontinence|saline|syringe|thermometer)\b/.test(text)) {
      return 'pharmacy';
    }
    if (/\b(food|water|grocery|milk|formula|snack|pantry|coffee|kibble|pet food|rice|oats|bean)\b/.test(text)) {
      return 'grocery';
    }
    if (/\b(camp|lantern|headlamp|radio|solar|power station|sleeping|backpack|whistle|stove|tent|waterbrick|filter)\b/.test(text)) {
      return 'outdoor';
    }
    if (/\b(wrench|cord|battery|generator|bucket|lid|tape|tool|mask|n95|bin|tote|gas|propane|heater|fan|pry|strap|anchor|extinguisher|alarm)\b/.test(text)) {
      return 'hardware';
    }
    return 'grocery';
  }

  function stripMemberSuffix(title, P) {
    let clean = str(title, 300);
    // Strip " for <MemberName>" on generated member-scoped items
    clean = clean.replace(/\s+for\s+[^()]+$/i, '').trim();
    // Defense in depth: scrub any explicit member names if present
    for (const m of P?.members || []) {
      const n = str(m?.name, 100);
      if (n && n.length >= 2) {
        const escaped = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        clean = clean.replace(new RegExp(`\\s*\\bfor\\s+${escaped}\\b`, 'gi'), '').trim();
      }
    }
    return clean || str(title, 300);
  }

  function formatPetSpeciesLabel(pet) {
    if (!pet) return 'Pet';
    if (pet.type === 'small_mammal') return 'Small pet';
    const t = str(pet.type || 'pet', 40);
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Pet';
  }

  function buildFallbackSku(item, plan, P) {
    const id = item.id;
    const meta = SINGLE_ITEM_META[id] || null;
    const storeGroup = inferStoreGroup(item);

    let name = typeof meta?.name === 'function' ? meta.name(P) : (meta?.name || item.title || 'Preparedness item');
    let agentName = typeof meta?.agentName === 'function' ? meta.agentName(P) : (meta?.agentName || name);
    let unit = meta?.unit || 'unit';
    let defaultQty = meta?.defaultQty ? posInt(meta.defaultQty(P), 1) : 1;
    let spec = typeof meta?.spec === 'function' ? meta.spec(P) : (meta?.spec || '');
    let guardrail = typeof meta?.guardrail === 'function' ? meta.guardrail(P) : (meta?.guardrail || '');

    if (item.generated) {
      if (id.startsWith('g-pet-')) {
        const petId = id.slice('g-pet-'.length);
        const pet = (P?.pets || []).find((x) => x.id === petId);
        const species = formatPetSpeciesLabel(pet);
        const countTag = pet && pet.count > 1 ? ` ×${pet.count}` : '';
        agentName = `${species}${countTag}: food, water & carrier`;
        const cPet = (P?.consumables?.pets || []).find((x) => x.petId === petId);
        const D = posInt(P?.D, 14);
        const parts = [];
        if (cPet?.foodLbTotal !== null && cPet?.foodLbTotal !== undefined) parts.push(`${cPet.foodLbTotal} lb dry food`);
        if (cPet?.waterGalPerDay) parts.push(`${Math.ceil(cPet.waterGalPerDay * D)} gal water`);
        spec = parts.length ? `${parts.join(' · ')} (do not alter usual diet).` : '2–4 weeks regular dry food, water reserve & evacuation carrier/leash.';
        guardrail = 'Most emergency shelters require pets to be crated or leashed; match pet\'s regular food formula.';
        unit = 'supply set';
      } else if (id === 'g-alerts-visual') {
        agentName = 'Vibrating / strobe emergency alert accessory (bed-shaker smoke/CO or NOAA strobe)';
        spec = item.detail || 'Bed-shaker smoke/CO alarm or NOAA radio strobe accessory.';
        unit = 'accessory';
      } else {
        agentName = stripMemberSuffix(item.title, P);
        const rawSpec = item.detail || plan?.qtyText || '';
        spec = stripMemberSuffix(str(rawSpec, 400), P);
        if (id.startsWith('g-hearing-')) {
          const h = (P?.consumables?.hearingBatteries || []).find((x) => `g-hearing-${x.memberId}` === id);
          if (h?.count) {
            defaultQty = posInt(h.count, 4);
            unit = 'batteries';
          }
          guardrail = 'Verify zinc-air cell size (10, 13, 312, or 675); keep button cells locked away from young children.';
        } else if (id.startsWith('g-cpap-')) {
          guardrail = 'Confirm exact voltage & barrel connector polarity for device DC cord; LFP power station only.';
        } else if (id.startsWith('g-glasses-')) {
          unit = 'kit/pair';
          spec = 'Spare eyewear case, contact lens solution, or backup pair.';
        }
      }
    } else if (item.custom) {
      agentName = str(item.title, 200) || 'Custom item';
      if (!spec && item.runs?.[1]?.t) spec = str(item.runs[1].t.replace(/^\s*—\s*/, ''), 400);
      if (plan?.qtyText && /^\d+$/.test(plan.qtyText.trim())) {
        defaultQty = posInt(plan.qtyText.trim(), 1);
      } else if (plan?.qtyText) {
        spec = spec ? `${plan.qtyText} — ${spec}` : plan.qtyText;
      }
    } else if (!spec) {
      // Non-custom, non-generated data.js item without SINGLE_ITEM_META override
      const runText = (item.runs || []).map((r) => r.t).join('').replace(/\s+/g, ' ').trim();
      const warnRun = (item.runs || []).find((r) => r.warn)?.t || '';
      if (warnRun && !guardrail) guardrail = warnRun.replace(/^\s*⚠️\s*/, '').trim();
      spec = runText;
    }

    return {
      skuId: id,
      parentId: id,
      name,
      agentName,
      defaultQty,
      unit,
      spec,
      guardrail,
      storeGroup,
      links: Array.isArray(item.links) ? item.links.map((l) => ({ label: l.label, url: l.url })) : [],
      choiceGroup: null,
      recommended: false,
      defaultSelect: true,
      costShare: 1.0
    };
  }

  /* ==================== 6. NORMALIZE COST SHARES & BUILD CATALOG ==================== */
  function normalizeGroupCostShares(skus) {
    if (!skus.length) return skus;
    const choiceSeen = new Set();
    let targetWeight = 0;
    for (const s of skus) {
      const w = typeof s.costShare === 'number' && s.costShare > 0 ? s.costShare : 1;
      if (s.choiceGroup) {
        if (!choiceSeen.has(s.choiceGroup)) {
          choiceSeen.add(s.choiceGroup);
          targetWeight += w;
        }
      } else if (s.defaultSelect !== false) {
        targetWeight += w;
      }
    }
    if (targetWeight <= 0) {
      const equal = 1 / skus.length;
      return skus.map((s) => ({ ...s, costShare: equal }));
    }
    return skus.map((s) => {
      const w = typeof s.costShare === 'number' && s.costShare > 0 ? s.costShare : 1;
      return { ...s, costShare: w / targetWeight };
    });
  }

  function buildBuyCatalog(DATA, P, state, alerts) {
    const PrepState = getPrepState();
    const st = PrepState && typeof PrepState.normalize === 'function'
      ? PrepState.normalize(state)
      : (isObj(state) ? state : { checked: {}, custom: { shopItems: [] } });
    const profile = P || (PrepState && typeof PrepState.deriveProfile === 'function'
      ? PrepState.deriveProfile(st, null)
      : { D: 14, people: 2, counts: { adult: 2, infant: 0, toddler: 0, child: 0, teen: 0, senior: 0 }, diets: new Set(), H: new Set(), hazards: [] });

    let shopEntries;
    if (PrepState && typeof PrepState.buildShopList === 'function') {
      shopEntries = PrepState.buildShopList(DATA, profile, st, alerts);
    } else {
      shopEntries = (DATA?.items || []).map((item) => ({
        item,
        plan: {
          id: item.id,
          relevant: true,
          effectiveTier: item.tier,
          promoted: false,
          priority: null,
          qtyText: item.qty || '',
          cost: item.costFam || item.cost2A || null,
          reasons: [],
          dietNotes: []
        }
      }));
    }

    const groups = [];
    const skuById = {};
    const groupById = {};

    for (const entry of shopEntries) {
      const { item, plan } = entry;
      if (!plan?.relevant) continue;

      const id = item.id;
      const tier = num(plan.effectiveTier, num(item.tier, 1));

      // Tier 0 rule: STRICTLY ONLY the 7 TIER0_AGENT_ACTIONS!
      if (tier === 0 && !TIER0_AGENT_ACTIONS[id]) {
        continue;
      }

      let rawSkus;
      let groupTitle = item.title;
      let agentTitle = item.title;

      if (tier === 0 && TIER0_AGENT_ACTIONS[id]) {
        const t0Spec = TIER0_AGENT_ACTIONS[id];
        groupTitle = t0Spec.name;
        agentTitle = t0Spec.name;
        rawSkus = t0Spec.skus.map((tpl) => {
          // Prefer exact links from DATA.items if present, else template links
          const dataLinks = Array.isArray(item.links) && item.links.length ? item.links : tpl.links;
          return applyProfileAdaptations({
            ...tpl,
            tier: 0,
            links: dataLinks.map((l) => ({ label: l.label, url: l.url }))
          }, profile);
        });
      } else if (BUNDLE_SPECS[id]) {
        const specs = BUNDLE_SPECS[id].filter((s) => (typeof s.showIf === 'function' ? Boolean(s.showIf(profile)) : true));
        rawSkus = normalizeGroupCostShares(specs).map((tpl) => applyProfileAdaptations({
          ...tpl,
          tier,
          links: (tpl.links || []).map((l) => ({ label: l.label, url: l.url }))
        }, profile));
      } else {
        const single = buildFallbackSku(item, plan, profile);
        agentTitle = single.agentName || item.title;
        rawSkus = [{ ...single, tier }];
      }

      if (!rawSkus.length) continue;

      const choiceGroups = [...new Set(rawSkus.map((s) => s.choiceGroup).filter(Boolean))];
      const hasChoiceGroup = choiceGroups.length > 0;
      const isBundled = rawSkus.length > 1;
      const owned = Boolean(st?.checked?.[id]);

      // Cost range: use plan.cost if non-null; else item.cost2A || item.costFam (covers Tier 3 upgrades excluded from baseline totals!)
      let costRange = null;
      if (tier > 0) {
        const rawCost = plan.cost || item.cost2A || item.costFam || null;
        if (Array.isArray(rawCost) && rawCost.length >= 2 && Number.isFinite(rawCost[0]) && Number.isFinite(rawCost[1])) {
          costRange = [Math.round(rawCost[0]), Math.round(rawCost[1])];
        }
      }

      const primaryStoreGroup = tier === 0
        ? 'tier0'
        : (rawSkus.find((s) => s.recommended)?.storeGroup || rawSkus[0].storeGroup || 'grocery');

      const group = {
        parentId: id,
        title: groupTitle,
        agentTitle,
        tier,
        originalTier: num(item.tier, tier),
        isTier0: tier === 0,
        isBundled,
        hasChoiceGroup,
        choiceGroups,
        owned,
        storeGroup: primaryStoreGroup,
        category: item.category || '',
        why: item.why || '',
        qtyText: plan.qtyText || item.qty || '',
        costRange,
        reasons: Array.isArray(plan.reasons) ? [...plan.reasons] : [],
        dietNotes: Array.isArray(plan.dietNotes) ? [...plan.dietNotes] : [],
        links: Array.isArray(item.links) ? item.links.map((l) => ({ label: l.label, url: l.url })) : [],
        skus: rawSkus
      };

      groups.push(group);
      groupById[id] = group;
      for (const s of rawSkus) {
        skuById[s.skuId] = s;
      }
    }

    return { groups, skuById, groupById };
  }

  /* ==================== 7. SELECTION STATE & PRESETS ==================== */
  function getGroupSelectionState(group, selectedMapOrBuyList) {
    const skus = group?.skus || [];
    const selected = extractSelectedMap(selectedMapOrBuyList);
    const totalCount = skus.length;
    if (!totalCount) {
      return { selectedCount: 0, totalCount: 0, targetCount: 0, state: 'none' };
    }

    const selectedCount = skus.filter((s) => Boolean(selected[s.skuId])).length;
    const choiceGroups = [...new Set(skus.map((s) => s.choiceGroup).filter(Boolean))];
    const requiredNonChoice = skus.filter((s) => !s.choiceGroup && s.defaultSelect !== false);
    const targetCount = Math.max(1, choiceGroups.length + requiredNonChoice.length);

    if (selectedCount === 0) {
      return { selectedCount: 0, totalCount, targetCount, state: 'none' };
    }

    const allChoicesSatisfied = choiceGroups.every((cg) =>
      skus.some((s) => s.choiceGroup === cg && Boolean(selected[s.skuId]))
    );
    const allDefaultsSatisfied = requiredNonChoice.every((s) => Boolean(selected[s.skuId]));

    const state = allChoicesSatisfied && allDefaultsSatisfied ? 'all' : 'partial';
    return { selectedCount, totalCount, targetCount, state };
  }

  function applyGroupCheckToMap(group, selectedMap, checked) {
    const skus = group?.skus || [];
    const next = { ...selectedMap };
    if (!checked) {
      for (const s of skus) delete next[s.skuId];
      return next;
    }

    // Check if there are any defaultSelect !== false or choiceGroup SKUs
    const hasStandardTargets = skus.some((s) => s.choiceGroup || s.defaultSelect !== false);
    const choiceSeen = new Set();

    for (const s of skus) {
      if (s.choiceGroup) {
        if (choiceSeen.has(s.choiceGroup)) continue;
        choiceSeen.add(s.choiceGroup);
        const cgSkus = skus.filter((x) => x.choiceGroup === s.choiceGroup);
        const alreadyChosen = cgSkus.find((x) => Boolean(next[x.skuId]));
        const pick = alreadyChosen || cgSkus.find((x) => x.recommended) || cgSkus[0];
        for (const x of cgSkus) delete next[x.skuId];
        if (pick) next[pick.skuId] = true;
      } else if (!hasStandardTargets || s.defaultSelect !== false) {
        next[s.skuId] = true;
      }
    }
    return next;
  }

  function toggleGroupSelection(group, buyList, checked) {
    const prev = extractSelectedMap(buyList);
    return applyGroupCheckToMap(group, prev, Boolean(checked));
  }

  function toggleSkuSelection(skuOrId, group, buyList, checked) {
    const prev = extractSelectedMap(buyList);
    const next = { ...prev };
    const skus = group?.skus || [];
    const sku = typeof skuOrId === 'string'
      ? skus.find((s) => s.skuId === skuOrId) || { skuId: skuOrId, choiceGroup: null }
      : skuOrId;
    if (!sku || !sku.skuId) return next;

    if (!checked) {
      delete next[sku.skuId];
      return next;
    }

    if (sku.choiceGroup) {
      for (const other of skus) {
        if (other.choiceGroup === sku.choiceGroup && other.skuId !== sku.skuId) {
          delete next[other.skuId];
        }
      }
    }
    next[sku.skuId] = true;
    return next;
  }

  function applyQuickPreset(catalog, buyList, preset) {
    const src = isObj(buyList) ? buyList : {};
    const base = {
      selected: {},
      qty: isObj(src.qty) ? { ...src.qty } : {},
      stores: Array.isArray(src.stores) ? [...src.stores] : [],
      fulfillment: src.fulfillment || 'either',
      budgetCap: src.budgetCap ?? null,
      customNote: typeof src.customNote === 'string' ? src.customNote : ''
    };

    if (preset === 'clear') {
      return base;
    }

    let nextSelected = preset === 'tier0_agent' && isObj(src.selected)
      ? { ...src.selected }
      : {};
    for (const group of catalog?.groups || []) {
      if (group.owned) continue;
      let match = false;
      if (preset === 'tier1') match = group.tier === 1;
      else if (preset === 'tier1_2') match = group.tier === 1 || group.tier === 2;
      else if (preset === 'tier0_agent') match = group.tier === 0;
      else if (preset === 'all_unowned') match = true;

      if (match) {
        nextSelected = applyGroupCheckToMap(group, nextSelected, true);
      }
    }

    return {
      ...base,
      selected: nextSelected
    };
  }

  /* ==================== 8. SUMMARY & PROPORTIONAL COST ENGINE ==================== */
  function effectiveSkuQty(sku, buyList) {
    const raw = buyList?.qty?.[sku.skuId];
    return raw !== undefined && raw !== null ? posInt(raw, sku.defaultQty) : posInt(sku.defaultQty, 1);
  }

  function summarizeSelection(catalog, buyList) {
    const selected = extractSelectedMap(buyList);
    const groups = catalog?.groups || [];
    const skuById = catalog?.skuById || {};

    let totalSkus = 0;
    let tier0Count = 0;
    let purchaseCount = 0;
    let estLo = 0;
    let estHi = 0;
    const completedParentIds = [];

    for (const skuId of Object.keys(selected)) {
      if (!selected[skuId]) continue;
      const sku = skuById[skuId];
      if (!sku) continue;
      totalSkus++;
      if (sku.tier === 0 || sku.storeGroup === 'tier0') tier0Count++;
      else purchaseCount++;
    }

    for (const group of groups) {
      const selState = getGroupSelectionState(group, selected);
      if (selState.state === 'all') {
        completedParentIds.push(group.parentId);
      }
      if (group.tier === 0 || !group.costRange || selState.selectedCount === 0) continue;

      const selectedSkus = group.skus.filter((s) => Boolean(selected[s.skuId]));
      const [gLo, gHi] = group.costRange;

      const anyCustomQty = selectedSkus.some((s) => {
        const override = buyList?.qty?.[s.skuId];
        return override !== undefined && override !== null && posInt(override, s.defaultQty) !== s.defaultQty;
      });

      if (selState.state === 'all' && !anyCustomQty) {
        estLo += gLo;
        estHi += gHi;
      } else {
        let shareSum = 0;
        for (const s of selectedSkus) {
          const share = typeof s.costShare === 'number' && s.costShare > 0
            ? s.costShare
            : (1 / Math.max(1, selState.targetCount));
          const q = effectiveSkuQty(s, buyList);
          const factor = q / Math.max(1, s.defaultQty);
          shareSum += share * factor;
        }
        estLo += Math.round(gLo * shareSum);
        estHi += Math.round(gHi * shareSum);
      }
    }

    return {
      totalSkus,
      tier0Count,
      purchaseCount,
      estLo: Math.round(estLo),
      estHi: Math.round(estHi),
      completedParentIds
    };
  }

  /* ==================== 9. ZERO-PII HOUSEHOLD & LOCATION FORMATTERS ==================== */
  function formatHouseholdCounts(P) {
    if (!P) return 'Household';
    const people = posInt(P.people, 1);
    const c = P.counts || {};
    const parts = [];
    if (c.adult) parts.push(`${c.adult} ${c.adult === 1 ? 'adult' : 'adults'}`);
    if (c.senior) parts.push(`${c.senior} ${c.senior === 1 ? 'older adult' : 'older adults'}`);
    if (c.teen) parts.push(`${c.teen} ${c.teen === 1 ? 'teen' : 'teens'}`);
    if (c.child) parts.push(`${c.child} ${c.child === 1 ? 'child' : 'children'}`);
    if (c.toddler) parts.push(`${c.toddler} ${c.toddler === 1 ? 'toddler' : 'toddlers'}`);
    if (c.infant) parts.push(`${c.infant} ${c.infant === 1 ? 'infant' : 'infants'}`);
    const pWord = people === 1 ? 'person' : 'people';
    return parts.length ? `${people} ${pWord} (${parts.join(', ')})` : `${people} ${pWord}`;
  }

  function formatSafeLocation(P, intel) {
    const zip = str(intel?.zip || P?.zip || '', 10);
    const city = str(intel?.place?.city || '', 80);
    const state = str(intel?.place?.stateAbbr || P?.stateAbbr || '', 10);
    const placeStr = [city, state].filter(Boolean).join(', ');
    if (zip && placeStr) return `ZIP ${zip} (${placeStr})`;
    if (zip) return `ZIP ${zip}`;
    if (placeStr) return placeStr;
    return 'Not specified (US general)';
  }

  function formatStorePreferences(buyList) {
    const stores = Array.isArray(buyList?.stores) ? buyList.stores : [];
    const labels = stores.map((k) => STORE_LABEL_BY_KEY[k]).filter(Boolean);
    return labels.length ? labels.join(', ') : 'Verified guide links / any reputable US retailer';
  }

  function formatFulfillment(buyList) {
    const f = buyList?.fulfillment || 'either';
    if (f === 'delivery') return 'Delivery preferred';
    if (f === 'pickup') return 'Store pickup preferred';
    return 'Either delivery or store pickup';
  }

  /* ==================== 10. AGENT PROMPT GENERATOR (ZERO PII) ==================== */
  function generateAgentPrompt(catalog, buyList, P, intel) {
    const selected = extractSelectedMap(buyList);
    const summary = summarizeSelection(catalog, buyList);
    const groups = catalog?.groups || [];
    const D = posInt(P?.D, 14);

    const tier0Items = [];
    const byTier = { 1: [], 2: [], 3: [] };

    for (const group of groups) {
      for (const sku of group.skus) {
        if (!selected[sku.skuId]) continue;
        const qty = effectiveSkuQty(sku, buyList);
        const item = { sku, group, qty };
        if (group.tier === 0 || sku.storeGroup === 'tier0') {
          tier0Items.push(item);
        } else if (byTier[group.tier]) {
          byTier[group.tier].push(item);
        } else {
          byTier[1].push(item);
        }
      }
    }

    const lines = [];
    lines.push('# Task');
    if (summary.totalSkus === 0) {
      lines.push('Prepare a household emergency preparedness shopping cart and/or free online prep links. (No items currently selected — select items in the Buy List builder first.)');
    } else {
      const estTxt = summary.purchaseCount > 0 && summary.estHi > 0
        ? ` (estimated ${formatMoneyRange(summary.estLo, summary.estHi)})`
        : '';
      lines.push(
        `Prepare an accurate shopping cart manifest and/or free preparedness resource pack for ${summary.totalSkus} selected item(s): `
        + `${summary.purchaseCount} purchase item(s)${estTxt} and ${summary.tier0Count} free online prep task(s).`
      );
    }

    lines.push('');
    lines.push('# Non-Negotiable Rules');
    lines.push('1. **Cart-Only — NO Checkout or Submissions:** Add physical items to retailer cart(s) ONLY and STOP before checkout. NEVER place orders, enter payment details, or submit any web forms on the user\'s behalf.');
    lines.push('2. **NO Silent Safety Substitutions:** Follow every `⚠️ MUST / DO NOT BUY` guardrail strictly. If an approved model, concentration, or size is out of stock or unavailable at the preferred store, DO NOT silently swap in a different model or unverified substitute — flag it clearly for human review.');
    lines.push('3. **Privacy Boundary (Zero PII):** NEVER ask for, enter, log into, or store passwords, SSNs, PINs, bank/account numbers, Rx numbers, patient names, birthdates, or 2FA codes. For message drafts or utility/alert forms, use `[PLACEHOLDERS]` for the human to fill in and send themselves.');

    lines.push('');
    lines.push('# Shopping & Task Preferences');
    lines.push(`- **Household:** ${formatHouseholdCounts(P)}`);
    lines.push(`- **Plan Duration:** ${D} days`);
    lines.push(`- **Location:** ${formatSafeLocation(P, intel)}`);
    lines.push(`- **Preferred Stores:** ${formatStorePreferences(buyList)}`);
    lines.push(`- **Fulfillment:** ${formatFulfillment(buyList)}`);
    if (num(buyList?.budgetCap) !== null && buyList.budgetCap > 0) {
      lines.push(`- **Budget Cap:** $${Math.round(buyList.budgetCap).toLocaleString('en-US')} (stay within cap; prioritize Tier 1 items first if approaching cap)`);
    } else {
      lines.push('- **Budget Cap:** None specified');
    }
    if (summary.purchaseCount > 0 && summary.estHi > 0) {
      lines.push(`- **Estimated Purchase Range:** ${formatMoneyRange(summary.estLo, summary.estHi)}`);
    }
    if (str(buyList?.customNote, 1000)) {
      lines.push(`- **Additional Notes:** ${str(buyList.customNote, 1000)}`);
    }

    if (tier0Items.length > 0) {
      lines.push('');
      lines.push('## Part 1: Free Preparedness Tasks ($0)');
      for (const { sku } of tier0Items) {
        lines.push(`- [ ] **${sku.agentName || sku.name}**`);
        if (sku.spec) lines.push(`  - Action: ${sku.spec}`);
        if (sku.guardrail) lines.push(`  - ⚠️ MUST / DO NOT: ${sku.guardrail}`);
        if (sku.links?.length) {
          lines.push(`  - Official links: ${sku.links.map((l) => `${l.label} (${l.url})`).join(' · ')}`);
        }
      }
    }

    if (summary.purchaseCount > 0) {
      lines.push('');
      lines.push('## Part 2: Shopping Cart Manifest');
      const tierNames = {
        1: 'Tier 1 — Essential Baseline',
        2: 'Tier 2 — Extended Resilience',
        3: 'Tier 3 — Upgrades & Regional Add-Ons'
      };
      for (const t of [1, 2, 3]) {
        const list = byTier[t];
        if (!list.length) continue;
        lines.push('');
        lines.push(`### ${tierNames[t]}`);
        for (const { sku, qty } of list) {
          const sgLabel = STORE_GROUPS[sku.storeGroup]?.label || sku.storeGroup;
          lines.push(`- [ ] **${sku.agentName || sku.name}** — Qty: **${qty} ${sku.unit}** _[${sgLabel}]_`);
          if (sku.spec) lines.push(`  - Spec: ${sku.spec}`);
          if (sku.guardrail) lines.push(`  - ⚠️ MUST / DO NOT BUY: ${sku.guardrail}`);
          if (sku.links?.length) {
            lines.push(`  - Verified links: ${sku.links.map((l) => `${l.label} (${l.url})`).join(' · ')}`);
          }
        }
      }
    }

    lines.push('');
    lines.push('# Required Output Format');
    lines.push('1. **Cart Summary Table:** Columns for `Store | Item | Qty | Unit Price | Extended Price | Status (In Cart / Out of Stock / Flagged)`, plus per-store subtotals and grand total vs. budget cap.');
    lines.push('2. **Substitutions & Safety/Stock Flags:** List any unavailable exact models, store switches needed, or guardrail conflicts awaiting explicit human approval.');
    if (tier0Items.length > 0) {
      lines.push('3. **Ready-to-Paste Drafts & Official Links:** Provide all requested portal message drafts (using `[PLACEHOLDERS]`) and verified official signup/download/cooling-center links with hours & backup-power status.');
    }

    return {
      text: lines.join('\n'),
      totalSkus: summary.totalSkus,
      tier0Count: summary.tier0Count,
      purchaseCount: summary.purchaseCount,
      estLo: summary.estLo,
      estHi: summary.estHi
    };
  }

  /* ==================== 11. HUMAN STORE CHECKLIST GENERATOR ==================== */
  function generateHumanChecklist(catalog, buyList, P) {
    const selected = extractSelectedMap(buyList);
    const summary = summarizeSelection(catalog, buyList);
    const catalogGroups = catalog?.groups || [];
    const D = posInt(P?.D, 14);

    const buckets = Object.fromEntries(STORE_GROUP_ORDER.map((k) => [k, []]));

    for (const group of catalogGroups) {
      for (const sku of group.skus) {
        if (!selected[sku.skuId]) continue;
        const sg = STORE_GROUPS[sku.storeGroup] ? sku.storeGroup : 'grocery';
        const qty = effectiveSkuQty(sku, buyList);
        buckets[sg].push({
          skuId: sku.skuId,
          parentId: sku.parentId,
          name: sku.name,
          qty,
          unit: sku.unit,
          spec: sku.spec,
          guardrail: sku.guardrail,
          links: sku.links || [],
          tier: group.tier,
          storeGroup: sg
        });
      }
    }

    const resultGroups = [];
    for (const key of STORE_GROUP_ORDER) {
      if (!buckets[key].length) continue;
      const meta = STORE_GROUPS[key];
      resultGroups.push({
        key: meta.key,
        label: meta.label,
        icon: meta.icon,
        items: buckets[key]
      });
    }

    const lines = [];
    lines.push('OUTAGE PREP KIT — SHOPPING & ACTION CHECKLIST');
    lines.push(`Plan: ${formatHouseholdCounts(P)} · ${D} days`);
    lines.push(
      `Selected: ${summary.totalSkus} item(s) (${summary.purchaseCount} to buy`
      + `${summary.purchaseCount > 0 && summary.estHi > 0 ? `, est. ${formatMoneyRange(summary.estLo, summary.estHi)}` : ''}`
      + `${summary.tier0Count > 0 ? `, ${summary.tier0Count} free $0 task(s)` : ''})`
    );
    if (Array.isArray(buyList?.stores) && buyList.stores.length) {
      lines.push(`Stores: ${formatStorePreferences(buyList)} · ${formatFulfillment(buyList)}`);
    }
    if (num(buyList?.budgetCap) !== null && buyList.budgetCap > 0) {
      lines.push(`Budget Cap: $${Math.round(buyList.budgetCap).toLocaleString('en-US')}`);
    }
    if (str(buyList?.customNote, 1000)) {
      lines.push(`Notes: ${str(buyList.customNote, 1000)}`);
    }

    if (!resultGroups.length) {
      lines.push('');
      lines.push('(No items selected yet.)');
    } else {
      for (const g of resultGroups) {
        lines.push('');
        lines.push(`${g.icon} ${g.label}`);
        for (const it of g.items) {
          const qtyStr = it.tier === 0 ? '' : ` — ${it.qty} ${it.unit}`;
          const warnStr = it.guardrail ? ` ⚠️ ${it.guardrail}` : '';
          lines.push(`[ ] ${it.name}${qtyStr}${warnStr}`);
          if (it.links?.length) {
            lines.push(`    Links: ${it.links.map((l) => `${l.label}: ${l.url}`).join(' | ')}`);
          }
        }
      }
    }

    return {
      plainText: lines.join('\n'),
      groups: resultGroups,
      totalSkus: summary.totalSkus,
      tier0Count: summary.tier0Count,
      purchaseCount: summary.purchaseCount,
      estLo: summary.estLo,
      estHi: summary.estHi
    };
  }

  /* ==================== PUBLIC API ==================== */
  const PrepShopBuilder = {
    STORE_GROUPS,
    PREFERRED_STORES,
    TIER0_AGENT_ACTIONS,
    BUNDLE_SPECS,
    buildBuyCatalog,
    getGroupSelectionState,
    toggleGroupSelection,
    toggleSkuSelection,
    applyQuickPreset,
    summarizeSelection,
    generateAgentPrompt,
    generateHumanChecklist
  };

  if (root) root.PREP_SHOP_BUILDER = PrepShopBuilder;
  if (typeof window !== 'undefined') window.PREP_SHOP_BUILDER = PrepShopBuilder;
  if (typeof module !== 'undefined' && module.exports) module.exports = PrepShopBuilder;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);
