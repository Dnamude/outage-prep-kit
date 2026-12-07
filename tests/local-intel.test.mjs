import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const PrepIntel = require('../local-intel.js');

function jsonResponse(body, status = 200, contentType = 'application/json') {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        return String(name).toLowerCase() === 'content-type' ? contentType : null;
      }
    },
    async json() {
      return body;
    }
  };
}

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

// Recorded real-world API fixtures (from live verification against Zippopotam, FEMA, NWS, Open-Meteo, USGS, Photon, Nominatim)
const FIXTURES = {
  zip80202: {
    country: 'United States',
    'country abbreviation': 'US',
    'post code': '80202',
    places: [
      {
        'place name': 'Denver',
        longitude: '-104.9946',
        latitude: '39.7491',
        state: 'Colorado',
        'state abbreviation': 'CO'
      }
    ]
  },
  femaOpenShelters: {
    features: [
      {
        attributes: {
          objectid: 2124132,
          shelter_id: 236429,
          shelter_name: 'Clyde Miller Elementary School',
          address: '1701 N Espana St',
          city: 'Aurora',
          state: 'CO',
          zip: '80011',
          shelter_status: 'OPEN',
          evacuation_capacity: null,
          post_impact_capacity: null,
          total_population: 28,
          hours_open: null,
          hours_close: null,
          org_name: 'ARC Partner',
          subfacility_code: 'GENPOPSHEL',
          ada_compliant: null,
          pet_accommodations_code: null,
          wheelchair_accessible: null,
          latitude: null,
          longitude: null
        },
        geometry: {
          x: -104.75906189,
          y: 39.74381292
        }
      }
    ]
  },
  femaDesignatedShelters: {
    features: [
      {
        // Matches open shelter 236429 — enriches capacity, ADA, pets, generator, phone
        attributes: {
          objectid: 652517,
          shelter_id: 236429,
          shelter_name: 'Clyde Miller Elementary School ',
          address_1: '1701 N Espana St ',
          city: 'AURORA ',
          county_parish: 'ADAMS',
          state: 'CO',
          zip: '80011',
          facility_usage_code: 'EVAC',
          evacuation_capacity: 272,
          post_impact_capacity: 140,
          ada_compliant: ' ',
          wheelchair_accessible: 'YES',
          pet_accommodations_code: 'COHABIT',
          pet_accommodations_desc: 'Crated pets welcome',
          generator_onsite: 'YES',
          self_sufficient_electricity: ' ',
          latitude: 39.74381292,
          longitude: -104.75906189,
          org_organization_name: 'MILE HIGH CHAPTER',
          org_main_phone: '303-722-7474',
          org_hotline_phone: ' ',
          org_hours_of_operation: '5-Aug', // Real FEMA Excel date-corruption artifact!
          shelter_status_code: 'CLOSED'
        },
        geometry: { x: -104.75906189, y: 39.74381292 }
      },
      {
        // Closer closed shelter (should sort AFTER the open shelter!)
        attributes: {
          objectid: 652999,
          shelter_id: 199001,
          shelter_name: 'Downtown Recreation Center',
          address_1: '1300 Glenarm Pl',
          city: 'Denver',
          state: 'CO',
          zip: '80204',
          evacuation_capacity: 400,
          post_impact_capacity: 200,
          ada_compliant: 'YES',
          wheelchair_accessible: ' ',
          pet_accommodations_code: 'NONE',
          generator_onsite: 'NO',
          latitude: 39.7425,
          longitude: -104.9915,
          org_organization_name: 'City of Denver',
          org_main_phone: ' ',
          org_hours_of_operation: '0800-2000',
          shelter_status_code: 'CLOSED'
        },
        geometry: { x: -104.9915, y: 39.7425 }
      }
    ]
  },
  nwsPoints: {
    properties: {
      cwa: 'BOU',
      gridId: 'BOU',
      gridX: 63,
      gridY: 62,
      forecast: 'https://api.weather.gov/gridpoints/BOU/63,62/forecast',
      forecastZone: 'https://api.weather.gov/zones/forecast/COZ040',
      county: 'https://api.weather.gov/zones/county/COC031',
      fireWeatherZone: 'https://api.weather.gov/zones/fire/COZ240',
      timeZone: 'America/Denver',
      radarStation: 'KFTG',
      nwr: {
        transmitter: 'KEC76',
        sameCode: '008031'
      }
    }
  },
  nwsAlerts: {
    type: 'FeatureCollection',
    features: [
      {
        id: 'https://api.weather.gov/alerts/urn:oid:2.49.0.1.840.0.test.1',
        properties: {
          id: 'urn:oid:2.49.0.1.840.0.test.1',
          event: 'Winter Storm Warning',
          severity: 'Severe',
          urgency: 'Expected',
          certainty: 'Likely',
          headline: 'Winter Storm Warning issued December 6 by NWS Denver/Boulder CO',
          description: 'Heavy snow expected. '.repeat(45), // > 600 chars -> must be trimmed!
          instruction: 'Travel could be very difficult. Keep an extra flashlight, food, and water in your vehicle.',
          response: 'Prepare',
          areaDesc: 'Denver; Adams; Arapahoe',
          onset: '2026-12-06T18:00:00-07:00',
          effective: '2026-12-06T16:00:00-07:00',
          expires: '2026-12-07T12:00:00-07:00',
          ends: '2026-12-07T12:00:00-07:00',
          senderName: 'NWS Boulder CO'
        }
      }
    ]
  },
  openMeteoElevation: {
    elevation: [1584.0]
  },
  usgsHospitals: {
    features: [
      {
        attributes: {
          objectid: 6490001,
          permanent_identifier: 'hosp-denver-health',
          name: 'Denver Health Medical Center',
          address: '777 Bannock Street',
          city: 'Denver',
          state: 'CO',
          zipcode: '80204'
        },
        geometry: { x: -104.9912, y: 39.7273 }
      }
    ]
  },
  usgsFire: {
    features: [
      {
        attributes: {
          objectid: 6541551,
          permanent_identifier: 'fire-denver-1',
          name: 'Denver Fire Station 1',
          address: '745 West Colfax Avenue',
          city: 'Denver',
          state: 'CO',
          zipcode: '80204'
        },
        geometry: { x: -104.9981, y: 39.7402 }
      }
    ]
  },
  photonPharmacies: {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {
          osm_type: 'N',
          osm_id: 987654,
          name: 'King Soopers Pharmacy',
          housenumber: '1950',
          street: 'Chestnut Place',
          city: 'Denver',
          state: 'CO',
          postcode: '80202'
        },
        geometry: { type: 'Point', coordinates: [-104.9989, 39.7572] }
      }
    ]
  }
};

