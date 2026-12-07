// Unit tests for state-engine.js — run: node --test tests/state-engine.test.mjs
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.window = globalThis;
require(path.join(ROOT, 'data.js'));
const S = require(path.join(ROOT, 'state-engine.js'));
const DATA = globalThis.PREP_DATA;
const TODAY = '2026-12-06';

/* ---------- v1 reference implementation (verbatim port of app.js v1 logic) ---------- */
function v1Relevant(item, p) {
  const tags = item.tags || [];
  const has = (t) => tags.includes(t);
  if (item.feedingPath) {
    if (p.household === 'adults2' || p.feeding === 'none') return false;
    if (item.feedingPath !== p.feeding) return false;
  }
  if (has('[Kids/Baby]') && !has('[Universal]') && p.household === 'adults2') return false;
  if (has('[CA Hazards]') && !p.ca) return false;
  if (has('[EV]') && !has('[Gas/Hybrid]') && p.vehicle === 'gas') return false;
  if (has('[Gas/Hybrid]') && !has('[EV]') && p.vehicle !== 'gas') return false;
  const tl = item.title.toLowerCase();
  if (tl.includes('v2l ev owners') && p.vehicle !== 'ev_v2l') return false;
  if (tl.includes('non-v2l homes') && p.vehicle === 'ev_v2l') return false;
  if (item.regionKey) {
    const map = {
      cold: p.extras.includes('cold'), hurricane: p.extras.includes('hurricane'), tornado: p.extras.includes('tornado'),
      desert: p.extras.includes('desert'), rural: p.extras.includes('rural'), apartment: p.extras.includes('apartment'),
      pets: p.extras.includes('pets'), older: p.extras.includes('older'), smoke: p.ca || p.extras.includes('smoke')
    };
    if (!map[item.regionKey]) return false;
  } else if (has('[Regional]')) {
    if (tl.includes('waterbrick') && !p.extras.includes('apartment')) return false;
    if (tl.includes('propane') && !p.extras.includes('cold')) return false;
    if (tl.includes('wr120') && !p.extras.includes('tornado') && !p.ca) return false;
  }
  if (has('[Conditional]')) {
    if (tl.includes('frio') && !p.extras.includes('coldchain')) return false;
    if (tl.includes('medical baseline') && !p.extras.includes('coldchain') && !p.extras.includes('older')) return false;
    if (tl.includes('medical-device') && !p.extras.includes('older') && !p.extras.includes('coldchain')) return false;
  }
  if (p.household === 'adults2' && tl.includes('water block b')) return false;
  return true;
}
function v1Totals(p, tier) {
  let lo = 0; let hi = 0;
  for (const i of DATA.items) {
    if (i.tier !== tier || !v1Relevant(i, p) || i.excludedFromTotals) continue;
    const c = p.household === 'adults2' ? i.cost2A : i.costFam;
    if (c) { lo += c[0]; hi += c[1]; }
  }
  return [lo, hi];
}
const V1_FAMILY = { household: 'family4', feeding: 'nursing', ca: true, vehicle: 'ev_std', extras: [] };
const V1_ADULTS = { household: 'adults2', feeding: 'none', ca: true, vehicle: 'ev_std', extras: [] };
const v1State = (profile, extra = {}) => ({ view: 'shop', profile, checked: { 't0-01': true, 't1-04': true }, gobagChecked: { 'backpack-3': true }, ...extra });
const plan = (st, intel = null) => S.deriveProfile(st, intel, TODAY);
const visible = (st, P) => DATA.items.filter((i) => S.isItemRelevant(i, P, st)).map((i) => i.id);

/* ---------- memory storage stub ---------- */
function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    _map: m
  };
}

function household(members, scenario = {}, extra = {}) {
  const st = S.normalize({ household: { members: members.map((m) => S.makeMember(m)), pets: extra.pets || [] }, scenario, ...extra.state });
  st.onboarding.completed = true;
  return st;
}

/* =================================================================== */
describe('API surface & data coverage', () => {
  test('exports the contracted API', () => {
    for (const k of ['STORAGE_KEY', 'V1_STORAGE_KEY', 'STATE_V2_DEFAULT', 'PRESETS', 'HAZARDS', 'CONDITIONS', 'DEVICES', 'MOBILITY_OPTS',
      'SENSORY_OPTS', 'DIET_OPTS', 'MED_ROOM_TEMP_PRESETS', 'migrateV1', 'normalize', 'loadState', 'saveState', 'scheduleSave', 'flushSave',
      'resetAll', 'exportBundle', 'importBundle', 'deriveProfile', 'calcWater', 'calcCalories', 'calcConsumables', 'calcPower', 'calcAlerts',
      'itemPlan', 'isItemRelevant', 'generatedItems', 'gobagPlan', 'computeTierStats', 'formatMoneyRange', 'getStorageReadiness',
      'requestPersistentStorage', 'makeMember', 'makeMed', 'makePet', 'makeCustomShopItem', 'applyPreset', 'formatPlanSummary']) {
      assert.ok(k in S, `missing export ${k}`);
    }
    assert.equal(S.STORAGE_KEY, 'prep_kit_state_v2');
    assert.equal(S.V1_STORAGE_KEY, 'prep_kit_state_v1');
    assert.equal(globalThis.PrepState, S);
  });

  test('every data.js item has an explicit RULE (zero missing ids, no stale rules)', () => {
    const ids = DATA.items.map((i) => i.id);
    assert.equal(ids.length, 92);
    const missing = ids.filter((id) => typeof S.RULES[id] !== 'function');
    assert.deepEqual(missing, []);
    const stale = Object.keys(S.RULES).filter((id) => !ids.includes(id));
    assert.deepEqual(stale, []);
  });

  test('presets cover the contracted ids and produce valid rosters', () => {
    const ids = S.PRESETS.map((p) => p.id);
    for (const id of ['solo', 'couple', 'family4', 'family_kids', 'multigen', 'senior', 'blank']) assert.ok(ids.includes(id));
    for (const id of ids) {
      const st = S.applyPreset(S.normalize({}), id, 'replace', TODAY);
      assert.ok(st.household.members.length >= 1);
      assert.equal(st.onboarding.presetId, id);
      assert.ok(plan(st).people >= 1);
    }
  });
});

