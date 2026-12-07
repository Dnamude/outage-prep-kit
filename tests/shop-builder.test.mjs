// Unit tests for shop-builder.js — run: node --test tests/shop-builder.test.mjs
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
const Intel = require(path.join(ROOT, 'local-intel.js'));
const B = require(path.join(ROOT, 'shop-builder.js'));

const DATA = globalThis.PREP_DATA;
const TODAY = '2026-12-07';

function buildFamilyCA({
  diets = [],
  feeding = 'breast',
  eczema = true,
  cpap = true,
  pets = [],
  vehicles = [{ kind: 'ev_std', label: 'EV 1' }, { kind: 'ev_v2l', label: 'EV 2' }],
  hazards = ['earthquake', 'wildfire_smoke', 'psps'],
  durationDays = 14,
  housing = { type: 'house', floors: 2, waterHeater: 'tank' },
  checked = {},
  customShopItems = []
} = {}) {
  const members = [
    S.makeMember({
      id: 'm1',
      name: 'Alice Vance',
      ageGroup: 'adult',
      care: { breastfeeding: feeding === 'breast' },
      devices: cpap ? [{ id: 'dv1', type: 'cpap' }] : [],
      meds: [{
        id: 'rx1',
        name: 'Humalog Insulin',
        coldChain: true,
        roomTempLimitDays: 28,
        critical: true,
        rxNumber: 'RX-987654321',
        prescriber: 'Dr. Gregory House',
        supply: { mode: 'days', days: 5, asOf: TODAY }
      }],
      allergies: [{ name: 'Penicillin', kind: 'drug', severity: 'anaphylaxis', epinephrine: true }],
      conditions: ['diabetes_t1']
    }),
    S.makeMember({
      id: 'm2',
      name: 'Marcus Vance',
      ageGroup: 'adult',
      diet: diets,
      meds: [{ id: 'rx2', name: 'Lisinopril', rxNumber: 'RX-111222', supply: { mode: 'days', days: 20, asOf: TODAY } }]
    }),
    S.makeMember({
      id: 'm3',
      name: 'Little Timmy',
      age: { value: 30, unit: 'months', recordedAt: TODAY },
      weightLb: 28,
      diapers: 'diapers',
      conditions: eczema ? ['eczema'] : [],
      diet: diets
    }),
    S.makeMember({
      id: 'm4',
      name: 'Baby Lily',
      age: { value: 4, unit: 'months', recordedAt: TODAY },
      weightLb: 15,
      infantFeeding: feeding,
      diapers: 'diapers'
    })
  ];

  const st = S.normalize({
    onboarding: { completed: true, presetId: 'family4' },
    household: { members, pets },
    scenario: {
      durationDays,
      hazards,
      regionPreset: 'ca',
      stateAbbr: 'CA',
      housing,
      heatingFuel: 'gas',
      cookingFuel: 'gas',
      vehicles
    },
    home: {
      gasShutoff: { location: '123 Secret Elm St side yard' },
      insurance: { homeCarrier: 'Acme Mutual', policy: 'POL-55555', phone: '800-555-0144' }
    },
    contacts: {
      pediatrician: 'Dr. Smith 555-0100',
      outOfStateContact: 'Uncle Bob 555-0200',
      meetupHome: '123 Secret Elm St',
      meetupNeighborhood: 'Elm Park Corner'
    },
    checked,
    custom: { shopItems: customShopItems }
  });

  const intel = Intel.normalizeIntel({
    zip: '94107',
    place: { city: 'San Francisco', stateAbbr: 'CA', stateName: 'California', lat: 37.76, lon: -122.4 },
    pinned: [{ id: 'pin1', name: 'Secret Neighbor House', address: '456 Oak St', kind: 'meetup' }]
  });

  const P = S.deriveProfile(st, intel, TODAY);
  const alerts = S.calcAlerts(st, P, intel, TODAY);
  return { st, intel, P, alerts };
}

function buildAdultsTX() {
  const st = S.normalize({
    onboarding: { completed: true, presetId: 'couple' },
    household: {
      members: [
        S.makeMember({ id: 'a1', name: 'Alex', ageGroup: 'adult' }),
        S.makeMember({ id: 'a2', name: 'Sam', ageGroup: 'adult' })
      ],
      pets: []
    },
    scenario: {
      durationDays: 14,
      hazards: ['extreme_heat'],
      regionPreset: null,
      stateAbbr: 'TX',
      housing: { type: 'house', floors: 1, waterHeater: 'tank' },
      heatingFuel: 'electric',
      cookingFuel: 'electric',
      vehicles: [{ kind: 'gas', label: 'Sedan' }]
    }
  });
  const intel = Intel.normalizeIntel({
    zip: '78701',
    place: { city: 'Austin', stateAbbr: 'TX', stateName: 'Texas' }
  });
  const P = S.deriveProfile(st, intel, TODAY);
  const alerts = S.calcAlerts(st, P, intel, TODAY);
  return { st, intel, P, alerts };
}

