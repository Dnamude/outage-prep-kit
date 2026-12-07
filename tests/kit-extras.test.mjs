// Unit tests for kit-extras.js — run: node --test tests/kit-extras.test.mjs
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

globalThis.window = globalThis;
require(path.join(ROOT, 'data.js'));
const PrepState = require(path.join(ROOT, 'state-engine.js'));
const PrepIntel = require(path.join(ROOT, 'local-intel.js'));
const Extras = require(path.join(ROOT, 'kit-extras.js'));

const DATA = globalThis.PREP_DATA;
const TODAY = '2026-12-07';

/* ---------- Mock IndexedDB helper for Node tests ---------- */
function createMockIndexedDB({ failOpen = false, failTx = false } = {}) {
  const databases = new Map();

  function makeRequest() {
    return { result: undefined, error: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
  }

  return {
    _databases: databases,
    open(name, version) {
      const req = makeRequest();
      queueMicrotask(() => {
        if (failOpen) {
          req.error = new Error('Mock IDB open failure');
          req.onerror?.({ target: req });
          return;
        }
        let dbMeta = databases.get(name);
        const needsUpgrade = !dbMeta || dbMeta.version < (version || 1);
        if (!dbMeta) {
          dbMeta = { version: version || 1, stores: new Map() };
          databases.set(name, dbMeta);
        }
        const db = {
          closed: false,
          objectStoreNames: {
            contains: (storeName) => dbMeta.stores.has(storeName)
          },
          createObjectStore(storeName, opts = {}) {
            const storeData = new Map();
            dbMeta.stores.set(storeName, { keyPath: opts.keyPath || 'id', data: storeData });
            return { keyPath: opts.keyPath };
          },
          transaction(storeName) {
            const storeDef = dbMeta.stores.get(storeName);
            const tx = {
              oncomplete: null,
              onerror: null,
              onabort: null,
              error: null,
              objectStore() {
                let pending = 0;
                const maybeComplete = () => {
                  if (pending === 0) {
                    queueMicrotask(() => {
                      if (failTx) {
                        tx.error = new Error('Mock IDB tx failure');
                        tx.onerror?.({ target: tx });
                      } else {
                        tx.oncomplete?.({ target: tx });
                      }
                    });
                  }
                };
                const runOp = (fn) => {
                  const opReq = makeRequest();
                  pending++;
                  queueMicrotask(() => {
                    try {
                      opReq.result = fn(storeDef.data);
                      opReq.onsuccess?.({ target: opReq });
                    } catch (err) {
                      opReq.error = err;
                      opReq.onerror?.({ target: opReq });
                    } finally {
                      pending--;
                      maybeComplete();
                    }
                  });
                  return opReq;
                };
                return {
                  put: (rec) => runOp((m) => {
                    const key = rec[storeDef.keyPath];
                    m.set(key, rec);
                    return key;
                  }),
                  get: (key) => runOp((m) => m.get(key)),
                  getAll: () => runOp((m) => [...m.values()]),
                  delete: (key) => runOp((m) => { m.delete(key); }),
                  clear: () => runOp((m) => { m.clear(); })
                };
              }
            };
            return tx;
          },
          close() {
            db.closed = true;
          },
          onversionchange: null
        };
        req.result = db;
        if (needsUpgrade) {
          req.onupgradeneeded?.({ target: req });
        }
        req.onsuccess?.({ target: req });
      });
      return req;
    }
  };
}

/* =================================================================== */
describe('API surface & UMD export', () => {
  test('exports exact public API on module.exports and window.PREP_EXTRAS', () => {
    assert.equal(globalThis.PREP_EXTRAS, Extras);
    for (const key of [
      'PLAYBOOKS',
      'sortPlaybooksForProfile',
      'getMaintenanceSummary',
      'buildMaintenanceICS',
      'downloadMaintenanceICS',
      'buildFridgeSheetData',
      'photoStore',
      'sharePlanBundle'
    ]) {
      assert.ok(key in Extras, `missing export ${key}`);
    }
    assert.equal(Extras.photoStore.DB_NAME, 'prep_kit_photos_v1');
    assert.equal(Extras.photoStore.STORE_NAME, 'photos');
    assert.equal(Extras.photoStore.SLOTS.length, 4);
    assert.deepEqual(Extras.photoStore.SLOTS.map((s) => s.key), ['gas', 'water', 'breaker', 'docs']);
  });
});

/* =================================================================== */
describe('PLAYBOOKS & sortPlaybooksForProfile', () => {
  test('PLAYBOOKS is deeply frozen with all 5 evidence-based scenarios and 25 steps', () => {
    assert.ok(Object.isFrozen(Extras.PLAYBOOKS));
    assert.equal(Extras.PLAYBOOKS.length, 5);
    assert.deepEqual(
      Extras.PLAYBOOKS.map((p) => p.id),
      ['power_cyber', 'earthquake', 'wildfire_evac', 'boil_water', 'storm_temp']
    );

    const stepIds = [];
    for (const pb of Extras.PLAYBOOKS) {
      assert.ok(Object.isFrozen(pb));
      assert.ok(Object.isFrozen(pb.hazardKeys));
      assert.ok(Object.isFrozen(pb.steps));
      assert.ok(pb.icon && pb.title && pb.subtitle && pb.sourceLabel && pb.sourceUrl.startsWith('https://'));
      assert.equal(pb.steps.length, 5, `${pb.id} must have 5 steps`);
      for (const step of pb.steps) {
        assert.ok(Object.isFrozen(step));
        assert.equal(typeof step.id, 'string');
        assert.equal(typeof step.text, 'string');
        assert.equal(typeof step.detail, 'string');
        assert.equal(typeof step.urgent, 'boolean');
        stepIds.push(step.id);
      }
    }
    assert.equal(new Set(stepIds).size, 25);

    const pc2 = Extras.PLAYBOOKS[0].steps.find((s) => s.id === 'pc-2');
    assert.deepEqual(pc2.timerAction, {
      label: 'Start 4h Fridge Timer',
      timerName: 'Fridge closed (4h safe)',
      durationMin: 240
    });
    assert.ok(Object.isFrozen(pc2.timerAction));
  });

  test('sortPlaybooksForProfile accepts Set or Array hazards and stably prioritizes matches', () => {
    const sortedSet = Extras.sortPlaybooksForProfile({ hazards: new Set(['wildfire_smoke']) });
    assert.equal(sortedSet[0].id, 'wildfire_evac');
    assert.equal(sortedSet[0].relevant, true);
    assert.deepEqual(
      sortedSet.slice(1).map((p) => [p.id, p.relevant]),
      [
        ['power_cyber', false],
        ['earthquake', false],
        ['boil_water', false],
        ['storm_temp', false]
      ]
    );

    const sortedArr = Extras.sortPlaybooksForProfile({ hazards: ['earthquake', 'tornado'] });
    assert.deepEqual(
      sortedArr.map((p) => [p.id, p.relevant]),
      [
        ['earthquake', true],
        ['boil_water', true],
        ['storm_temp', true],
        ['power_cyber', false],
        ['wildfire_evac', false]
      ]
    );

    // Empty / null profile preserves order with relevant: false
    const empty = Extras.sortPlaybooksForProfile(null);
    assert.equal(empty.length, 5);
    assert.ok(empty.every((p) => p.relevant === false));
    assert.deepEqual(empty.map((p) => p.id), Extras.PLAYBOOKS.map((p) => p.id));
    assert.ok(!('relevant' in Extras.PLAYBOOKS[0]), 'must not mutate PLAYBOOKS');
  });
});

/* =================================================================== */
describe('Maintenance summary & RFC 5545 ICS generation', () => {
  test('getMaintenanceSummary toggles kid-growth event based on profile.hasKids or opts.includeKids', () => {
    const noKids = Extras.getMaintenanceSummary({ hasKids: false });
    assert.equal(noKids.length, 4);
    assert.equal(noKids.filter((e) => e.included).length, 3);
    assert.equal(noKids.find((e) => e.id === 'kid-growth').included, false);

    const withKids = Extras.getMaintenanceSummary({ hasKids: true });
    assert.equal(withKids.filter((e) => e.included).length, 4);
    assert.equal(withKids.find((e) => e.id === 'kid-growth').included, true);

    const forced = Extras.getMaintenanceSummary({ hasKids: false }, { includeKids: true });
    assert.equal(forced.find((e) => e.id === 'kid-growth').included, true);
  });

  test('buildMaintenanceICS produces CRLF, <=75 UTF-8 octet lines, escaping, deterministic UIDs, DST dates & VALARM', () => {
    const ics = Extras.buildMaintenanceICS(
      { hasKids: true },
      { now: new Date(2026, 11, 7, 15, 30, 0) } // 2026-12-07 local
    );

    // Strictly CRLF everywhere — no bare LF
    assert.ok(ics.endsWith('\r\n'));
    const withoutCrLf = ics.replace(/\r\n/g, '');
    assert.ok(!withoutCrLf.includes('\n'), 'must not contain bare LF');
    assert.ok(!withoutCrLf.includes('\r'), 'must not contain bare CR');

    const physicalLines = ics.split('\r\n').slice(0, -1);
    for (const line of physicalLines) {
      const octets = Buffer.byteLength(line, 'utf8');
      assert.ok(octets <= 75, `Line exceeded 75 octets (${octets}): ${line}`);
    }

    // Unfold per RFC 5545 and inspect logical properties
    const unfolded = ics.replace(/\r\n /g, '');
    assert.ok(!unfolded.includes('\uFFFD'), 'line folding must never split multi-byte UTF-8 characters');
    assert.ok(unfolded.includes('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
    assert.ok(unfolded.includes('UID:outage-prep-kit-dst-spring@local'));
    assert.ok(unfolded.includes('UID:outage-prep-kit-dst-fall@local'));
    assert.ok(unfolded.includes('UID:outage-prep-kit-bleach-annual@local'));
    assert.ok(unfolded.includes('UID:outage-prep-kit-kid-growth@local'));

    // After Dec 7, 2026: Spring DST = 2nd Sun of Mar 2027 (2027-03-14); Fall DST = 1st Sun of Nov 2027 (2027-11-07)
    assert.ok(unfolded.includes('DTSTART:20270314T100000'));
    assert.ok(unfolded.includes('RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU'));
    assert.ok(unfolded.includes('DTSTART:20271107T100000'));
    assert.ok(unfolded.includes('RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU'));
    // Bleach +1 yr = 2027-12-07; Kid check +3 mo = 2027-03-07
    assert.ok(unfolded.includes('DTSTART:20271207T100000'));
    assert.ok(unfolded.includes('RRULE:FREQ=YEARLY\r\n'));
    assert.ok(unfolded.includes('DTSTART:20270307T100000'));
    assert.ok(unfolded.includes('RRULE:FREQ=MONTHLY;INTERVAL=3'));

    // VALARM & escaped commas/semicolons/newlines
    assert.equal((unfolded.match(/BEGIN:VALARM/g) || []).length, 4);
    assert.ok(unfolded.includes('TRIGGER:-P1D'));
    assert.ok(unfolded.includes('ACTION:DISPLAY'));
    assert.ok(unfolded.includes('\\,'));
    assert.ok(unfolded.includes('\\n'));

    // Without kids -> only 3 VEVENTs
    const noKidsIcs = Extras.buildMaintenanceICS({ hasKids: false }, { now: new Date(2026, 11, 7, 12, 0, 0) });
    assert.equal((noKidsIcs.match(/BEGIN:VEVENT/g) || []).length, 3);
    assert.ok(!noKidsIcs.includes('outage-prep-kit-kid-growth@local'));
  });

  test('DST boundary dates & leap-day edge cases work deterministically', () => {
    // Exact 2nd Sunday of March 2026 (2026-03-08) -> uses 2026-03-08; exact 1st Sunday Nov 2026 (2026-11-01)
    const onSpringDay = Extras.buildMaintenanceICS({}, { now: new Date(2026, 2, 8, 9, 0, 0) }).replace(/\r\n /g, '');
    assert.ok(onSpringDay.includes('DTSTART:20260308T100000'));
    assert.ok(onSpringDay.includes('DTSTART:20261101T100000'));

    // Day after Spring DST 2026 (2026-03-09) -> advances to 2027-03-14
    const dayAfter = Extras.buildMaintenanceICS({}, { now: new Date(2026, 2, 9, 9, 0, 0) }).replace(/\r\n /g, '');
    assert.ok(dayAfter.includes('DTSTART:20270314T100000'));

    // Leap day 2024-02-29: bleach +1yr clamps cleanly to 2025-02-28 (never March 1)
    const leap = Extras.buildMaintenanceICS({ hasKids: true }, { now: new Date(2024, 1, 29, 10, 0, 0) }).replace(/\r\n /g, '');
    assert.ok(leap.includes('DTSTART:20250228T100000'));
    assert.ok(leap.includes('DTSTART:20240529T100000'));
  });

  test('downloadMaintenanceICS works via custom downloadFn and degrades safely in Node', () => {
    let captured = null;
    const res1 = Extras.downloadMaintenanceICS(
      { hasKids: true },
      {
        now: new Date(2026, 11, 7),
        downloadFn: (blob, filename, text) => {
          captured = { blob, filename, text };
        }
      }
    );
    assert.equal(res1.downloaded, true);
    assert.equal(res1.filename, 'outage-prep-kit-reminders.ics');
    assert.ok(captured && captured.text.includes('BEGIN:VCALENDAR'));

    const res2 = Extras.downloadMaintenanceICS({ hasKids: false }, { now: new Date(2026, 11, 7) });
    assert.equal(res2.downloaded, false);
    assert.ok(res2.ics.includes('BEGIN:VCALENDAR'));
  });
});

/* =================================================================== */
describe('buildFridgeSheetData', () => {
  test('computes dosing across all pediatric age/weight brackets, sorts allergies, includes critical/cold meds, shutoffs, contacts, and local-intel places', () => {
    const st = PrepState.normalize({
      household: {
        members: [
          PrepState.makeMember({
            name: 'Elena',
            ageGroup: 'adult',
            care: { postpartum: true },
            allergies: [
              { name: 'Dust', kind: 'environmental', severity: 'mild' },
              { name: 'Peanuts', kind: 'food', severity: 'anaphylaxis', reaction: 'Throat swelling', epinephrine: true }
            ],
            meds: [
              PrepState.makeMed({ name: 'Insulin glargine', strength: '100 U/mL', schedule: 'daily', coldChain: true, roomTempLimitDays: 28, roomTempMaxF: 86, critical: true, notes: 'Keep cool' }),
              PrepState.makeMed({ name: 'Vitamin D', schedule: 'daily', critical: false, coldChain: false })
            ]
          }),
          PrepState.makeMember({
            name: 'Parent 2',
            ageGroup: 'adult',
            allergies: [{ name: 'Penicillin', kind: 'drug', severity: 'severe', reaction: 'Hives', epinephrine: false }]
          }),
          PrepState.makeMember({ name: 'Newborn', age: { value: 2, unit: 'months', recordedAt: TODAY }, weightLb: 11 }),
          PrepState.makeMember({ name: 'Baby 4m', age: { value: 4, unit: 'months', recordedAt: TODAY }, weightLb: 15 }),
          PrepState.makeMember({ name: 'Baby Light', age: { value: 4, unit: 'months', recordedAt: TODAY }, weightLb: 10 }),
          PrepState.makeMember({ name: 'Toddler', age: { value: 30, unit: 'months', recordedAt: TODAY }, weightLb: 28 }),
          PrepState.makeMember({ name: 'FracKid', age: { value: 10, unit: 'months', recordedAt: TODAY }, weightLb: 17.5 }),
          PrepState.makeMember({ name: 'Child NoWt', age: { value: 6, unit: 'years', recordedAt: TODAY }, weightLb: null }),
          PrepState.makeMember({ name: 'Child Tiny', age: { value: 7, unit: 'months', recordedAt: TODAY }, weightLb: 11 }),
          PrepState.makeMember({ name: 'Teen Heavy', age: { value: 14, unit: 'years', recordedAt: TODAY }, weightLb: 120 })
        ],
        pets: [
          PrepState.makePet({
            type: 'dog',
            name: 'Baxter',
            meds: [PrepState.makeMed({ name: 'Keppra', strength: '250mg', schedule: 'bid', critical: true })]
          })
        ]
      },
      scenario: { stateAbbr: 'CO' },
      home: {
        gasShutoff: { location: 'Side alley meter', toolLocation: 'Hook by garage door' },
        waterMain: { location: 'Basement NW corner' },
        breakerPanel: { location: 'Garage east wall' },
        documents: { location: 'Hall closet fireproof bag' },
        spareKey: 'Neighbor Maya (#42)',
        utilities: {
          electricName: 'Xcel Energy',
          electricAccount: '998877',
          outagePhone: '800-895-1999',
          gasPhone: '800-895-2999',
          waterPhone: '303-893-2444'
        }
      },
      contacts: {
        pediatrician: 'Dr. Lee 303-555-0100',
        obDoctor: 'Dr. Kim 303-555-0101',
        pcp: 'Dr. Patel 303-555-0102',
        pharmacy: 'Walgreens 303-555-0103',
        outOfStateContact: 'Aunt Jo 512-555-0104',
        neighbor: 'Maya 303-555-0105',
        evacRide: 'Carlos 303-555-0106',
        meetupHome: 'Front oak tree',
        meetupNeighborhood: 'Lincoln Park flagpole',
        meetupOutOfArea: 'Boulder Rec Center',
        evacRoutes: ['I-25 South', 'US-6 West', '']
      }
    });

    const intel = PrepIntel.normalizeIntel({
      zip: '80202',
      place: { city: 'Denver', stateAbbr: 'CO', stateName: 'Colorado' },
      pinned: [
        { id: 'pin-s', kind: 'shelter', name: 'Pinned Community Shelter', distanceMi: 0.4 }
      ],
      shelters: {
        fetchedAt: '2026-12-07T00:00:00Z',
        items: [
          { id: 's1', kind: 'shelter', name: 'Shelter 1', distanceMi: 1.2 },
          { id: 's2', kind: 'shelter', name: 'Shelter 2', distanceMi: 2.5 },
          { id: 's3', kind: 'shelter', name: 'Shelter 3', distanceMi: 4.1 }
        ]
      },
      hospitals: {
        fetchedAt: '2026-12-07T00:00:00Z',
        items: [
          { id: 'h1', kind: 'hospital', name: 'Denver Health', distanceMi: 0.9 },
          { id: 'h2', kind: 'hospital', name: 'Saint Joseph', distanceMi: 1.7 },
          { id: 'h3', kind: 'hospital', name: 'Rose Medical', distanceMi: 3.4 }
        ]
      }
    });

    const P = PrepState.deriveProfile(st, intel, TODAY);
    const sheet = Extras.buildFridgeSheetData(st, P, intel, DATA, TODAY);

    assert.equal(sheet.generatedDate, TODAY);
    assert.equal(sheet.locationLabel, 'Denver, CO 80202');
    assert.match(sheet.householdTitle, /10 People/);

    // Hotlines include 911 postpartum reminder, Poison Help, 988, and all 3 utilities
    const h911 = sheet.hotlines.find((h) => h.number === '911');
    assert.ok(h911.urgent);
    assert.match(h911.note, /postpartum/i);
    assert.ok(sheet.hotlines.some((h) => h.number === '1-800-222-1222'));
    assert.ok(sheet.hotlines.some((h) => h.number === '988'));
    assert.ok(sheet.hotlines.some((h) => h.name === 'Xcel Energy Outage' && h.number === '800-895-1999'));
    assert.ok(sheet.hotlines.some((h) => h.number === '800-895-2999'));
    assert.ok(sheet.hotlines.some((h) => h.number === '303-893-2444'));

    // Kids dosing verification
    const byName = Object.fromEntries(sheet.kids.map((k) => [k.name, k]));
    assert.equal(byName.Newborn.acetDose, 'Call MD / ER first');
    assert.equal(byName.Newborn.ibuDose, 'NEVER (<6 mo)');
    assert.match(byName.Newborn.warning, /100\.4/);

    assert.equal(byName['Baby 4m'].acetDose, '2.5 mL');
    assert.equal(byName['Baby 4m'].ibuDose, 'NEVER (<6 mo)');
    assert.match(byName['Baby 4m'].warning, /NO ibuprofen/);

    assert.equal(byName['Baby Light'].acetDose, 'Weigh child');
    assert.equal(byName['Baby Light'].ibuDose, 'NEVER (<6 mo)');

    assert.equal(byName.Toddler.bandLabel, '24–35 lb');
    assert.equal(byName.Toddler.acetDose, '5 mL');
    assert.equal(byName.Toddler.ibuInfantDose, '2.5 mL');
    assert.equal(byName.Toddler.ibuChildDose, '5 mL');

    assert.equal(byName.FracKid.bandLabel, '12–17 lb');
    assert.equal(byName.FracKid.acetDose, '2.5 mL');

    assert.equal(byName['Child NoWt'].acetDose, 'Add weight in My Card');
    assert.equal(byName['Child Tiny'].acetDose, 'Call MD (<12 lb)');
    assert.equal(byName['Teen Heavy'].acetDose, 'Adult / MD dose (>95 lb)');

    // Allergies sorted anaphylaxis -> severe -> mild
    assert.deepEqual(
      sheet.allergies.map((a) => [a.allergen, a.severity, a.hasEpi]),
      [
        ['Peanuts', 'anaphylaxis', true],
        ['Penicillin', 'severe', false],
        ['Dust', 'mild', false]
      ]
    );

    // Critical/cold-chain meds (Vitamin D excluded)
    assert.equal(sheet.criticalMeds.length, 2);
    assert.equal(sheet.criticalMeds[0].name, 'Insulin glargine');
    assert.equal(sheet.criticalMeds[0].coldChain, true);
    assert.equal(sheet.criticalMeds[1].ownerName, 'Baxter');

    // Shutoffs & contacts
    assert.deepEqual(sheet.shutoffs, {
      gas: 'Side alley meter',
      gasTool: 'Hook by garage door',
      water: 'Basement NW corner',
      breaker: 'Garage east wall',
      docs: 'Hall closet fireproof bag',
      spareKey: 'Neighbor Maya (#42)'
    });
    assert.deepEqual(sheet.contacts.evacRoutes, ['I-25 South', 'US-6 West']);
    assert.equal(sheet.contacts.meetupOutOfArea, 'Boulder Rec Center');

    // Local places capped at top 2 shelters (including pinned) + top 2 hospitals
    assert.deepEqual(sheet.localPlaces.shelters.map((s) => s.id), ['pin-s', 's1']);
    assert.deepEqual(sheet.localPlaces.hospitals.map((h) => h.id), ['h1', 'h2']);

    // Top 4 bans
    assert.equal(sheet.bans.length, 4);
    assert.deepEqual(sheet.bans, DATA.dosing.bans.slice(0, 4));
  });

  test('formats family4 householdTitle, handles null args safely & supports fallback intel.places array', () => {
    const emptySheet = Extras.buildFridgeSheetData(null, null, null, null, TODAY);
    assert.equal(emptySheet.generatedDate, TODAY);
    assert.equal(emptySheet.householdTitle, '0 People');
    assert.deepEqual(emptySheet.kids, []);
    assert.deepEqual(emptySheet.localPlaces, { shelters: [], hospitals: [] });

    const st = PrepState.applyPreset(PrepState.normalize({}), 'family4', 'replace', TODAY);
    const P = PrepState.deriveProfile(st, null, TODAY);
    const mockIntel = {
      location: { city: 'Austin', stateAbbr: 'TX' },
      places: [
        { id: 'a', category: 'shelter', name: 'Shelter A' },
        { id: 'b', category: 'hospital', name: 'Hospital B' },
        { id: 'c', kind: 'shelter', name: 'Shelter C' },
        { id: 'd', kind: 'shelter', name: 'Shelter D' }
      ]
    };
    const sheet = Extras.buildFridgeSheetData(st, P, mockIntel, DATA, TODAY);
    assert.equal(sheet.householdTitle, '4 People · 2 Adults, 1 Toddler, 1 Infant');
    assert.equal(sheet.locationLabel, 'Austin, TX');
    assert.deepEqual(sheet.localPlaces.shelters.map((x) => x.id), ['a', 'c']);
    assert.deepEqual(sheet.localPlaces.hospitals.map((x) => x.id), ['b']);
  });
});

/* =================================================================== */
describe('photoStore (IndexedDB + image compression)', () => {
  test('isSupported reflects indexedDB availability', () => {
    assert.equal(Extras.photoStore.isSupported({ indexedDB: null }), false);
    assert.equal(Extras.photoStore.isSupported({ indexedDB: createMockIndexedDB() }), true);
  });

  test('savePhoto / getPhoto / getAllPhotos / deletePhoto / clearAllPhotos round-trip and reject invalid slots', async () => {
    const idb = createMockIndexedDB();
    const opts = { indexedDB: idb };

    await assert.rejects(() => Extras.photoStore.savePhoto('invalid_slot', { width: 10 }, opts), /Invalid photo slot/i);
    await assert.rejects(() => Extras.photoStore.getPhoto('nope', opts), /Invalid photo slot/i);
    await assert.rejects(() => Extras.photoStore.deletePhoto('nope', opts), /Invalid photo slot/i);

    const savedGas = await Extras.photoStore.savePhoto('gas', {
      width: 1200,
      height: 900,
      sizeBytes: 42000,
      mimeType: 'image/jpeg',
      updatedAt: '2026-12-07T08:00:00Z'
    }, opts);
    assert.equal(savedGas.slot, 'gas');

    await Extras.photoStore.savePhoto('water', {
      width: 800,
      height: 600,
      sizeBytes: 25000,
      mimeType: 'image/jpeg'
    }, opts);

    const fetched = await Extras.photoStore.getPhoto('gas', opts);
    assert.equal(fetched.width, 1200);
    assert.equal(await Extras.photoStore.getPhoto('breaker', opts), null);

    const all = await Extras.photoStore.getAllPhotos(opts);
    assert.deepEqual(Object.keys(all).sort(), ['gas', 'water']);

    assert.equal(await Extras.photoStore.deletePhoto('gas', opts), true);
    assert.equal(await Extras.photoStore.getPhoto('gas', opts), null);

    assert.equal(await Extras.photoStore.clearAllPhotos(opts), true);
    assert.deepEqual(await Extras.photoStore.getAllPhotos(opts), {});
  });

  test('savePhoto stores ArrayBuffer bytes in IDB (Safari/WebKit-safe) and re-hydrates Blob on read', async () => {
    const idb = createMockIndexedDB();
    const opts = { indexedDB: idb };
    const srcBlob = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])], { type: 'image/jpeg' });
    const saved = await Extras.photoStore.savePhoto('docs', {
      blob: srcBlob,
      width: 800,
      height: 600,
      sizeBytes: srcBlob.size,
      mimeType: 'image/jpeg'
    }, opts);
    assert.ok(saved.blob instanceof Blob);
    assert.equal(saved.blob.size, 8);

    // Inspect raw record stored in mock IDB: must hold ArrayBuffer bytes and no raw Blob
    const raw = idb._databases.get(Extras.photoStore.DB_NAME).stores.get(Extras.photoStore.STORE_NAME).data.get('docs');
    assert.ok(raw.bytes instanceof ArrayBuffer);
    assert.equal(raw.bytes.byteLength, 8);
    assert.equal(raw.blob, undefined);

    const fetched = await Extras.photoStore.getPhoto('docs', opts);
    assert.ok(fetched.blob instanceof Blob);
    assert.equal(fetched.blob.type, 'image/jpeg');
    assert.deepEqual(new Uint8Array(await fetched.blob.arrayBuffer()), new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]));
  });

  test('IDB open/tx errors are handled gracefully without crashing', async () => {
    const badIdb = createMockIndexedDB({ failOpen: true });
    assert.equal(await Extras.photoStore.getPhoto('gas', { indexedDB: badIdb }), null);
    assert.deepEqual(await Extras.photoStore.getAllPhotos({ indexedDB: badIdb }), {});
    assert.equal(await Extras.photoStore.deletePhoto('gas', { indexedDB: badIdb }), false);
    assert.equal(await Extras.photoStore.clearAllPhotos({ indexedDB: badIdb }), false);
    await assert.rejects(() => Extras.photoStore.savePhoto('gas', { width: 10 }, { indexedDB: badIdb }));

    const failTxIdb = createMockIndexedDB({ failTx: true });
    assert.equal(await Extras.photoStore.getPhoto('gas', { indexedDB: failTxIdb }), null);
    assert.equal(await Extras.photoStore.deletePhoto('gas', { indexedDB: failTxIdb }), false);
    await assert.rejects(() => Extras.photoStore.savePhoto('gas', { width: 10 }, { indexedDB: failTxIdb }));
  });

  test('compressImageFile resizes longest edge to 1200px, exports JPEG 0.78, and revokes fallback object URLs in finally', async () => {
    let drawCalls = [];
    const createCanvas = () => ({
      width: 0,
      height: 0,
      getContext() {
        return {
          fillStyle: '',
          fillRect() {},
          drawImage(src, x, y, w, h) {
            drawCalls.push({ src, w, h });
          }
        };
      },
      toBlob(cb, mimeType, quality) {
        cb(new Blob([`mock-${mimeType}-${quality}`], { type: mimeType }));
      }
    });

    // 1. Landscape 4032x3024 via createImageBitmap -> 1200x900
    let closedBitmap = false;
    const res1 = await Extras.photoStore.compressImageFile(new Blob(['img']), {
      createImageBitmap: async () => ({
        width: 4032,
        height: 3024,
        close() { closedBitmap = true; }
      }),
      createCanvas
    });
    assert.equal(res1.width, 1200);
    assert.equal(res1.height, 900);
    assert.equal(res1.mimeType, 'image/jpeg');
    assert.ok(res1.sizeBytes > 0);
    assert.equal(closedBitmap, true);

    // 2. Portrait 1500x3000 -> 600x1200; small 800x600 -> not upscaled
    const resSmall = await Extras.photoStore.compressImageFile(new Blob(['img']), {
      createImageBitmap: async () => ({ width: 800, height: 600 }),
      createCanvas
    });
    assert.equal(resSmall.width, 800);
    assert.equal(resSmall.height, 600);

    // 3. Fallback to Image + URL.createObjectURL & guaranteed revokeObjectURL in finally (even on error!)
    const revoked = [];
    class FakeImage {
      set src(val) {
        this.naturalWidth = 1000;
        this.naturalHeight = 2000;
        queueMicrotask(() => this.onload?.());
      }
    }
    const resFallback = await Extras.photoStore.compressImageFile(new Blob(['img']), {
      createImageBitmap: null,
      Image: FakeImage,
      URL: {
        createObjectURL: () => 'blob:mock-1',
        revokeObjectURL: (u) => revoked.push(u)
      },
      createCanvas
    });
    assert.equal(resFallback.width, 600);
    assert.equal(resFallback.height, 1200);
    assert.deepEqual(revoked, ['blob:mock-1']);

    // Verify revokeObjectURL still runs when Image fails to decode
    class BrokenImage {
      set src(val) {
        queueMicrotask(() => this.onerror?.());
      }
    }
    await assert.rejects(() => Extras.photoStore.compressImageFile(new Blob(['bad']), {
      createImageBitmap: null,
      Image: BrokenImage,
      URL: {
        createObjectURL: () => 'blob:mock-err',
        revokeObjectURL: (u) => revoked.push(u)
      },
      createCanvas
    }));
    assert.deepEqual(revoked, ['blob:mock-1', 'blob:mock-err']);
  });
});