test('API surface and storage key contract', () => {
  assert.equal(PrepIntel.INTEL_STORAGE_KEY, 'prep_kit_intel_v1');
  for (const fn of [
    'loadIntel',
    'saveIntel',
    'clearIntel',
    'normalizeIntel',
    'lookupZipOffline',
    'applyOfflineZip',
    'fetchAll',
    'mergeIntel',
    'addPinnedPlace',
    'removePinnedPlace',
    'isStale',
    'haversineMi',
    'bearing8',
    'buildDirectionsUrl',
    'sanitizeTel'
  ]) {
    assert.equal(typeof PrepIntel[fn], 'function', `Expected ${fn} to be exported`);
  }
});

test('Offline 3-digit US ZIP lookup covers leading-zero, CA, CO high-alt, TX sub-regions, FL, AK, PR, and invalid inputs', () => {
  const ma = PrepIntel.lookupZipOffline('02138');
  assert.equal(ma.stateAbbr, 'MA');
  assert.equal(ma.stateName, 'Massachusetts');
  assert.equal(ma.highAltitudeHint, false);
  assert.ok(ma.hazards.includes('winter_storm'));
  assert.ok(ma.portal && ma.portal.url.startsWith('https://'));

  const pr = PrepIntel.lookupZipOffline('00901');
  assert.equal(pr.stateAbbr, 'PR');
  assert.ok(pr.hazards.includes('hurricane_flood'));

  const sf = PrepIntel.lookupZipOffline('94107');
  assert.equal(sf.stateAbbr, 'CA');
  assert.deepEqual(sf.hazards.toSorted(), ['earthquake', 'psps', 'wildfire_smoke']);
  assert.equal(sf.highAltitudeHint, false);

  const tahoe = PrepIntel.lookupZipOffline('96150');
  assert.equal(tahoe.stateAbbr, 'CA');
  assert.equal(tahoe.highAltitudeHint, true);
  assert.ok(tahoe.hazards.includes('winter_storm'));

  const denver = PrepIntel.lookupZipOffline('80202-1234');
  assert.equal(denver.zip, '80202');
  assert.equal(denver.stateAbbr, 'CO');
  assert.equal(denver.highAltitudeHint, true);

  const houston = PrepIntel.lookupZipOffline('77002');
  assert.equal(houston.stateAbbr, 'TX');
  assert.ok(houston.hazards.includes('hurricane_flood'));

  const austin = PrepIntel.lookupZipOffline('78701');
  assert.equal(austin.stateAbbr, 'TX');
  assert.ok(!austin.hazards.includes('hurricane_flood'));
  assert.ok(austin.hazards.includes('tornado'));

  const elPaso = PrepIntel.lookupZipOffline('88501');
  assert.equal(elPaso.stateAbbr, 'TX');

  const miami = PrepIntel.lookupZipOffline('33101');
  assert.equal(miami.stateAbbr, 'FL');
  assert.ok(miami.hazards.includes('hurricane_flood'));

  const anchorage = PrepIntel.lookupZipOffline('99501');
  assert.equal(anchorage.stateAbbr, 'AK');
  assert.ok(anchorage.hazards.includes('earthquake'));

  assert.equal(PrepIntel.lookupZipOffline('1234'), null);
  assert.equal(PrepIntel.lookupZipOffline('abcde'), null);
  assert.equal(PrepIntel.lookupZipOffline('00100'), null);
  assert.equal(PrepIntel.lookupZipOffline('81900'), null);
});