/* =================================================================== */
describe('API surface, constants & data.js integrity', () => {
  test('UMD exports window.PREP_SHOP_BUILDER and all contracted symbols', () => {
    assert.equal(globalThis.PREP_SHOP_BUILDER, B);
    for (const k of [
      'STORE_GROUPS', 'PREFERRED_STORES', 'TIER0_AGENT_ACTIONS', 'BUNDLE_SPECS',
      'buildBuyCatalog', 'getGroupSelectionState', 'toggleGroupSelection',
      'toggleSkuSelection', 'applyQuickPreset', 'summarizeSelection',
      'generateAgentPrompt', 'generateHumanChecklist'
    ]) {
      assert.ok(k in B, `Missing export ${k}`);
    }
  });

  test('STORE_GROUPS and PREFERRED_STORES match exact specification', () => {
    assert.deepEqual(Object.keys(B.STORE_GROUPS), ['tier0', 'grocery', 'pharmacy', 'hardware', 'outdoor']);
    assert.deepEqual(B.STORE_GROUPS.tier0, { key: 'tier0', label: 'Free Online Prep & Forms ($0)', icon: '🟣' });
    assert.deepEqual(B.STORE_GROUPS.grocery, { key: 'grocery', label: 'Grocery / Target / Walmart', icon: '🛒' });
    assert.deepEqual(B.STORE_GROUPS.pharmacy, { key: 'pharmacy', label: 'Pharmacy / CVS / Target', icon: '🩺' });
    assert.deepEqual(B.STORE_GROUPS.hardware, { key: 'hardware', label: 'Hardware / Home Depot / Lowe’s', icon: '🔧' });
    assert.deepEqual(B.STORE_GROUPS.outdoor, { key: 'outdoor', label: 'Outdoor / REI / Direct', icon: '🏕️' });

    assert.deepEqual(
      B.PREFERRED_STORES.map((s) => s.key),
      ['verified', 'target', 'walmart', 'amazon', 'homedepot', 'rei', 'costco', 'cvs']
    );
    assert.equal(B.PREFERRED_STORES[7].label, 'CVS / Walgreens');
  });

  test('TIER0_AGENT_ACTIONS includes ONLY the 7 allowed Tier 0 items and never physical/personal Tier 0 items', () => {
    assert.deepEqual(
      Object.keys(B.TIER0_AGENT_ACTIONS).sort(),
      ['t0-03', 't0-05', 't0-06', 't0-08', 't0-09', 't0-10', 't0-15']
    );
    const kiwix = B.TIER0_AGENT_ACTIONS['t0-05'].skus;
    assert.equal(kiwix.length, 4);
    assert.deepEqual(
      kiwix.map((s) => [s.skuId, s.defaultSelect]),
      [
        ['t0-05:wikimed', true],
        ['t0-05:ifixit', true],
        ['t0-05:disaster', true],
        ['t0-05:wiki', false]
      ]
    );
  });

  test('Every choiceGroup in BUNDLE_SPECS has exactly ONE recommended: true SKU', () => {
    for (const [parentId, skus] of Object.entries(B.BUNDLE_SPECS)) {
      const byChoice = new Map();
      for (const s of skus) {
        if (!s.choiceGroup) continue;
        if (!byChoice.has(s.choiceGroup)) byChoice.set(s.choiceGroup, []);
        byChoice.get(s.choiceGroup).push(s);
      }
      for (const [cg, list] of byChoice.entries()) {
        const recs = list.filter((s) => s.recommended === true);
        assert.equal(recs.length, 1, `${parentId} choiceGroup ${cg} must have exactly 1 recommended SKU`);
        assert.ok(list.length >= 2, `${parentId} choiceGroup ${cg} must have >= 2 options`);
      }
    }
  });

  test('All URLs in TIER0_AGENT_ACTIONS and BUNDLE_SPECS exist verbatim in data.js', () => {
    const dataById = Object.fromEntries(DATA.items.map((it) => [it.id, it]));
    for (const [parentId, t0] of Object.entries(B.TIER0_AGENT_ACTIONS)) {
      const allowedUrls = new Set((dataById[parentId]?.links || []).map((l) => l.url));
      for (const s of t0.skus) {
        for (const l of s.links || []) {
          assert.ok(allowedUrls.has(l.url), `Unexpected URL on ${s.skuId}: ${l.url}`);
        }
      }
    }
    for (const [parentId, skus] of Object.entries(B.BUNDLE_SPECS)) {
      const allowedUrls = new Set((dataById[parentId]?.links || []).map((l) => l.url));
      for (const s of skus) {
        for (const l of s.links || []) {
          assert.ok(allowedUrls.has(l.url), `Unexpected URL on ${s.skuId}: ${l.url}`);
        }
      }
    }
  });
});