/* =================================================================== */
describe('migrateV1', () => {
  test('default v1 family of 4 → roster, care flags, hazards, vehicles, carried fields', () => {
    const st = S.migrateV1(v1State(V1_FAMILY), TODAY);
    assert.equal(st.schemaVersion, 2);
    assert.equal(st.migration.from, 'v1');
    const names = st.household.members.map((m) => m.name);
    assert.deepEqual(names, ['Adult 1', 'Adult 2', 'Toddler', 'Infant']);
    const [a1, a2, tod, inf] = st.household.members;
    assert.equal(a1.care.breastfeeding, true);
    assert.equal(a2.placeholder, true);
    assert.equal(S.memberGroup(tod, TODAY), 'toddler');
    assert.deepEqual(tod.age, { value: 2.5, unit: 'years', recordedAt: TODAY });
    assert.equal(tod.weightLb, 28);
    assert.ok(tod.conditions.includes('eczema'), 'eczema parsed from allergy text');
    assert.equal(tod.legacy.allergiesText, 'Eczema (avoid neomycin/fragrance)');
    assert.equal(S.memberGroup(inf, TODAY), 'infant');
    assert.equal(inf.infantFeeding, 'breast');
    assert.equal(inf.meds[0].name, 'Vitamin D 400 IU/day');
    assert.equal(inf.legacy.medsText, 'Vitamin D 400 IU/day');
    assert.deepEqual(st.scenario.hazards, ['earthquake', 'wildfire_smoke', 'psps']);
    assert.equal(st.scenario.regionPreset, 'ca');
    assert.equal(st.scenario.durationDays, 14);
    assert.deepEqual(st.scenario.vehicles.map((v) => v.kind), ['ev_std', 'ev_std']);
    assert.equal(st.view, 'shop');
    assert.deepEqual(st.checked, { 't0-01': true, 't1-04': true });
    assert.deepEqual(st.gobagChecked, { 'backpack-3': true });
    assert.equal(st.onboarding.completed, true);
  });

  test('v1 medCard contacts, meds lines, cold-chain text and tetanus are preserved', () => {
    const st = S.migrateV1({
      profile: V1_FAMILY,
      medCard: {
        members: [
          { id: 'm1', name: 'Sam', role: 'Adult', weightLb: '180', allergies: 'Penicillin', meds: 'Insulin glargine 20u\nMetformin 500mg', tetanus: '2024-06', coldChain: 'Insulin 59–86°F ≤28d' },
          { id: 'm9', name: 'Ava', role: 'Infant (2 mo)', weightLb: '11', allergies: '', meds: '', tetanus: '', coldChain: '' }
        ],
        pediatrician: 'Dr. P 555-1111', pharmacy: 'CVS', insurance: 'Kaiser #1', outOfStateContact: 'Aunt', meetupHome: 'Mailbox', meetupNeighborhood: 'School', meetupOutOfArea: 'Fresno', obDoctor: 'Dr. O'
      }
    }, TODAY);
    const sam = st.household.members.find((m) => m.name === 'Sam');
    assert.equal(sam.meds.length, 2);
    assert.ok(sam.meds.every((m) => m.coldChain));
    assert.equal(sam.tetanusDate, '2024-06');
    assert.equal(sam.allergies[0].name, 'Penicillin');
    assert.equal(sam.legacy.coldChainText, 'Insulin 59–86°F ≤28d');
    assert.equal(st.contacts.pediatrician, 'Dr. P 555-1111');
    assert.equal(st.contacts.meetupOutOfArea, 'Fresno');
    assert.equal(st.contacts.obDoctor, 'Dr. O');
    const ava = st.household.members.find((m) => m.name === 'Ava');
    assert.equal(S.memberGroup(ava, TODAY), 'infant');
    // family4 reconciliation: second adult + toddler placeholders added
    assert.ok(st.household.members.some((m) => m.placeholder && m.name === 'Adult 2'));
    assert.ok(st.household.members.some((m) => m.placeholder && m.name === 'Toddler'));
    assert.ok(st.migration.notes.length >= 2);
    assert.equal(plan(st).hasColdChain, true);
  });

  test('adults2: untouched default kids dropped, edited kids kept with countInPlan:false', () => {
    const untouched = S.migrateV1({ profile: V1_ADULTS }, TODAY);
    assert.deepEqual(untouched.household.members.map((m) => m.name), ['Adult 1', 'Adult 2']);
    const edited = S.migrateV1({
      profile: V1_ADULTS,
      medCard: { members: [S.V1_DEFAULT_MEMBERS[0], { ...S.V1_DEFAULT_MEMBERS[1], weightLb: '31' }, S.V1_DEFAULT_MEMBERS[2]] }
    }, TODAY);
    const tod = edited.household.members.find((m) => m.name === 'Toddler');
    assert.ok(tod, 'edited toddler kept');
    assert.equal(tod.countInPlan, false);
    assert.equal(tod.weightLb, 31);
    assert.ok(!edited.household.members.some((m) => m.name === 'Infant'), 'untouched infant dropped');
    const P = plan(edited);
    assert.equal(P.people, 2);
    assert.equal(P.hasKids, false);
    assert.match(edited.migration.notes.join(' '), /not counted/);
  });

  test('family4 formula / none feeding', () => {
    const f = S.migrateV1({ profile: { ...V1_FAMILY, feeding: 'formula' } }, TODAY);
    assert.equal(f.household.members.find((m) => m.name === 'Infant').infantFeeding, 'formula');
    assert.ok(!f.household.members.some((m) => m.care.breastfeeding));
    const n = S.migrateV1({ profile: { ...V1_FAMILY, feeding: 'none' } }, TODAY);
    assert.ok(!n.household.members.some((m) => m.name === 'Infant'), 'untouched infant removed for "older kids only"');
  });

  test('every v1 extra maps to a v2 destination', () => {
    const st = S.migrateV1({ profile: { ...V1_FAMILY, ca: false, vehicle: 'gas', extras: ['cold', 'hurricane', 'tornado', 'desert', 'rural', 'pets', 'older', 'coldchain'] } }, TODAY);
    assert.deepEqual(new Set(st.scenario.hazards), new Set(['freeze_cold', 'hurricane_flood', 'tornado', 'extreme_heat']));
    assert.equal(st.scenario.housing.type, 'mobile_rural');
    assert.equal(st.household.pets.length, 1);
    assert.equal(st.household.pets[0].type, 'dog');
    assert.deepEqual(new Set(st.scenario.extraTopics), new Set(['older_medical', 'coldchain']));
    assert.deepEqual(st.scenario.vehicles.map((v) => v.kind), ['gas']);
    assert.equal(st.scenario.regionPreset, null);
    const apt = S.migrateV1({ profile: { ...V1_FAMILY, extras: ['apartment'] } }, TODAY);
    assert.equal(apt.scenario.housing.type, 'apartment');
    assert.equal(apt.scenario.housing.hasGarage, false);
  });

  test('migration is idempotent through normalize (v2 → normalize → same)', () => {
    const st = S.migrateV1(v1State(V1_FAMILY), TODAY);
    const again = S.normalize(JSON.parse(JSON.stringify(st)));
    assert.deepEqual(again, st);
  });
});