test('FEMA NSS normalizer & deduplicator handles null lat/lon attributes, single-space blanks, address_1, Excel hours bug, and metadata backfill', () => {
  const refLat = 39.7491;
  const refLon = -104.9946;
  const openList = FIXTURES.femaOpenShelters.features.map((f) =>
    PrepIntel.normalizeFemaFeature(f, 'fema_open', refLat, refLon, '2026-12-07T00:00:00Z')
  );
  const desigList = FIXTURES.femaDesignatedShelters.features.map((f) =>
    PrepIntel.normalizeFemaFeature(f, 'fema_designated', refLat, refLon, '2026-12-07T00:00:00Z')
  );

  // OpenShelters/0 had null attributes.latitude/longitude -> fell back to geometry.{x,y}
  assert.equal(openList[0].lat, 39.743813);
  assert.equal(openList[0].lon, -104.759062);
  assert.equal(openList[0].status, 'open');

  // FEMA_NSS/5 single-space " " trimmed, "5-Aug" Excel hours filtered out, wheelchair_accessible="YES" -> ada=true
  assert.equal(desigList[0].address, '1701 N Espana St');
  assert.equal(desigList[0].ada, true);
  assert.equal(desigList[0].pets, true);
  assert.equal(desigList[0].petsNote, 'Crated pets welcome');
  assert.equal(desigList[0].generator, true);
  assert.equal(desigList[0].hours, '');

  const merged = PrepIntel.mergeAndSortShelters(openList, desigList);
  assert.equal(merged.length, 2);

  // Open shelter sorts FIRST despite being ~12.5 mi away vs 0.48 mi closed shelter, and inherits capacity/ADA/pets/generator/phone!
  const first = merged[0];
  assert.equal(first.id, 'fema:236429');
  assert.equal(first.status, 'open');
  assert.equal(first.source, 'fema_open');
  assert.equal(first.capacity, 140);
  assert.equal(first.ada, true);
  assert.equal(first.pets, true);
  assert.equal(first.generator, true);
  assert.equal(first.phone, '303-722-7474');

  const second = merged[1];
  assert.equal(second.id, 'fema:199001');
  assert.equal(second.status, 'closed');
  assert.equal(second.pets, false);
  assert.equal(second.hours, '0800-2000');
});