/* =================================================================== */
describe('buildBuyCatalog — Granular decomposition & profile scaling', () => {
  test('CA family with toddler, infant, eczema, CPAP & pet builds full catalog and strips personal/excluded Tier 0 items', () => {
    const pet = S.makePet({ id: 'pet1', type: 'dog', name: 'Sir Barksalot', count: 1, weightLb: 45, meds: [{ name: 'Apoquel' }] });
    const { st, intel, P, alerts } = buildFamilyCA({
      pets: [pet],
      customShopItems: [{ id: 'c_1', tier: 2, title: 'Spare crib sheet', qty: '2', costLo: 20, costHi: 30 }]
    });

    const cat = B.buildBuyCatalog(DATA, P, st, alerts);

    // Physical/personal Tier 0 items NEVER appear
    for (const banned of ['t0-01', 't0-02', 't0-04', 't0-07', 't0-11', 't0-12', 't0-13', 't0-14', 't0-16', 't0-17']) {
      assert.equal(cat.groupById[banned], undefined, `${banned} must never appear in Buy Catalog`);
    }
    // Generated Tier 0 items (g-rx-*, g-epi-*, etc.) NEVER appear
    assert.equal(cat.groups.filter((g) => g.tier === 0 && g.parentId.startsWith('g-')).length, 0);

    // All 7 TIER0_AGENT_ACTIONS appear for CA + eczema + CPAP
    for (const t0Id of ['t0-03', 't0-05', 't0-06', 't0-08', 't0-09', 't0-10', 't0-15']) {
      assert.ok(cat.groupById[t0Id], `Expected ${t0Id} in catalog`);
    }
    assert.equal(cat.groupById['t0-05'].skus.length, 4);

    // Bundle SKU counts
    assert.equal(cat.groupById['t1-02'].skus.length, 2);
    assert.equal(cat.groupById['t1-04'].skus.length, 2);
    assert.equal(cat.groupById['t1-05'].skus.length, 3);
    assert.equal(cat.groupById['t1-06'].skus.length, 2);
    assert.equal(cat.groupById['t1-08'].skus.length, 11);
    assert.equal(cat.groupById['t1-09'].skus.length, 10); // 7 core + 3 toddler
    assert.equal(cat.groupById['t1-13'].skus.length, 14); // 9 adult + 5 pediatric
    assert.equal(cat.groupById['t1-14'].skus.length, 4);
    assert.equal(cat.groupById['t1-19'].skus.length, 7);
    assert.equal(cat.groupById['t1-21'].skus.length, 5);
    assert.equal(cat.groupById['t1-22'].skus.length, 2);
    assert.equal(cat.groupById['t2-01'].skus.length, 2);
    assert.equal(cat.groupById['t2-04'].skus.length, 5); // 4 choice + 1 solar
    assert.equal(cat.groupById['t2-06'].skus.length, 3);
    assert.equal(cat.groupById['t2-08'].skus.length, 7);
    assert.equal(cat.groupById['t2-09'].skus.length, 7);
    assert.equal(cat.groupById['t2-10'].skus.length, 2);
    assert.equal(cat.groupById['t2-11'].skus.length, 2);
    assert.equal(cat.groupById['t2-12'].skus.length, 2);
    assert.equal(cat.groupById['t2-15'].skus.length, 4);
    assert.equal(cat.groupById['t2-16'].skus.length, 7);
    assert.equal(cat.groupById['t2-17'].skus.length, 6); // 4 non-choice + 2 white noise choice
    assert.equal(cat.groupById['t2-18'].skus.length, 5); // 3 ointment choices + cleanser + cotton
    assert.equal(cat.groupById['t2-19'].skus.length, 2);
    assert.equal(cat.groupById['t2-20'].skus.length, 2);
    assert.equal(cat.groupById['t3-03'].skus.length, 3);
    assert.equal(cat.groupById['t3-10'].skus.length, 2);
    assert.equal(cat.groupById['t3-12'].skus.length, 2);
    assert.equal(cat.groupById['t3-31'].skus.length, 4);
    assert.equal(cat.groupById['t3-33'].skus.length, 2);

    // Dynamic quantities (with dog adding 0.5 gal/day -> 67 gal total -> Block B 39 gal)
    assert.equal(cat.skuById['t2-01:bottled_40pk'].defaultQty, P.water.blockBCases);
    assert.equal(cat.skuById['t2-01:aquatainer'].defaultQty, P.water.blockBJugs);
    assert.equal(cat.skuById['t1-14:gloves'].defaultQty, 2); // adultsTeens = 2
    assert.equal(cat.skuById['t2-20:ev_adapter'].defaultQty, 2); // evCount = 2

    // Base 4-person 56-gal (no breastfeeding adder / no pet) yields 6 cases vs 4 AquaTainer jugs
    const st56 = S.normalize({
      household: {
        members: [
          S.makeMember({ ageGroup: 'adult' }),
          S.makeMember({ ageGroup: 'adult' }),
          S.makeMember({ age: { value: 6, unit: 'years' } }),
          S.makeMember({ age: { value: 9, unit: 'years' } })
        ]
      },
      scenario: { durationDays: 14 }
    });
    const cat56 = B.buildBuyCatalog(DATA, S.deriveProfile(st56, null, TODAY), st56, []);
    assert.equal(cat56.skuById['t2-01:bottled_40pk'].defaultQty, 6);
    assert.equal(cat56.skuById['t2-01:aquatainer'].defaultQty, 4);

    // Guardrail check on t2-04 & t1-02 & t2-09
    assert.match(cat.skuById['t2-04:river3plus'].guardrail, /LFP.*Anker C300 DC.*Jackery 300\/500/i);
    assert.match(cat.skuById['t1-02:bleach'].guardrail, /NEVER.*scented.*splashless.*color-safe/i);
    assert.match(cat.skuById['t2-09:compactor_bags'].guardrail, /NEVER.*13-gal kitchen bags/i);

    // Generated items & custom items
    assert.equal(cat.skuById['g-cpap-dv1'].agentName, 'CPAP battery + DC cord');
    assert.ok(!cat.skuById['g-cpap-dv1'].agentName.includes('Alice'));
    assert.equal(cat.skuById['g-pet-pet1'].agentName, 'Dog: food, water & carrier');
    assert.ok(!cat.skuById['g-pet-pet1'].agentName.includes('Sir Barksalot'));
    assert.ok(!cat.skuById['g-pet-pet1'].spec.includes('Apoquel'));
    assert.ok(cat.groupById['c_1']);
    assert.equal(cat.skuById['c_1'].defaultQty, 2);

    // Promoted cold-chain item t3-22 -> Tier 1
    assert.equal(cat.groupById['t3-22'].tier, 1);

    // Suppress unused intel warning
    assert.ok(intel.zip);
  });

  test('2 healthy adults in TX omit kids/eczema/CA items and reduce t1-09, t1-13, t2-16 SKUs cleanly', () => {
    const { st, P, alerts } = buildAdultsTX();
    const cat = B.buildBuyCatalog(DATA, P, st, alerts);

    assert.equal(cat.groupById['t0-03'], undefined);
    assert.equal(cat.groupById['t0-09'], undefined);
    assert.equal(cat.groupById['t0-10'], undefined);
    assert.ok(cat.groupById['t0-15']);

    assert.equal(cat.groupById['t1-09'].skus.length, 7);
    assert.equal(cat.groupById['t1-13'].skus.length, 9);
    assert.equal(cat.groupById['t2-16'].skus.length, 6);
    assert.equal(cat.groupById['t1-19'], undefined);
    assert.equal(cat.groupById['t1-21'], undefined);
    assert.equal(cat.groupById['t2-18'], undefined);
    assert.ok(cat.groupById['t3-20']); // 2 SKUs for gas vehicle
    assert.equal(cat.groupById['t3-20'].skus.length, 2);
    assert.ok(cat.groupById['t3-28']); // 2 SKUs for extreme_heat
    assert.equal(cat.groupById['t3-28'].skus.length, 2);
  });

  test('Formula-feeding path decomposes t1-20 into 4 concrete SKUs', () => {
    const { st, P, alerts } = buildFamilyCA({ feeding: 'formula' });
    const cat = B.buildBuyCatalog(DATA, P, st, alerts);
    assert.equal(cat.groupById['t1-19'], undefined);
    assert.ok(cat.groupById['t1-20']);
    assert.equal(cat.groupById['t1-20'].skus.length, 4);
    assert.ok(cat.skuById['t1-20:rtf_bottles'].defaultQty >= 40);
  });

  test('Diet adaptations update t1-09 and t2-08 SKUs dynamically', () => {
    const { st, P, alerts } = buildFamilyCA({
      diets: ['nut_allergy', 'gluten_free', 'vegan', 'dairy_free', 'low_sodium']
    });
    const cat = B.buildBuyCatalog(DATA, P, st, alerts);

    assert.match(cat.skuById['t1-09:nut_butter'].name, /Sunflower seed butter/i);
    assert.ok(!/peanut butter/i.test(cat.skuById['t1-09:nut_butter'].name));
    assert.match(cat.skuById['t1-09:crackers'].name, /gluten-free/i);
    assert.match(cat.skuById['t1-09:canned_meals'].name, /Plant-based.*low-sodium/i);
    assert.match(cat.skuById['t1-09:canned_protein'].name, /plant protein/i);
    assert.ok(!/tuna|salmon|chicken/i.test(cat.skuById['t1-09:canned_protein'].name));
    assert.match(cat.skuById['t1-09:toddler_milk'].name, /soy or oat milk/i);
    assert.match(cat.skuById['t2-08:pasta'].name, /gluten-free/i);
    assert.match(cat.skuById['t2-08:oats'].name, /gluten-free/i);
    assert.match(cat.skuById['t2-08:marinara'].name, /Low-sodium/i);
  });

  test('Regional & special Tier 3 bundles t3-25..t3-33 decompose with preserved safety guardrails', () => {
    const { st, P, alerts } = buildFamilyCA({
      hazards: ['freeze_cold', 'hurricane_flood', 'tornado', 'extreme_heat', 'wildfire_smoke'],
      housing: { type: 'apartment', floors: 1, waterHeater: 'tank' },
      pets: [S.makePet({ type: 'cat', name: 'Mochi' })],
      vehicles: [] // non-V2L, non-EV
    });
    // Also set extraTopics rural & older_medical to trigger t3-29 & t3-32
    st.scenario.extraTopics = ['older_medical'];
    st.scenario.waterSource = 'well';
    const P2 = S.deriveProfile(st, null, TODAY);
    const cat = B.buildBuyCatalog(DATA, P2, st, alerts);

    for (const id of ['t3-25', 't3-26', 't3-27', 't3-28', 't3-29', 't3-30', 't3-31', 't3-32', 't3-33']) {
      assert.ok(cat.groupById[id], `Expected ${id} in catalog`);
      assert.ok(cat.groupById[id].skus.length >= 2 && cat.groupById[id].skus.length <= 5, `${id} should have 2-5 SKUs`);
    }
    assert.equal(cat.skuById['t3-25:big_buddy'].defaultSelect, false);
    assert.match(cat.skuById['t3-25:big_buddy'].guardrail, /PROHIBITS.*California.*Massachusetts.*Canada/i);
    assert.match(cat.skuById['t3-33:box_fan'].guardrail, /SECONDARY DAYTIME BACKUP ONLY/i);
    assert.match(cat.skuById['t3-26:repellent'].guardrail, />2 months/i);
    // t3-02 promoted to tier 2 when no V2L and CPAP pushes power > 430 Wh
    assert.equal(cat.groupById['t3-02'].tier, 2);
  });
});