/* =================================================================== */
describe('golden parity with v1', () => {
  for (const [name, p] of [['family4', V1_FAMILY], ['adults2', V1_ADULTS]]) {
    test(`${name}: visible item set identical to v1`, () => {
      const st = S.migrateV1({ profile: p }, TODAY);
      const P = plan(st);
      const v1ids = DATA.items.filter((i) => v1Relevant(i, p)).map((i) => i.id);
      assert.deepEqual(visible(st, P), v1ids);
    });
    test(`${name}: Tier 1 & Tier 2 totals within ±10% of v1`, () => {
      const st = S.migrateV1({ profile: p }, TODAY);
      const P = plan(st);
      for (const tier of [1, 2]) {
        const [lo, hi] = v1Totals(p, tier);
        const t = S.computeTierStats(DATA, tier, P, st);
        assert.ok(Math.abs(t.totalLo / lo - 1) <= 0.10, `T${tier} lo ${t.totalLo} vs ${lo}`);
        assert.ok(Math.abs(t.totalHi / hi - 1) <= 0.10, `T${tier} hi ${t.totalHi} vs ${hi}`);
      }
    });
  }

  test('all v1 profile combinations differ from v1 only by intentional, documented rules', () => {
    const ALLOWED = new Set([
      't0-13', // garage-door backup hidden for apartments
      't3-10', // caravan radios need ≥2 vehicles
      't3-20', // no gas cans in apartments (data warning)
      't1-17', // anti-tip anchors also for kids outside CA
      't3-09', // NOAA radio also for hurricane / winter storm
      't0-15', 't2-15', // clean-air room / heat kit also for extreme heat
      't2-01', // Block B appears when heat / pets push water over 28 gal
      't2-19' // women's health now follows care flags (menstruating/pregnant/postpartum/nursing) or an infant
    ]);
    const unexpected = new Set();
    for (const hh of ['family4', 'adults2']) for (const feeding of ['nursing', 'formula', 'none']) for (const ca of [true, false])
      for (const vehicle of ['ev_std', 'ev_v2l', 'gas']) for (const ex of [[], ['cold'], ['hurricane'], ['tornado'], ['desert'], ['rural'], ['apartment'], ['pets'], ['older'], ['coldchain']]) {
        if (hh === 'adults2' && feeding !== 'none') continue;
        const p = { household: hh, feeding, ca, vehicle, extras: ex };
        const st = S.migrateV1({ profile: p }, TODAY);
        const P = plan(st);
        for (const i of DATA.items) if (v1Relevant(i, p) !== S.isItemRelevant(i, P, st) && !ALLOWED.has(i.id)) unexpected.add(`${i.id} ${JSON.stringify(p)}`);
      }
    assert.deepEqual([...unexpected], []);
  });
});

/* =================================================================== */
describe('water math', () => {
  test('family of 4 (nursing) 14 d = 60 gal (64 with buffer); 2 adults = 28 (30)', () => {
    const fam = plan(S.migrateV1({ profile: V1_FAMILY }, TODAY));
    assert.equal(fam.water.perDay, 4.25);
    assert.equal(fam.water.targetGal, 60);
    assert.equal(fam.water.bufferGal, 64);
    assert.equal(fam.water.blockAJugs, 4);
    assert.equal(fam.water.blockBGal, 32);
    assert.equal(fam.water.blockBCases, 6);
    const ad = plan(S.migrateV1({ profile: V1_ADULTS }, TODAY));
    assert.equal(ad.water.targetGal, 28);
    assert.equal(ad.water.bufferGal, 30);
    assert.equal(ad.water.blockBGal, 0);
  });
  test('extreme heat doubles human water; pets add by species/size', () => {
    const st = household([{ ageGroup: 'adult' }], { durationDays: 7, hazards: ['extreme_heat'] }, {
      pets: [S.makePet({ type: 'dog', weightLb: 70 }), S.makePet({ type: 'cat', count: 2 })]
    });
    const P = plan(st);
    assert.equal(P.water.humanPerDay, 2);
    assert.ok(Math.abs(P.water.petPerDay - 1.2) < 1e-9);
    assert.equal(P.water.targetGal, Math.ceil(3.2 * 7));
  });
  test('solo 3-day plan needs 1 jug and no Block B', () => {
    const P = plan(household([{ ageGroup: 'adult' }], { durationDays: 3 }));
    assert.equal(P.water.targetGal, 3);
    assert.equal(P.water.blockAJugs, 1);
    assert.equal(P.water.blockBGal, 0);
  });
  test('well water adds a flush-water note', () => {
    const P = plan(household([{ ageGroup: 'adult' }], { waterSource: 'well' }));
    assert.match(P.water.notes.join(' '), /pump/);
  });
});

describe('calorie math', () => {
  test('family4 golden = 5,400–6,700 kcal/day; 2 adults = 4,000–4,800', () => {
    const fam = plan(S.migrateV1({ profile: V1_FAMILY }, TODAY));
    assert.equal(fam.calories.perDayLo, 5400);
    assert.equal(fam.calories.perDayHi, 6700);
    assert.equal(fam.calories.totalLo, 5400 * 14);
    const ad = plan(S.migrateV1({ profile: V1_ADULTS }, TODAY));
    assert.deepEqual([ad.calories.perDayLo, ad.calories.perDayHi], [4000, 4800]);
  });
  test('sex, pregnancy trimester and cold multiplier', () => {
    const P = plan(household([
      { ageGroup: 'adult', gender: 'male' },
      { ageGroup: 'adult', gender: 'female', care: { pregnant: true, dueDate: S.addDaysISO(TODAY, 40) } }
    ], { hazards: ['winter_storm'] }));
    // male 2200–2800, female 1800–2200 + 3rd trimester 450 → ×1.1
    assert.equal(P.calories.perDayLo, Math.round(2200 * 1.1) + Math.round(2250 * 1.1));
    assert.equal(P.calories.perDayHi, Math.round(2800 * 1.1) + Math.round(2650 * 1.1));
  });
});