test('fetchAll orchestrates all CORS-* endpoints with credentials:omit & zero custom headers', async () => {
  const seenCalls = [];
  const mockFetch = async (url, init) => {
    seenCalls.push({ url, init });
    if (url.includes('api.zippopotam.us/us/80202')) return jsonResponse(FIXTURES.zip80202);
    if (url.includes('OpenShelters/FeatureServer/0/query')) return jsonResponse(FIXTURES.femaOpenShelters);
    if (url.includes('FEMA_NSS/FeatureServer/5/query')) return jsonResponse(FIXTURES.femaDesignatedShelters);
    if (url.includes('api.weather.gov/points/')) return jsonResponse(FIXTURES.nwsPoints);
    if (url.includes('api.weather.gov/alerts/active')) return jsonResponse(FIXTURES.nwsAlerts);
    if (url.includes('api.open-meteo.com/v1/elevation')) return jsonResponse(FIXTURES.openMeteoElevation);
    if (url.includes('structures/MapServer/49/query')) return jsonResponse(FIXTURES.usgsHospitals);
    if (url.includes('structures/MapServer/51/query')) return jsonResponse(FIXTURES.usgsFire);
    if (url.includes('photon.komoot.io/api/')) return jsonResponse(FIXTURES.photonPharmacies);
    throw new Error(`Unexpected URL: ${url}`);
  };

  const progressEvents = [];
  const intel = await PrepIntel.fetchAll('80202', {
    fetchImpl: mockFetch,
    onProgress: (ev) => progressEvents.push(ev)
  });

  // Verify browser CORS safety: credentials: 'omit' and NO custom headers on every request
  assert.ok(seenCalls.length >= 8);
  for (const call of seenCalls) {
    assert.equal(call.init.credentials, 'omit');
    assert.equal(call.init.headers, undefined);
  }

  assert.equal(intel.zip, '80202');
  assert.equal(intel.place.city, 'Denver');
  assert.equal(intel.place.stateAbbr, 'CO');
  assert.equal(intel.place.elevationFt, 5197);
  assert.equal(intel.place.elevationSource, 'open-meteo');
  assert.equal(intel.place.timeZone, 'America/Denver');
  assert.equal(intel.highAltitudeHint, true);

  assert.equal(intel.nws.office, 'BOU');
  assert.equal(intel.nws.forecastZone, 'COZ040');
  assert.equal(intel.nws.countyZone, 'COC031');
  assert.equal(intel.nws.nwr.transmitter, 'KEC76');
  assert.equal(intel.nws.nwr.sameCode, '008031');

  assert.equal(intel.alerts.items.length, 1);
  assert.equal(intel.alerts.items[0].event, 'Winter Storm Warning');
  assert.ok(intel.alerts.items[0].description.length <= 600);

  assert.equal(intel.shelters.items.length, 2);
  assert.equal(intel.hospitals.items[0].name, 'Denver Health Medical Center');
  assert.equal(intel.pharmacies.items[0].name, 'King Soopers Pharmacy');
  assert.equal(intel.fireStations.items[0].name, 'Denver Fire Station 1');

  assert.equal(intel.sourceStatus.zip, 'ok');
  assert.equal(intel.sourceStatus.shelters, 'ok');
  assert.equal(intel.sourceStatus.fema, 'ok');
  assert.equal(intel.sourceStatus.nws, 'ok');
  assert.equal(intel.sourceStatus.alerts, 'ok');
  assert.equal(intel.sourceStatus.elevation, 'ok');
  assert.equal(intel.sourceStatus.overpass, 'ok');
  assert.ok(progressEvents.some((e) => e.step === 'done' && e.status === 'ok'));
});