/* =================================================================== */
describe('Selection state, mutual exclusivity, presets & cost estimation', () => {
  test('toggleSkuSelection enforces mutual exclusivity inside choiceGroup without mutating input', () => {
    const { st, P, alerts } = buildFamilyCA();
    const cat = B.buildBuyCatalog(DATA, P, st, alerts);
    const t204 = cat.groupById['t2-04'];
    const buyList = { selected: { 't2-04:river3plus': true, 't2-04:solar_100w': true } };
    const snap = JSON.stringify(buyList);

    const next = B.toggleSkuSelection(cat.skuById['t2-04:solix_c300'], t204, buyList, true);
    assert.equal(JSON.stringify(buyList), snap); // no mutation
    assert.equal(next['t2-04:river3plus'], undefined);
    assert.equal(next['t2-04:solix_c300'], true);
    assert.equal(next['t2-04:solar_100w'], true); // non-choice untouched

    const unchecked = B.toggleSkuSelection('t2-04:solix_c300', t204, next, false);
    assert.equal(unchecked['t2-04:solix_c300'], undefined);
    assert.equal(unchecked['t2-04:solar_100w'], true);
  });

  test('getGroupSelectionState & toggleGroupSelection handle single, choice, mixed, and optional-SKU groups', () => {
    const { st, P, alerts } = buildFamilyCA();
    const cat = B.buildBuyCatalog(DATA, P, st, alerts);

    // Pure choice group t1-04
    const t104 = cat.groupById['t1-04'];
    assert.deepEqual(B.getGroupSelectionState(t104, {}), { selectedCount: 0, totalCount: 2, targetCount: 1, state: 'none' });
    const sel104 = B.toggleGroupSelection(t104, {}, true);
    assert.deepEqual(sel104, { 't1-04:nu25': true });
    assert.deepEqual(B.getGroupSelectionState(t104, sel104), { selectedCount: 1, totalCount: 2, targetCount: 1, state: 'all' });

    // Mixed group t2-04 (choice + 1 solar)
    const t204 = cat.groupById['t2-04'];
    const sel204 = B.toggleGroupSelection(t204, {}, true);
    assert.deepEqual(sel204, { 't2-04:river3plus': true, 't2-04:solar_100w': true });
    assert.deepEqual(B.getGroupSelectionState(t204, sel204), { selectedCount: 2, totalCount: 5, targetCount: 2, state: 'all' });
    const partial204 = B.toggleSkuSelection('t2-04:solar_100w', t204, sel204, false);
    assert.equal(B.getGroupSelectionState(t204, partial204).state, 'partial');

    // Optional SKU group t0-05 (3 defaultSelect: true + 1 defaultSelect: false)
    const t005 = cat.groupById['t0-05'];
    const sel005 = B.toggleGroupSelection(t005, {}, true);
    assert.equal(sel005['t0-05:wiki'], undefined);
    assert.deepEqual(B.getGroupSelectionState(t005, sel005), { selectedCount: 3, totalCount: 4, targetCount: 3, state: 'all' });
    // Selecting ONLY optional wiki gives partial
    assert.equal(B.getGroupSelectionState(t005, { 't0-05:wiki': true }).state, 'partial');
    // Unchecking group clears all including wiki
    const cleared005 = B.toggleGroupSelection(t005, { ...sel005, 't0-05:wiki': true }, false);
    assert.deepEqual(cleared005, {});
  });

  test('applyQuickPreset supports all 5 presets, skips owned items, and preserves customNote & store prefs', () => {
    const { st, P, alerts } = buildFamilyCA({ checked: { 't1-01': true, 't0-03': true } });
    const cat = B.buildBuyCatalog(DATA, P, st, alerts);

    const buyList = {
      selected: { 't1-01': true },
      qty: { 't1-04:nu25': 3 },
      stores: ['target', 'rei'],
      fulfillment: 'pickup',
      budgetCap: 800,
      customNote: 'Leave packs by front porch'
    };

    const pT1 = B.applyQuickPreset(cat, buyList, 'tier1');
    assert.equal(pT1.selected['t1-01'], undefined); // owned skipped!
    assert.equal(pT1.selected['t1-04:nu25'], true);
    assert.equal(pT1.selected['t2-04:river3plus'], undefined);
    assert.equal(pT1.selected['t0-05:wikimed'], undefined);
    assert.equal(pT1.customNote, 'Leave packs by front porch');
    assert.deepEqual(pT1.stores, ['target', 'rei']);
    assert.equal(pT1.fulfillment, 'pickup');
    assert.equal(pT1.budgetCap, 800);
    assert.deepEqual(pT1.qty, { 't1-04:nu25': 3 });

    const pT12 = B.applyQuickPreset(cat, buyList, 'tier1_2');
    assert.equal(pT12.selected['t1-01'], undefined);
    assert.equal(pT12.selected['t2-04:river3plus'], true);
    assert.equal(pT12.selected['t2-04:solar_100w'], true);
    assert.equal(pT12.selected['t0-05:wikimed'], undefined);

    const pT0 = B.applyQuickPreset(cat, pT12, 'tier0_agent');
    assert.equal(pT0.selected['t0-03'], undefined); // owned skipped!
    assert.equal(pT0.selected['t0-05:wikimed'], true);
    assert.equal(pT0.selected['t0-05:wiki'], undefined); // optional skipped
    assert.equal(pT0.selected['t1-04:nu25'], true); // preserves previously selected Tier 1 item (additive "+ Tier 0 Agent Tasks")
    const pT0Fresh = B.applyQuickPreset(cat, { ...buyList, selected: {} }, 'tier0_agent');
    assert.equal(pT0Fresh.selected['t0-05:wikimed'], true);
    assert.equal(pT0Fresh.selected['t1-04:nu25'], undefined);

    const pAll = B.applyQuickPreset(cat, buyList, 'all_unowned');
    assert.equal(pAll.selected['t0-05:wikimed'], true);
    assert.equal(pAll.selected['t1-04:nu25'], true);
    assert.equal(pAll.selected['t3-12:pediatric_card'], true);
    assert.equal(pAll.selected['t1-01'], undefined); // owned skipped

    const pClr = B.applyQuickPreset(cat, pAll, 'clear');
    assert.deepEqual(pClr.selected, {});
    assert.equal(pClr.customNote, 'Leave packs by front porch');
    assert.deepEqual(pClr.stores, ['target', 'rei']);
  });

  test('summarizeSelection estimates costs proportionally for partial bundles vs full costRange when complete', () => {
    const { st, P, alerts } = buildFamilyCA({ vehicles: [{ kind: 'gas', label: 'Car' }] });
    const cat = B.buildBuyCatalog(DATA, P, st, alerts);

    // Partial vs full t1-08 ($50-$85)
    const full108 = B.toggleGroupSelection(cat.groupById['t1-08'], {}, true);
    const sumFull = B.summarizeSelection(cat, { selected: full108 });
    assert.equal(sumFull.totalSkus, 11);
    assert.equal(sumFull.purchaseCount, 11);
    assert.equal(sumFull.tier0Count, 0);
    assert.deepEqual([sumFull.estLo, sumFull.estHi], cat.groupById['t1-08'].costRange);
    assert.ok(sumFull.completedParentIds.includes('t1-08'));

    const partial108 = { 't1-08:can_openers': true, 't1-08:pot_spoon': true };
    const sumPart = B.summarizeSelection(cat, { selected: partial108 });
    assert.equal(sumPart.totalSkus, 2);
    assert.ok(sumPart.estLo > 0 && sumPart.estLo < sumFull.estLo);
    assert.ok(sumPart.estHi > 0 && sumPart.estHi < sumFull.estHi);
    assert.ok(!sumPart.completedParentIds.includes('t1-08'));

    // Choice group t1-04 gives 100% of costRange when 1 option picked
    const sel104 = B.toggleGroupSelection(cat.groupById['t1-04'], {}, true);
    const sum104 = B.summarizeSelection(cat, { selected: sel104 });
    assert.deepEqual([sum104.estLo, sum104.estHi], cat.groupById['t1-04'].costRange);
    assert.ok(sum104.completedParentIds.includes('t1-04'));

    // Qty override scales proportionally (t1-01 default 4 -> 8 doubles cost)
    const sumQty = B.summarizeSelection(cat, { selected: { 't1-01': true }, qty: { 't1-01': 8 } });
    assert.deepEqual([sumQty.estLo, sumQty.estHi], [cat.groupById['t1-01'].costRange[0] * 2, cat.groupById['t1-01'].costRange[1] * 2]);

    // Tier 3 upgrade (t3-02) reports its costRange even though excludedFromTotals is true in data.js
    const sel302 = B.toggleGroupSelection(cat.groupById['t3-02'], {}, true);
    const sum302 = B.summarizeSelection(cat, { selected: sel302 });
    assert.deepEqual([sum302.estLo, sum302.estHi], cat.groupById['t3-02'].costRange);
  });
});