describe('consumables', () => {
  test('v1 golden: 448 oz formula, 12–20 RTF backup bottles, 150/100 diapers, 500 wipes, 2 cycles', () => {
    const fam = plan(S.migrateV1({ profile: V1_FAMILY }, TODAY));
    const c = fam.consumables;
    assert.equal(c.rtfInsurance[0].bottlesLo, 12);
    assert.equal(c.rtfInsurance[0].bottlesHi, 20);
    assert.deepEqual(c.diapers.perChild.map((d) => d.count), [100, 150]);
    assert.equal(c.diapers.wipes, 500);
    const formula = plan(S.migrateV1({ profile: { ...V1_FAMILY, feeding: 'formula' } }, TODAY));
    assert.equal(formula.consumables.formulaTotalOz, 448);
    const m = plan(household([{ ageGroup: 'adult', care: { menstruating: true } }], { durationDays: 14 })).consumables.menstrual;
    assert.equal(m.cycles, 2);
    assert.equal(m.products, 50);
  });
  test('formula scales with weight, combo halves, older infants floor at 24 oz', () => {
    const st = household([
      { age: { value: 2, unit: 'months', recordedAt: TODAY }, weightLb: 10, infantFeeding: 'formula' },
      { age: { value: 8, unit: 'months', recordedAt: TODAY }, weightLb: 8, infantFeeding: 'combo' }
    ], { durationDays: 7 });
    const f = plan(st).consumables.formula;
    assert.equal(f[0].ozPerDay, 25);
    assert.equal(f[1].ozPerDay, 12);
  });
  test('cash target, masks, hearing batteries, pet food', () => {
    const st = household([
      { ageGroup: 'adult', devices: [{ type: 'hearing_aids', battery: '312 zinc' }] }, { ageGroup: 'adult' },
      { age: { value: 6, unit: 'years', recordedAt: TODAY } }
    ], { durationDays: 14, hazards: ['wildfire_smoke'] }, { pets: [S.makePet({ type: 'dog', weightLb: 40, name: 'Rex' })] });
    const c = plan(st).consumables;
    assert.equal(c.cashTarget, 1100);
    assert.equal(c.masks.n95Packs, 1);
    assert.equal(c.masks.kf94Packs, 1);
    assert.equal(c.hearingBatteries[0].count, 6);
    assert.ok(c.pets[0].foodLbPerDay > 0.5 && c.pets[0].foodLbPerDay < 0.8);
  });
});

describe('power math', () => {
  test('golden: 2 adults ≈ 100–150 Wh/day; family4 ≈ 163–245 (HEPA shown separately)', () => {
    const ad = plan(S.migrateV1({ profile: V1_ADULTS }, TODAY)).power;
    assert.deepEqual([ad.lo, ad.hi], [100, 150]);
    assert.ok(ad.extras.some((e) => e.key === 'hepa'));
    assert.ok(ad.hiWithExtras > ad.hi);
    const fam = plan(S.migrateV1({ profile: V1_FAMILY }, TODAY)).power;
    assert.deepEqual([fam.lo, fam.hi], [163, 245]);
    assert.equal(fam.fitsTier1Station, true);
  });
  test('CPAP adds 40–60 Wh; no backup → 0 nights covered → red alert', () => {
    const st = household([{ ageGroup: 'adult', name: 'Dad', devices: [{ type: 'cpap' }] }]);
    const P = plan(st);
    assert.equal(P.power.devicesWhLo, 40);
    assert.equal(P.power.devicesWhHi, 60);
    assert.equal(P.power.deviceNightsCovered, 0);
    const alerts = S.calcAlerts(st, P, null, TODAY);
    assert.ok(alerts.some((a) => a.kind === 'power' && a.level === 'red'));
    st.scenario.backupPower = { ...st.scenario.backupPower, kind: 'power_station', capacityWh: 300 };
    const P2 = plan(st);
    assert.ok(P2.power.deviceNightsCovered >= 3);
    assert.ok(!S.calcAlerts(st, P2, null, TODAY).some((a) => a.kind === 'power'));
  });
  test('oxygen concentrator flags red and promotes the Tier 2 station', () => {
    const st = household([{ ageGroup: 'senior', devices: [{ type: 'oxygen_concentrator' }] }]);
    const P = plan(st);
    assert.ok(P.power.flags.includes('o2'));
    assert.equal(P.power.fitsTier1Station, false);
    assert.equal(S.itemPlan(DATA.items.find((i) => i.id === 't3-02'), P, st).effectiveTier, 2);
    assert.ok(S.calcAlerts(st, P, null, TODAY).some((a) => a.kind === 'o2' && a.level === 'red'));
    assert.ok(S.generatedItems(P, st, []).some((g) => g.id.startsWith('g-o2plan-')));
  });
  test('battery autonomy and EV V2L days', () => {
    const st = household([{ ageGroup: 'adult' }, { ageGroup: 'adult' }], {
      vehicles: [{ kind: 'ev_v2l', batteryKWh: 80 }],
      backupPower: { kind: 'power_station', capacityWh: 1000, solarW: 0 }
    });
    const P = plan(st);
    assert.equal(P.power.autonomyDays, Math.round((850 / P.power.hi) * 10) / 10);
    assert.ok(P.power.evDays > 20);
  });
});