test('Fallback chains: Nominatim ZIP fallback, NWS elevation fallback, rural 30-mi shelter expansion, Photon hospital fallback, Nominatim pharmacy cannabis filter, and HTML-200 guard', async () => {
  const femaDesigDistances = [];
  const mockFetch = async (url) => {
    // Primary Zippopotam fails -> Nominatim succeeds
    if (url.includes('api.zippopotam.us')) return jsonResponse({}, 503);
    if (url.includes('nominatim.openstreetmap.org/search') && url.includes('postalcode=80202')) {
      return jsonResponse([
        {
          place_id: 111,
          lat: '39.7491',
          lon: '-104.9946',
          address: {
            postcode: '80202',
            city: 'Denver',
            county: 'Denver County',
            state: 'Colorado',
            'ISO3166-2-lvl4': 'US-CO'
          }
        }
      ]);
    }
    if (url.includes('OpenShelters/FeatureServer/0/query')) return jsonResponse({ features: [] });
    if (url.includes('FEMA_NSS/FeatureServer/5/query')) {
      const dist = new URL(url).searchParams.get('distance');
      femaDesigDistances.push(dist);
      if (dist === '15') return jsonResponse({ features: [] });
      return jsonResponse(FIXTURES.femaDesignatedShelters);
    }
    if (url.includes('api.weather.gov/points/')) return jsonResponse(FIXTURES.nwsPoints);
    if (url.includes('api.weather.gov/gridpoints/BOU/63,62/forecast')) {
      return jsonResponse({ properties: { elevation: { unitCode: 'wmoUnit:m', value: 1592.88 } } });
    }
    if (url.includes('api.weather.gov/alerts/active')) return jsonResponse({ features: [] });
    // Open-Meteo elevation fails -> falls back to NWS forecast elevation
    if (url.includes('api.open-meteo.com/v1/elevation')) return jsonResponse({}, 500);
    // USGS hospitals returns ArcGIS HTTP 200 error object -> falls back to Photon hospital
    if (url.includes('structures/MapServer/49/query')) {
      return jsonResponse({ error: { code: 400, message: 'Unable to complete operation.' } }, 200);
    }
    // USGS fire fails with HTML 200 worker error -> falls back to Photon fire
    if (url.includes('structures/MapServer/51/query')) {
      return jsonResponse('<html>Error</html>', 200, 'text/html; charset=utf-8');
    }
    if (url.includes('photon.komoot.io/api/')) {
      const tag = new URL(url).searchParams.get('osm_tag');
      if (tag === 'amenity:hospital') {
        return jsonResponse({
          features: [
            {
              properties: { osm_type: 'W', osm_id: 55, name: 'Saint Joseph Hospital', street: '19th Ave', housenumber: '1375', city: 'Denver', state: 'CO', postcode: '80218' },
              geometry: { coordinates: [-104.9715, 39.7462] }
            }
          ]
        });
      }
      if (tag === 'amenity:fire_station') {
        return jsonResponse({
          features: [
            {
              properties: { osm_type: 'N', osm_id: 77, name: 'Denver Fire Station 4', street: 'Lawrence St', housenumber: '1890', city: 'Denver', state: 'CO', postcode: '80202' },
              geometry: { coordinates: [-104.9922, 39.7515] }
            }
          ]
        });
      }
      // Photon pharmacy returns empty -> falls back to Nominatim [amenity=pharmacy]
      return jsonResponse({ features: [] });
    }
    if (url.includes('nominatim.openstreetmap.org/search') && url.includes('pharmacy')) {
      return jsonResponse([
        {
          place_id: 201,
          name: 'Best High Dispensary',
          lat: '39.7406',
          lon: '-104.9019',
          address: { road: 'Quince St', city: 'Denver', state: 'Colorado', 'ISO3166-2-lvl4': 'US-CO', postcode: '80220' },
          extratags: { phone: '+1-303-900-0809' }
        },
        {
          place_id: 202,
          name: 'Capitol Heights Pharmacy',
          lat: '39.7353',
          lon: '-104.9458',
          address: { house_number: '1200', road: 'Madison St', city: 'Denver', state: 'Colorado', 'ISO3166-2-lvl4': 'US-CO', postcode: '80206' },
          extratags: { phone: '+1-303-333-1400', opening_hours: 'Mo-Fr 09:00-18:00' }
        }
      ]);
    }
    throw new Error(`Unhandled URL: ${url}`);
  };

  const intel = await PrepIntel.fetchAll('80202', { fetchImpl: mockFetch });
  assert.equal(intel.place.county, 'Denver County');
  assert.equal(intel.place.elevationFt, 5226);
  assert.equal(intel.place.elevationSource, 'nws');
  assert.deepEqual(femaDesigDistances, ['15', '30']);
  assert.equal(intel.shelters.items.length, 2);
  assert.equal(intel.hospitals.items[0].name, 'Saint Joseph Hospital');
  assert.equal(intel.fireStations.items[0].name, 'Denver Fire Station 4');
  // Cannabis dispensary filtered out; real pharmacy retained with phone & hours!
  assert.equal(intel.pharmacies.items.length, 1);
  assert.equal(intel.pharmacies.items[0].name, 'Capitol Heights Pharmacy');
  assert.equal(intel.pharmacies.items[0].phone, '+1-303-333-1400');
});