/* =================================================================== */
describe('generateAgentPrompt (Zero PII) & generateHumanChecklist', () => {
  test('generateAgentPrompt leaks ZERO PII while preserving counts, preferences, guardrails & links', () => {
    const pet = S.makePet({ id: 'pet1', type: 'dog', name: 'Sir Barksalot', count: 1, weightLb: 45, meds: [{ name: 'Apoquel' }] });
    const { st, intel, P, alerts } = buildFamilyCA({ pets: [pet] });
    const cat = B.buildBuyCatalog(DATA, P, st, alerts);

    const buyList = B.applyQuickPreset(cat, {
      selected: {},
      qty: {},
      stores: ['target', 'rei', 'cvs'],
      fulfillment: 'delivery',
      budgetCap: 1500,
      customNote: 'Fragrance-free products preferred'
    }, 'all_unowned');

    const res = B.generateAgentPrompt(cat, buyList, P, intel);
    assert.ok(res.totalSkus > 0);
    assert.ok(res.tier0Count > 0);
    assert.ok(res.purchaseCount > 0);

    // Zero PII assertions
    for (const pii of [
      'Alice', 'Marcus', 'Vance', 'Timmy', 'Lily', 'Sir Barksalot',
      'Penicillin', 'Humalog', 'Insulin', 'Lisinopril', 'Apoquel', 'diabetes',
      'RX-987654321', 'RX-111222', 'Gregory House', 'Dr. Smith', 'Uncle Bob',
      '555-0100', '555-0200', '123 Secret Elm St', '456 Oak St', 'Secret Neighbor',
      'POL-55555', 'Acme Mutual'
    ]) {
      assert.ok(!res.text.includes(pii), `Agent prompt leaked PII token: ${pii}`);
    }

    // Required content assertions
    assert.match(res.text, /# Task/);
    assert.match(res.text, /# Non-Negotiable Rules/);
    assert.match(res.text, /STOP before checkout/i);
    assert.match(res.text, /# Shopping & Task Preferences/);
    assert.match(res.text, /4 people \(2 adults, 1 toddler, 1 infant\)/);
    assert.match(res.text, /14 days/);
    assert.match(res.text, /ZIP 94107 \(San Francisco, CA\)/);
    assert.match(res.text, /Target, REI, CVS \/ Walgreens/);
    assert.match(res.text, /Delivery preferred/);
    assert.match(res.text, /\$1,500/);
    assert.match(res.text, /Fragrance-free products preferred/);
    assert.match(res.text, /## Part 1: Free Preparedness Tasks \(\$0\)/);
    assert.match(res.text, /## Part 2: Shopping Cart Manifest/);
    assert.match(res.text, /# Required Output Format/);
    assert.match(res.text, /⚠️ MUST \/ DO NOT BUY/);
    assert.match(res.text, /CPAP battery \+ DC cord/);
    assert.match(res.text, /Dog: food, water & carrier/);
    assert.match(res.text, /https:\/\/library\.kiwix\.org\//);
  });

  test('generateAgentPrompt omits Part 1 when no Tier 0 items selected, and omits Part 2 when no purchases selected', () => {
    const { st, intel, P, alerts } = buildAdultsTX();
    const cat = B.buildBuyCatalog(DATA, P, st, alerts);

    const t0Only = B.applyQuickPreset(cat, {}, 'tier0_agent');
    const res0 = B.generateAgentPrompt(cat, t0Only, P, intel);
    assert.match(res0.text, /## Part 1: Free Preparedness Tasks/);
    assert.ok(!res0.text.includes('## Part 2: Shopping Cart Manifest'));
    assert.equal(res0.purchaseCount, 0);

    const t1Only = B.applyQuickPreset(cat, {}, 'tier1');
    const res1 = B.generateAgentPrompt(cat, t1Only, P, intel);
    assert.ok(!res1.text.includes('## Part 1: Free Preparedness Tasks'));
    assert.match(res1.text, /## Part 2: Shopping Cart Manifest/);
    assert.equal(res1.tier0Count, 0);
  });

  test('generateHumanChecklist groups strictly in STORE_GROUPS order with inline warnings, notes & links', () => {
    const { st, P, alerts } = buildFamilyCA();
    const cat = B.buildBuyCatalog(DATA, P, st, alerts);

    const buyList = B.applyQuickPreset(cat, {
      selected: {},
      qty: { 't1-04:nu25': 3 },
      stores: ['target'],
      fulfillment: 'pickup',
      budgetCap: 900,
      customNote: 'Pick up Saturday morning'
    }, 'all_unowned');

    const chk = B.generateHumanChecklist(cat, buyList, P);
    assert.deepEqual(chk.groups.map((g) => g.key), ['tier0', 'grocery', 'pharmacy', 'hardware', 'outdoor']);
    assert.match(chk.plainText, /Pick up Saturday morning/);
    assert.match(chk.plainText, /⚠️/);
    assert.match(chk.plainText, /3 headlamps/);
    assert.match(chk.plainText, /https:\/\//);

    const empty = B.generateHumanChecklist(cat, { selected: {} }, P);
    assert.equal(empty.totalSkus, 0);
    assert.equal(empty.groups.length, 0);
    assert.match(empty.plainText, /No items selected yet/);
  });

  test('All 75 Tier 1–3 data.js items build cleanly with valid storeGroups, positive integer qty, and normalized costShares', () => {
    const a = buildFamilyCA({
      feeding: 'breast',
      hazards: ['earthquake', 'wildfire_smoke', 'psps', 'freeze_cold', 'extreme_heat', 'hurricane_flood', 'tornado'],
      housing: { type: 'apartment', floors: 2, waterHeater: 'tank' },
      pets: [S.makePet({ type: 'dog', name: 'Doggo' })],
      vehicles: [{ kind: 'ev_v2l' }, { kind: 'gas' }]
    });
    a.st.scenario.extraTopics = ['older_medical', 'coldchain'];
    a.st.scenario.waterSource = 'well';
    const catA = B.buildBuyCatalog(DATA, S.deriveProfile(a.st, a.intel, TODAY), a.st, a.alerts);

    const b = buildFamilyCA({
      feeding: 'formula',
      hazards: ['earthquake', 'wildfire_smoke', 'psps'],
      housing: { type: 'mobile_rural', floors: 1, waterHeater: 'tank' },
      vehicles: [{ kind: 'gas' }]
    });
    b.st.scenario.waterSource = 'well';
    const catB = B.buildBuyCatalog(DATA, S.deriveProfile(b.st, b.intel, TODAY), b.st, b.alerts);

    const c = buildFamilyCA({
      feeding: 'formula',
      hazards: ['earthquake', 'wildfire_smoke', 'psps'],
      housing: { type: 'house', floors: 1, waterHeater: 'tank' },
      vehicles: []
    });
    const catC = B.buildBuyCatalog(DATA, S.deriveProfile(c.st, c.intel, TODAY), c.st, c.alerts);

    const seenIds = new Set([...Object.keys(catA.groupById), ...Object.keys(catB.groupById), ...Object.keys(catC.groupById)]);
    for (const item of DATA.items) {
      if (item.tier === 0) continue;
      assert.ok(seenIds.has(item.id), `Expected Tier ${item.tier} item ${item.id} to be covered in union of profiles`);
    }

    for (const cat of [catA, catB, catC]) {
      for (const group of cat.groups) {
        assert.ok(group.skus.length >= 1);
        assert.ok(B.STORE_GROUPS[group.storeGroup], `Invalid group.storeGroup ${group.storeGroup} on ${group.parentId}`);
        for (const sku of group.skus) {
          assert.ok(B.STORE_GROUPS[sku.storeGroup], `Invalid sku.storeGroup ${sku.storeGroup} on ${sku.skuId}`);
          assert.ok(Number.isInteger(sku.defaultQty) && sku.defaultQty >= 1, `Invalid defaultQty on ${sku.skuId}`);
          assert.ok(sku.name && sku.agentName && sku.unit, `Missing text fields on ${sku.skuId}`);
        }
        if (group.tier > 0) {
          const fullSel = B.toggleGroupSelection(group, {}, true);
          const sumShare = group.skus
            .filter((s) => fullSel[s.skuId])
            .reduce((acc, s) => acc + (s.costShare || 0), 0);
          assert.ok(Math.abs(sumShare - 1) < 1e-6, `Expected target costShares on ${group.parentId} to sum to 1, got ${sumShare}`);
        }
      }
    }
  });
});