/* =================================================================== */
describe('alerts', () => {
  const insulin = (o = {}) => S.makeMed({ name: 'Insulin', critical: true, coldChain: true, roomTempLimitDays: 28, roomTempMaxF: 86, supply: { mode: 'days', days: 20, asOf: TODAY }, ...o });
  test('supply shortfall is red; buffer below 30 for critical is amber; ok is silent', () => {
    let st = household([{ name: 'Mom', ageGroup: 'adult', meds: [insulin()] }], { durationDays: 28 });
    let a = S.calcAlerts(st, plan(st), null, TODAY);
    const sup = a.find((x) => x.kind === 'supply');
    assert.equal(sup.level, 'red');
    assert.equal(sup.shortfallDays, 8);
    assert.equal(a[0].kind, 'supply', 'critical red sorts first');
    st = household([{ ageGroup: 'adult', meds: [insulin({ supply: { mode: 'days', days: 25, asOf: TODAY } })] }], { durationDays: 14 });
    a = S.calcAlerts(st, plan(st), null, TODAY);
    assert.equal(a.find((x) => x.kind === 'supply').level, 'amber');
    st = household([{ ageGroup: 'adult', meds: [S.makeMed({ name: 'Statin', supply: { mode: 'days', days: 60, asOf: TODAY } })] }], { durationDays: 14 });
    assert.ok(!S.calcAlerts(st, plan(st), null, TODAY).some((x) => x.kind === 'supply'));
  });
  test('supply ages from asOf and supports unit counts', () => {
    const st = household([{ ageGroup: 'adult', meds: [S.makeMed({ name: 'Keppra', critical: true, schedule: 'bid', unitsPerDose: 1, supply: { mode: 'count', unitsOnHand: 60, asOf: S.addDaysISO(TODAY, -20) } })] }], { durationDays: 14 });
    const med = st.household.members[0].meds[0];
    assert.equal(S.medDaysNow(med, TODAY), 10);
    const a = S.calcAlerts(st, plan(st), null, TODAY).find((x) => x.kind === 'supply');
    assert.equal(a.level, 'red');
    assert.equal(a.shortfallDays, 4);
  });
  test('cold-chain: red when room-temp limit < plan; Frio alone does NOT clear red alert; active refrigeration clears it; Frio clears heat-spike amber alert', () => {
    const st = household([{ ageGroup: 'adult', meds: [S.makeMed({ name: 'Dupixent', coldChain: true, roomTempLimitDays: 14, roomTempMaxF: 77, supply: { mode: 'days', days: 90, asOf: TODAY } })] }], { durationDays: 28 });
    let a = S.calcAlerts(st, plan(st), null, TODAY);
    assert.ok(a.some((x) => x.kind === 'coldchain' && x.level === 'red'));
    // Evaporative Frio wallet protects against heat spikes only — MUST NOT suppress red alert when plan > roomTempLimitDays
    st.checked['t3-22'] = true;
    a = S.calcAlerts(st, plan(st), null, TODAY);
    const redWithFrio = a.find((x) => x.kind === 'coldchain' && x.level === 'red');
    assert.ok(redWithFrio, 'Frio must not clear red cold-chain alert when outage exceeds room-temp limit');
    assert.match(redWithFrio.detail, /does NOT refrigerate/);
    // Active refrigeration (>=450 Wh power station, V2L EV, or generator) clears red alert
    st.scenario.backupPower = { ...st.scenario.backupPower, kind: 'power_station', capacityWh: 1000 };
    a = S.calcAlerts(st, plan(st), null, TODAY);
    assert.ok(!a.some((x) => x.kind === 'coldchain'));
    // Within room-temp window (14d plan) + extreme_heat: amber heat-spike alert IS cleared by Frio
    const heatSt = household([{ ageGroup: 'adult', meds: [S.makeMed({ name: 'Insulin', coldChain: true, roomTempLimitDays: 28, roomTempMaxF: 86, supply: { mode: 'days', days: 90, asOf: TODAY } })] }], { durationDays: 14, hazards: ['extreme_heat'] });
    a = S.calcAlerts(heatSt, plan(heatSt), null, TODAY);
    assert.ok(a.some((x) => x.kind === 'coldchain' && x.level === 'amber'));
    heatSt.checked['t3-22'] = true;
    a = S.calcAlerts(heatSt, plan(heatSt), null, TODAY);
    assert.ok(!a.some((x) => x.kind === 'coldchain'));
  });
  test('FDA cold-chain presets split GLP-1s & Enbrel accurately, and AAP dosing bands cover 12–95 lb continuously', () => {
    const byKey = Object.fromEntries(S.MED_ROOM_TEMP_PRESETS.map((p) => [p.key, p]));
    assert.equal(byKey.insulin.roomTempLimitDays, 28);
    assert.equal(byKey.dupixent.roomTempLimitDays, 14);
    assert.equal(byKey.humira.roomTempLimitDays, 14);
    assert.equal(byKey.enbrel.roomTempLimitDays, 30);
    assert.equal(byKey.ozempic.roomTempLimitDays, 56);
    assert.equal(byKey.wegovy.roomTempLimitDays, 28);
    assert.equal(byKey.tirzepatide.roomTempLimitDays, 21);
    for (let w = 12; w <= 95; w++) {
      const band = DATA.dosing.bands.find((b) => w >= b.minLb && w <= b.maxLb);
      assert.ok(band, `missing dosing band for ${w} lb`);
    }
    assert.equal(DATA.dosing.bands.find((b) => b.minLb === 18).ibuChild, '4 mL');
    assert.equal(DATA.dosing.bands.find((b) => b.minLb === 72).acet, '15 mL');
  });
  test('PRN expiry, missing epinephrine, no-car, elevator, pets carrier, NWS alerts, backup nudge', () => {
    const st = household([{ name: 'Kid', age: { value: 7, unit: 'years', recordedAt: TODAY }, allergies: [{ name: 'Peanut', kind: 'food', severity: 'anaphylaxis' }],
      meds: [S.makeMed({ name: 'Albuterol', prn: true, expires: '2026-11' })] }],
    { vehicles: [], housing: { type: 'apartment', elevatorDependent: true } }, { pets: [S.makePet({ type: 'cat' })] });
    const intel = { alerts: { fetchedAt: '2026-12-06T10:00:00Z', items: [{ id: 'x1', event: 'Red Flag Warning', severity: 'Severe', headline: 'Critical fire weather' }] } };
    const kinds = S.calcAlerts(st, plan(st, intel), intel, TODAY, { persisted: false, iosNonStandalone: true }).map((a) => a.kind);
    for (const k of ['expiry', 'epi', 'evac', 'pets', 'nws', 'storage']) assert.ok(kinds.includes(k), `missing ${k}`);
  });
});

/* =================================================================== */
describe('relevance & scaling', () => {
  test('cold-chain promotes Frio to Tier 1 with a reason', () => {
    const st = household([{ name: 'Dad', ageGroup: 'adult', meds: [S.makeMed({ name: 'Insulin', coldChain: true })] }]);
    const p = S.itemPlan(DATA.items.find((i) => i.id === 't3-22'), plan(st), st);
    assert.equal(p.relevant, true);
    assert.equal(p.effectiveTier, 1);
    assert.equal(p.promoted, true);
    assert.match(p.reasons.join(' '), /Insulin \(Dad\)/);
  });
  test('7-day plan hides Pantry Week 2; 28-day plan triples it', () => {
    const base = [{ ageGroup: 'adult' }, { ageGroup: 'adult' }];
    const w2 = DATA.items.find((i) => i.id === 't2-08');
    assert.equal(S.isItemRelevant(w2, plan(household(base, { durationDays: 7 }))), false);
    const p28 = S.itemPlan(w2, plan(household(base, { durationDays: 28 })), null);
    assert.deepEqual(p28.cost, [w2.cost2A[0] * 3, w2.cost2A[1] * 3]);
    assert.match(p28.qtyText, /×3 weeks/);
  });
  test('hazard boosts and diet callouts', () => {
    const st = household([{ ageGroup: 'adult', diet: ['vegan', 'nut_allergy'] }], { hazards: ['cyber_comms'] });
    const P = plan(st);
    assert.equal(S.itemPlan(DATA.items.find((i) => i.id === 't1-10'), P, st).priority, 'boost');
    const pantry = S.itemPlan(DATA.items.find((i) => i.id === 't1-09'), P, st);
    assert.ok(pantry.dietNotes.some((n) => /Vegan/.test(n)));
    assert.ok(pantry.dietNotes.some((n) => /sunflower/.test(n)));
  });
  test('scaling is monotonic as households grow (water, kcal, Tier 1 cost)', () => {
    let prev = null;
    for (let n = 1; n <= 8; n++) {
      const st = household(Array.from({ length: n }, () => ({ ageGroup: 'adult' })), { durationDays: 14 });
      const P = plan(st);
      const t1 = S.computeTierStats(DATA, 1, P, st);
      const cur = [P.water.targetGal, P.calories.perDayLo, t1.totalLo];
      if (prev) cur.forEach((v, i) => assert.ok(v >= prev[i], `n=${n} index ${i}`));
      prev = cur;
    }
  });
  test('formatMoneyRange', () => {
    assert.equal(S.formatMoneyRange(0, 0), '$0');
    assert.equal(S.formatMoneyRange(50, 50), '$50');
    assert.equal(S.formatMoneyRange(1203, 1811), '$1,203–$1,811');
  });
});