test('mergeIntel preserves prior cached categories on partial failure and NEVER overwrites pinned places', () => {
  let cached = PrepIntel.normalizeIntel({
    zip: '94107',
    fetchedAt: '2026-12-01T10:00:00Z',
    place: {
      city: 'San Francisco',
      stateAbbr: 'CA',
      stateName: 'California',
      lat: 37.7621,
      lon: -122.3971,
      elevationFt: 108,
      elevationSource: 'open-meteo'
    },
    shelters: {
      fetchedAt: '2026-12-01T10:00:00Z',
      items: [{ id: 'fema:1', source: 'fema_designated', kind: 'shelter', name: 'Moscone Shelter', lat: 37.784, lon: -122.401 }]
    },
    hospitals: {
      fetchedAt: '2026-12-01T10:00:00Z',
      items: [{ id: 'usgs_hospital:1', source: 'usgs', kind: 'hospital', name: 'UCSF Mission Bay', lat: 37.7647, lon: -122.3896 }]
    },
    alerts: {
      fetchedAt: '2026-12-01T10:00:00Z',
      items: [{ id: 'old-alert', event: 'Wind Advisory' }]
    },
    sourceStatus: {
      zip: 'ok',
      shelters: 'ok',
      fema: 'ok',
      hospitals: 'ok',
      alerts: 'ok',
      elevation: 'ok'
    }
  });

  cached = PrepIntel.addPinnedPlace(cached, {
    id: 'pin_grandma',
    kind: 'meetup',
    name: "Grandma's House",
    address: '500 Castro St',
    city: 'San Francisco',
    state: 'CA',
    zip: '94114',
    phone: '(415) 555-0199'
  });

  // Simulate partial refresh where alerts succeeded (now 0 alerts), but shelters & hospitals failed!
  const partialRefresh = {
    zip: '94107',
    fetchedAt: '2026-12-06T18:00:00Z',
    place: {
      city: 'San Francisco',
      stateAbbr: 'CA',
      stateName: 'California',
      lat: 37.7621,
      lon: -122.3971,
      elevationFt: null,
      elevationSource: null
    },
    alerts: {
      fetchedAt: '2026-12-06T18:00:00Z',
      items: []
    },
    shelters: { fetchedAt: '', items: [] },
    hospitals: { fetchedAt: '', items: [] },
    pinned: [], // Empty in fresh fetch — must NOT wipe cached.pinned!
    sourceStatus: {
      zip: 'ok',
      alerts: 'ok',
      shelters: 'error',
      fema: 'error',
      hospitals: 'error',
      elevation: 'error'
    }
  };

  const merged = PrepIntel.mergeIntel(cached, partialRefresh);
  assert.equal(merged.fetchedAt, '2026-12-06T18:00:00Z');
  // Alerts updated because sourceStatus.alerts === 'ok'
  assert.equal(merged.alerts.items.length, 0);
  assert.equal(merged.alerts.fetchedAt, '2026-12-06T18:00:00Z');
  // Shelters, hospitals, and elevation preserved from cached because their fresh fetches failed!
  assert.equal(merged.shelters.items.length, 1);
  assert.equal(merged.shelters.items[0].name, 'Moscone Shelter');
  assert.equal(merged.shelters.fetchedAt, '2026-12-01T10:00:00Z');
  assert.equal(merged.hospitals.items.length, 1);
  assert.equal(merged.hospitals.items[0].name, 'UCSF Mission Bay');
  assert.equal(merged.place.elevationFt, 108);
  // Pinned place intact!
  assert.equal(merged.pinned.length, 1);
  assert.equal(merged.pinned[0].id, 'pin_grandma');

  const afterRemove = PrepIntel.removePinnedPlace(merged, 'pin_grandma');
  assert.equal(afterRemove.pinned.length, 0);
});