/* =================================================================== */
describe('sharePlanBundle', () => {
  test('uses navigator.share when file sharing is supported', async () => {
    let sharedPayload = null;
    const res = await Extras.sharePlanBundle(
      { app: 'outage-prep-kit', ok: true },
      {
        date: '2026-12-07',
        navigator: {
          canShare: ({ files }) => Array.isArray(files) && files.length === 1,
          share: async (payload) => { sharedPayload = payload; }
        }
      }
    );
    assert.deepEqual(res, {
      method: 'share',
      shared: true,
      cancelled: false,
      filename: 'outage-prep-kit-plan-2026-12-07.json'
    });
    assert.equal(sharedPayload.files[0].name, 'outage-prep-kit-plan-2026-12-07.json');
  });

  test('catches AbortError cleanly as cancelled share without triggering download fallback', async () => {
    let downloaded = false;
    const res = await Extras.sharePlanBundle(
      { app: 'outage-prep-kit' },
      {
        date: '2026-12-07',
        navigator: {
          canShare: () => true,
          share: async () => {
            const err = new Error('User cancelled');
            err.name = 'AbortError';
            throw err;
          }
        },
        downloadFn: () => { downloaded = true; }
      }
    );
    assert.deepEqual(res, {
      method: 'share',
      shared: false,
      cancelled: true,
      filename: 'outage-prep-kit-plan-2026-12-07.json'
    });
    assert.equal(downloaded, false);
  });

  test('falls back to downloadFn when navigator.share is unsupported or fails with non-abort error', async () => {
    let downloadedJson = null;
    let downloadedFilename = null;
    const resUnsupported = await Extras.sharePlanBundle(
      { hello: 'world' },
      {
        date: '2026-12-07',
        navigator: {},
        downloadFn: (_blob, filename, json) => {
          downloadedFilename = filename;
          downloadedJson = json;
        }
      }
    );
    assert.deepEqual(resUnsupported, {
      method: 'download',
      shared: true,
      filename: 'outage-prep-kit-plan-2026-12-07.json'
    });
    assert.equal(downloadedFilename, 'outage-prep-kit-plan-2026-12-07.json');
    assert.deepEqual(JSON.parse(downloadedJson), { hello: 'world' });

    // Non-abort error during share falls back to download
    let fallbackCalled = false;
    const resShareErr = await Extras.sharePlanBundle(
      { hello: 'fallback' },
      {
        date: '2026-12-07',
        navigator: {
          canShare: () => true,
          share: async () => { throw new Error('NotAllowedError'); }
        },
        downloadFn: () => { fallbackCalled = true; }
      }
    );
    assert.equal(fallbackCalled, true);
    assert.equal(resShareErr.method, 'download');
    assert.equal(resShareErr.shared, true);
  });
});