describe('generated, custom & shop list', () => {
  test('generated items have stable ids and costs; custom items join their tier', () => {
    const st = household([
      { name: 'Mom', ageGroup: 'adult', care: { menstruating: true }, devices: [{ type: 'glasses' }], meds: [S.makeMed({ name: 'Lamotrigine', critical: true, supply: { mode: 'days', days: 5, asOf: TODAY } })] }
    ], { durationDays: 14, vehicles: [], waterSource: 'well' }, { pets: [S.makePet({ id: 'p_rex', type: 'dog', weightLb: 50, name: 'Rex' })] });
    st.custom.shopItems.push(S.makeCustomShopItem({ id: 'c_1', tier: 2, title: 'Spare car key', costLo: 10, costHi: 20 }));
    const P = plan(st);
    const alerts = S.calcAlerts(st, P, null, TODAY);
    const gen = S.generatedItems(P, st, alerts);
    const ids = gen.map((g) => g.id);
    for (const id of ['g-menstrual', 'g-pet-p_rex', 'g-evac-ride', 'g-well-flush']) assert.ok(ids.includes(id), id);
    assert.ok(ids.some((id) => id.startsWith('g-rx-')));
    assert.ok(ids.some((id) => id.startsWith('g-glasses-')));
    assert.deepEqual(S.generatedItems(P, st, alerts).map((g) => g.id), ids, 'deterministic ids');
    const list = S.buildShopList(DATA, P, st, alerts);
    const custom = list.find((e) => e.item.id === 'c_1');
    assert.equal(custom.plan.effectiveTier, 2);
    const t2 = S.computeTierStats(DATA, 2, P, st, { alerts });
    const t2NoGen = S.computeTierStats(DATA, 2, P, st, { alerts, includeGenerated: false });
    assert.equal(t2.totalLo - t2NoGen.totalLo, 10);
    st.checked.c_1 = true;
    assert.equal(S.computeTierStats(DATA, 2, P, st, { alerts }).done - t2.done, 1);
  });
});

describe('gobagPlan', () => {
  test('2 adults: kid-only lines hidden but original index ids & checks preserved', () => {
    const st = S.migrateV1({ profile: V1_ADULTS, gobagChecked: { 'backpack-12': true, 'backpack-0': true } }, TODAY);
    const gp = S.gobagPlan(DATA, plan(st), st);
    const bp = gp.groups.find((g) => g.key === 'backpack');
    const rtf = bp.items.find((x) => x.id === 'backpack-12');
    assert.match(rtf.text, /RTF formula/);
    assert.equal(rtf.hidden, true);
    assert.equal(rtf.checked, true);
    assert.equal(bp.items.find((x) => x.id === 'backpack-0').hidden, false);
    assert.equal(bp.items.length, DATA.gobag.backpack.length);
  });
  test('family4: all lines visible with household hints; generated & custom lines added', () => {
    const st = S.migrateV1({ profile: V1_FAMILY }, TODAY);
    st.household.members[0].meds.push(S.makeMed({ id: 'rx_a', name: 'Sertraline' }));
    st.custom.gobagItems.push(S.makeCustomGobagItem({ id: 'cg_1', group: 'carTote', text: 'Phone charger cable' }));
    const gp = S.gobagPlan(DATA, plan(st), st);
    const bp = gp.groups.find((g) => g.key === 'backpack');
    assert.ok(bp.items.filter((x) => x.source === 'data').every((x) => !x.hidden));
    assert.match(bp.items.find((x) => /N95/.test(x.text)).hint, /2 adult N95 \+ 1 child KF94/);
    assert.ok(bp.items.some((x) => x.id === 'gen-med-rx_a'));
    assert.ok(gp.groups.find((g) => g.key === 'carTote').items.some((x) => x.id === 'cust-cg_1'));
  });
});