test('isStale enforces 6h alerts, 24h shelters, and 90d facilities TTLs', () => {
  const baseMs = Date.parse('2026-12-06T12:00:00Z');
  const intel = PrepIntel.normalizeIntel({
    fetchedAt: '2026-12-06T12:00:00Z',
    alerts: { fetchedAt: '2026-12-06T12:00:00Z', items: [] },
    shelters: { fetchedAt: '2026-12-06T12:00:00Z', items: [] },
    hospitals: { fetchedAt: '2026-12-06T12:00:00Z', items: [] },
    pharmacies: { fetchedAt: '2026-12-06T12:00:00Z', items: [] },
    fireStations: { fetchedAt: '2026-12-06T12:00:00Z', items: [] }
  });

  const hr = 3600 * 1000;
  const day = 24 * hr;

  assert.equal(PrepIntel.isStale(intel, 'alerts', baseMs + 5.9 * hr), false);
  assert.equal(PrepIntel.isStale(intel, 'alerts', baseMs + 6.1 * hr), true);

  assert.equal(PrepIntel.isStale(intel, 'shelters', baseMs + 23.9 * hr), false);
  assert.equal(PrepIntel.isStale(intel, 'shelters', baseMs + 24.1 * hr), true);

  assert.equal(PrepIntel.isStale(intel, 'facilities', baseMs + 89 * day), false);
  assert.equal(PrepIntel.isStale(intel, 'facilities', baseMs + 91 * day), true);

  assert.equal(PrepIntel.isStale(PrepIntel.DEFAULT_INTEL, 'alerts', baseMs), true);
});

test('sanitizeTel, buildDirectionsUrl, haversineMi, bearing8, and storage round-trip', () => {
  assert.equal(PrepIntel.sanitizeTel('+1 (415) 353-1664 ext. 42'), '+14153531664');
  assert.equal(PrepIntel.sanitizeTel('211'), '211');
  assert.equal(PrepIntel.sanitizeTel('javascript:alert(1)'), '');
  assert.equal(PrepIntel.sanitizeTel(''), '');

  const place = {
    name: "St. Mary's & Medical",
    address: '450 Stanyan St',
    city: 'San Francisco',
    state: 'CA',
    zip: '94117',
    lat: 37.7741,
    lon: -122.4537
  };

  const androidUrl = PrepIntel.buildDirectionsUrl(place, 'android');
  assert.ok(androidUrl.startsWith('geo:37.7741,-122.4537?q='));
  assert.ok(!androidUrl.includes(' '));

  const iosUrl = PrepIntel.buildDirectionsUrl(place, 'ios');
  assert.ok(iosUrl.startsWith('https://maps.apple.com/?'));
  assert.ok(iosUrl.includes('37.7741'));

  const googleUrl = PrepIntel.buildDirectionsUrl({ name: 'City Hall', address: '1 Dr Carlton B Goodlett Pl', city: 'SF', state: 'CA' }, 'google');
  assert.ok(googleUrl.startsWith('https://www.google.com/maps/dir/?api=1&destination='));

  // SF (37.7621, -122.3971) to Oakland (37.8044, -122.2712) is ~7.47 mi NE
  const dist = PrepIntel.haversineMi(37.7621, -122.3971, 37.8044, -122.2712);
  assert.ok(dist > 7.0 && dist < 8.0);
  assert.equal(PrepIntel.bearing8(37.7621, -122.3971, 37.8044, -122.2712), 'NE');

  const store = makeMemoryStorage();
  const applied = PrepIntel.applyOfflineZip(PrepIntel.DEFAULT_INTEL, '94107');
  assert.equal(PrepIntel.saveIntel(applied, store), true);
  const loaded = PrepIntel.loadIntel(store);
  assert.equal(loaded.zip, '94107');
  assert.equal(loaded.place.stateAbbr, 'CA');
  assert.equal(PrepIntel.clearIntel(store), true);
  assert.equal(PrepIntel.loadIntel(store).zip, '');
});

test('STATE_EM_PORTALS uses verified HTTPS endpoints for all jurisdictions including VA and VI', () => {
  const portals = PrepIntel.STATE_EM_PORTALS;
  assert.ok(Object.keys(portals).length >= 54);
  for (const [abbr, info] of Object.entries(portals)) {
    assert.ok(info.agency && info.url.startsWith('https://'), `${abbr} portal must be HTTPS`);
  }
  assert.equal(portals.VA.url, 'https://www.vdem.virginia.gov');
  assert.equal(portals.VI.url, 'https://vitema.vi.gov');
});
