/* Emergency & Cyber Outage Prep Kit — State & Planning Engine (schema v2)
   Pure JS, zero DOM dependencies. Runs in the browser (window.PrepState) and Node 22 (module.exports).
   Owns: schema v2 defaults, lossless v1 → v2 migration, normalization, localStorage persistence,
   household-derived math (water, calories, consumables, power), alerts, item relevance & scaling,
   generated "For Your Household" items, and the personalized Go-Bag plan.
   Spec: /home/antigravity/specs/ux-architecture-v2.md (§1 & §3). */
(function (root) {
  'use strict';

  /* ==================== CONSTANTS & OPTION LISTS ==================== */
  const STORAGE_KEY = 'prep_kit_state_v2';
  const V1_STORAGE_KEY = 'prep_kit_state_v1';
  const INTEL_STORAGE_KEY = 'prep_kit_intel_v1';
  const SCHEMA_VERSION = 2;
  const DURATIONS = [3, 7, 14, 28];

  const HAZARDS = [
    { key: 'earthquake', label: 'Earthquake', short: 'Earthquake', emoji: '🌎' },
    { key: 'wildfire_smoke', label: 'Wildfire & smoke', short: 'Smoke', emoji: '💨' },
    { key: 'psps', label: 'Power shutoffs / long blackouts', short: 'Blackouts', emoji: '🔌' },
    { key: 'freeze_cold', label: 'Freezing cold', short: 'Cold', emoji: '❄️' },
    { key: 'extreme_heat', label: 'Extreme heat / desert', short: 'Heat', emoji: '☀️' },
    { key: 'hurricane_flood', label: 'Hurricane / flood', short: 'Hurricane/flood', emoji: '🌀' },
    { key: 'tornado', label: 'Tornado', short: 'Tornado', emoji: '🌪️' },
    { key: 'winter_storm', label: 'Winter storm / ice', short: 'Winter storm', emoji: '🌨️' },
    { key: 'cyber_comms', label: 'Cyber attack / phone & internet outage', short: 'Cyber/comms', emoji: '📵' }
  ];
  const HAZARD_KEYS = HAZARDS.map((h) => h.key);

  const AGE_GROUPS = [
    { key: 'infant', label: 'Infant (under 1)', defaultMonths: 4 },
    { key: 'toddler', label: 'Toddler (1–3)', defaultMonths: 30 },
    { key: 'child', label: 'Child (4–12)', defaultMonths: 96 },
    { key: 'teen', label: 'Teen (13–17)', defaultMonths: 186 },
    { key: 'adult', label: 'Adult (18–64)', defaultMonths: 480 },
    { key: 'senior', label: 'Older adult (65+)', defaultMonths: 840 }
  ];
  const AGE_GROUP_KEYS = AGE_GROUPS.map((g) => g.key);
  const GENDERS = [
    { key: 'female', label: 'Female' }, { key: 'male', label: 'Male' },
    { key: 'nonbinary', label: 'Non-binary' }, { key: 'unspecified', label: 'Prefer not to say' }
  ];
  const INFANT_FEEDING = [
    { key: 'breast', label: 'Breast / chest milk' }, { key: 'formula', label: 'Formula' },
    { key: 'combo', label: 'Both' }, { key: 'solids', label: 'Mostly solid food' }
  ];
  const DIAPER_OPTS = [
    { key: 'none', label: 'No diapers' }, { key: 'diapers', label: 'Diapers' },
    { key: 'pullups', label: 'Pull-ups' }, { key: 'overnight', label: 'Overnight only' }
  ];
  const BLOOD_TYPES = ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown'];
  const ALLERGY_KINDS = ['drug', 'food', 'environmental', 'latex', 'unknown'];
  const ALLERGY_SEVERITY = ['', 'mild', 'severe', 'anaphylaxis'];

  const CONDITIONS = [
    { key: 'asthma', label: 'Asthma' }, { key: 'diabetes_t1', label: 'Type 1 diabetes' },
    { key: 'diabetes_t2', label: 'Type 2 diabetes' }, { key: 'eczema', label: 'Eczema' },
    { key: 'heart', label: 'Heart condition' }, { key: 'copd', label: 'COPD / lung disease' },
    { key: 'seizure', label: 'Seizures / epilepsy' }, { key: 'kidney_dialysis', label: 'Kidney disease / dialysis' },
    { key: 'immunocompromised', label: 'Weakened immune system' }, { key: 'dementia', label: 'Dementia / memory loss' },
    { key: 'autism', label: 'Autism / sensory sensitivity' }, { key: 'mental_health', label: 'Mental health condition' }
  ];

  /* Device presets: Wh/day ranges are typical values; users can override watts × hours. */
  const DEVICES = [
    { key: 'cpap', label: 'CPAP', powered: true, watts: 6, hours: 8, whLo: 40, whHi: 60, humidWhLo: 200, humidWhHi: 400 },
    { key: 'bipap', label: 'BiPAP', powered: true, watts: 8, hours: 8, whLo: 50, whHi: 90, humidWhLo: 250, humidWhHi: 450 },
    { key: 'oxygen_concentrator', label: 'Oxygen concentrator', powered: true, watts: 300, hours: 24, whLo: 6700, whHi: 8400, flag: 'o2' },
    { key: 'oxygen_tank', label: 'Oxygen tanks / cylinders', powered: false, whLo: 0, whHi: 0 },
    { key: 'nebulizer', label: 'Nebulizer', powered: true, watts: 80, hours: 0.75, whLo: 40, whHi: 80 },
    { key: 'cgm', label: 'Glucose monitor (CGM)', powered: false, whLo: 5, whHi: 10 },
    { key: 'insulin_pump', label: 'Insulin pump', powered: false, whLo: 2, whHi: 5 },
    { key: 'hearing_aids', label: 'Hearing aids', powered: false, whLo: 1, whHi: 2 },
    { key: 'glasses', label: 'Glasses', powered: false, whLo: 0, whHi: 0 },
    { key: 'contacts', label: 'Contact lenses', powered: false, whLo: 0, whHi: 0 },
    { key: 'power_wheelchair', label: 'Power wheelchair / scooter', powered: true, watts: null, hours: null, whLo: 300, whHi: 1200, flag: 'powerchair' },
    { key: 'feeding_pump', label: 'Feeding pump', powered: true, whLo: 5, whHi: 10 },
    { key: 'suction', label: 'Suction machine', powered: true, whLo: 10, whHi: 30 },
    { key: 'other', label: 'Other device', powered: true, whLo: 0, whHi: 0 }
  ];
  const DEVICE_KEYS = DEVICES.map((d) => d.key);
  const DEVICE_BY_KEY = Object.fromEntries(DEVICES.map((d) => [d.key, d]));

  const MOBILITY_OPTS = [
    { key: 'wheelchair', label: 'Uses a wheelchair' }, { key: 'walker_cane', label: 'Walker or cane' },
    { key: 'stairs_difficult', label: 'Stairs are hard' }, { key: 'bedbound', label: 'Mostly in bed' },
    { key: 'cannot_carry_20lb', label: "Can't carry 20 lb" }
  ];
  const SENSORY_OPTS = [
    { key: 'blind_low_vision', label: 'Blind / low vision' }, { key: 'deaf_hoh', label: 'Deaf / hard of hearing' },
    { key: 'nonverbal', label: 'Nonverbal' }, { key: 'cognitive', label: 'Cognitive / memory support' }
  ];
  const DIET_OPTS = [
    { key: 'gluten_free', label: 'Gluten-free' }, { key: 'vegan', label: 'Vegan' }, { key: 'vegetarian', label: 'Vegetarian' },
    { key: 'halal', label: 'Halal' }, { key: 'kosher', label: 'Kosher' }, { key: 'nut_allergy', label: 'Nut-free' },
    { key: 'dairy_free', label: 'Dairy-free' }, { key: 'low_sodium', label: 'Low sodium' }, { key: 'diabetic', label: 'Diabetic-friendly' },
    { key: 'soft_foods', label: 'Soft foods' }, { key: 'tube_fed', label: 'Tube-fed' }
  ];
  const DIET_NOTES = {
    gluten_free: 'Gluten-free: swap crackers for rice cakes / GF crackers; add plain rice, corn tortillas, GF oats.',
    vegan: 'Vegan: shelf-stable tofu, canned beans/lentils, nut or seed butter, soy/oat milk boxes, fortified cereal.',
    vegetarian: 'Vegetarian: replace canned meat/fish with beans, lentils, shelf-stable tofu, peanut butter.',
    halal: 'Halal: choose certified canned proteins (or beans/lentils/tuna).',
    kosher: 'Kosher: choose certified canned proteins and snacks.',
    nut_allergy: 'Nut-free: remove nut butter — use sunflower-seed butter; check "may contain" labels.',
    dairy_free: 'Dairy-free: oat/soy shelf-stable milk boxes instead of dairy milk.',
    low_sodium: 'Low sodium: pick low-sodium canned goods; rinse beans/vegetables with stored water sparingly.',
    diabetic: 'Diabetic: keep glucose tablets/gel; choose unsweetened fruit cups and high-fiber options.',
    soft_foods: 'Soft foods: pouches, applesauce, oatmeal, canned soups, protein shakes.',
    tube_fed: 'Tube-fed: store the full plan length of formula, extension sets, syringes, and a non-electric gravity bag.'
  };

  const MED_SCHEDULES = [
    { key: 'daily', label: 'Once a day', timesPerDay: 1 }, { key: 'bid', label: 'Twice a day', timesPerDay: 2 },
    { key: 'tid', label: '3 times a day', timesPerDay: 3 }, { key: 'qid', label: '4 times a day', timesPerDay: 4 },
    { key: 'weekly', label: 'Once a week', timesPerDay: 1 / 7 }, { key: 'prn', label: 'As needed', timesPerDay: 0 }
  ];

  /* Typical values only — UI must label as "typical — always verify your label". */
  const MED_ROOM_TEMP_PRESETS = [
    { key: 'insulin', label: 'Insulin (vials/pens)', roomTempLimitDays: 28, roomTempMaxF: 86, note: 'Most 28d (59–86°F); some 42–56d — verify label' },
    { key: 'dupixent', label: 'Dupixent', roomTempLimitDays: 14, roomTempMaxF: 77, note: 'Use within 14d or discard' },
    { key: 'humira', label: 'Humira', roomTempLimitDays: 14, roomTempMaxF: 77, note: 'Use within 14d or discard' },
    { key: 'enbrel', label: 'Enbrel (autoinjector/syringe/Mini)', roomTempLimitDays: 30, roomTempMaxF: 77, note: 'Up to 30d single period — do not re-refrigerate; verify formulation' },
    { key: 'ozempic', label: 'Ozempic (in-use pen)', roomTempLimitDays: 56, roomTempMaxF: 86, note: '56d after first use only; unopened pens stay 36–46°F' },
    { key: 'wegovy', label: 'Wegovy', roomTempLimitDays: 28, roomTempMaxF: 86, note: 'Up to 28d at 46–86°F unopened with cap on' },
    { key: 'tirzepatide', label: 'Mounjaro / Zepbound', roomTempLimitDays: 21, roomTempMaxF: 86, note: 'Up to 21d — do not re-refrigerate' }
  ];

  const HOUSING_TYPES = [
    { key: 'house', label: 'House' }, { key: 'townhouse', label: 'Townhouse' },
    { key: 'apartment', label: 'Apartment / condo' }, { key: 'mobile_rural', label: 'Mobile home / rural' }
  ];
  const HEATING_FUELS = ['gas', 'electric', 'heat_pump', 'propane', 'oil', 'wood', 'none'];
  const COOKING_FUELS = ['gas', 'electric', 'induction', 'propane'];
  const WATER_SOURCES = ['municipal', 'well'];
  const WATER_HEATERS = ['tank', 'tankless', 'unknown'];
  const VEHICLE_KINDS = [
    { key: 'ev_std', label: 'EV (no V2L)' }, { key: 'ev_v2l', label: 'EV with V2L outlet' },
    { key: 'phev', label: 'Plug-in hybrid' }, { key: 'hybrid', label: 'Hybrid' }, { key: 'gas', label: 'Gas / diesel' }
  ];
  const VEHICLE_KIND_KEYS = VEHICLE_KINDS.map((v) => v.key);
  const BACKUP_POWER_KINDS = ['none', 'power_station', 'generator_portable', 'generator_standby', 'solar_battery'];
  const PET_TYPES = ['dog', 'cat', 'bird', 'small_mammal', 'reptile', 'fish', 'horse', 'other'];
  const EXTRA_TOPICS = ['older_medical', 'coldchain', 'pets'];
  const BUY_STORE_KEYS = ['verified', 'target', 'walmart', 'amazon', 'homedepot', 'rei', 'costco', 'cvs'];
  const BUY_FULFILLMENT_KEYS = ['either', 'delivery', 'pickup'];

  /* ==================== SMALL UTILITIES ==================== */
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const num = (v, def = null) => {
    if (v === '' || v === null || v === undefined || typeof v === 'boolean') return def;
    const n = Number(v);
    return Number.isFinite(n) ? n : def;
  };
  const str = (v, max = 2000) => (typeof v === 'string' ? v : (v === null || v === undefined ? '' : String(v))).slice(0, max);
  const bool = (v) => v === true || v === 'true' || v === 1;
  const oneOf = (v, list, def) => (list.includes(v) ? v : def);
  const keysOf = (list) => list.map((o) => (typeof o === 'string' ? o : o.key));
  const filterKeys = (arr, list) => {
    const allowed = keysOf(list);
    return Array.isArray(arr) ? [...new Set(arr.filter((x) => allowed.includes(x)))] : [];
  };
  const round5 = (n) => Math.round(n / 5) * 5;
  const roundTo = (n, step) => Math.round(n / step) * step;
  const ceilTol = (x, tol = 1e-9) => Math.ceil(x - tol);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : (many || one + 's')}`;

  function uid(prefix = 'id') {
    let r = '';
    try {
      if (root.crypto && typeof root.crypto.randomUUID === 'function') r = root.crypto.randomUUID().replace(/-/g, '').slice(0, 10);
    } catch (e) { r = ''; }
    if (!r) r = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    return `${prefix}_${r}`;
  }

  function todayISO(d = new Date()) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  /* DST-safe: dates compared as UTC midnights built from Y-M-D parts. */
  function parseISODate(s) {
    const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(typeof s === 'string' ? s : '');
    if (!m) return null;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, m[3] ? Number(m[3]) : 1);
  }
  function monthEndUTC(s) {
    const m = /^(\d{4})-(\d{2})/.exec(typeof s === 'string' ? s : '');
    if (!m) return null;
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return parseISODate(s);
    return Date.UTC(Number(m[1]), Number(m[2]), 0);
  }
  function daysBetween(aISO, bISO) {
    const a = parseISODate(aISO);
    const b = parseISODate(bISO);
    if (a === null || b === null) return null;
    return Math.round((b - a) / 86400000);
  }
  function addDaysISO(iso, n) {
    const t = parseISODate(iso);
    if (t === null) return '';
    return new Date(t + n * 86400000).toISOString().slice(0, 10);
  }

  /* ==================== FACTORIES ==================== */
  function makeMed(o = {}) {
    const d = {
      id: uid('rx'), name: '', strength: '', purpose: '',
      schedule: 'daily', unitsPerDose: 1, timesPerDay: 1, prn: false,
      supply: { mode: 'days', days: null, unitsOnHand: null, asOf: '' },
      expires: '', coldChain: false, roomTempLimitDays: null, roomTempMaxF: null,
      critical: false, rxNumber: '', prescriber: '', notes: ''
    };
    return normalizeMed({ ...d, ...o, supply: { ...d.supply, ...(isObj(o.supply) ? o.supply : {}) } });
  }

  function makeMember(o = {}) {
    const d = {
      id: uid('m'), name: '', placeholder: false, countInPlan: true,
      age: { value: null, unit: 'years', recordedAt: '' },
      ageGroup: 'adult', gender: 'unspecified',
      care: { pregnant: false, dueDate: '', postpartum: false, birthDate: '', breastfeeding: false, menstruating: false, incontinence: false },
      infantFeeding: null, diapers: 'none', weightLb: null, bloodType: '', tetanusDate: '',
      allergies: [], conditions: [], meds: [], devices: [], mobility: [], sensory: [], diet: [],
      notes: '', legacy: null
    };
    return normalizeMember({
      ...d, ...o,
      age: { ...d.age, ...(isObj(o.age) ? o.age : {}) },
      care: { ...d.care, ...(isObj(o.care) ? o.care : {}) }
    });
  }

  function makePet(o = {}) {
    const d = {
      id: uid('p'), type: 'dog', name: '', count: 1, weightLb: null, placeholder: false,
      meds: [], vet: { name: '', phone: '' }, microchipId: '', vaccinesDate: '', hasCarrier: false, notes: ''
    };
    return normalizePet({ ...d, ...o, vet: { ...d.vet, ...(isObj(o.vet) ? o.vet : {}) } });
  }

  function makeCustomShopItem(o = {}) {
    return normalizeCustomShopItem({
      id: uid('c'), tier: 1, title: '', qty: '', costLo: null, costHi: null, notes: '', memberId: null,
      createdAt: new Date().toISOString(), ...o
    });
  }
  function makeCustomGobagItem(o = {}) {
    return normalizeCustomGobagItem({ id: uid('cg'), group: 'backpack', text: '', ...o });
  }
  function makeVehicle(o = {}) {
    return normalizeVehicle({ id: uid('v'), kind: 'gas', label: '', batteryKWh: null, ...o });
  }

  /* ==================== DEFAULT STATE v2 ==================== */
  const STATE_V2_DEFAULT = Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    createdAt: '', updatedAt: '',
    migration: null,
    view: 'start',
    onboarding: { completed: false, presetId: null, openSection: null },
    household: { members: [], pets: [] },
    scenario: {
      durationDays: 14, hazards: [], regionPreset: null, stateAbbr: '', extraTopics: [],
      housing: { type: 'house', floors: 1, unitFloor: null, elevatorDependent: false, hasGarage: true, waterHeater: 'tank' },
      heatingFuel: 'gas', cookingFuel: 'gas', waterSource: 'municipal', elevationFtManual: null,
      vehicles: [],
      backupPower: { kind: 'none', capacityWh: null, solarW: null, generatorW: null, fuelGal: null, keepFridgeCold: false, runRouter: false },
      budgetCap: null
    },
    home: {
      gasShutoff: { location: '', toolLocation: '', lastVerified: '' },
      waterMain: { location: '', lastVerified: '' },
      breakerPanel: { location: '', lastVerified: '' },
      extinguishers: [],
      alarmsLastTested: '',
      cash: { location: '', amount: null },
      documents: { location: '' },
      spareKey: '',
      insurance: { homeCarrier: '', policy: '', phone: '', renters: false },
      utilities: { electricName: '', electricAccount: '', outagePhone: '', gasPhone: '', waterPhone: '', medicalBaselineEnrolled: false },
      notes: ''
    },
    contacts: {
      pediatrician: '', obDoctor: '', pcp: '', pharmacy: '', insurance: '', vet: '',
      outOfStateContact: '', neighbor: '', evacRide: '',
      meetupHome: '', meetupNeighborhood: '', meetupOutOfArea: '',
      evacRoutes: ['', '']
    },
    prefs: { units: 'imperial', textScale: 1, calmMode: false, language: 'en', chime: true },
    custom: { shopItems: [], gobagItems: [] },
    storageMeta: { persistRequested: false, persisted: null, lastExportAt: '', lastVerifiedAt: '' },
    shopFilter: { tier: 'all', hideSkipped: true, hideDone: false, query: '' },
    checked: {}, gobagChecked: {}, ritualChecked: {}, playbookChecked: {},
    buyList: {
      selected: {},
      qty: {},
      stores: [],
      fulfillment: 'either',
      budgetCap: null,
      customNote: ''
    },
    ritualLastDone: { dst: '', kidGrowth: '' },
    guideTab: 'A', guideQuery: '',
    timers: [],
    doseWeight: 26, doseAge: '2plus', doseMemberId: null,
    waterCalc: { gallons: 5, strength: '6', cloudy: false, highAlt: false }
  });

  /* ==================== PRESETS ==================== */
  const PRESETS = [
    { id: 'solo', label: 'Just me', emoji: '🧍', description: '1 adult',
      members: [{ name: 'Me', ageGroup: 'adult' }] },
    { id: 'couple', label: '2 adults', emoji: '👫', description: '2 adults, no kids',
      members: [{ name: 'Adult 1', ageGroup: 'adult' }, { name: 'Adult 2', ageGroup: 'adult' }] },
    { id: 'family4', label: 'Family with baby & toddler', emoji: '👨‍👩‍👧‍👦', description: '2 adults (one nursing), toddler 2½, baby 4 mo',
      members: [
        { name: 'Adult 1', ageGroup: 'adult', care: { breastfeeding: true } },
        { name: 'Adult 2', ageGroup: 'adult' },
        { name: 'Toddler', age: { value: 30, unit: 'months' }, weightLb: 28, diapers: 'diapers' },
        { name: 'Baby', age: { value: 4, unit: 'months' }, weightLb: 15, infantFeeding: 'breast', diapers: 'diapers' }
      ] },
    { id: 'family_kids', label: 'Family with kids (4–12)', emoji: '👨‍👩‍👧', description: '2 adults, kids 8 and 5',
      members: [
        { name: 'Adult 1', ageGroup: 'adult' }, { name: 'Adult 2', ageGroup: 'adult' },
        { name: 'Child 1', age: { value: 8, unit: 'years' } }, { name: 'Child 2', age: { value: 5, unit: 'years' } }
      ] },
    { id: 'multigen', label: 'Multigenerational', emoji: '👵', description: '2 adults, 1 older adult (72), 1 child (8)',
      members: [
        { name: 'Adult 1', ageGroup: 'adult' }, { name: 'Adult 2', ageGroup: 'adult' },
        { name: 'Grandparent', age: { value: 72, unit: 'years' } }, { name: 'Child', age: { value: 8, unit: 'years' } }
      ] },
    { id: 'senior', label: 'Older adult', emoji: '🧓', description: '1 adult aged 65+',
      members: [{ name: 'Me', age: { value: 72, unit: 'years' } }] },
    { id: 'blank', label: 'Start from scratch', emoji: '✏️', description: 'Add each person yourself',
      members: [{ name: '', ageGroup: 'adult' }] }
  ];

  function applyPreset(state, presetId, mode = 'replace', today = todayISO()) {
    const st = normalize(state);
    const preset = PRESETS.find((p) => p.id === presetId);
    if (!preset) return st;
    const fresh = preset.members.map((o) => makeMember({
      ...o, placeholder: true,
      age: o.age ? { ...o.age, recordedAt: today } : undefined
    }));
    st.household.members = mode === 'append' ? [...st.household.members, ...fresh] : fresh;
    st.onboarding.presetId = presetId;
    st.onboarding.completed = true;
    return normalize(st);
  }

  /* ==================== NORMALIZATION ==================== */
  function normalizeMed(m) {
    const o = isObj(m) ? m : {};
    const sched = oneOf(o.schedule, keysOf(MED_SCHEDULES), 'custom' === o.schedule ? 'custom' : 'daily');
    const preset = MED_SCHEDULES.find((s) => s.key === sched);
    const sup = isObj(o.supply) ? o.supply : {};
    const prn = bool(o.prn) || sched === 'prn';
    return {
      id: str(o.id, 60) || uid('rx'),
      name: str(o.name, 200), strength: str(o.strength, 80), purpose: str(o.purpose, 200),
      schedule: o.schedule === 'custom' ? 'custom' : sched,
      unitsPerDose: clamp(num(o.unitsPerDose, 1), 0, 100),
      timesPerDay: o.schedule === 'custom' ? clamp(num(o.timesPerDay, 1), 0, 24) : (preset ? preset.timesPerDay : clamp(num(o.timesPerDay, 1), 0, 24)),
      prn,
      supply: {
        mode: oneOf(sup.mode, ['days', 'count'], 'days'),
        days: num(sup.days) === null ? null : clamp(num(sup.days), 0, 3650),
        unitsOnHand: num(sup.unitsOnHand) === null ? null : clamp(num(sup.unitsOnHand), 0, 100000),
        asOf: str(sup.asOf, 10)
      },
      expires: str(o.expires, 10),
      coldChain: bool(o.coldChain),
      roomTempLimitDays: num(o.roomTempLimitDays) === null ? null : clamp(num(o.roomTempLimitDays), 0, 3650),
      roomTempMaxF: num(o.roomTempMaxF) === null ? null : clamp(num(o.roomTempMaxF), 0, 150),
      critical: bool(o.critical),
      rxNumber: str(o.rxNumber, 80), prescriber: str(o.prescriber, 200), notes: str(o.notes, 2000)
    };
  }

  function normalizeAllergy(a) {
    const o = isObj(a) ? a : { name: str(a) };
    return {
      id: str(o.id, 60) || uid('al'),
      name: str(o.name, 300), kind: oneOf(o.kind, ALLERGY_KINDS, 'unknown'),
      reaction: str(o.reaction, 300), severity: oneOf(o.severity, ALLERGY_SEVERITY, ''),
      epinephrine: bool(o.epinephrine)
    };
  }

  function normalizeDevice(d) {
    const o = isObj(d) ? d : { type: str(d) };
    return {
      id: str(o.id, 60) || uid('dv'),
      type: oneOf(o.type, DEVICE_KEYS, 'other'),
      watts: num(o.watts) === null ? null : clamp(num(o.watts), 0, 5000),
      hoursPerDay: num(o.hoursPerDay) === null ? null : clamp(num(o.hoursPerDay), 0, 24),
      humidifier: bool(o.humidifier),
      battery: str(o.battery, 40), notes: str(o.notes, 500)
    };
  }

  function normalizeMember(m) {
    const o = isObj(m) ? m : {};
    const age = isObj(o.age) ? o.age : {};
    const care = isObj(o.care) ? o.care : {};
    const legacy = isObj(o.legacy) ? {
      role: str(o.legacy.role, 300), allergiesText: str(o.legacy.allergiesText, 2000),
      medsText: str(o.legacy.medsText, 4000), coldChainText: str(o.legacy.coldChainText, 2000)
    } : null;
    const ageVal = num(age.value);
    return {
      id: str(o.id, 60) || uid('m'),
      name: str(o.name, 120),
      placeholder: bool(o.placeholder),
      countInPlan: o.countInPlan !== false,
      age: {
        value: ageVal === null ? null : clamp(ageVal, 0, 130 * 12),
        unit: oneOf(age.unit, ['years', 'months'], 'years'),
        recordedAt: str(age.recordedAt, 10)
      },
      ageGroup: oneOf(o.ageGroup, AGE_GROUP_KEYS, 'adult'),
      gender: oneOf(o.gender, keysOf(GENDERS), 'unspecified'),
      care: {
        pregnant: bool(care.pregnant), dueDate: str(care.dueDate, 10),
        postpartum: bool(care.postpartum), birthDate: str(care.birthDate, 10),
        breastfeeding: bool(care.breastfeeding), menstruating: bool(care.menstruating),
        incontinence: bool(care.incontinence)
      },
      infantFeeding: oneOf(o.infantFeeding, keysOf(INFANT_FEEDING), null),
      diapers: oneOf(o.diapers, keysOf(DIAPER_OPTS), 'none'),
      weightLb: num(o.weightLb) === null || num(o.weightLb) <= 0 ? null : clamp(num(o.weightLb), 1, 600),
      bloodType: oneOf(o.bloodType, BLOOD_TYPES, ''),
      tetanusDate: str(o.tetanusDate, 60),
      allergies: Array.isArray(o.allergies) ? o.allergies.map(normalizeAllergy) : [],
      conditions: filterKeys(o.conditions, CONDITIONS),
      meds: Array.isArray(o.meds) ? o.meds.map(normalizeMed) : [],
      devices: Array.isArray(o.devices) ? o.devices.map(normalizeDevice) : [],
      mobility: filterKeys(o.mobility, MOBILITY_OPTS),
      sensory: filterKeys(o.sensory, SENSORY_OPTS),
      diet: filterKeys(o.diet, DIET_OPTS),
      notes: str(o.notes, 4000),
      legacy: legacy && (legacy.role || legacy.allergiesText || legacy.medsText || legacy.coldChainText) ? legacy : null
    };
  }

  function normalizePet(p) {
    const o = isObj(p) ? p : {};
    const vet = isObj(o.vet) ? o.vet : {};
    return {
      id: str(o.id, 60) || uid('p'),
      type: oneOf(o.type, PET_TYPES, 'other'),
      name: str(o.name, 120),
      count: clamp(Math.round(num(o.count, 1)), 1, 50),
      weightLb: num(o.weightLb) === null || num(o.weightLb) <= 0 ? null : clamp(num(o.weightLb), 0.1, 2500),
      placeholder: bool(o.placeholder),
      meds: Array.isArray(o.meds) ? o.meds.map(normalizeMed) : [],
      vet: { name: str(vet.name, 200), phone: str(vet.phone, 60) },
      microchipId: str(o.microchipId, 80), vaccinesDate: str(o.vaccinesDate, 10),
      hasCarrier: bool(o.hasCarrier), notes: str(o.notes, 2000)
    };
  }

  function normalizeVehicle(v) {
    const o = isObj(v) ? v : { kind: str(v) };
    return {
      id: str(o.id, 60) || uid('v'),
      kind: oneOf(o.kind, VEHICLE_KIND_KEYS, 'gas'),
      label: str(o.label, 80),
      batteryKWh: num(o.batteryKWh) === null ? null : clamp(num(o.batteryKWh), 1, 300)
    };
  }

  function normalizeCustomShopItem(c) {
    const o = isObj(c) ? c : {};
    const lo = num(o.costLo);
    const hi = num(o.costHi);
    return {
      id: str(o.id, 60) || uid('c'),
      tier: clamp(Math.round(num(o.tier, 1)), 0, 3),
      title: str(o.title, 200), qty: str(o.qty, 80),
      costLo: lo === null ? null : clamp(lo, 0, 1e6),
      costHi: hi === null ? (lo === null ? null : clamp(lo, 0, 1e6)) : clamp(hi, 0, 1e6),
      notes: str(o.notes, 2000), memberId: o.memberId ? str(o.memberId, 60) : null,
      createdAt: str(o.createdAt, 40)
    };
  }
  function normalizeCustomGobagItem(c) {
    const o = isObj(c) ? c : {};
    return { id: str(o.id, 60) || uid('cg'), group: oneOf(o.group, ['backpack', 'carTote', 'lastMinute'], 'backpack'), text: str(o.text, 300) };
  }

  function boolMap(o, maxKeyLen = 120, maxEntries = Infinity) {
    const out = {};
    if (isObj(o)) {
      let count = 0;
      for (const [k, v] of Object.entries(o)) {
        if (v !== true) continue;
        const key = str(k, maxKeyLen);
        if (!key) continue;
        if (!(key in out) && count >= maxEntries) break;
        if (!(key in out)) count++;
        out[key] = true;
      }
    }
    return out;
  }

  function normalizeBuyList(raw) {
    const o = isObj(raw) ? raw : {};
    const qty = {};
    if (isObj(o.qty)) {
      let count = 0;
      for (const [k, v] of Object.entries(o.qty)) {
        const key = str(k, 100);
        if (!key) continue;
        const n = num(v);
        if (n === null || n <= 0) continue;
        if (!(key in qty) && count >= 300) break;
        if (!(key in qty)) count++;
        qty[key] = clamp(Math.round(n), 1, 999);
      }
    }
    const bc = num(o.budgetCap);
    return {
      selected: boolMap(o.selected, 100, 300),
      qty,
      stores: filterKeys(o.stores, BUY_STORE_KEYS),
      fulfillment: oneOf(o.fulfillment, BUY_FULFILLMENT_KEYS, 'either'),
      budgetCap: bc !== null && bc > 0 ? Math.min(99999, Math.round(bc)) : null,
      customNote: str(o.customNote, 1000)
    };
  }

  /* Deep-merge `raw` over `def` for plain objects; primitives are type-checked against the default. */
  function mergeShape(def, raw) {
    if (!isObj(def)) return raw === undefined ? clone(def) : raw;
    const src = isObj(raw) ? raw : {};
    const out = {};
    for (const k of Object.keys(def)) {
      const dv = def[k];
      const rv = src[k];
      if (isObj(dv)) out[k] = mergeShape(dv, rv);
      else if (Array.isArray(dv)) out[k] = Array.isArray(rv) ? rv : clone(dv);
      else if (dv === null) out[k] = rv === undefined ? null : rv;
      else if (typeof dv === 'number') out[k] = num(rv, dv);
      else if (typeof dv === 'boolean') out[k] = typeof rv === 'boolean' ? rv : dv;
      else if (typeof dv === 'string') out[k] = typeof rv === 'string' ? rv : (typeof rv === 'number' ? String(rv) : dv);
      else out[k] = rv === undefined ? dv : rv;
    }
    return out;
  }

  function uniqueIds(list, prefix) {
    const seen = new Set();
    for (const it of list) {
      if (!it.id || seen.has(it.id)) it.id = uid(prefix);
      seen.add(it.id);
    }
    return list;
  }

  function normalize(raw) {
    const r = isObj(raw) ? raw : {};
    const st = mergeShape(STATE_V2_DEFAULT, r);
    st.schemaVersion = SCHEMA_VERSION;
    st.createdAt = str(st.createdAt, 40);
    st.updatedAt = str(st.updatedAt, 40);
    st.migration = isObj(r.migration) ? {
      from: str(r.migration.from, 10), at: str(r.migration.at, 40),
      notes: Array.isArray(r.migration.notes) ? r.migration.notes.map((n) => str(n, 400)) : []
    } : null;
    st.view = oneOf(st.view, ['start', 'shop', 'crisis', 'guides', 'card'], 'start');
    st.onboarding.completed = bool(st.onboarding.completed);
    st.onboarding.presetId = PRESETS.some((p) => p.id === st.onboarding.presetId) ? st.onboarding.presetId : null;
    st.onboarding.openSection = st.onboarding.openSection ? str(st.onboarding.openSection, 40) : null;

    // Household
    const members = Array.isArray(r.household?.members) ? r.household.members.map(normalizeMember) : [];
    st.household.members = uniqueIds(members.length ? members : [makeMember({ name: 'Adult 1', placeholder: true })], 'm');
    st.household.pets = uniqueIds(Array.isArray(r.household?.pets) ? r.household.pets.map(normalizePet) : [], 'p');

    // Scenario
    const sc = st.scenario;
    sc.durationDays = clamp(Math.round(num(sc.durationDays, 14)), 1, 90);
    sc.hazards = filterKeys(sc.hazards, HAZARDS);
    sc.regionPreset = sc.regionPreset === 'ca' ? 'ca' : null;
    sc.stateAbbr = /^[A-Za-z]{2}$/.test(sc.stateAbbr || '') ? sc.stateAbbr.toUpperCase() : '';
    sc.extraTopics = filterKeys(sc.extraTopics, EXTRA_TOPICS);
    sc.housing.type = oneOf(sc.housing.type, keysOf(HOUSING_TYPES), 'house');
    sc.housing.floors = clamp(Math.round(num(sc.housing.floors, 1)), 1, 10);
    sc.housing.unitFloor = num(sc.housing.unitFloor) === null ? null : clamp(Math.round(num(sc.housing.unitFloor)), -5, 200);
    sc.housing.elevatorDependent = bool(sc.housing.elevatorDependent);
    sc.housing.hasGarage = sc.housing.hasGarage !== false;
    sc.housing.waterHeater = oneOf(sc.housing.waterHeater, WATER_HEATERS, 'tank');
    sc.heatingFuel = oneOf(sc.heatingFuel, HEATING_FUELS, 'gas');
    sc.cookingFuel = oneOf(sc.cookingFuel, COOKING_FUELS, 'gas');
    sc.waterSource = oneOf(sc.waterSource, WATER_SOURCES, 'municipal');
    sc.elevationFtManual = num(sc.elevationFtManual) === null ? null : clamp(num(sc.elevationFtManual), -300, 15000);
    sc.vehicles = uniqueIds((Array.isArray(sc.vehicles) ? sc.vehicles : []).map(normalizeVehicle), 'v');
    const bp = sc.backupPower;
    bp.kind = oneOf(bp.kind, BACKUP_POWER_KINDS, 'none');
    for (const k of ['capacityWh', 'solarW', 'generatorW', 'fuelGal']) bp[k] = num(bp[k]) === null ? null : clamp(num(bp[k]), 0, 1e6);
    bp.keepFridgeCold = bool(bp.keepFridgeCold);
    bp.runRouter = bool(bp.runRouter);
    sc.budgetCap = num(sc.budgetCap) === null ? null : clamp(num(sc.budgetCap), 0, 1e6);

    // Home & contacts
    st.home.extinguishers = (Array.isArray(st.home.extinguishers) ? st.home.extinguishers : [])
      .filter(isObj).map((e) => ({ id: str(e.id, 60) || uid('ex'), location: str(e.location, 200), expires: str(e.expires, 10) }));
    st.home.cash.amount = num(st.home.cash.amount) === null ? null : clamp(num(st.home.cash.amount), 0, 1e6);
    st.contacts.evacRoutes = (Array.isArray(st.contacts.evacRoutes) ? st.contacts.evacRoutes : []).map((x) => str(x, 300)).slice(0, 5);
    while (st.contacts.evacRoutes.length < 2) st.contacts.evacRoutes.push('');

    // Prefs
    st.prefs.units = oneOf(st.prefs.units, ['imperial', 'metric'], 'imperial');
    st.prefs.textScale = oneOf(Number(st.prefs.textScale), [1, 1.15, 1.3], 1);
    st.prefs.calmMode = bool(st.prefs.calmMode);
    st.prefs.chime = st.prefs.chime !== false;

    // Custom
    st.custom.shopItems = uniqueIds((Array.isArray(st.custom.shopItems) ? st.custom.shopItems : []).map(normalizeCustomShopItem), 'c');
    st.custom.gobagItems = uniqueIds((Array.isArray(st.custom.gobagItems) ? st.custom.gobagItems : []).map(normalizeCustomGobagItem), 'cg');

    // Carried v1 fields
    st.shopFilter.tier = oneOf(String(st.shopFilter.tier), ['all', '0', '1', '2', '3'], 'all');
    st.shopFilter.query = str(st.shopFilter.query, 200);
    st.checked = boolMap(r.checked);
    st.gobagChecked = boolMap(r.gobagChecked);
    st.ritualChecked = boolMap(r.ritualChecked);
    st.playbookChecked = boolMap(r.playbookChecked, 80, 200);
    st.buyList = normalizeBuyList(r.buyList);
    st.guideTab = oneOf(st.guideTab, ['A', 'B', 'C', 'D'], 'A');
    st.timers = (Array.isArray(r.timers) ? r.timers : []).filter((t) => isObj(t) && Number.isFinite(Number(t.endAt))).map((t) => ({
      ...t, id: str(t.id, 60) || uid('t'), label: str(t.label, 120), endAt: Number(t.endAt),
      totalSec: num(t.totalSec, 0), alerted: bool(t.alerted)
    }));
    st.doseWeight = clamp(num(st.doseWeight, 26), 1, 200);
    st.doseAge = oneOf(st.doseAge, ['lt3m', '3to5m', '6to23m', '2plus'], '2plus');
    st.doseMemberId = st.doseMemberId ? str(st.doseMemberId, 60) : null;
    st.waterCalc.strength = oneOf(String(st.waterCalc.strength), ['6', '7.5', '8.25'], '6');
    st.waterCalc.gallons = clamp(num(st.waterCalc.gallons, 5), 0.5, 1000);
    return st;
  }

  /* ==================== MIGRATION v1 → v2 ==================== */
  const V1_DEFAULT_MEMBERS = [
    { id: 'm1', name: 'Adult 1', role: 'Adult', weightLb: '', allergies: '', meds: '', tetanus: '', coldChain: '' },
    { id: 'm2', name: 'Toddler', role: 'Child (2.5 yr)', weightLb: '28', allergies: 'Eczema (avoid neomycin/fragrance)', meds: '', tetanus: '', coldChain: '' },
    { id: 'm3', name: 'Infant', role: 'Infant (4 mo)', weightLb: '15', allergies: 'No ibuprofen <6 mo; no honey <12 mo; no plain water <6 mo', meds: 'Vitamin D 400 IU/day', tetanus: '', coldChain: '' }
  ];
  const V1_MEMBER_FIELDS = ['name', 'role', 'weightLb', 'allergies', 'meds', 'tetanus', 'coldChain'];

  function isUntouchedV1Default(vm) {
    const d = V1_DEFAULT_MEMBERS.find((x) => x.id === vm?.id);
    if (!d) return false;
    return V1_MEMBER_FIELDS.every((k) => String(vm[k] ?? '') === String(d[k] ?? ''));
  }

  function parseRole(role) {
    const s = str(role);
    const m = /(\d+(?:\.\d+)?)\s*(mo|mos|month|months|m|yr|yrs|year|years|y)\b/i.exec(s);
    let age = null;
    if (m) {
      const unit = /^m/i.test(m[2]) ? 'months' : 'years';
      age = { value: Number(m[1]), unit };
    }
    let group = 'adult';
    if (/infant|newborn|baby/i.test(s)) group = 'infant';
    else if (/toddler/i.test(s)) group = 'toddler';
    else if (/teen/i.test(s)) group = 'teen';
    else if (/child|kid|son|daughter/i.test(s)) group = 'child';
    else if (/senior|grand|elder|older/i.test(s)) group = 'senior';
    if (age) group = groupFromMonths(age.unit === 'months' ? age.value : age.value * 12);
    return { age, group };
  }

  function migrateMember(vm, today) {
    const role = str(vm.role);
    const allergiesText = str(vm.allergies).trim();
    const medsText = str(vm.meds);
    const coldChainText = str(vm.coldChain).trim();
    const { age, group } = parseRole(role);
    const meds = medsText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => makeMed({ name: line, coldChain: Boolean(coldChainText), notes: coldChainText ? `Cold-chain note: ${coldChainText}` : '' }));
    if (coldChainText && !meds.length) meds.push(makeMed({ name: 'Cold-chain medication', coldChain: true, notes: coldChainText }));
    const mem = makeMember({
      id: str(vm.id, 60) || uid('m'),
      name: str(vm.name, 120),
      age: age ? { ...age, recordedAt: today } : { value: null, unit: 'years', recordedAt: '' },
      ageGroup: group,
      weightLb: num(vm.weightLb),
      tetanusDate: str(vm.tetanus, 60),
      allergies: allergiesText ? [{ name: allergiesText, kind: 'unknown' }] : [],
      conditions: /eczema/i.test(allergiesText) ? ['eczema'] : [],
      meds,
      diapers: group === 'infant' || group === 'toddler' ? 'diapers' : 'none',
      legacy: { role, allergiesText, medsText, coldChainText }
    });
    return mem;
  }

  function migrateV1(v1In, today = todayISO()) {
    const v1 = isObj(v1In) ? v1In : {};
    const notes = [];
    const p = isObj(v1.profile) ? v1.profile : {};
    const household = p.household === 'adults2' ? 'adults2' : 'family4';
    const feeding = ['nursing', 'formula', 'none'].includes(p.feeding) ? p.feeding : (household === 'adults2' ? 'none' : 'nursing');
    const extras = Array.isArray(p.extras) ? p.extras : [];
    const mc = isObj(v1.medCard) ? v1.medCard : {};
    const v1Members = Array.isArray(mc.members) ? mc.members.filter(isObj) : clone(V1_DEFAULT_MEMBERS);

    let members = [];
    for (const vm of v1Members) {
      const untouched = isUntouchedV1Default(vm);
      const mem = migrateMember(vm, today);
      const g = memberGroup(mem, today);
      const isKid = g === 'infant' || g === 'toddler' || g === 'child';
      if (household === 'adults2' && isKid) {
        if (untouched) continue;
        mem.countInPlan = false;
        notes.push(`Kept ${mem.name || 'a child'} on your card, but not counted in your 2-adult plan — tap to include.`);
      }
      if (household === 'family4' && feeding === 'none' && g === 'infant') {
        if (untouched) continue;
        mem.infantFeeding = 'solids';
      }
      if (untouched) mem.placeholder = vm.id === 'm1';
      members.push(mem);
    }

    const counted = () => members.filter((m) => m.countInPlan !== false);
    const groupCount = (gs) => counted().filter((m) => gs.includes(memberGroup(m, today))).length;
    const insertAfterAdults = (mem) => {
      let idx = -1;
      members.forEach((m, i) => { if (['adult', 'senior'].includes(memberGroup(m, today))) idx = i; });
      members.splice(idx + 1, 0, mem);
    };
    while (groupCount(['adult', 'senior']) < 2) {
      const n = groupCount(['adult', 'senior']) + 1;
      insertAfterAdults(makeMember({ name: `Adult ${n}`, ageGroup: 'adult', placeholder: true }));
      notes.push(`Added "Adult ${n}" to match your ${household === 'family4' ? 'family of 4' : '2-adult'} setting.`);
    }
    if (household === 'family4') {
      if (groupCount(['toddler']) < 1) {
        members.push(makeMember({ name: 'Toddler', age: { value: 30, unit: 'months', recordedAt: today }, weightLb: 28, diapers: 'diapers', placeholder: true }));
        notes.push('Added a toddler placeholder to match your family of 4 setting.');
      }
      if (feeding !== 'none' && groupCount(['infant']) < 1) {
        members.push(makeMember({ name: 'Infant', age: { value: 4, unit: 'months', recordedAt: today }, weightLb: 15, diapers: 'diapers', placeholder: true }));
        notes.push('Added an infant placeholder to match your feeding setting.');
      }
      const infants = counted().filter((m) => memberGroup(m, today) === 'infant');
      if (feeding === 'nursing') {
        infants.forEach((m) => { if (!m.infantFeeding) m.infantFeeding = 'breast'; });
        const firstAdult = counted().find((m) => memberGroup(m, today) === 'adult');
        if (firstAdult) firstAdult.care.breastfeeding = true;
      } else if (feeding === 'formula') {
        infants.forEach((m) => { if (!m.infantFeeding) m.infantFeeding = 'formula'; });
      }
    }
    if (!members.length) members = [makeMember({ name: 'Adult 1', placeholder: true })];

    // Scenario
    const hazards = [];
    const extraTopics = [];
    const housing = { type: 'house', hasGarage: true };
    let pets = [];
    if (p.ca !== false) hazards.push('earthquake', 'wildfire_smoke', 'psps');
    const exMap = { cold: 'freeze_cold', hurricane: 'hurricane_flood', tornado: 'tornado', desert: 'extreme_heat', smoke: 'wildfire_smoke' };
    for (const e of extras) {
      if (exMap[e]) hazards.push(exMap[e]);
      else if (e === 'rural') housing.type = 'mobile_rural';
      else if (e === 'apartment') { housing.type = 'apartment'; housing.hasGarage = false; }
      else if (e === 'pets') pets = [makePet({ type: 'dog', count: 1, name: '', placeholder: true })];
      else if (e === 'older') extraTopics.push('older_medical');
      else if (e === 'coldchain') extraTopics.push('coldchain');
    }
    const vk = ['ev_std', 'ev_v2l', 'gas'].includes(p.vehicle) ? p.vehicle : 'ev_std';
    const vehicles = vk === 'gas'
      ? [makeVehicle({ kind: 'gas', label: 'Car' })]
      : [makeVehicle({ kind: vk, label: 'EV 1' }), makeVehicle({ kind: vk, label: 'EV 2' })];

    const contacts = {};
    for (const k of ['pediatrician', 'obDoctor', 'pharmacy', 'insurance', 'outOfStateContact', 'meetupHome', 'meetupNeighborhood', 'meetupOutOfArea']) {
      contacts[k] = str(mc[k], 500);
    }

    const out = {
      schemaVersion: SCHEMA_VERSION,
      createdAt: new Date().toISOString(),
      migration: { from: 'v1', at: new Date().toISOString(), notes },
      view: v1.view,
      onboarding: { completed: true, presetId: null, openSection: null },
      household: { members, pets },
      scenario: {
        durationDays: 14,
        hazards: [...new Set(hazards)],
        regionPreset: p.ca !== false ? 'ca' : null,
        stateAbbr: p.ca !== false ? 'CA' : '',
        extraTopics,
        housing,
        vehicles
      },
      contacts,
      shopFilter: v1.shopFilter, checked: v1.checked, gobagChecked: v1.gobagChecked,
      ritualChecked: v1.ritualChecked, ritualLastDone: v1.ritualLastDone,
      guideTab: v1.guideTab, guideQuery: v1.guideQuery, timers: v1.timers,
      doseWeight: v1.doseWeight, doseAge: v1.doseAge, waterCalc: v1.waterCalc
    };
    return normalize(out);
  }

  const looksLikeV1 = (o) => isObj(o) && !o.schemaVersion && (isObj(o.profile) || isObj(o.medCard) || isObj(o.checked));

  /* ==================== STORAGE ==================== */
  function getStorage(storage) {
    if (storage) return storage;
    try { return root.localStorage || null; } catch (e) { return null; }
  }

  function loadState(storage, today = todayISO()) {
    const s = getStorage(storage);
    const fresh = () => {
      const st = normalize({});
      st.createdAt = new Date().toISOString();
      return st;
    };
    if (!s) return fresh();
    try {
      const raw2 = s.getItem(STORAGE_KEY);
      if (raw2) return normalize(JSON.parse(raw2));
    } catch (e) { /* fall through to v1 / defaults */ }
    try {
      const raw1 = s.getItem(V1_STORAGE_KEY);
      if (raw1) {
        const st = migrateV1(JSON.parse(raw1), today);
        saveState(st, s); // v1 key intentionally left untouched (rollback-safe)
        return st;
      }
    } catch (e) { /* corrupt v1 → defaults */ }
    return fresh();
  }

  function saveState(st, storage) {
    const s = getStorage(storage);
    if (!s || !st) return false;
    try {
      st.updatedAt = new Date().toISOString();
      if (!st.createdAt) st.createdAt = st.updatedAt;
      s.setItem(STORAGE_KEY, JSON.stringify(st));
      return true;
    } catch (e) {
      return false;
    }
  }

  let pendingSave = null;
  let pendingTimer = null;
  function flushSave() {
    if (pendingTimer) clearTimeout(pendingTimer);
    pendingTimer = null;
    if (!pendingSave) return false;
    const { st, storage } = pendingSave;
    pendingSave = null;
    return saveState(st, storage);
  }
  function scheduleSave(st, storage, delayMs = 250) {
    pendingSave = { st, storage };
    if (pendingTimer) clearTimeout(pendingTimer);
    pendingTimer = setTimeout(flushSave, delayMs);
    return true;
  }
  try {
    if (typeof root.addEventListener === 'function') {
      root.addEventListener('pagehide', flushSave);
      if (root.document && typeof root.document.addEventListener === 'function') {
        root.document.addEventListener('visibilitychange', () => { if (root.document.visibilityState === 'hidden') flushSave(); });
      }
    }
  } catch (e) { /* non-browser */ }

  function resetAll(storage, { includeIntel = true } = {}) {
    const s = getStorage(storage);
    if (pendingTimer) clearTimeout(pendingTimer);
    pendingSave = null;
    pendingTimer = null;
    if (s) {
      try {
        s.removeItem(STORAGE_KEY);
        s.removeItem(V1_STORAGE_KEY);
        if (includeIntel) s.removeItem(INTEL_STORAGE_KEY);
      } catch (e) { /* ignore */ }
    }
    const st = normalize({});
    st.createdAt = new Date().toISOString();
    return st;
  }

  function stripMedical(st) {
    const out = clone(st);
    const scrub = (m) => {
      m.meds = []; m.allergies = []; m.conditions = []; m.devices = [];
      m.bloodType = ''; m.tetanusDate = ''; m.legacy = null; m.notes = '';
      m.care = { ...m.care, pregnant: false, dueDate: '', postpartum: false, birthDate: '' };
    };
    (out.household?.members || []).forEach(scrub);
    (out.household?.pets || []).forEach((p) => { p.meds = []; });
    if (out.buyList) out.buyList.customNote = '';
    return out;
  }

  function exportBundle(state, intel, { includeMedical = true } = {}) {
    const st = normalize(state);
    return {
      app: 'outage-prep-kit',
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      medicalIncluded: Boolean(includeMedical),
      state: includeMedical ? st : stripMedical(st),
      intel: isObj(intel) ? clone(intel) : null
    };
  }

  function importBundle(rawJson, today = todayISO()) {
    let parsed = rawJson;
    if (typeof rawJson === 'string') parsed = JSON.parse(rawJson); // throws SyntaxError on bad JSON
    if (!isObj(parsed)) throw new Error('Invalid backup format');
    const body = isObj(parsed.state) ? parsed.state : parsed;
    if (!isObj(body)) throw new Error('Invalid backup format');
    let state;
    let from;
    if (Number(body.schemaVersion) === SCHEMA_VERSION) { state = normalize(body); from = 'v2'; }
    else if (looksLikeV1(body)) { state = migrateV1(body, today); from = 'v1'; }
    else if (body.schemaVersion && Number(body.schemaVersion) > SCHEMA_VERSION) throw new Error('Backup is from a newer app version');
    else throw new Error('Unrecognized backup contents');
    return { state, intel: isObj(parsed.intel) ? parsed.intel : null, from };
  }

  /* ==================== HOUSEHOLD PROFILE ==================== */
  function groupFromMonths(mo) {
    if (mo < 12) return 'infant';
    if (mo < 48) return 'toddler';
    if (mo < 156) return 'child';
    if (mo < 216) return 'teen';
    if (mo < 780) return 'adult';
    return 'senior';
  }
  function ageInMonths(m, today = todayISO()) {
    const v = num(m?.age?.value);
    if (v === null || v < 0) return null;
    let months = m.age.unit === 'months' ? v : v * 12;
    const d = m.age.recordedAt ? daysBetween(m.age.recordedAt, today) : null;
    if (d && d > 0) months += d / 30.4375;
    return months;
  }
  function memberGroup(m, today = todayISO()) {
    const mo = ageInMonths(m, today);
    return mo === null ? oneOf(m?.ageGroup, AGE_GROUP_KEYS, 'adult') : groupFromMonths(mo);
  }
  function memberMonths(m, today = todayISO()) {
    const mo = ageInMonths(m, today);
    if (mo !== null) return mo;
    return AGE_GROUPS.find((g) => g.key === memberGroup(m, today)).defaultMonths;
  }
  const GROUP_LABEL = { infant: 'Infant', toddler: 'Toddler', child: 'Child', teen: 'Teen', adult: 'Adult', senior: 'Older adult' };
  function displayName(m, idx = 0, today = todayISO()) {
    return (m?.name || '').trim() || `${GROUP_LABEL[memberGroup(m, today)]} ${idx + 1}`;
  }
  function formatAge(months) {
    if (months === null || months === undefined) return '';
    if (months < 24) return `${Math.max(0, Math.floor(months))} mo`;
    return `${Math.floor(months / 12)} y`;
  }

  function deviceWh(dev) {
    const preset = DEVICE_BY_KEY[dev.type] || DEVICE_BY_KEY.other;
    if (dev.type === 'hearing_aids' && !/recharg/i.test(dev.battery || '')) return { lo: 0, hi: 0 };
    if (num(dev.watts) !== null && num(dev.hoursPerDay) !== null) {
      const wh = dev.watts * dev.hoursPerDay;
      return { lo: wh, hi: wh };
    }
    if (dev.humidifier && preset.humidWhLo) return { lo: preset.humidWhLo, hi: preset.humidWhHi };
    return { lo: preset.whLo || 0, hi: preset.whHi || 0 };
  }

  const POWERED_KEYS = ['cpap', 'bipap', 'oxygen_concentrator', 'nebulizer', 'power_wheelchair', 'feeding_pump', 'suction'];

  function deriveProfile(state, intel, today = todayISO()) {
    const st = isObj(state) && state.schemaVersion === SCHEMA_VERSION ? state : normalize(state);
    const sc = st.scenario;
    const all = st.household.members;
    const counted = all.filter((m) => m.countInPlan !== false);
    const P = { today };
    P.D = clamp(Math.round(num(sc.durationDays, 14)), 1, 90);
    P.members = counted.map((m, i) => {
      const months = memberMonths(m, today);
      return {
        id: m.id, ref: m, name: displayName(m, all.indexOf(m), today), months,
        ageKnown: ageInMonths(m, today) !== null,
        group: memberGroup(m, today), gender: m.gender, weightLb: m.weightLb
      };
    });
    P.allMembers = all;
    P.people = P.members.length;
    P.counts = { infant: 0, toddler: 0, child: 0, teen: 0, adult: 0, senior: 0 };
    for (const pm of P.members) P.counts[pm.group]++;
    P.hasInfant = P.counts.infant > 0;
    P.hasToddler = P.counts.toddler > 0;
    P.hasKids = P.counts.infant + P.counts.toddler + P.counts.child > 0;
    P.kidsUnder5 = P.members.filter((x) => x.months < 60).length;
    P.under3 = P.members.filter((x) => x.months < 36).length;
    P.kids2to12 = P.members.filter((x) => x.months >= 24 && x.months < 156).length;
    P.adultsTeens = P.members.filter((x) => x.months >= 156).length;
    P.phoneUsers = P.members.filter((x) => x.months >= 144).length;
    P.ageFourPlus = P.members.filter((x) => x.months >= 48).length;

    const care = (k) => P.members.filter((x) => x.ref.care[k]);
    P.breastfeedingCount = care('breastfeeding').length;
    P.breastInfants = P.members.filter((x) => x.months < 12 && ['breast', 'combo'].includes(x.ref.infantFeeding));
    P.formulaInfants = P.members.filter((x) => x.months < 12 && ['formula', 'combo'].includes(x.ref.infantFeeding));
    P.hasBreastfeeding = P.breastfeedingCount > 0 || P.breastInfants.length > 0;
    P.hasFormula = P.formulaInfants.length > 0;
    P.pregnantMembers = care('pregnant');
    P.pregnantCount = P.pregnantMembers.length;
    P.postpartumCount = P.members.filter((x) => {
      if (x.ref.care.postpartum) return true;
      const d = x.ref.care.birthDate ? daysBetween(x.ref.care.birthDate, today) : null;
      return d !== null && d >= 0 && d <= 42;
    }).length;
    P.dueInWindow = P.pregnantMembers.some((x) => {
      const d = x.ref.care.dueDate ? daysBetween(today, x.ref.care.dueDate) : null;
      return d !== null && d <= P.D + 14;
    });
    P.menstruatingCount = care('menstruating').length;
    P.womensHealthCount = P.members.filter((x) => ['menstruating', 'pregnant', 'postpartum', 'breastfeeding'].some((k) => x.ref.care[k])).length;
    P.incontinentCount = care('incontinence').length;
    P.diaperKids = P.members.filter((x) => x.months < 60 && (x.ref.diapers !== 'none' || x.months < 12));

    P.conditions = new Set(P.members.flatMap((x) => x.ref.conditions));
    P.diets = new Set(P.members.flatMap((x) => x.ref.diet));
    P.severeAllergyMembers = P.members.filter((x) => x.ref.allergies.some((a) => a.severity === 'anaphylaxis'));
    P.devices = P.members.flatMap((x) => x.ref.devices.map((d) => {
      const wh = deviceWh(d);
      return { memberId: x.id, memberName: x.name, type: d.type, label: (DEVICE_BY_KEY[d.type] || {}).label || d.type, whLo: wh.lo, whHi: wh.hi, flag: (DEVICE_BY_KEY[d.type] || {}).flag || null, ref: d };
    }));
    P.hasPoweredDevice = P.devices.some((d) => POWERED_KEYS.includes(d.type));
    P.hasO2Concentrator = P.devices.some((d) => d.type === 'oxygen_concentrator');
    P.hasPowerChair = P.devices.some((d) => d.type === 'power_wheelchair');
    P.mobilityMembers = P.members.filter((x) => x.ref.mobility.length);
    P.hasMobility = P.mobilityMembers.length > 0;
    P.cannotCarry = P.members.some((x) => x.ref.mobility.includes('cannot_carry_20lb'));
    P.sensoryMembers = P.members.filter((x) => x.ref.sensory.length);
    P.hasSensory = P.sensoryMembers.length > 0;

    P.meds = P.members.flatMap((x) => x.ref.meds.map((med) => ({ owner: 'member', ownerId: x.id, ownerName: x.name, med })));
    P.pets = st.household.pets;
    P.petMeds = P.pets.flatMap((p) => p.meds.map((med) => ({ owner: 'pet', ownerId: p.id, ownerName: p.name || p.type, med })));
    P.coldChainMeds = [...P.meds, ...P.petMeds].filter((x) => x.med.coldChain);
    const topics = new Set(sc.extraTopics);
    P.hasColdChain = P.coldChainMeds.length > 0 || topics.has('coldchain');
    P.olderMedical = P.counts.senior > 0 || P.hasPoweredDevice || P.hasMobility || P.incontinentCount > 0 || topics.has('older_medical');
    P.petCounts = { dog: 0, cat: 0, other: 0, total: 0 };
    for (const p of P.pets) {
      const k = p.type === 'dog' || p.type === 'cat' ? p.type : 'other';
      P.petCounts[k] += p.count;
      P.petCounts.total += p.count;
    }
    P.hasPets = P.petCounts.total > 0 || topics.has('pets');

    P.hazards = [...sc.hazards];
    P.H = new Set(sc.hazards);
    P.stateAbbr = (sc.stateAbbr || intel?.place?.stateAbbr || '').toUpperCase();
    P.isCA = sc.regionPreset === 'ca' || P.stateAbbr === 'CA';
    P.housing = sc.housing;
    P.apartment = sc.housing.type === 'apartment';
    P.floors = sc.housing.floors;
    P.elevatorDependent = sc.housing.elevatorDependent;
    P.hasGasAppliance = ['gas', 'propane'].includes(sc.heatingFuel) || ['gas', 'propane'].includes(sc.cookingFuel);
    P.waterSource = sc.waterSource;
    P.well = sc.waterSource === 'well';
    const elev = num(sc.elevationFtManual) !== null ? num(sc.elevationFtManual) : num(intel?.place?.elevationFt);
    P.elevationFt = elev;
    P.highAltitude = elev !== null && elev >= 5000;
    P.vehicles = sc.vehicles;
    P.evCount = sc.vehicles.filter((v) => ['ev_std', 'ev_v2l', 'phev'].includes(v.kind)).length;
    P.hasEV = P.evCount > 0;
    P.hasV2L = sc.vehicles.some((v) => v.kind === 'ev_v2l');
    P.hasGasVehicle = sc.vehicles.some((v) => ['gas', 'hybrid', 'phev'].includes(v.kind));
    P.noVehicle = sc.vehicles.length === 0;
    P.backupPower = sc.backupPower;
    P.frioOwned = Boolean(st.checked['t3-22']);
    P.zip = intel?.zip || '';

    P.water = calcWater(P);
    P.calories = calcCalories(P);
    P.consumables = calcConsumables(P);
    P.power = calcPower(P);
    return P;
  }

  /* ==================== WATER ==================== */
  function petWaterPerDay(p) {
    const w = num(p.weightLb);
    let each;
    switch (p.type) {
      case 'dog': each = w === null ? 0.5 : (w < 25 ? 0.25 : (w <= 60 ? 0.5 : 1.0)); break;
      case 'cat': each = 0.1; break;
      case 'bird': case 'small_mammal': case 'reptile': each = 0.05; break;
      case 'fish': each = 0; break;
      case 'horse': each = 10; break;
      default: each = 0.1;
    }
    return each * p.count;
  }

  function calcWater(P) {
    const heat = P.H.has('extreme_heat') ? 2 : 1;
    const adders = 0.25 * (P.breastfeedingCount + P.pregnantCount + P.formulaInfants.length);
    const humanPerDay = (P.people * 1.0 + adders) * heat;
    const petPerDay = P.pets.reduce((s, p) => s + petWaterPerDay(p), 0);
    const perDay = humanPerDay + petPerDay;
    const targetGal = ceilTol(perDay * P.D);
    const bufferGal = Math.max(targetGal, ceilTol(perDay * P.D * 1.07));
    const basePerDay = P.people * heat;
    const blockAGal = Math.min(targetGal, Math.max(28, 7 * basePerDay));
    const blockAJugs = Math.max(1, ceilTol(blockAGal / 7));
    const blockBGal = Math.max(0, targetGal - blockAJugs * 7);
    const blockBCases = blockBGal > 0 ? Math.max(1, ceilTol(blockBGal / 5.28, 0.1)) : 0;
    const blockBJugs = blockBGal > 0 ? Math.max(1, ceilTol(blockBGal / 7, 0.1)) : 0;
    const lines = [
      `${plural(P.people, 'person', 'people')} × 1 gal/day (Ready.gov drinking + basic hygiene)`
    ];
    if (adders) lines.push(`+ ${adders} gal/day for nursing, pregnancy, or formula mixing`);
    if (heat === 2) lines.push('× 2 for extreme heat (Ready.gov hot-climate rule)');
    if (petPerDay) lines.push(`+ ${Math.round(petPerDay * 100) / 100} gal/day for pets`);
    lines.push(`× ${P.D} days = ${targetGal} gal (≈${bufferGal} gal with a 7% buffer)`);
    const notes = [];
    if (P.well) notes.push('Well water: the pump stops in a blackout — also store ~1 gal/person/day for flushing, or fill the tub.');
    if (P.pets.some((p) => p.type === 'horse')) notes.push('Horses/livestock need ~10+ gal/day each — plan livestock water separately.');
    notes.push('Fill the bathtub (or a WaterBOB) for flushing when an outage is forecast.');
    return { perDay: Math.round(perDay * 100) / 100, humanPerDay, petPerDay, targetGal, bufferGal, blockAGal, blockAJugs, blockBGal, blockBCases, blockBJugs, heatMultiplier: heat, lines, notes };
  }

  /* ==================== CALORIES ==================== */
  function kcalRange(pm, today) {
    const mo = pm.months;
    const g = pm.gender;
    const pick = (f, m, u) => (g === 'female' ? f : g === 'male' ? m : u);
    let r;
    if (mo < 6) r = [0, 0];
    else if (mo < 12) r = [150, 250];
    else if (mo < 48) r = [1000, 1400];
    else if (mo < 108) r = pick([1200, 1600], [1200, 1800], [1200, 1700]);
    else if (mo < 156) r = pick([1600, 2000], [1800, 2200], [1700, 2100]);
    else if (mo < 216) r = pick([1800, 2400], [2200, 3000], [2000, 2700]);
    else if (mo < 780) r = pick([1800, 2200], [2200, 2800], [2000, 2400]);
    else r = pick([1600, 2000], [2000, 2400], [1800, 2200]);
    r = [...r];
    const c = pm.ref.care;
    if (c.pregnant) {
      const toDue = c.dueDate ? daysBetween(today, c.dueDate) : null;
      if (toDue === null) { r[0] += 340; r[1] += 450; }
      else {
        const gestWeeks = 40 - toDue / 7;
        const add = gestWeeks < 14 ? 0 : (gestWeeks < 28 ? 340 : 450);
        r[0] += add; r[1] += add;
      }
    }
    if (c.breastfeeding) { r[0] += 400; r[1] += 500; }
    return r;
  }

  function calcCalories(P) {
    const cold = (P.H.has('freeze_cold') || P.H.has('winter_storm')) && !P.H.has('extreme_heat') ? 1.1 : 1;
    const perMember = P.members.map((pm) => {
      const [lo, hi] = kcalRange(pm, P.today);
      return { id: pm.id, name: pm.name, lo: Math.round(lo * cold), hi: Math.round(hi * cold) };
    });
    const perDayLo = perMember.reduce((s, x) => s + x.lo, 0);
    const perDayHi = perMember.reduce((s, x) => s + x.hi, 0);
    const lines = [
      'Daily needs by age & sex (US Dietary Guidelines ranges)',
      ...perMember.filter((x) => x.hi > 0).map((x) => `${x.name}: ${x.lo.toLocaleString('en-US')}–${x.hi.toLocaleString('en-US')} kcal`)
    ];
    if (P.breastfeedingCount) lines.push('Includes +400–500 kcal/day for nursing (DGA baseline +330–400, buffered for outage stress)');
    if (P.pregnantCount) lines.push('Includes +340–450 kcal/day for pregnancy');
    if (cold > 1) lines.push('× 1.1 for cold weather');
    if (P.hasInfant) lines.push('Babies under 6 months: breast milk or formula only (counted separately)');
    lines.push(`× ${P.D} days`);
    return { perDayLo, perDayHi, perDayMid: (perDayLo + perDayHi) / 2, totalLo: perDayLo * P.D, totalHi: perDayHi * P.D, coldMultiplier: cold, perMember, lines };
  }

  /* ==================== CONSUMABLES ==================== */
  function formulaOzPerDay(pm) {
    const w = num(pm.weightLb);
    const base = w === null ? 32 : 2.5 * w;
    const min = pm.months >= 6 ? 24 : 0;
    const oz = clamp(base, min, 32);
    return pm.ref.infantFeeding === 'combo' ? oz * 0.5 : oz;
  }
  function diapersPerDay(pm) {
    if (pm.ref.diapers === 'overnight') return 2;
    const mo = pm.months;
    if (mo < 1) return 12;
    if (mo < 6) return 10;
    if (mo < 12) return 8;
    if (mo < 24) return 7;
    if (mo < 36) return 6;
    return 5;
  }
  function dogFoodLbPerDay(weightLb) {
    const lb = num(weightLb) === null ? 40 : weightLb;
    const kg = lb / 2.2;
    return (1.6 * 70 * Math.pow(kg, 0.75)) / 1600;
  }

  function calcConsumables(P) {
    const D = P.D;
    const formula = P.formulaInfants.map((pm) => {
      const ozPerDay = formulaOzPerDay(pm);
      return { memberId: pm.id, name: pm.name, ozPerDay, totalOz: Math.round(ozPerDay * D), bottles8oz: Math.ceil((ozPerDay * D) / 8) };
    });
    const rtfInsurance = P.breastInfants.map((pm) => {
      const ozPerDay = clamp(num(pm.weightLb) === null ? 32 : 2.5 * pm.weightLb, pm.months >= 6 ? 24 : 0, 32);
      const lo = ozPerDay * Math.min(3, D);
      const hi = ozPerDay * Math.min(5, D);
      return { memberId: pm.id, name: pm.name, ozPerDay, ozLo: Math.round(lo), ozHi: Math.round(hi), bottlesLo: Math.ceil(lo / 8), bottlesHi: Math.ceil(hi / 8) };
    });
    const diaperKids = P.diaperKids.map((pm) => {
      const perDay = diapersPerDay(pm);
      const count = Math.max(Math.ceil(perDay * D), roundTo(perDay * D * 1.1, 25));
      return { memberId: pm.id, name: pm.name, perDay, count };
    });
    const totalDiapers = diaperKids.reduce((s, x) => s + x.count, 0);
    const wipes = totalDiapers ? Math.max(80, roundTo(totalDiapers * 2, 50)) : 0;
    const incontinence = P.incontinentCount ? {
      people: P.incontinentCount, briefs: P.incontinentCount * Math.ceil(6 * D * 1.1), bedPads: P.incontinentCount * Math.ceil(D / 2)
    } : null;
    const cycles = D <= 7 ? 1 : Math.ceil(D / 28) + 1;
    const menstrual = { people: P.menstruatingCount, cycles, products: P.menstruatingCount * cycles * 25 };
    const postpartum = { needed: P.postpartumCount > 0 || P.dueInWindow, heavyPads: 48, disposableUnderwear: 10 };
    const masks = {
      n95Packs: P.adultsTeens ? Math.max(1, Math.ceil((P.adultsTeens / 2) * (D / 14))) : 0,
      kf94Packs: P.kids2to12 ? Math.max(1, Math.ceil(P.kids2to12 * (D / 14))) : 0
    };
    const hearingBatteries = P.devices
      .filter((d) => d.type === 'hearing_aids' && !/recharg/i.test(d.ref.battery || ''))
      .map((d) => ({ memberId: d.memberId, name: d.memberName, count: 2 * Math.ceil(D / 5) }));
    const cashTarget = clamp(roundTo(P.people * (50 * Math.min(D, 3) + 20 * Math.max(0, D - 3)), 50), 300, 2000);
    const pets = P.pets.map((p) => {
      let foodLbPerDay = null;
      if (p.type === 'dog') foodLbPerDay = dogFoodLbPerDay(p.weightLb) * p.count;
      else if (p.type === 'cat') foodLbPerDay = 0.15 * p.count;
      return {
        petId: p.id, name: p.name || (p.type === 'small_mammal' ? 'Small pet' : p.type[0].toUpperCase() + p.type.slice(1)), type: p.type, count: p.count,
        foodLbPerDay: foodLbPerDay === null ? null : Math.round(foodLbPerDay * 100) / 100,
        foodLbTotal: foodLbPerDay === null ? null : Math.ceil(foodLbPerDay * D * 1.1),
        waterGalPerDay: Math.round(petWaterPerDay(p) * 100) / 100
      };
    });
    return {
      formula, formulaTotalOz: formula.reduce((s, f) => s + f.totalOz, 0), rtfInsurance,
      diapers: { perChild: diaperKids, total: totalDiapers, wipes },
      incontinence, menstrual, postpartum, masks, hearingBatteries, cashTarget, pets
    };
  }

  /* ==================== POWER ==================== */
  function calcPower(P) {
    const half = Math.ceil(P.people / 2);
    const fans = P.H.has('extreme_heat') ? 50 * half : 0;
    const kids = (P.hasInfant || P.hasToddler) ? 50 : 0;
    const base = 15 * P.phoneUsers + 20 + 5 * half + 2 + 15 * P.adultsTeens + kids + fans;
    const devLo = P.devices.reduce((s, d) => s + d.whLo, 0);
    const devHi = P.devices.reduce((s, d) => s + d.whHi, 0);
    const optionals = [];
    const extras = []; // shown separately ("+ HEPA"), not part of the essentials total
    const bp = P.backupPower || {};
    if (P.H.has('wildfire_smoke')) extras.push({ key: 'hepa', label: 'HEPA purifier (clean-air room)', lo: 200, hi: 500 });
    if (bp.keepFridgeCold) optionals.push({ key: 'fridge', label: 'Keep fridge cold', lo: 1000, hi: 1800 });
    if (P.hasColdChain && !P.frioOwned && !bp.keepFridgeCold) optionals.push({ key: 'medcooler', label: '12 V compressor cooler for cold-chain meds', lo: 300, hi: 450 });
    if (bp.runRouter) optionals.push({ key: 'router', label: 'Wi-Fi router / modem', lo: 240, hi: 240 });
    const optLo = optionals.reduce((s, o) => s + o.lo, 0);
    const optHi = optionals.reduce((s, o) => s + o.hi, 0);
    const lo = Math.round((base + devLo + optLo) * 1.15);
    const hi = Math.round((base * 1.5 + devHi + optHi) * 1.15);
    const loWithExtras = lo + Math.round(extras.reduce((t, o) => t + o.lo, 0) * 1.15);
    const hiWithExtras = hi + Math.round(extras.reduce((t, o) => t + o.hi, 0) * 1.15);
    const bridgeDays = Math.min(P.D, 3);
    const recommendedWh = Math.ceil((hi * bridgeDays) / 0.85 / 100) * 100;
    const recommendedSolarW = Math.ceil(hi / 2.25 / 100) * 100;
    const solarWhDay = (num(bp.solarW) || 0) * 3 * 0.75;
    const cap = num(bp.capacityWh) || 0;
    let autonomyDays = 0;
    if (cap > 0) {
      const net = hi - solarWhDay;
      autonomyDays = net <= 0 ? Infinity : Math.round((cap * 0.85 / net) * 10) / 10;
    }
    const generator = ['generator_portable', 'generator_standby'].includes(bp.kind);
    let deviceNightsCovered = null;
    if (devHi > 0) {
      if (P.hasV2L || generator) deviceNightsCovered = Infinity;
      else deviceNightsCovered = cap > 0 ? Math.round((cap * 0.85 / devHi) * 10) / 10 : 0;
    }
    let evDays = null;
    if (P.hasV2L) {
      const v = P.vehicles.find((x) => x.kind === 'ev_v2l');
      const kwh = num(v?.batteryKWh) || 60;
      const fridge = bp.keepFridgeCold ? 0 : 1400;
      evDays = Math.round(((kwh * 1000 * 0.6) / (hi + fridge)) * 10) / 10;
    }
    const flags = [];
    if (P.hasO2Concentrator) flags.push('o2');
    if (P.hasPowerChair) flags.push('powerchair');
    const lines = [
      `Phones, lights & radio: ~${Math.round(base - kids - fans)} Wh/day`,
      kids ? 'Baby monitor / sound machine / night light: ~50 Wh/day' : null,
      fans ? `USB fans for hot nights: ~${fans} Wh/day` : null,
      ...P.devices.filter((d) => d.whHi > 0).map((d) => `${d.label} (${d.memberName}): ${d.whLo}–${d.whHi} Wh/day`),
      ...optionals.map((o) => `${o.label}: ${o.lo}–${o.hi} Wh/day`),
      '× 1.15 for inverter & charging losses',
      ...extras.map((o) => `Optional: + ${o.label} ${o.lo}–${o.hi} Wh/day`)
    ].filter(Boolean);
    return {
      baseWh: base, devicesWhLo: devLo, devicesWhHi: devHi, optionals, extras, lo, hi, loWithExtras, hiWithExtras,
      recommendedWh, recommendedSolarW, solarWhDay, autonomyDays, deviceNightsCovered, evDays,
      fitsTier1Station: hi <= 430, flags, lines
    };
  }

  /* ==================== ALERTS ==================== */
  function medDaysNow(med, today) {
    const s = med.supply || {};
    let days = null;
    if (s.mode === 'count') {
      const daily = (num(med.unitsPerDose, 1) || 0) * (num(med.timesPerDay, 1) || 0);
      if (num(s.unitsOnHand) !== null && daily > 0) days = Math.floor(s.unitsOnHand / daily);
    } else if (num(s.days) !== null) days = s.days;
    if (days === null) return null;
    const elapsed = s.asOf ? daysBetween(s.asOf, today) : 0;
    return days - Math.max(0, elapsed || 0);
  }

  function calcAlerts(state, P, intel, today = todayISO(), env = {}) {
    const st = isObj(state) ? state : normalize({});
    const out = [];
    const D = P.D;
    const activeRefrigeration = P.hasV2L || (num(P.backupPower?.capacityWh) || 0) >= 450
      || ['generator_portable', 'generator_standby', 'solar_battery'].includes(P.backupPower?.kind);
    const heatProtection = Boolean(st.checked?.['t3-22']) || activeRefrigeration;
    const todayT = parseISODate(today);
    for (const x of [...P.meds, ...P.petMeds]) {
      const { med } = x;
      const label = med.name || 'A medication';
      const who = x.ownerName;
      const action = { type: x.owner === 'pet' ? 'editPet' : 'editMember', target: x.ownerId, medId: med.id };
      if (!med.prn) {
        const daysNow = medDaysNow(med, today);
        if (daysNow === null) {
          if (med.critical) out.push({ id: `supply-unknown-${med.id}`, level: 'amber', kind: 'supply', critical: true, memberId: x.ownerId, medId: med.id, title: `How much ${label} is on hand?`, detail: `Add the days of ${label} ${who} has left so we can check it covers your ${D}-day plan.`, action });
        } else if (daysNow < D) {
          out.push({ id: `supply-${med.id}`, level: 'red', kind: 'supply', critical: med.critical, memberId: x.ownerId, medId: med.id, daysOnHand: daysNow, shortfallDays: D - daysNow, title: `${label} runs out before your plan ends`, detail: `${who} has about ${Math.max(0, daysNow)} days left — ${D - Math.max(0, daysNow)} days short of your ${D}-day plan. Ask for an early refill (disaster "refill too soon" overrides exist).`, action });
        } else if (daysNow < D + 7 || (med.critical && daysNow < 30)) {
          out.push({ id: `supply-${med.id}`, level: 'amber', kind: 'supply', critical: med.critical, memberId: x.ownerId, medId: med.id, daysOnHand: daysNow, title: `${label}: thin buffer`, detail: `${who} has about ${daysNow} days. Aim for at least 30 days on hand (Tier 0: Rx buffer).`, action });
        }
      } else if (med.expires) {
        const exp = monthEndUTC(med.expires);
        if (exp !== null && todayT !== null && exp < todayT + D * 86400000) {
          out.push({ id: `expiry-${med.id}`, level: exp < todayT ? 'red' : 'amber', kind: 'expiry', critical: med.critical, memberId: x.ownerId, medId: med.id, title: `${label} ${exp < todayT ? 'has expired' : 'expires soon'}`, detail: `${who}'s ${label} ${exp < todayT ? 'expired' : 'expires'} ${med.expires}. Replace it before an emergency.`, action });
        }
      }
      if (med.coldChain) {
        if (num(med.roomTempLimitDays) === null) {
          out.push({ id: `cold-unknown-${med.id}`, level: 'amber', kind: 'coldchain', critical: med.critical, memberId: x.ownerId, medId: med.id, title: `${label}: add its room-temperature limit`, detail: 'Check the label for how many days it can stay unrefrigerated, so we can warn you in a long outage.', action });
        } else if (med.roomTempLimitDays < D && !activeRefrigeration) {
          const frioCaveat = st.checked?.['t3-22']
            ? ' Your Frio evaporative wallet protects against heat spikes in dry/moderate air, but does NOT refrigerate to 36–46°F or extend this room-temp clock.'
            : ' Note: an evaporative Frio wallet protects against heat spikes, not 36–46°F refrigeration.';
          out.push({ id: `cold-${med.id}`, level: 'red', kind: 'coldchain', critical: med.critical, memberId: x.ownerId, medId: med.id, title: `${label} won't last a ${D}-day outage without 36–46°F cooling`, detail: `Once unrefrigerated, ${label} lasts about ${med.roomTempLimitDays} days at room temperature${med.roomTempMaxF ? ` (≤${med.roomTempMaxF}°F)` : ''}. Plan active 36–46°F refrigeration (12 V compressor cooler on a power station/V2L, or insulated cooler + indirect ice packs + min/max thermometer).${frioCaveat}`, action: { type: 'openItem', target: 't3-22' } });
        } else if ((P.H.has('extreme_heat') || P.H.has('psps')) && !heatProtection) {
          out.push({ id: `cold-heat-${med.id}`, level: 'amber', kind: 'coldchain', critical: med.critical, memberId: x.ownerId, medId: med.id, title: `Protect ${label} from outage heat spikes${med.roomTempMaxF ? ` (>${med.roomTempMaxF}°F)` : ''}`, detail: `Even within its ${med.roomTempLimitDays}-day room-temp window, hot outage rooms can ruin ${label}${med.roomTempMaxF ? ` above ${med.roomTempMaxF}°F` : ''}. Use an evaporative Frio wallet (dry/moderate air only; ineffective >80% humidity), insulated cooler + indirect ice packs, or a 12 V cooler.`, action: { type: 'openItem', target: 't3-22' } });
        }
      }
    }
    for (const pm of P.severeAllergyMembers) {
      const hasEpi = pm.ref.allergies.some((a) => a.epinephrine) || pm.ref.meds.some((m) => /epi|auvi|adrenaclick|neffy/i.test(m.name));
      if (!hasEpi) out.push({ id: `epi-${pm.id}`, level: 'amber', kind: 'epi', memberId: pm.id, title: `${pm.name}: no epinephrine listed`, detail: 'For a life-threatening allergy, keep two epinephrine doses (auto-injectors or neffy nasal spray) on hand and in the Go-Bag.', action: { type: 'editMember', target: pm.id } });
    }
    const pw = P.power;
    if (P.hasO2Concentrator) out.push({ id: 'o2', level: 'red', kind: 'o2', title: 'Oxygen concentrator needs a backup plan', detail: 'A home concentrator uses ~7 kWh/day — far beyond a portable power station. Keep spare oxygen cylinders, save your supplier\'s 24-hour line, enroll in your utility\'s medical program, and decide when you will leave for power.', action: { type: 'openSection', target: 'people' } });
    if (P.hasPowerChair) out.push({ id: 'powerchair', level: 'red', kind: 'powerchair', title: 'Power wheelchair charging plan', detail: 'A wheelchair battery needs 300–1,200 Wh per charge. Plan where you can charge (EV, generator, cooling center) or keep a manual chair.', action: { type: 'openSection', target: 'power' } });
    if (pw.devicesWhHi > 0 && pw.deviceNightsCovered !== null && pw.deviceNightsCovered < Math.min(D, 3) && !P.hasO2Concentrator) {
      const names = P.devices.filter((d) => d.whHi > 0).map((d) => d.label).join(', ');
      out.push({ id: 'device-power', level: 'red', kind: 'power', title: `Backup power for ${names}`, detail: `These devices need about ${pw.devicesWhLo}–${pw.devicesWhHi} Wh per day. Your current backup covers ${pw.deviceNightsCovered} nights; aim for at least ${Math.min(D, 3)}.`, action: { type: 'openSection', target: 'power' } });
    }
    if (P.noVehicle && !str(st.contacts?.evacRide).trim()) out.push({ id: 'evac-ride', level: 'amber', kind: 'evac', title: 'No car: who will drive you out?', detail: 'Name a neighbor or friend for evacuations, and register for your county\'s evacuation assistance or paratransit.', action: { type: 'openSection', target: 'contacts' } });
    if (P.elevatorDependent || (P.apartment && P.hasMobility)) out.push({ id: 'evac-stairs', level: 'amber', kind: 'evac', title: 'Elevators stop in a blackout', detail: 'Tell your building manager who needs help on stairs, plan to shelter in place, and consider an evacuation chair.', action: { type: 'openSection', target: 'home' } });
    if (P.hasSensory) out.push({ id: 'alerts-sensory', level: 'info', kind: 'sensory', title: 'Make sure everyone gets the alert', detail: 'Use vibrating / strobe alarms for deaf or hard-of-hearing members; text-to-911 works in most areas.', action: { type: 'openSection', target: 'people' } });
    if (P.pets.length && !P.pets.some((p) => p.hasCarrier)) out.push({ id: 'pet-carrier', level: 'amber', kind: 'pets', title: 'Pets need a carrier or leash to evacuate', detail: 'Most shelters require pets to be crated. Add a carrier for each cat or small pet.', action: { type: 'openSection', target: 'pets' } });
    if (P.hasFormula) out.push({ id: 'formula-water', level: 'info', kind: 'infant', title: 'Sealed water for formula', detail: 'Keep 4–5 gallons of sealed bottled water just for mixing powdered formula.', action: { type: 'openItem', target: 't1-20' } });
    const nws = intel?.alerts?.items || [];
    for (const a of nws.slice(0, 3)) {
      const sev = /extreme|severe/i.test(a.severity || '') ? 'red' : 'amber';
      out.push({ id: `nws-${a.id || a.event}`, level: sev, kind: 'nws', title: a.event || 'Weather alert', detail: `${a.headline || ''}${intel.alerts.fetchedAt ? ` (as of ${intel.alerts.fetchedAt.slice(0, 16).replace('T', ' ')})` : ''}`.trim(), action: { type: 'openIntel', target: 'alerts' } });
    }
    if (env.persisted === false && env.iosNonStandalone) out.push({ id: 'storage-ios', level: 'amber', kind: 'storage', title: 'Safari may erase your plan', detail: 'Safari can clear data for sites you have not opened in 7 days. Add this app to your Home Screen and export a backup.', action: { type: 'openSettings', target: 'backup' } });
    const lastExport = st.storageMeta?.lastExportAt;
    if (st.onboarding?.completed && (!lastExport || (daysBetween(lastExport.slice(0, 10), today) || 0) > 30)) {
      out.push({ id: 'backup', level: 'info', kind: 'storage', title: lastExport ? 'Backup is over a month old' : 'Save a backup copy', detail: 'Export a backup file so your plan survives a lost or reset phone.', action: { type: 'openSettings', target: 'backup' } });
    }
    const rank = (a) => (a.level === 'red' ? 0 : a.level === 'amber' ? 2 : 4) - (a.critical ? 1 : 0);
    return out.sort((a, b) => rank(a) - rank(b));
  }

  /* ==================== RELEVANCE RULES (all 92 data.js items) ==================== */
  const always = () => true;
  const quakeOrCA = (P) => P.H.has('earthquake') || P.isCA;
  const smokeOrCA = (P) => P.H.has('wildfire_smoke') || P.isCA;
  const RULES = {
    't0-01': always, 't0-02': always,
    't0-03': (P) => P.isCA || (P.H.has('earthquake') && ['CA', 'OR', 'WA'].includes(P.stateAbbr)),
    't0-04': always, 't0-05': always, 't0-06': always, 't0-07': always, 't0-08': always,
    't0-09': (P) => P.hasKids && P.conditions.has('eczema'),
    't0-10': (P) => P.hasColdChain || P.hasPoweredDevice || P.olderMedical,
    't0-11': always,
    't0-12': (P) => !P.noVehicle,
    't0-13': (P) => P.housing.hasGarage && !P.apartment,
    't0-14': always,
    't0-15': (P) => P.H.has('wildfire_smoke') || P.H.has('psps') || P.H.has('extreme_heat') || P.isCA,
    't0-16': always, 't0-17': always,
    't1-01': always, 't1-02': always, 't1-03': always, 't1-04': always, 't1-05': always,
    't1-06': always, 't1-07': always, 't1-08': always, 't1-09': always, 't1-10': always,
    't1-11': always, 't1-12': always, 't1-13': always,
    't1-14': quakeOrCA,
    't1-15': (P) => quakeOrCA(P) && P.hasGasAppliance,
    't1-16': (P) => quakeOrCA(P) && P.housing.waterHeater !== 'tankless',
    't1-17': (P) => quakeOrCA(P) || P.kids2to12 + P.counts.toddler > 0,
    't1-18': quakeOrCA,
    't1-19': (P) => P.hasInfant && P.hasBreastfeeding,
    't1-20': (P) => P.hasInfant && P.hasFormula,
    't1-21': (P) => P.diaperKids.length > 0,
    't1-22': (P) => P.under3 > 0,
    't2-01': (P) => P.water.blockBGal > 0,
    't2-02': always, 't2-03': always, 't2-04': always, 't2-05': always, 't2-06': always, 't2-07': always,
    't2-08': (P) => P.D > 7,
    't2-09': always,
    't2-10': (P) => P.hasToddler,
    't2-11': smokeOrCA, 't2-12': smokeOrCA, 't2-13': smokeOrCA,
    't2-14': (P) => smokeOrCA(P) && P.kids2to12 > 0,
    't2-15': (P) => P.H.has('psps') || P.H.has('extreme_heat') || P.isCA,
    't2-16': always,
    't2-17': (P) => P.under3 > 0,
    't2-18': (P) => P.conditions.has('eczema'),
    't2-19': (P) => P.womensHealthCount > 0 || P.hasInfant, // recent-birth parent; data: "useful in any household"
    't2-20': (P) => P.hasEV,
    't3-01': (P) => P.hasV2L,
    't3-02': (P) => !P.hasV2L,
    't3-03': always, 't3-04': always,
    't3-05': (P) => P.apartment || P.hasMobility || P.counts.senior > 0 || P.cannotCarry,
    't3-06': always,
    't3-07': (P) => P.H.has('freeze_cold') || P.H.has('winter_storm') || P.highAltitude,
    't3-08': always,
    't3-09': (P) => P.H.has('tornado') || P.H.has('hurricane_flood') || P.H.has('winter_storm') || P.isCA || P.hasSensory,
    't3-10': (P) => P.vehicles.length >= 2,
    't3-11': always, 't3-12': always, 't3-13': always, 't3-14': always, 't3-15': always,
    't3-16': always, 't3-17': always, 't3-18': always,
    't3-19': (P) => P.hasKids,
    't3-20': (P) => P.hasGasVehicle && !P.apartment,
    't3-21': (P) => P.hasGasVehicle,
    't3-22': (P) => P.hasColdChain,
    't3-23': (P) => P.devices.length > 0 || P.hasColdChain || P.olderMedical || ['asthma', 'diabetes_t1', 'diabetes_t2'].some((c) => P.conditions.has(c)),
    't3-24': (P) => P.D >= 14,
    't3-25': (P) => P.H.has('freeze_cold') || P.H.has('winter_storm'),
    't3-26': (P) => P.H.has('hurricane_flood'),
    't3-27': (P) => P.H.has('tornado'),
    't3-28': (P) => P.H.has('extreme_heat'),
    't3-29': (P) => P.housing.type === 'mobile_rural' || P.well || P.highAltitude,
    't3-30': (P) => P.apartment,
    't3-31': (P) => P.hasPets,
    't3-32': (P) => P.olderMedical,
    't3-33': smokeOrCA
  };

  const REGION_KEY_RULES = {
    cold: (P) => P.H.has('freeze_cold') || P.H.has('winter_storm'),
    hurricane: (P) => P.H.has('hurricane_flood'),
    tornado: (P) => P.H.has('tornado'),
    desert: (P) => P.H.has('extreme_heat'),
    rural: (P) => P.housing.type === 'mobile_rural' || P.well || P.highAltitude,
    apartment: (P) => P.apartment,
    pets: (P) => P.hasPets,
    older: (P) => P.olderMedical,
    smoke: smokeOrCA
  };

  /* Tag-based fallback for future data.js items without an explicit id rule. */
  function fallbackRelevant(item, P) {
    const tags = item.tags || [];
    const has = (t) => tags.includes(t);
    if (item.feedingPath === 'nursing') return P.hasInfant && P.hasBreastfeeding;
    if (item.feedingPath === 'formula') return P.hasInfant && P.hasFormula;
    if (item.regionKey && REGION_KEY_RULES[item.regionKey]) return REGION_KEY_RULES[item.regionKey](P);
    if (has('[Kids/Baby]') && !has('[Universal]') && !P.hasKids) return false;
    if (has('[CA Hazards]') && !(P.isCA || P.H.has('earthquake') || P.H.has('wildfire_smoke'))) return false;
    if (has('[EV]') && !has('[Gas/Hybrid]') && !P.hasEV) return false;
    if (has('[Gas/Hybrid]') && !has('[EV]') && !P.hasGasVehicle) return false;
    if (has('[Conditional]') && !(P.hasColdChain || P.olderMedical || P.devices.length)) return false;
    return true;
  }

  const BOOSTS = {
    cyber_comms: ['t0-01', 't0-02', 't0-06', 't0-11', 't1-10', 't3-11'],
    earthquake: ['t1-14', 't1-15', 't1-16', 't1-17', 't1-18'],
    hurricane_flood: ['t0-06', 't3-04', 't3-26'],
    tornado: ['t3-09', 't3-27'],
    extreme_heat: ['t2-15', 't3-28'],
    winter_storm: ['t1-06', 't3-25'],
    freeze_cold: ['t1-06', 't3-25'],
    wildfire_smoke: ['t2-11', 't2-13', 't3-33'],
    psps: ['t2-04', 't2-15']
  };

  /* ==================== QUANTITY & COST SCALING ==================== */
  const rangeMul = (r, f) => (r ? [round5(r[0] * f), round5(r[1] * f)] : null);
  const unitRange = (u, n) => [u[0] * n, u[1] * n];
  const baseCost = (item) => item.cost2A || item.costFam || null;
  const peopleDays = (P) => `${plural(P.people, 'person', 'people')} · ${P.D} days`;

  const SCALE = {
    't1-01': (item, P) => ({ qtyText: `${P.water.blockAJugs} × 7-gal jugs (${P.water.blockAJugs * 7} gal) — first week`, cost: unitRange([20, 28], P.water.blockAJugs) }),
    't2-01': (item, P) => {
      const w = P.water;
      const lo = Math.min(w.blockBCases * 5.85, w.blockBJugs * 20);
      const hi = Math.max(w.blockBCases * 8.35, w.blockBJugs * 28);
      return { qtyText: `~${w.blockBGal} gal more: ${w.blockBCases} cases of bottled water or ${w.blockBJugs} more 7-gal jugs`, cost: [round5(lo), round5(hi)] };
    },
    't1-04': (item, P) => { const n = Math.max(2, P.ageFourPlus); return { qtyText: `${n} headlamps (1 per person 4+)`, cost: unitRange([20, 25], n) }; },
    't1-05': (item, P) => { const n = Math.max(1, Math.ceil(P.people / 4)); return { qtyText: `${n} lantern${n > 1 ? 's' : ''}`, cost: unitRange([45, 80], n) }; },
    't1-06': (item, P) => { const n = Math.max(1, P.floors); return { qtyText: `${n} (1 per floor)`, cost: unitRange([35, 50], n) }; },
    't1-07': (item, P) => { const n = Math.max(2, P.floors); return { qtyText: `${n} (kitchen + each floor)`, cost: unitRange([45, 55], n) }; },
    't1-14': (item, P) => { const n = P.people <= 1 ? 1 : Math.max(2, Math.ceil(P.people / 2)); return { qtyText: `${n} (1 per bed)`, cost: unitRange([20, 35], n) }; },
    't1-09': (item, P) => {
      const f = (P.calories.perDayMid / 4400) * (Math.min(P.D, 7) / 7);
      return { qtyText: `~${Math.min(P.D, 7)} days for ${plural(P.people, 'person', 'people')} (≈${Math.round(P.calories.perDayMid * Math.min(P.D, 7)).toLocaleString('en-US')} kcal)`, cost: rangeMul(item.cost2A, f) };
    },
    't2-08': (item, P) => {
      const days = Math.max(0, P.D - 7);
      const f = (P.calories.perDayMid / 4400) * (days / 7);
      const weeks = Math.ceil(days / 7);
      return { qtyText: `Days 8–${P.D}${weeks > 1 ? ` (×${weeks} weeks)` : ''} for ${plural(P.people, 'person', 'people')}`, cost: rangeMul(item.cost2A, f) };
    },
    't1-19': (item, P) => {
      const r = P.consumables.rtfInsurance;
      const n = Math.max(1, P.breastInfants.length);
      const bottles = r.length ? `${r.reduce((s, x) => s + x.bottlesLo, 0)}–${r.reduce((s, x) => s + x.bottlesHi, 0)} × 8-oz RTF backup bottles` : '3–5 days RTF backup';
      return { qtyText: `${n} kit${n > 1 ? 's' : ''} · ${bottles}`, cost: rangeMul(item.costFam, n) };
    },
    't1-20': (item, P) => {
      const oz = P.consumables.formulaTotalOz || 448;
      return { qtyText: `${oz} oz formula (${Math.ceil(oz / 8)} × 8-oz RTF) + powder backup`, cost: rangeMul(item.costFam, oz / 448) };
    },
    't1-21': (item, P) => {
      const d = P.consumables.diapers;
      const lo = d.total * 0.2 + d.wipes * 0.02 + 15;
      const hi = d.total * 0.4 + d.wipes * 0.05 + 15;
      const per = d.perChild.map((c) => `${c.count} for ${c.name}`).join(' · ');
      return { qtyText: `${per} · ${d.wipes} wipes`, cost: [round5(lo), round5(hi)] };
    },
    't1-22': (item, P) => ({ qtyText: `${Math.ceil(P.under3 / 2)} set`, cost: rangeMul(item.costFam, Math.ceil(P.under3 / 2)) }),
    't2-17': (item, P) => ({ qtyText: `${Math.ceil(P.under3 / 2)} kit`, cost: rangeMul(item.costFam, Math.ceil(P.under3 / 2)) }),
    't2-13': (item, P) => { const n = P.consumables.masks.n95Packs || 1; return { qtyText: `${n} × 10-pack`, cost: unitRange([15, 27], n) }; },
    't2-14': (item, P) => { const n = P.consumables.masks.kf94Packs || 1; return { qtyText: `${n} × 10-pack`, cost: unitRange([10, 15], n) }; },
    't2-19': (item, P) => {
      const n = Math.max(1, P.womensHealthCount);
      const m = P.consumables.menstrual;
      return { qtyText: m.products ? `${m.products} pads/tampons (${m.cycles} cycles × ${m.people})` : `${n} kit`, cost: rangeMul(item.costFam, n) };
    },
    't2-20': (item, P) => ({ qtyText: `${P.evCount} set${P.evCount === 1 ? '' : 's'} (1 per EV)`, cost: null }),
    't3-31': (item, P) => {
      const parts = P.consumables.pets.map((p) => `${p.name}: ${p.foodLbTotal !== null ? `${p.foodLbTotal} lb food, ` : ''}${Math.ceil(p.waterGalPerDay * P.D)} gal water`);
      return { qtyText: parts.join(' · ') || item.qty, cost: null };
    }
  };

  function reasonsFor(id, P) {
    const r = [];
    const names = (list) => list.map((x) => x.name).join(', ');
    if (id === 't3-22' && P.coldChainMeds.length) r.push(`Cold-chain medicine: ${P.coldChainMeds.map((x) => `${x.med.name || 'medication'} (${x.ownerName})`).join(', ')}`);
    if (id === 't0-10') {
      if (P.hasPoweredDevice) r.push(`Powered device: ${P.devices.filter((d) => POWERED_KEYS.includes(d.type)).map((d) => `${d.label} (${d.memberName})`).join(', ')}`);
      if (!P.isCA) r.push("Outside CA: ask your utility for its medical certificate / critical-care customer program");
    }
    if (id === 't0-08' && P.meds.some((x) => !x.med.prn)) r.push(`${P.meds.filter((x) => !x.med.prn).length} daily medication(s) on your card`);
    if (id === 't1-19' && P.breastInfants.length) r.push(`Nursing: ${names(P.breastInfants)}`);
    if (id === 't1-20' && P.formulaInfants.length) r.push(`Formula: ${names(P.formulaInfants)}`);
    if (id === 't3-05' && (P.cannotCarry || P.counts.senior || P.hasMobility)) r.push('Easier to lift than 7-gal jugs (60 lb full)');
    if (id === 't3-32' && P.counts.senior) r.push(`${plural(P.counts.senior, 'older adult')} in your home`);
    if (id === 't2-04' && P.power.devicesWhHi > 0) r.push(P.power.fitsTier1Station ? `Covers your devices (~${P.power.hi} Wh/day)` : `Your needs (~${P.power.hi} Wh/day) exceed this size — see the Tier 2 station`);
    if (id === 't3-02' && !P.power.fitsTier1Station) r.push(`Your household needs ~${P.power.lo}–${P.power.hi} Wh/day`);
    if (id === 't1-17' && !quakeOrCA(P) && P.hasKids) r.push('Prevents furniture & TV tip-overs on kids');
    if (id === 't3-09' && P.hasSensory && !P.isCA) r.push('Loud bedside alert with strobe/vibration accessories');
    for (const h of P.hazards) if ((BOOSTS[h] || []).includes(id)) r.push(`Priority for ${HAZARDS.find((x) => x.key === h).short.toLowerCase()}`);
    return r;
  }

  function dietNotesFor(id, P) {
    if (!['t1-09', 't2-08'].includes(id)) return [];
    const notes = [...P.diets].map((d) => DIET_NOTES[d]).filter(Boolean);
    if (id === 't1-09' && !P.hasToddler) notes.push('Toddler add-ins (milk boxes, pouches, puffs) not needed for your household.');
    return notes;
  }

  function itemPlan(item, P, state) {
    const rule = RULES[item.id];
    const relevant = rule ? Boolean(rule(P, state)) : fallbackRelevant(item, P);
    let effectiveTier = item.tier;
    if (item.id === 't3-22' && P.hasColdChain) effectiveTier = 1;
    if (item.id === 't3-02' && !P.hasV2L && !P.power.fitsTier1Station) effectiveTier = 2;
    const boosted = P.hazards.some((h) => (BOOSTS[h] || []).includes(item.id));
    const scaler = SCALE[item.id];
    let qtyText = item.qty || '';
    let cost = item.excludedFromTotals ? null : baseCost(item);
    if (scaler && relevant) {
      const s = scaler(item, P);
      if (s.qtyText) qtyText = s.qtyText;
      if (!item.excludedFromTotals && s.cost) cost = s.cost;
    }
    if (cost) cost = [Math.round(cost[0]), Math.round(cost[1])];
    return {
      id: item.id, relevant, effectiveTier, promoted: effectiveTier !== item.tier,
      priority: boosted ? 'boost' : null, qtyText, cost, reasons: relevant ? reasonsFor(item.id, P) : [],
      dietNotes: relevant ? dietNotesFor(item.id, P) : [], hasRule: Boolean(rule)
    };
  }

  function isItemRelevant(item, P, state) {
    return itemPlan(item, P, state).relevant;
  }

  /* ==================== GENERATED & CUSTOM ITEMS ==================== */
  const GEN_CATEGORY = '🧩 For Your Household';
  function genItem(o) {
    return {
      tier: 1, category: GEN_CATEGORY, tags: ['[For You]'], links: [], why: '', qty: '', detailSec: null,
      generated: true, ...o, runs: [{ t: o.title, b: 1 }, ...(o.detail ? [{ t: ` — ${o.detail}` }] : [])]
    };
  }

  function generatedItems(P, state, alerts) {
    const out = [];
    const D = P.D;
    const al = Array.isArray(alerts) ? alerts : [];
    for (const a of al.filter((x) => x.kind === 'supply' && x.medId && x.shortfallDays)) {
      const m = [...P.meds, ...P.petMeds].find((x) => x.med.id === a.medId);
      if (!m) continue;
      out.push(genItem({ id: `g-rx-${a.medId}`, tier: 0, title: `Refill buffer: ${m.med.name || 'medication'} for ${m.ownerName}`, detail: `about ${a.shortfallDays} days short of your ${D}-day plan — ask for an early refill or 90-day supply`, qtyText: `${a.shortfallDays}+ days`, cost: [0, 0], why: 'Pharmacies may be closed or offline during an outage', detailSec: 'B1' }));
    }
    for (const d of P.devices) {
      if (d.type === 'oxygen_concentrator') out.push(genItem({ id: `g-o2plan-${d.memberId}`, tier: 0, title: `Oxygen backup plan for ${d.memberName}`, detail: 'spare cylinders, supplier 24-hour number, and when to leave for a powered shelter', cost: [0, 0], detailSec: 'C2' }));
      if (d.type === 'power_wheelchair') out.push(genItem({ id: `g-powerchair-${d.memberId}`, tier: 0, title: `Wheelchair charging plan for ${d.memberName}`, detail: 'where to charge (EV, generator, cooling center) and a manual backup chair', cost: [0, 0], detailSec: 'C2' }));
      if (d.type === 'cpap' || d.type === 'bipap') {
        const wh = Math.ceil((d.whHi * Math.min(D, 3)) / 0.85 / 10) * 10;
        out.push(genItem({ id: `g-cpap-${d.ref.id}`, tier: 1, title: `${d.label} battery + DC cord for ${d.memberName}`, detail: `≥${wh} Wh for ${Math.min(D, 3)} nights (DC cord avoids inverter losses${d.ref.humidifier ? '; turn humidifier off to stretch power' : ''})`, qtyText: `≥${wh} Wh`, cost: [60, 300], detailSec: 'C2' }));
      }
    }
    for (const h of P.consumables.hearingBatteries) out.push(genItem({ id: `g-hearing-${h.memberId}`, tier: 1, title: `Hearing-aid batteries for ${h.name}`, qtyText: `${h.count} batteries`, cost: [10, 20] }));
    for (const pm of P.members) {
      if (pm.ref.devices.some((d) => d.type === 'glasses' || d.type === 'contacts')) out.push(genItem({ id: `g-glasses-${pm.id}`, tier: 1, title: `Spare glasses / contacts for ${pm.name}`, detail: 'old prescription pair is fine; add lens solution if needed', cost: [0, 60] }));
    }
    for (const pm of P.severeAllergyMembers) out.push(genItem({ id: `g-epi-${pm.id}`, tier: 0, title: `Two epinephrine doses for ${pm.name}`, detail: 'auto-injectors or neffy nasal spray (ask your prescriber for a 2-pack); keep spares in the Go-Bag', cost: [0, 0], detailSec: 'B4' }));
    const c = P.consumables;
    if (c.menstrual.products) out.push(genItem({ id: 'g-menstrual', tier: 1, title: 'Pads / tampons (no water needed)', qtyText: `${c.menstrual.products} (${c.menstrual.cycles} cycles × ${c.menstrual.people})`, cost: [round5(c.menstrual.products * 0.25), round5(c.menstrual.products * 0.4)], detailSec: 'B5' }));
    if (c.postpartum.needed) out.push(genItem({ id: 'g-postpartum', tier: 1, title: 'Postpartum recovery kit', detail: `${c.postpartum.heavyPads} heavy pads, peri bottle, ${c.postpartum.disposableUnderwear} disposable underwear, nursing pads`, cost: [25, 45], detailSec: 'B5' }));
    if (c.incontinence) out.push(genItem({ id: 'g-incontinence', tier: 1, title: 'Incontinence supplies', qtyText: `${c.incontinence.briefs} briefs + ${c.incontinence.bedPads} bed pads`, cost: [round5(c.incontinence.briefs * 0.5 + c.incontinence.bedPads * 0.5), round5(c.incontinence.briefs * 1 + c.incontinence.bedPads * 1)], detailSec: 'C2' }));
    for (const p of c.pets) {
      const pet = P.pets.find((x) => x.id === p.petId);
      const meds = pet && pet.meds.length ? ` · ${pet.meds.map((m) => m.name).filter(Boolean).join(', ')}` : '';
      out.push(genItem({ id: `g-pet-${p.petId}`, tier: 1, title: `${p.name}${p.count > 1 ? ` ×${p.count}` : ''}: food, water & carrier`, qtyText: `${p.foodLbTotal !== null ? `${p.foodLbTotal} lb food · ` : ''}${Math.ceil(p.waterGalPerDay * D)} gal water${meds}`, cost: p.foodLbTotal !== null ? [round5(p.foodLbTotal * 1), round5(p.foodLbTotal * 2)] : [0, 0], detailSec: 'C2' }));
    }
    if (P.noVehicle) out.push(genItem({ id: 'g-evac-ride', tier: 0, title: 'Arrange your evacuation ride', detail: 'name 2 people who will drive you; register for county evacuation assistance / paratransit', cost: [0, 0], detailSec: 'C4' }));
    if (P.elevatorDependent || (P.apartment && P.hasMobility)) {
      out.push(genItem({ id: 'g-evac-plan', tier: 0, title: 'Stairs & elevator plan', detail: 'tell building management who needs help; plan to shelter in place unless ordered out', cost: [0, 0], detailSec: 'C2' }));
      if (P.hasMobility) out.push(genItem({ id: 'g-evac-chair', tier: 2, title: 'Evacuation chair or stair-glide sled', cost: [200, 500], detailSec: 'C2' }));
    }
    if (P.sensoryMembers.some((x) => x.ref.sensory.includes('deaf_hoh'))) out.push(genItem({ id: 'g-alerts-visual', tier: 1, title: 'Vibrating / strobe alert for deaf or hard-of-hearing members', detail: 'bed-shaker smoke/CO alarm or NOAA radio strobe accessory; text-to-911', cost: [30, 80] }));
    if (P.well) out.push(genItem({ id: 'g-well-flush', tier: 1, title: 'Flush water for a well home', detail: 'store ~1 gal/person/day for toilets, or fill the tub before storms', qtyText: `${P.people * D} gal`, cost: [0, 30], detailSec: 'C2' }));
    if (P.hasFormula) out.push(genItem({ id: 'g-formula-water', tier: 1, title: 'Sealed bottled water for powdered formula', qtyText: '4–5 gal', cost: [5, 10], detailSec: 'B3' }));
    return out;
  }

  function customItems(state) {
    return (state?.custom?.shopItems || []).map((c) => ({
      id: c.id, tier: c.tier, category: '⭐ Your Own Items', title: c.title || 'Untitled item',
      runs: [{ t: c.title || 'Untitled item', b: 1 }, ...(c.notes ? [{ t: ` — ${c.notes}` }] : [])],
      why: '', tags: ['[Yours]'], qty: c.qty, links: [], detailSec: null, custom: true,
      cost: c.costLo === null ? null : [c.costLo, c.costHi === null ? c.costLo : c.costHi], memberId: c.memberId
    }));
  }

  /* Full ordered shop list: per effective tier → generated, data items (original order), custom. */
  function buildShopList(DATA, P, state, alerts) {
    const items = (DATA?.items || []).map((item) => ({ item, plan: itemPlan(item, P, state) }));
    const gen = generatedItems(P, state, alerts).map((g) => ({
      item: g, plan: { id: g.id, relevant: true, effectiveTier: g.tier, promoted: false, priority: null, qtyText: g.qtyText || '', cost: g.cost || null, reasons: [], dietNotes: [], hasRule: true }
    }));
    const cust = customItems(state).map((c) => ({
      item: c, plan: { id: c.id, relevant: true, effectiveTier: c.tier, promoted: false, priority: null, qtyText: c.qty || '', cost: c.cost, reasons: [], dietNotes: [], hasRule: true }
    }));
    const out = [];
    for (let t = 0; t <= 3; t++) {
      out.push(...gen.filter((e) => e.plan.effectiveTier === t));
      out.push(...items.filter((e) => e.plan.effectiveTier === t));
      out.push(...cust.filter((e) => e.plan.effectiveTier === t));
    }
    return out;
  }

  function computeTierStats(DATA, tierNum, P, state, opts = {}) {
    const st = isObj(state) ? state : normalize({});
    const list = (opts.list || buildShopList(DATA, P, st, opts.alerts))
      .filter((e) => e.plan.effectiveTier === tierNum && e.plan.relevant && (opts.includeGenerated !== false || (!e.item.generated && !e.item.custom)));
    let done = 0; let totalLo = 0; let totalHi = 0; let remLo = 0; let remHi = 0;
    for (const e of list) {
      const isDone = Boolean(st.checked[e.item.id]);
      if (isDone) done++;
      const c = e.plan.cost;
      if (c) {
        totalLo += c[0]; totalHi += c[1];
        if (!isDone) { remLo += c[0]; remHi += c[1]; }
      }
    }
    return {
      total: list.length, done, pct: list.length ? Math.round((done / list.length) * 100) : 100,
      totalLo: Math.round(totalLo), totalHi: Math.round(totalHi), remLo: Math.round(remLo), remHi: Math.round(remHi)
    };
  }

  function formatMoneyRange(lo, hi) {
    const L = Math.round(Number(lo) || 0);
    const H = Math.round(Number(hi) || 0);
    if (!L && !H) return '$0';
    if (L === H) return '$' + L.toLocaleString('en-US');
    return '$' + L.toLocaleString('en-US') + '–$' + H.toLocaleString('en-US');
  }

  /* ==================== GO-BAG PLAN ==================== */
  const GOBAG_LINE_RULES = [
    { re: /RTF formula/i, show: (P) => P.hasInfant },
    { re: /Manual pump|Electric breast pump/i, show: (P) => P.hasBreastfeeding },
    { re: /Pacifiers|Sleep sack|Baby carrier/i, show: (P) => P.under3 > 0 },
    { re: /diapers|Zinc paste|^10 sacks/i, show: (P) => P.diaperKids.length > 0 },
    { re: /Children's acetaminophen|Saline drops|aspirator|Toddler snacks|comfort toy|small books|lovey/i, show: (P) => P.hasKids },
    { re: /OXO folding potty/i, show: (P) => P.hasToddler },
    { re: /Eczema ointment/i, show: (P) => P.conditions.has('eczema') }
  ];

  function gobagHint(group, text, P) {
    const c = P.consumables;
    if (/N95/i.test(text)) return `For you: ${P.adultsTeens} adult N95${P.kids2to12 ? ` + ${P.kids2to12} child KF94` : ''}`;
    if (/diapers/i.test(text) && c.diapers.perChild.length) return `For you: ${c.diapers.perChild.map((d) => `${d.perDay * 3} for ${d.name}`).join(' · ')}`;
    if (/RTF formula/i.test(text)) {
      const oz = [...c.formula.map((f) => f.ozPerDay), ...c.rtfInsurance.map((r) => r.ozPerDay)].reduce((s, x) => s + x, 0);
      if (oz) return `For you: ${Math.ceil((oz * 3) / 8)} × 8-oz bottles (3 days)`;
    }
    if (/7 days Rx/i.test(text) && P.meds.length) return `For you: ${P.meds.filter((x) => !x.med.prn).map((x) => `${x.med.name || 'med'} (${x.ownerName})`).join(', ') || 'as-needed meds'}`;
    if (/outfits/i.test(text)) return `For you: ${P.counts.infant + P.counts.toddler + P.counts.child} kid${P.counts.infant + P.counts.toddler + P.counts.child === 1 ? '' : 's'} + ${P.adultsTeens} adult${P.adultsTeens === 1 ? '' : 's'}`;
    if (/small bills/i.test(text)) return `Cash target for your plan: $${c.cashTarget.toLocaleString('en-US')}`;
    return '';
  }

  function gobagPlan(DATA, P, state) {
    const st = isObj(state) ? state : normalize({});
    const gb = DATA?.gobag || { lastMinute: [], backpack: [], carTote: [] };
    const groups = [
      { key: 'lastMinute', title: '⚡ Last-Minute Grab List (CAL FIRE Six P\'s)' },
      { key: 'backpack', title: '🎒 Pre-Packed Backpack' },
      { key: 'carTote', title: P.noVehicle ? '👜 Pre-Packed Second Bag (no car)' : '🚗 Pre-Packed Car Tote' }
    ];
    const gen = { lastMinute: [], backpack: [], carTote: [] };
    for (const x of P.meds.filter((m) => !m.med.prn)) gen.backpack.push({ key: `med-${x.med.id}`, text: `7 days of ${x.med.name || 'medication'} for ${x.ownerName}` });
    for (const x of P.coldChainMeds) gen.lastMinute.push({ key: `cold-${x.med.id}`, text: `Cooler + ice packs for ${x.med.name || 'cold-chain medicine'} (${x.ownerName})` });
    for (const pm of P.severeAllergyMembers) gen.backpack.push({ key: `epi-${pm.id}`, text: `Two epinephrine doses (auto-injectors or neffy) for ${pm.name}` });
    for (const d of P.devices) {
      if (d.type === 'cpap' || d.type === 'bipap') gen.lastMinute.push({ key: `dev-${d.ref.id}`, text: `${d.label} + DC cord + mask for ${d.memberName}` });
      else if (d.type === 'hearing_aids') gen.backpack.push({ key: `dev-${d.ref.id}`, text: `Hearing aids, charger / spare batteries for ${d.memberName}` });
      else if (d.type === 'glasses' || d.type === 'contacts') gen.backpack.push({ key: `dev-${d.ref.id}`, text: `Spare glasses / contacts for ${d.memberName}` });
      else if (['nebulizer', 'cgm', 'insulin_pump', 'feeding_pump', 'suction', 'oxygen_tank', 'oxygen_concentrator'].includes(d.type)) gen.lastMinute.push({ key: `dev-${d.ref.id}`, text: `${d.label} + supplies for ${d.memberName}` });
    }
    for (const pm of P.mobilityMembers) gen.lastMinute.push({ key: `mob-${pm.id}`, text: `Mobility aid + charger for ${pm.name}` });
    for (const p of P.pets) gen.carTote.push({ key: `pet-${p.id}`, text: `${p.name || p.type}: carrier/leash, 3 days food & water, meds, vet records` });
    if (P.dueInWindow) gen.backpack.push({ key: 'hospital-bag', text: 'Hospital birth bag (due date falls in your plan window)' });
    if (P.diets.size) gen.carTote.push({ key: 'diet', text: `Safe snacks for: ${[...P.diets].map((d) => (DIET_OPTS.find((o) => o.key === d) || {}).label).join(', ')}` });

    const custom = st.custom.gobagItems;
    return {
      groups: groups.map((g) => {
        const base = (gb[g.key] || []).map((text, i) => {
          const rule = GOBAG_LINE_RULES.find((r) => r.re.test(text));
          const id = `${g.key}-${i}`;
          return { id, text, hint: gobagHint(g.key, text, P), hidden: rule ? !rule.show(P) : false, source: 'data', checked: Boolean(st.gobagChecked[id]) };
        });
        const g2 = gen[g.key].map((x) => ({ id: `gen-${x.key}`, text: x.text, hint: '', hidden: false, source: 'gen', checked: Boolean(st.gobagChecked[`gen-${x.key}`]) }));
        const c2 = custom.filter((c) => c.group === g.key).map((c) => ({ id: `cust-${c.id}`, customId: c.id, text: c.text, hint: '', hidden: false, source: 'custom', checked: Boolean(st.gobagChecked[`cust-${c.id}`]) }));
        const items = [...base, ...g2, ...c2];
        const visible = items.filter((x) => !x.hidden);
        return { key: g.key, title: g.title, items, visibleCount: visible.length, doneCount: visible.filter((x) => x.checked).length };
      })
    };
  }

  /* ==================== SUMMARY & STORAGE READINESS ==================== */
  function formatPlanSummary(P, intel) {
    const parts = [plural(P.people, 'person', 'people')];
    for (const pm of P.members) {
      if (pm.group === 'infant') parts.push(`baby ${formatAge(pm.months)}`);
      else if (pm.group === 'toddler') parts.push(`toddler ${formatAge(pm.months)}`);
    }
    if (P.counts.child) parts.push(plural(P.counts.child, 'kid'));
    if (P.counts.teen) parts.push(plural(P.counts.teen, 'teen'));
    if (P.counts.senior) parts.push(plural(P.counts.senior, 'older adult'));
    if (P.petCounts.total) parts.push(plural(P.petCounts.total, 'pet'));
    parts.push(`${P.D} days`);
    if (P.hazards.length) {
      const hs = P.hazards.map((h) => HAZARDS.find((x) => x.key === h).short);
      parts.push(hs.length > 3 ? `${hs.slice(0, 3).join(', ')} +${hs.length - 3}` : hs.join(', '));
    }
    const pl = intel?.place;
    if (intel?.zip) parts.push(`${intel.zip}${pl?.city ? ` ${pl.city}` : ''}${pl?.stateAbbr ? `, ${pl.stateAbbr}` : ''}`);
    return parts.join(' · ');
  }

  function envInfo() {
    const nav = root.navigator || {};
    const ua = nav.userAgent || '';
    const isIOS = /iPad|iPhone|iPod/.test(ua) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
    let standalone = false;
    try { standalone = Boolean(nav.standalone) || Boolean(root.matchMedia && root.matchMedia('(display-mode: standalone)').matches); } catch (e) { standalone = false; }
    const proto = root.location?.protocol || '';
    return { isIOS, standalone, isFile: proto === 'file:' || proto === 'about:' || proto === 'blob:', iosNonStandalone: isIOS && !standalone };
  }

  async function requestPersistentStorage() {
    const sm = root.navigator?.storage;
    if (!sm || typeof sm.persist !== 'function') return { supported: false, persisted: null };
    try {
      const already = typeof sm.persisted === 'function' ? await sm.persisted() : false;
      const persisted = already || await sm.persist();
      return { supported: true, persisted: Boolean(persisted) };
    } catch (e) {
      return { supported: true, persisted: false };
    }
  }

  async function getStorageReadiness(state, intel) {
    const st = isObj(state) ? state : normalize({});
    const env = envInfo();
    const sm = root.navigator?.storage;
    let persisted = null; let usage = null; let quota = null;
    try { if (sm && typeof sm.persisted === 'function') persisted = await sm.persisted(); } catch (e) { persisted = null; }
    try { if (sm && typeof sm.estimate === 'function') { const est = await sm.estimate(); usage = est.usage ?? null; quota = est.quota ?? null; } } catch (e) { usage = null; }
    const swControlled = Boolean(root.navigator?.serviceWorker?.controller);
    const items = [
      { key: 'cached', label: 'App saved for offline use', ok: env.isFile || swControlled, detail: env.isFile ? 'Single-file offline copy' : (swControlled ? 'Service worker active' : 'Open once while online, then reload') },
      { key: 'installed', label: 'Installed to Home Screen', ok: env.standalone || env.isFile, detail: env.standalone ? 'Running as an app' : 'Use Share → Add to Home Screen (iPhone) or Install app (Android)' },
      { key: 'persisted', label: 'Protected from automatic cleanup', ok: persisted === true, detail: persisted === true ? 'Storage is persistent' : (persisted === null ? 'Not supported in this browser — export a backup' : 'Tap "Keep my plan safe" to request protection') },
      { key: 'intel', label: 'Local emergency info downloaded', ok: Boolean(intel?.fetchedAt), detail: intel?.fetchedAt ? `Saved ${intel.fetchedAt.slice(0, 10)}` : 'Enter your ZIP while online' },
      { key: 'backup', label: 'Backup file exported', ok: Boolean(st.storageMeta.lastExportAt), detail: st.storageMeta.lastExportAt ? `Last export ${st.storageMeta.lastExportAt.slice(0, 10)}` : 'Settings → Export Backup' }
    ];
    return { ...env, swControlled, persisted, usage, quota, items, readyCount: items.filter((i) => i.ok).length };
  }

  /* ==================== PUBLIC API ==================== */
  const PrepState = {
    // constants
    STORAGE_KEY, V1_STORAGE_KEY, INTEL_STORAGE_KEY, SCHEMA_VERSION, DURATIONS,
    STATE_V2_DEFAULT, PRESETS, HAZARDS, AGE_GROUPS, GENDERS, INFANT_FEEDING, DIAPER_OPTS, BLOOD_TYPES,
    ALLERGY_KINDS, ALLERGY_SEVERITY, CONDITIONS, DEVICES, MOBILITY_OPTS, SENSORY_OPTS, DIET_OPTS, DIET_NOTES,
    MED_SCHEDULES, MED_ROOM_TEMP_PRESETS, HOUSING_TYPES, HEATING_FUELS, COOKING_FUELS, WATER_SOURCES,
    WATER_HEATERS, VEHICLE_KINDS, BACKUP_POWER_KINDS, PET_TYPES, EXTRA_TOPICS, BUY_STORE_KEYS, BUY_FULFILLMENT_KEYS, RULES, SCALE, BOOSTS,
    V1_DEFAULT_MEMBERS,
    // factories
    makeMember, makeMed, makePet, makeVehicle, makeCustomShopItem, makeCustomGobagItem, applyPreset, uid,
    // state lifecycle
    migrateV1, normalize, loadState, saveState, scheduleSave, flushSave, resetAll, exportBundle, importBundle,
    // profile & math
    deriveProfile, calcWater, calcCalories, calcConsumables, calcPower, calcAlerts, medDaysNow,
    itemPlan, isItemRelevant, generatedItems, customItems, buildShopList, gobagPlan, computeTierStats,
    // formatting & helpers
    formatMoneyRange, formatPlanSummary, formatAge, displayName, memberGroup, ageInMonths, todayISO, daysBetween, addDaysISO,
    // browser-only (feature-detected; safe no-ops in Node)
    getStorageReadiness, requestPersistentStorage, envInfo
  };

  root.PrepState = PrepState;
  if (typeof module !== 'undefined' && module.exports) module.exports = PrepState;
})(typeof window !== 'undefined' ? window : globalThis);