/* =================================================================== */
describe('normalize, storage, import/export', () => {
  test('normalize repairs garbage input', () => {
    const st = S.normalize({ scenario: { durationDays: 999, hazards: ['tornado', 'meteor'], housing: { type: 'castle', floors: -3 }, vehicles: [{ kind: 'rocket' }] },
      household: { members: [{ id: 'x', age: { value: 'abc' }, gender: 'robot', conditions: ['asthma', 'bogus'] }, { id: 'x' }] },
      checked: { a: true, b: 'yes' }, prefs: { textScale: 7 }, shopFilter: { tier: 9 } });
    assert.equal(st.scenario.durationDays, 90);
    assert.deepEqual(st.scenario.hazards, ['tornado']);
    assert.equal(st.scenario.housing.type, 'house');
    assert.equal(st.scenario.housing.floors, 1);
    assert.equal(st.scenario.vehicles[0].kind, 'gas');
    assert.equal(st.household.members[0].gender, 'unspecified');
    assert.deepEqual(st.household.members[0].conditions, ['asthma']);
    assert.notEqual(st.household.members[0].id, st.household.members[1].id, 'duplicate ids repaired');
    assert.deepEqual(st.checked, { a: true });
    assert.equal(st.prefs.textScale, 1);
    assert.equal(st.shopFilter.tier, 'all');
    assert.equal(S.normalize(null).household.members.length, 1, 'always ≥1 member');
  });

  test('loadState migrates v1 once, writes v2, leaves v1 untouched', () => {
    const v1raw = JSON.stringify(v1State(V1_FAMILY));
    const mem = memStorage({ prep_kit_state_v1: v1raw });
    const st = S.loadState(mem, TODAY);
    assert.equal(st.migration.from, 'v1');
    assert.equal(mem.getItem('prep_kit_state_v1'), v1raw);
    assert.ok(mem.getItem('prep_kit_state_v2'));
    const again = S.loadState(mem, TODAY);
    assert.equal(again.household.members.length, st.household.members.length);
    assert.equal(S.loadState(memStorage(), TODAY).onboarding.completed, false, 'fresh users see presets');
    assert.equal(S.loadState(memStorage({ prep_kit_state_v2: '{bad json' }), TODAY).schemaVersion, 2);
  });

  test('scheduleSave debounces and flushSave writes immediately', async () => {
    const mem = memStorage();
    const st = S.normalize({});
    S.scheduleSave(st, mem, 30);
    S.scheduleSave(st, mem, 30);
    assert.equal(mem.getItem('prep_kit_state_v2'), null);
    assert.equal(S.flushSave(), true);
    assert.ok(mem.getItem('prep_kit_state_v2'));
    assert.equal(S.flushSave(), false, 'nothing pending');
    const mem2 = memStorage();
    S.scheduleSave(st, mem2, 10);
    await new Promise((r) => setTimeout(r, 40));
    assert.ok(mem2.getItem('prep_kit_state_v2'));
  });

  test('resetAll clears v1, v2 and intel keys', () => {
    const mem = memStorage({ prep_kit_state_v1: '{}', prep_kit_state_v2: '{}', prep_kit_intel_v1: '{}' });
    const st = S.resetAll(mem);
    assert.equal(mem._map.size, 0);
    assert.equal(st.schemaVersion, 2);
  });

  test('exportBundle (with/without medical) round-trips through importBundle', () => {
    const st = household([{ name: 'Dad', ageGroup: 'adult', bloodType: 'O+', meds: [S.makeMed({ name: 'Insulin' })], allergies: [{ name: 'Sulfa' }] }]);
    const intel = { zip: '94107', fetchedAt: '2026-12-06T00:00:00Z' };
    const full = S.exportBundle(st, intel, { includeMedical: true });
    assert.equal(full.app, 'outage-prep-kit');
    const back = S.importBundle(JSON.stringify(full), TODAY);
    assert.equal(back.from, 'v2');
    assert.equal(back.state.household.members[0].meds[0].name, 'Insulin');
    assert.equal(back.intel.zip, '94107');
    const lite = S.exportBundle(st, intel, { includeMedical: false });
    assert.equal(lite.medicalIncluded, false);
    assert.deepEqual(lite.state.household.members[0].meds, []);
    assert.equal(lite.state.household.members[0].bloodType, '');
    assert.equal(st.household.members[0].meds.length, 1, 'export does not mutate state');
  });

  test('importBundle accepts v1 exports and rejects junk', () => {
    const v1export = { exportedAt: 'x', app: 'outage-prep-kit', state: v1State(V1_ADULTS) };
    const r = S.importBundle(JSON.stringify(v1export), TODAY);
    assert.equal(r.from, 'v1');
    assert.equal(r.state.household.members.length, 2);
    assert.throws(() => S.importBundle('not json'));
    assert.throws(() => S.importBundle(JSON.stringify([1, 2])));
    assert.throws(() => S.importBundle(JSON.stringify({ hello: 'world' })));
  });

  test('applyPreset replace vs append', () => {
    const st = S.applyPreset(S.normalize({}), 'couple', 'replace', TODAY);
    assert.equal(st.household.members.length, 2);
    const more = S.applyPreset(st, 'solo', 'append', TODAY);
    assert.equal(more.household.members.length, 3);
    assert.equal(S.applyPreset(st, 'nope').household.members.length, 2);
  });

  test('ages advance automatically from recordedAt', () => {
    const m = S.makeMember({ age: { value: 11, unit: 'months', recordedAt: '2025-12-01' } });
    assert.equal(S.memberGroup(m, '2025-12-02'), 'infant');
    assert.equal(S.memberGroup(m, TODAY), 'toddler');
  });

  test('formatPlanSummary', () => {
    const P = plan(S.migrateV1({ profile: V1_FAMILY }, TODAY), { zip: '94107', place: { city: 'San Francisco', stateAbbr: 'CA' } });
    assert.equal(S.formatPlanSummary(P, { zip: '94107', place: { city: 'San Francisco', stateAbbr: 'CA' } }),
      '4 people · toddler 2 y · baby 4 mo · 14 days · Earthquake, Smoke, Blackouts · 94107 San Francisco, CA');
  });

  test('browser-only helpers no-op cleanly in Node', async () => {
    const r = await S.requestPersistentStorage();
    assert.equal(typeof r.supported, 'boolean');
    const ready = await S.getStorageReadiness(S.normalize({}), null);
    assert.ok(Array.isArray(ready.items) && ready.items.length === 5);
  });

  test('STATE_V2_DEFAULT includes playbookChecked and normalize sanitizes it', () => {
    assert.deepEqual(S.STATE_V2_DEFAULT.playbookChecked, {});
    const longKey = 'step-' + 'x'.repeat(100);
    const rawPlaybook = {
      'power-1': true,
      'quake-2': false,
      'smoke-3': 'yes',
      'water-4': 1,
      '': true,
      [longKey]: true
    };
    const st = S.normalize({ playbookChecked: rawPlaybook });
    assert.deepEqual(st.playbookChecked, {
      'power-1': true,
      [longKey.slice(0, 80)]: true
    });

    const overLimit = {};
    for (let i = 0; i < 250; i++) overLimit[`s-${i}`] = true;
    const capped = S.normalize({ playbookChecked: overLimit });
    assert.equal(Object.keys(capped.playbookChecked).length, 200);
  });

  test('exportBundle + importBundle round-trips playbookChecked (with and without medical) and resetAll clears it', () => {
    const st = household(
      [{ name: 'Dad', ageGroup: 'adult', meds: [S.makeMed({ name: 'Insulin' })] }],
      {},
      { state: { playbookChecked: { 'power-1': true, 'quake-3': true } } }
    );
    const full = S.exportBundle(st, null, { includeMedical: true });
    const backFull = S.importBundle(JSON.stringify(full), TODAY);
    assert.deepEqual(backFull.state.playbookChecked, { 'power-1': true, 'quake-3': true });

    const lite = S.exportBundle(st, null, { includeMedical: false });
    assert.deepEqual(lite.state.playbookChecked, { 'power-1': true, 'quake-3': true });
    const backLite = S.importBundle(JSON.stringify(lite), TODAY);
    assert.deepEqual(backLite.state.playbookChecked, { 'power-1': true, 'quake-3': true });

    const mem = memStorage({ prep_kit_state_v2: JSON.stringify(st) });
    const reset = S.resetAll(mem);
    assert.deepEqual(reset.playbookChecked, {});
  });

  test('STATE_V2_DEFAULT includes buyList and exports BUY_STORE_KEYS / BUY_FULFILLMENT_KEYS', () => {
    assert.deepEqual(S.BUY_STORE_KEYS, ['verified', 'target', 'walmart', 'amazon', 'homedepot', 'rei', 'costco', 'cvs']);
    assert.deepEqual(S.BUY_FULFILLMENT_KEYS, ['either', 'delivery', 'pickup']);
    assert.deepEqual(S.STATE_V2_DEFAULT.buyList, {
      selected: {},
      qty: {},
      stores: [],
      fulfillment: 'either',
      budgetCap: null,
      customNote: ''
    });
  });

  test('normalize sanitizes buyList fields, caps entries/lengths, and clamps ranges', () => {
    const longSku = 'sku-' + 'a'.repeat(120);
    const rawSelected = {
      't1-04:nitecore': true,
      't1-05': false,
      't1-06': 'yes',
      '': true,
      [longSku]: true
    };
    const rawQty = {
      't1-04:nitecore': 2.6,
      't1-05': 5000,
      'zero': 0,
      'neg': -3,
      'nan': 'abc',
      'bool': true,
      'inf': Infinity,
      '': 4,
      [longSku]: '3.2'
    };
    const st = S.normalize({
      buyList: {
        selected: rawSelected,
        qty: rawQty,
        stores: ['target', 'target', 'bogus_store', 'rei', 'costco'],
        fulfillment: 'drone',
        budgetCap: 150000,
        customNote: 'x'.repeat(1200)
      }
    });
    assert.deepEqual(st.buyList.selected, {
      't1-04:nitecore': true,
      [longSku.slice(0, 100)]: true
    });
    assert.deepEqual(st.buyList.qty, {
      't1-04:nitecore': 3,
      't1-05': 999,
      [longSku.slice(0, 100)]: 3
    });
    assert.deepEqual(st.buyList.stores, ['target', 'rei', 'costco']);
    assert.equal(st.buyList.fulfillment, 'either');
    assert.equal(st.buyList.budgetCap, 99999);
    assert.equal(st.buyList.customNote.length, 1000);

    const overSelected = {};
    const overQty = {};
    for (let i = 0; i < 350; i++) {
      overSelected[`s-${i}`] = true;
      overQty[`q-${i}`] = i + 1;
    }
    const capped = S.normalize({
      buyList: {
        selected: overSelected,
        qty: overQty,
        fulfillment: 'pickup',
        budgetCap: 0
      }
    });
    assert.equal(Object.keys(capped.buyList.selected).length, 300);
    assert.equal(Object.keys(capped.buyList.qty).length, 300);
    assert.equal(capped.buyList.fulfillment, 'pickup');
    assert.equal(capped.buyList.budgetCap, null);
    assert.equal(S.normalize({ buyList: { budgetCap: -50 } }).buyList.budgetCap, null);
    assert.equal(S.normalize({ buyList: { budgetCap: 249.7 } }).buyList.budgetCap, 250);
  });

  test('exportBundle + importBundle round-trips buyList (medical stripping clears customNote only) and resetAll clears buyList', () => {
    const buyList = {
      selected: { 't1-04:nitecore': true, 't1-08:can_opener': true },
      qty: { 't1-08:can_opener': 2 },
      stores: ['target', 'rei'],
      fulfillment: 'delivery',
      budgetCap: 500,
      customNote: 'Avoid peanut ingredients; toddler has eczema'
    };
    const st = household(
      [{ name: 'Dad', ageGroup: 'adult', meds: [S.makeMed({ name: 'Insulin' })] }],
      {},
      { state: { buyList } }
    );

    const full = S.exportBundle(st, null, { includeMedical: true });
    const backFull = S.importBundle(JSON.stringify(full), TODAY);
    assert.deepEqual(backFull.state.buyList, buyList);

    const lite = S.exportBundle(st, null, { includeMedical: false });
    assert.equal(lite.state.buyList.customNote, '');
    assert.deepEqual(lite.state.buyList.selected, buyList.selected);
    assert.deepEqual(lite.state.buyList.qty, buyList.qty);
    assert.deepEqual(lite.state.buyList.stores, buyList.stores);
    assert.equal(lite.state.buyList.fulfillment, 'delivery');
    assert.equal(lite.state.buyList.budgetCap, 500);
    const backLite = S.importBundle(JSON.stringify(lite), TODAY);
    assert.equal(backLite.state.buyList.customNote, '');
    assert.deepEqual(backLite.state.buyList.selected, buyList.selected);
    assert.deepEqual(backLite.state.buyList.qty, buyList.qty);
    assert.equal(st.buyList.customNote, buyList.customNote, 'export does not mutate source state');

    const mem = memStorage({ prep_kit_state_v2: JSON.stringify(st) });
    const reset = S.resetAll(mem);
    assert.deepEqual(reset.buyList, {
      selected: {},
      qty: {},
      stores: [],
      fulfillment: 'either',
      budgetCap: null,
      customNote: ''
    });
  });
});

describe('data.js 2026.12.3 updates', () => {
  test('version is 2026.12.3, all 92 items intact, and t0-06 includes Cyber/Banking/Cloud Lockout setup', () => {
    assert.equal(DATA.version, '2026.12.3');
    assert.equal(DATA.items.length, 92);
    const t006 = DATA.items.find((i) => i.id === 't0-06');
    assert.ok(t006);
    assert.equal(t006.title, 'Print the Offline Recovery Folder');
    const txt = t006.runs.map((r) => r.t).join('');
    assert.match(txt, /2 separate banks/i);
    assert.match(txt, /email\/domain recovery path/i);
    assert.match(txt, /encrypted USB/i);
    assert.match(txt, /Emergency Kit/i);
    assert.match(txt, /2FA recovery codes/i);
    assert.match(txt, /Equifax, Experian, TransUnion/);
  });

  test('Appendix A4.6 includes 10-Minute Cyber, Banking & Cloud Lockout Mini-Checklist', () => {
    const a4 = DATA.appendices[0].sections.find((s) => s.id === 'A4');
    assert.ok(a4);
    const a46Idx = a4.blocks.findIndex((b) => b.type === 'h3' && b.id === 'A4.6');
    assert.ok(a46Idx >= 0);
    const a46Blocks = a4.blocks.slice(a46Idx);
    const text = a46Blocks.map((b) => (b.runs ? b.runs.map((r) => r.t).join('') : b.lines ? b.lines.map((l) => l.runs.map((r) => r.t).join('')).join(' ') : b.text || '')).join('\n');
    assert.match(text, /10-Minute Cyber, Banking & Cloud Lockout Mini-Checklist/);
    assert.match(text, /Two-Bank \/ Two-Network Redundancy/);
    assert.match(text, /Printed 2FA Backup Codes & Primary Email\/Domain Recovery/);
    assert.match(text, /Local Encrypted Copies of Vital Records/);
    assert.match(text, /Password Manager Emergency Kit & Partner Access/);
    assert.match(text, /Proactive Credit Freezes/);
  });

  test('Appendix B3 headings broadened while preserving clinical age safety thresholds', () => {
    const b3 = DATA.appendices[1].sections.find((s) => s.id === 'B3');
    assert.ok(b3);
    assert.equal(b3.title, 'B3. Infants (<1 yr) & Toddlers (1–3 yrs) Module');
    const b31 = b3.blocks.find((b) => b.type === 'h3' && b.id === 'B3.1');
    assert.ok(b31);
    assert.equal(b31.text, 'B3.1 Infant Feeding (<1 yr) — Breastfeeding vs. Formula Paths (2-Week Supply)');
  });
});

