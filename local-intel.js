/**
 * local-intel.js — Offline-first Local Emergency Intelligence Engine
 * Zero DOM dependencies. Runs in modern browsers (HTTPS & file://) and Node >= 18.
 *
 * All external requests are strictly user-initiated via fetchAll(), use keyless
 * public CORS (*) endpoints with credentials: 'omit' and zero custom headers
 * (avoiding CORS preflight rejections), and degrade gracefully when offline.
 */
(function (root) {
  'use strict';

  const INTEL_STORAGE_KEY = 'prep_kit_intel_v1';
  const MAX_PLACES_PER_CATEGORY = 15;

  const TTL_MS = Object.freeze({
    alerts: 6 * 60 * 60 * 1000,            // 6 hours
    shelters: 24 * 60 * 60 * 1000,         // 24 hours
    facilities: 90 * 24 * 60 * 60 * 1000   // 90 days
  });

  const ENDPOINTS = Object.freeze({
    zipPrimary: 'https://api.zippopotam.us/us/',
    nominatimSearch: 'https://nominatim.openstreetmap.org/search',
    openMeteoGeo: 'https://geocoding-api.open-meteo.com/v1/search',
    openMeteoElevation: 'https://api.open-meteo.com/v1/elevation',
    femaOpenShelters: 'https://gis.fema.gov/arcgis/rest/services/NSS/OpenShelters/FeatureServer/0/query',
    femaDesignatedShelters: 'https://gis.fema.gov/arcgis/rest/services/NSS/FEMA_NSS/FeatureServer/5/query',
    nwsPoints: 'https://api.weather.gov/points/',
    nwsAlerts: 'https://api.weather.gov/alerts/active',
    usgsHospitals: 'https://carto.nationalmap.gov/arcgis/rest/services/structures/MapServer/49/query',
    usgsFireStations: 'https://carto.nationalmap.gov/arcgis/rest/services/structures/MapServer/51/query',
    photonSearch: 'https://photon.komoot.io/api/'
  });

  // Valid hazard IDs matching state-engine.js HAZARDS
  const VALID_HAZARDS = new Set([
    'earthquake',
    'wildfire_smoke',
    'psps',
    'freeze_cold',
    'extreme_heat',
    'hurricane_flood',
    'tornado',
    'winter_storm',
    'cyber_comms'
  ]);

  const STATE_NAMES = Object.freeze({
    AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California',
    CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia',
    FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
    IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana',
    ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota',
    MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada',
    NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
    NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon',
    PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota',
    TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia',
    WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
    PR: 'Puerto Rico', VI: 'U.S. Virgin Islands', GU: 'Guam', AS: 'American Samoa',
    MP: 'Northern Mariana Islands', AE: 'Armed Forces Europe', AP: 'Armed Forces Pacific',
    AA: 'Armed Forces Americas'
  });

  const STATE_NAME_TO_ABBR = Object.freeze(
    Object.fromEntries(
      Object.entries(STATE_NAMES).map(([abbr, name]) => [name.toLowerCase(), abbr])
    )
  );

  // Baseline hazards by state/territory (using canonical state-engine hazard IDs)
  const STATE_HAZARDS = Object.freeze({
    AL: ['tornado', 'hurricane_flood', 'extreme_heat'],
    AK: ['earthquake', 'winter_storm', 'freeze_cold', 'wildfire_smoke'],
    AZ: ['extreme_heat', 'wildfire_smoke'],
    AR: ['tornado', 'freeze_cold', 'extreme_heat'],
    CA: ['earthquake', 'wildfire_smoke', 'psps'],
    CO: ['wildfire_smoke', 'winter_storm', 'freeze_cold'],
    CT: ['winter_storm', 'freeze_cold', 'hurricane_flood'],
    DE: ['hurricane_flood', 'winter_storm', 'freeze_cold'],
    DC: ['winter_storm', 'freeze_cold', 'hurricane_flood', 'extreme_heat'],
    FL: ['hurricane_flood', 'extreme_heat', 'tornado'],
    GA: ['hurricane_flood', 'tornado', 'extreme_heat'],
    HI: ['hurricane_flood', 'earthquake', 'wildfire_smoke'],
    ID: ['wildfire_smoke', 'winter_storm', 'freeze_cold', 'earthquake'],
    IL: ['tornado', 'winter_storm', 'freeze_cold'],
    IN: ['tornado', 'winter_storm', 'freeze_cold'],
    IA: ['tornado', 'winter_storm', 'freeze_cold'],
    KS: ['tornado', 'winter_storm', 'freeze_cold', 'extreme_heat'],
    KY: ['tornado', 'winter_storm', 'freeze_cold'],
    LA: ['hurricane_flood', 'extreme_heat', 'tornado'],
    ME: ['winter_storm', 'freeze_cold'],
    MD: ['hurricane_flood', 'winter_storm', 'freeze_cold'],
    MA: ['winter_storm', 'freeze_cold', 'hurricane_flood'],
    MI: ['winter_storm', 'freeze_cold', 'tornado'],
    MN: ['winter_storm', 'freeze_cold', 'tornado'],
    MS: ['hurricane_flood', 'tornado', 'extreme_heat'],
    MO: ['tornado', 'winter_storm', 'freeze_cold', 'earthquake'],
    MT: ['wildfire_smoke', 'winter_storm', 'freeze_cold'],
    NE: ['tornado', 'winter_storm', 'freeze_cold'],
    NV: ['extreme_heat', 'wildfire_smoke', 'earthquake'],
    NH: ['winter_storm', 'freeze_cold'],
    NJ: ['hurricane_flood', 'winter_storm', 'freeze_cold'],
    NM: ['wildfire_smoke', 'extreme_heat', 'freeze_cold'],
    NY: ['winter_storm', 'freeze_cold', 'hurricane_flood'],
    NC: ['hurricane_flood', 'winter_storm', 'tornado'],
    ND: ['winter_storm', 'freeze_cold', 'tornado'],
    OH: ['tornado', 'winter_storm', 'freeze_cold'],
    OK: ['tornado', 'extreme_heat', 'freeze_cold', 'wildfire_smoke'],
    OR: ['earthquake', 'wildfire_smoke', 'winter_storm', 'psps'],
    PA: ['winter_storm', 'freeze_cold', 'hurricane_flood'],
    RI: ['hurricane_flood', 'winter_storm', 'freeze_cold'],
    SC: ['hurricane_flood', 'extreme_heat', 'tornado'],
    SD: ['winter_storm', 'freeze_cold', 'tornado'],
    TN: ['tornado', 'winter_storm', 'freeze_cold'],
    TX: ['extreme_heat', 'freeze_cold', 'tornado', 'hurricane_flood'],
    UT: ['earthquake', 'wildfire_smoke', 'winter_storm', 'freeze_cold'],
    VT: ['winter_storm', 'freeze_cold'],
    VA: ['hurricane_flood', 'winter_storm', 'freeze_cold'],
    WA: ['earthquake', 'wildfire_smoke', 'winter_storm'],
    WV: ['winter_storm', 'freeze_cold'],
    WI: ['winter_storm', 'freeze_cold', 'tornado'],
    WY: ['winter_storm', 'freeze_cold', 'wildfire_smoke'],
    PR: ['hurricane_flood', 'earthquake', 'extreme_heat'],
    VI: ['hurricane_flood', 'earthquake', 'extreme_heat'],
    GU: ['hurricane_flood', 'earthquake', 'extreme_heat'],
    AS: ['hurricane_flood', 'earthquake'],
    MP: ['hurricane_flood', 'earthquake']
  });

  // Offline reference directory of official state emergency management portals
  const STATE_EM_PORTALS = Object.freeze({
    AL: { agency: 'Alabama EMA', url: 'https://ema.alabama.gov' },
    AK: { agency: 'Alaska DHS&EM', url: 'https://ready.alaska.gov' },
    AZ: { agency: 'Arizona DEMA', url: 'https://ein.az.gov' },
    AR: { agency: 'Arkansas DEM', url: 'https://www.dps.arkansas.gov/emergency-management/adem/' },
    CA: { agency: 'Cal OES', url: 'https://www.caloes.ca.gov' },
    CO: { agency: 'Colorado DHSEM', url: 'https://dhsem.colorado.gov' },
    CT: { agency: 'Connecticut DEMHS', url: 'https://portal.ct.gov/demhs' },
    DE: { agency: 'Delaware DEMA', url: 'https://preparede.org' },
    DC: { agency: 'DC HSEMA', url: 'https://hsema.dc.gov' },
    FL: { agency: 'Florida Division of Emergency Management', url: 'https://www.floridadisaster.org' },
    GA: { agency: 'Georgia EMA & Homeland Security', url: 'https://gema.georgia.gov' },
    HI: { agency: 'Hawaii Emergency Management Agency', url: 'https://dod.hawaii.gov/hiema/' },
    ID: { agency: 'Idaho Office of Emergency Management', url: 'https://ioem.idaho.gov' },
    IL: { agency: 'Illinois EMA', url: 'https://ready.illinois.gov' },
    IN: { agency: 'Indiana DHS', url: 'https://www.in.gov/dhs/' },
    IA: { agency: 'Iowa Homeland Security & EM', url: 'https://homelandsecurity.iowa.gov' },
    KS: { agency: 'Kansas Division of Emergency Management', url: 'https://www.kansastag.gov/161/Kansas-Division-of-Emergency-Management' },
    KY: { agency: 'Kentucky Emergency Management', url: 'https://kyem.ky.gov' },
    LA: { agency: 'Louisiana GOHSEP', url: 'https://gohsep.la.gov' },
    ME: { agency: 'Maine Emergency Management Agency', url: 'https://www.maine.gov/mema/' },
    MD: { agency: 'Maryland Department of Emergency Management', url: 'https://mdem.maryland.gov' },
    MA: { agency: 'Massachusetts Emergency Management Agency', url: 'https://www.mass.gov/orgs/massachusetts-emergency-management-agency' },
    MI: { agency: 'Michigan State Police EMHSD', url: 'https://www.michigan.gov/miready' },
    MN: { agency: 'Minnesota HSEM', url: 'https://dps.mn.gov/divisions/hsem' },
    MS: { agency: 'Mississippi Emergency Management Agency', url: 'https://www.msema.org' },
    MO: { agency: 'Missouri SEMA', url: 'https://sema.dps.mo.gov' },
    MT: { agency: 'Montana Disaster & Emergency Services', url: 'https://des.mt.gov' },
    NE: { agency: 'Nebraska Emergency Management Agency', url: 'https://nema.nebraska.gov' },
    NV: { agency: 'Nevada Division of Emergency Management', url: 'https://dem.nv.gov' },
    NH: { agency: 'New Hampshire Homeland Security & EM', url: 'https://www.readynh.gov' },
    NJ: { agency: 'New Jersey OEM', url: 'https://ready.nj.gov' },
    NM: { agency: 'New Mexico DHSEM', url: 'https://www.nmdhsem.org' },
    NY: { agency: 'New York DHSES', url: 'https://www.dhses.ny.gov' },
    NC: { agency: 'North Carolina Emergency Management', url: 'https://www.readync.gov' },
    ND: { agency: 'North Dakota Department of Emergency Services', url: 'https://www.des.nd.gov' },
    OH: { agency: 'Ohio Emergency Management Agency', url: 'https://ema.ohio.gov' },
    OK: { agency: 'Oklahoma Department of Emergency Management', url: 'https://oklahoma.gov/oem.html' },
    OR: { agency: 'Oregon Department of Emergency Management', url: 'https://www.oregon.gov/oem' },
    PA: { agency: 'Pennsylvania Emergency Management Agency', url: 'https://www.ready.pa.gov' },
    RI: { agency: 'Rhode Island EMA', url: 'https://riema.ri.gov' },
    SC: { agency: 'South Carolina Emergency Management Division', url: 'https://www.scemd.org' },
    SD: { agency: 'South Dakota Office of Emergency Management', url: 'https://dps.sd.gov/emergency-services/emergency-management' },
    TN: { agency: 'Tennessee Emergency Management Agency', url: 'https://www.tn.gov/tema.html' },
    TX: { agency: 'Texas Division of Emergency Management', url: 'https://tdem.texas.gov' },
    UT: { agency: 'Utah Division of Emergency Management', url: 'https://dem.utah.gov' },
    VT: { agency: 'Vermont Emergency Management', url: 'https://vem.vermont.gov' },
    VA: { agency: 'Virginia Department of Emergency Management', url: 'https://www.vaemergency.gov' },
    WA: { agency: 'Washington Emergency Management Division', url: 'https://mil.wa.gov/emergency-management-division' },
    WV: { agency: 'West Virginia Emergency Management Division', url: 'https://emd.wv.gov' },
    WI: { agency: 'Wisconsin Emergency Management', url: 'https://wem.wi.gov' },
    WY: { agency: 'Wyoming Office of Homeland Security', url: 'https://hls.wyo.gov' },
    PR: { agency: 'Puerto Rico NMEAD', url: 'https://manejodeemergencias.pr.gov' },
    VI: { agency: 'VITEMA', url: 'https://www.vitema.vi.gov' },
    GU: { agency: 'Guam Homeland Security / OCD', url: 'https://ghs.guam.gov' }
  });

  // Complete USPS 3-digit ZIP prefix ranges: [start, end, stateAbbr]
  const ZIP3_RANGES = Object.freeze([
    [5, 5, 'NY'],
    [6, 7, 'PR'],
    [8, 8, 'VI'],
    [9, 9, 'PR'],
    [10, 27, 'MA'],
    [28, 29, 'RI'],
    [30, 38, 'NH'],
    [39, 49, 'ME'],
    [50, 54, 'VT'],
    [55, 55, 'MA'],
    [56, 59, 'VT'],
    [60, 69, 'CT'],
    [70, 89, 'NJ'],
    [90, 99, 'AE'],
    [100, 149, 'NY'],
    [150, 196, 'PA'],
    [197, 199, 'DE'],
    [200, 200, 'DC'],
    [201, 201, 'VA'],
    [202, 205, 'DC'],
    [206, 219, 'MD'],
    [220, 246, 'VA'],
    [247, 268, 'WV'],
    [270, 289, 'NC'],
    [290, 299, 'SC'],
    [300, 319, 'GA'],
    [320, 339, 'FL'],
    [340, 340, 'AA'],
    [341, 349, 'FL'],
    [350, 369, 'AL'],
    [370, 385, 'TN'],
    [386, 397, 'MS'],
    [398, 399, 'GA'],
    [400, 427, 'KY'],
    [430, 459, 'OH'],
    [460, 479, 'IN'],
    [480, 499, 'MI'],
    [500, 528, 'IA'],
    [530, 549, 'WI'],
    [550, 567, 'MN'],
    [569, 569, 'DC'],
    [570, 577, 'SD'],
    [580, 588, 'ND'],
    [590, 599, 'MT'],
    [600, 629, 'IL'],
    [630, 658, 'MO'],
    [660, 679, 'KS'],
    [680, 693, 'NE'],
    [700, 714, 'LA'],
    [716, 729, 'AR'],
    [730, 731, 'OK'],
    [733, 733, 'TX'],
    [734, 749, 'OK'],
    [750, 799, 'TX'],
    [800, 816, 'CO'],
    [820, 831, 'WY'],
    [832, 838, 'ID'],
    [840, 847, 'UT'],
    [850, 865, 'AZ'],
    [870, 884, 'NM'],
    [885, 885, 'TX'],
    [889, 898, 'NV'],
    [900, 961, 'CA'],
    [962, 966, 'AP'],
    [967, 968, 'HI'],
    [969, 969, 'GU'],
    [970, 979, 'OR'],
    [980, 986, 'WA'],
    [988, 994, 'WA'],
    [995, 999, 'AK']
  ]);

  const DEFAULT_INTEL = Object.freeze({
    schemaVersion: 1,
    zip: '',
    fetchedAt: '',
    place: Object.freeze({
      city: '',
      stateAbbr: '',
      stateName: '',
      county: '',
      lat: null,
      lon: null,
      elevationFt: null,
      elevationSource: null,
      timeZone: ''
    }),
    nws: Object.freeze({
      office: '',
      gridX: null,
      gridY: null,
      forecastZone: '',
      countyZone: '',
      fireWeatherZone: '',
      radarStation: '',
      nwr: Object.freeze({ transmitter: '', sameCode: '' }),
      fetchedAt: ''
    }),
    alerts: Object.freeze({ fetchedAt: '', items: Object.freeze([]) }),
    shelters: Object.freeze({ fetchedAt: '', items: Object.freeze([]) }),
    hospitals: Object.freeze({ fetchedAt: '', items: Object.freeze([]) }),
    pharmacies: Object.freeze({ fetchedAt: '', items: Object.freeze([]) }),
    fireStations: Object.freeze({ fetchedAt: '', items: Object.freeze([]) }),
    pinned: Object.freeze([]),
    suggestedHazards: Object.freeze([]),
    highAltitudeHint: false,
    statePortal: null,
    sourceStatus: Object.freeze({
      zip: 'skipped',
      shelters: 'skipped',
      fema: 'skipped',
      nws: 'skipped',
      alerts: 'skipped',
      elevation: 'skipped',
      hospitals: 'skipped',
      pharmacies: 'skipped',
      fireStations: 'skipped',
      overpass: 'skipped'
    }),
    autoRefreshAlerts: true
  });

  // In-memory fallback if localStorage is unavailable or blocked (e.g. strict sandbox)
  let memoryStore = null;

  function clone(val) {
    if (typeof structuredClone === 'function') {
      try {
        return structuredClone(val);
      } catch (_) {
        // Fall through to JSON clone if non-cloneable wrapper encountered
      }
    }
    return JSON.parse(JSON.stringify(val));
  }

  function uid(prefix = 'pin') {
    const rand = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
      ? crypto.randomUUID().slice(0, 8)
      : Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    return `${prefix}_${rand}`;
  }

  function cleanStr(val, maxLen = 200) {
    if (val === null || val === undefined) return '';
    const s = String(val).replace(/\s+/g, ' ').trim();
    return s.length > maxLen ? s.slice(0, maxLen).trim() : s;
  }

  function cleanMultiline(val, maxLen = 600) {
    if (val === null || val === undefined) return '';
    const s = String(val)
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return s.length > maxLen ? `${s.slice(0, maxLen - 1).trim()}…` : s;
  }

  function toFiniteCoord(val) {
    if (val === null || val === undefined || val === '') return null;
    const n = typeof val === 'number' ? val : Number(String(val).trim());
    return Number.isFinite(n) ? n : null;
  }

  function isValidLatLon(lat, lon) {
    return (
      lat !== null &&
      lon !== null &&
      Number.isFinite(lat) &&
      Number.isFinite(lon) &&
      lat >= -90 &&
      lat <= 90 &&
      lon >= -180 &&
      lon <= 180 &&
      !(Math.abs(lat) < 1e-6 && Math.abs(lon) < 1e-6)
    );
  }

  /**
   * Sanitizes a phone number string for safe use in a `tel:` URI.
   * Strips extensions (e.g., "ext 123") and removes everything except digits and a leading '+'.
   */
  function sanitizeTel(phone) {
    if (!phone) return '';
    const base = String(phone).split(/\s*(?:ext\.?|extension|x)\s*\d*/i)[0].trim();
    if (!base) return '';
    const hasPlus = base.startsWith('+');
    const digits = base.replace(/\D/g, '');
    if (digits.length < 3 || digits.length > 15) return '';
    return hasPlus ? `+${digits}` : digits;
  }

  /**
   * Computes spherical Haversine distance in statute miles.
   */
  function haversineMi(lat1, lon1, lat2, lon2) {
    const aLat = toFiniteCoord(lat1);
    const aLon = toFiniteCoord(lon1);
    const bLat = toFiniteCoord(lat2);
    const bLon = toFiniteCoord(lon2);
    if (!isValidLatLon(aLat, aLon) || !isValidLatLon(bLat, bLon)) return null;

    const R = 3958.7613; // Earth mean radius in statute miles
    const toRad = Math.PI / 180;
    const dLat = (bLat - aLat) * toRad;
    const dLon = (bLon - aLon) * toRad;
    const sinLat = Math.sin(dLat / 2);
    const sinLon = Math.sin(dLon / 2);
    const h =
      sinLat * sinLat +
      Math.cos(aLat * toRad) * Math.cos(bLat * toRad) * sinLon * sinLon;
    const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
    return Math.round(R * c * 100) / 100;
  }

  /**
   * Computes 8-wind compass bearing ('N','NE','E','SE','S','SW','W','NW') from (lat1,lon1) to (lat2,lon2).
   */
  function bearing8(lat1, lon1, lat2, lon2) {
    const aLat = toFiniteCoord(lat1);
    const aLon = toFiniteCoord(lon1);
    const bLat = toFiniteCoord(lat2);
    const bLon = toFiniteCoord(lon2);
    if (!isValidLatLon(aLat, aLon) || !isValidLatLon(bLat, bLon)) return '';
    if (Math.abs(aLat - bLat) < 1e-6 && Math.abs(aLon - bLon) < 1e-6) return '';

    const toRad = Math.PI / 180;
    const dLon = (bLon - aLon) * toRad;
    const phi1 = aLat * toRad;
    const phi2 = bLat * toRad;
    const y = Math.sin(dLon) * Math.cos(phi2);
    const x =
      Math.cos(phi1) * Math.sin(phi2) -
      Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
    const deg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    return dirs[Math.round(deg / 45) % 8];
  }

  function bboxAround(lat, lon, radiusMi) {
    const dLat = radiusMi / 69.0;
    const cosLat = Math.max(0.1, Math.cos((lat * Math.PI) / 180));
    const dLon = radiusMi / (69.172 * cosLat);
    return {
      south: Number((lat - dLat).toFixed(5)),
      west: Number((lon - dLon).toFixed(5)),
      north: Number((lat + dLat).toFixed(5)),
      east: Number((lon + dLon).toFixed(5))
    };
  }

  function isHighAltitudePrefix(p) {
    return (
      (p >= 800 && p <= 816) || // CO
      (p >= 820 && p <= 831) || // WY
      (p >= 832 && p <= 834) || // E. ID
      (p >= 836 && p <= 837) || // Boise Foothills / Central ID
      (p >= 840 && p <= 847) || // UT
      p === 860 || p === 863 || p === 865 || // Flagstaff / Prescott / Navajo Nation AZ
      (p >= 870 && p <= 875) || // Albuquerque / Santa Fe / Taos NM
      (p >= 877 && p <= 880) ||
      p === 883 || p === 884 ||
      p === 893 || p === 898 || // Ely / Elko NV
      p === 961 ||              // Lake Tahoe / Eastern Sierra CA
      p === 597                 // Butte / Bozeman MT
    );
  }

  function refineHazardsForPrefix(stateAbbr, p) {
    const set = new Set(STATE_HAZARDS[stateAbbr] || []);
    if (stateAbbr === 'CA') {
      if ((p >= 922 && p <= 925) || (p >= 932 && p <= 937)) set.add('extreme_heat');
      if (p === 960 || p === 961) {
        set.add('winter_storm');
        set.add('freeze_cold');
      }
    } else if (stateAbbr === 'TX') {
      if (!((p >= 770 && p <= 779) || (p >= 783 && p <= 785))) {
        set.delete('hurricane_flood');
      }
      if (p === 885 || (p >= 797 && p <= 799)) {
        set.delete('tornado');
      }
    } else if (stateAbbr === 'AZ') {
      if (p === 860 || p === 863 || p === 865) {
        set.add('winter_storm');
        set.add('freeze_cold');
      }
    } else if (stateAbbr === 'WA' || stateAbbr === 'OR') {
      if ((p >= 977 && p <= 979) || (p >= 988 && p <= 994)) {
        set.add('freeze_cold');
        set.add('extreme_heat');
      }
    }
    return [...set].filter((h) => VALID_HAZARDS.has(h));
  }

  /**
   * 100% offline 3-digit US ZIP prefix lookup.
   * Accepts 5-digit ZIP (or ZIP+4 like '80202-1234'). Returns null if invalid or unassigned.
   */
  function lookupZipOffline(zipInput) {
    if (zipInput === null || zipInput === undefined) return null;
    const trimmed = String(zipInput).trim();
    const m = /^(\d{5})(?:-\d{4})?$/.exec(trimmed);
    if (!m) return null;
    const zip = m[1];
    if (zip === '96799') {
      return {
        zip,
        prefix: '967',
        stateAbbr: 'AS',
        stateName: STATE_NAMES.AS,
        hazards: [...(STATE_HAZARDS.AS || [])],
        highAltitudeHint: false,
        portal: null
      };
    }

    const prefixStr = zip.slice(0, 3);
    const p = Number(prefixStr);
    let stateAbbr = '';
    for (let i = 0; i < ZIP3_RANGES.length; i++) {
      const [lo, hi, st] = ZIP3_RANGES[i];
      if (p >= lo && p <= hi) {
        stateAbbr = st;
        break;
      }
    }
    if (!stateAbbr) return null;

    const stateName = STATE_NAMES[stateAbbr] || stateAbbr;
    const hazards = refineHazardsForPrefix(stateAbbr, p);
    const highAltitudeHint = isHighAltitudePrefix(p);
    const portalEntry = STATE_EM_PORTALS[stateAbbr] || null;
    const portal = portalEntry
      ? { stateAbbr, stateName, agency: portalEntry.agency, url: portalEntry.url }
      : null;

    return {
      zip,
      prefix: prefixStr,
      stateAbbr,
      stateName,
      hazards,
      highAltitudeHint,
      portal
    };
  }

  /**
   * Applies offline ZIP metadata immediately (useful when navigator.onLine === false).
   */
  function applyOfflineZip(existingIntel, zipInput) {
    const base = normalizeIntel(existingIntel);
    const info = lookupZipOffline(zipInput);
    if (!info) return base;
    const sameZip = base.zip === info.zip;
    base.zip = info.zip;
    if (!sameZip) {
      base.place = {
        ...clone(DEFAULT_INTEL.place),
        stateAbbr: info.stateAbbr,
        stateName: info.stateName
      };
    } else {
      if (!base.place.stateAbbr) base.place.stateAbbr = info.stateAbbr;
      if (!base.place.stateName) base.place.stateName = info.stateName;
    }
    base.suggestedHazards = info.hazards;
    base.highAltitudeHint = info.highAltitudeHint || (base.place.elevationFt !== null && base.place.elevationFt >= 5000);
    base.statePortal = info.portal;
    return base;
  }

  function createTimeoutSignal(timeoutMs, userSignal) {
    const hasTimeout = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function';
    const hasAny = typeof AbortSignal !== 'undefined' && typeof AbortSignal.any === 'function';

    if (hasTimeout && !userSignal) {
      return { signal: AbortSignal.timeout(timeoutMs), cleanup: () => {} };
    }
    if (hasTimeout && hasAny && userSignal) {
      return {
        signal: AbortSignal.any([userSignal, AbortSignal.timeout(timeoutMs)]),
        cleanup: () => {}
      };
    }

    // Fallback for runtimes lacking AbortSignal.timeout or AbortSignal.any
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const err = typeof DOMException === 'function'
        ? new DOMException(`Timed out after ${timeoutMs}ms`, 'TimeoutError')
        : Object.assign(new Error(`Timed out after ${timeoutMs}ms`), { name: 'TimeoutError' });
      controller.abort(err);
    }, timeoutMs);

    const onUserAbort = () => controller.abort(userSignal.reason);
    if (userSignal) {
      if (userSignal.aborted) {
        clearTimeout(timer);
        controller.abort(userSignal.reason);
      } else {
        userSignal.addEventListener('abort', onUserAbort, { once: true });
      }
    }

    return {
      signal: controller.signal,
      cleanup: () => {
        clearTimeout(timer);
        if (userSignal) userSignal.removeEventListener('abort', onUserAbort);
      }
    };
  }

  async function fetchJson(url, { timeoutMs = 6000, signal: userSignal, fetchImpl } = {}) {
    const fn = fetchImpl || (typeof root.fetch === 'function' ? root.fetch.bind(root) : null);
    if (!fn) {
      throw new Error('Fetch API is not available in this runtime');
    }
    const { signal, cleanup } = createTimeoutSignal(timeoutMs, userSignal);
    try {
      // Zero custom headers avoids CORS OPTIONS preflight; credentials:'omit' satisfies CORS *
      const res = await fn(String(url), {
        method: 'GET',
        signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer'
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`);
      }
      const ct = res.headers && typeof res.headers.get === 'function'
        ? (res.headers.get('content-type') || '')
        : '';
      // Guard against HTML error pages served with HTTP 200 (e.g. crashed Overpass workers)
      if (ct && /text\/html/i.test(ct)) {
        throw new Error(`Unexpected HTML content-type (${ct}) from ${url}`);
      }
      const data = await res.json();
      // ArcGIS REST returns HTTP 200 with { error: { code, message } } on query errors
      if (data && typeof data === 'object' && !Array.isArray(data) && data.error && data.error.message) {
        throw new Error(`ArcGIS error ${data.error.code || ''}: ${data.error.message}`);
      }
      return data;
    } catch (err) {
      if (userSignal && userSignal.aborted) throw err;
      throw new Error(`Request failed (${url}): ${err && err.message ? err.message : String(err)}`, {
        cause: err
      });
    } finally {
      cleanup();
    }
  }

  function parseFemaTriState(val, trueTokens, falseTokens) {
    const s = cleanStr(val, 20).toUpperCase();
    if (!s || s === 'UNK' || s === 'UNKNOWN') return null;
    if (trueTokens.includes(s)) return true;
    if (falseTokens.includes(s)) return false;
    return null;
  }

  function cleanFemaHours(hoursOpen, hoursClose, orgHours) {
    const open = cleanStr(hoursOpen, 40);
    const close = cleanStr(hoursClose, 40);
    if (open && close) return `${open}–${close}`;
    if (open) return `Opens ${open}`;
    const raw = cleanStr(orgHours, 120);
    // Filter Excel-corrupted date strings present in some FEMA NSS rows (e.g. "5-Aug" for "5-8")
    if (!raw || /^\d{1,2}-[A-Za-z]{3}$/.test(raw)) return '';
    return raw;
  }

  /**
   * Normalizes a raw Place-like object or ensures canonical Place schema.
   */
  function normalizePlace(raw, refLat = null, refLon = null) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const lat = toFiniteCoord(r.lat);
    const lon = toFiniteCoord(r.lon);
    const validCoords = isValidLatLon(lat, lon);
    const finalLat = validCoords ? Number(lat.toFixed(6)) : null;
    const finalLon = validCoords ? Number(lon.toFixed(6)) : null;

    let distanceMi = toFiniteCoord(r.distanceMi);
    let bearing = cleanStr(r.bearing, 4);
    if (validCoords && isValidLatLon(refLat, refLon)) {
      distanceMi = haversineMi(refLat, refLon, finalLat, finalLon);
      bearing = bearing8(refLat, refLon, finalLat, finalLon);
    }

    const validSources = new Set(['fema_open', 'fema_designated', 'usgs', 'osm', 'manual']);
    const validKinds = new Set(['shelter', 'hospital', 'pharmacy', 'fire', 'cooling', 'meetup', 'other']);
    const validStatuses = new Set(['open', 'alert', 'closed', 'unknown']);

    const source = validSources.has(r.source) ? r.source : 'manual';
    const kind = validKinds.has(r.kind) ? r.kind : 'other';
    const status = validStatuses.has(r.status) ? r.status : 'unknown';

    const capNum = toFiniteCoord(r.capacity);
    const capacity = capNum !== null && capNum > 0 ? Math.round(capNum) : null;

    return {
      id: cleanStr(r.id, 120) || uid(kind),
      source,
      kind,
      name: cleanStr(r.name, 120) || 'Unnamed facility',
      address: cleanStr(r.address, 200),
      city: cleanStr(r.city, 80),
      state: cleanStr(r.state, 20),
      zip: cleanStr(r.zip, 10),
      phone: cleanStr(r.phone, 30),
      lat: finalLat,
      lon: finalLon,
      distanceMi,
      bearing,
      status,
      capacity,
      pets: typeof r.pets === 'boolean' ? r.pets : null,
      petsNote: cleanStr(r.petsNote, 120),
      ada: typeof r.ada === 'boolean' ? r.ada : null,
      generator: typeof r.generator === 'boolean' ? r.generator : null,
      emergency: typeof r.emergency === 'boolean' ? r.emergency : null,
      hours: cleanStr(r.hours, 120),
      orgName: cleanStr(r.orgName, 100),
      updatedAt: cleanStr(r.updatedAt, 40)
    };
  }

  /**
   * Normalizes a FEMA ArcGIS Feature from OpenShelters/0 ('fema_open') or FEMA_NSS/5 ('fema_designated').
   */
  function normalizeFemaFeature(feature, source, refLat, refLon, fetchedAt = '') {
    const a = (feature && feature.attributes) || {};
    const g = (feature && feature.geometry) || {};

    // OpenShelters/0 often has attributes.latitude = null while geometry.{x,y} is populated
    let lat = toFiniteCoord(a.latitude);
    let lon = toFiniteCoord(a.longitude);
    if (!isValidLatLon(lat, lon)) {
      lat = toFiniteCoord(g.y ?? a.geoy);
      lon = toFiniteCoord(g.x ?? a.geox);
    }

    const rawStatus = (cleanStr(a.shelter_status, 20) || cleanStr(a.shelter_status_code, 20)).toUpperCase();
    let status = 'unknown';
    if (rawStatus === 'OPEN') status = 'open';
    else if (rawStatus === 'ALERT') status = 'alert';
    else if (rawStatus === 'CLOSED' || rawStatus === 'INACTIVE' || rawStatus === 'CANDIDATE') status = 'closed';
    else if (source === 'fema_open') status = 'open';

    const adaFlag = parseFemaTriState(a.ada_compliant, ['YES', 'Y', 'TRUE'], ['NO', 'N', 'FALSE']);
    const wcFlag = parseFemaTriState(a.wheelchair_accessible, ['YES', 'Y', 'TRUE'], ['NO', 'N', 'FALSE']);
    const ada = (adaFlag === true || wcFlag === true)
      ? true
      : (adaFlag === false || wcFlag === false ? false : null);

    const pets = parseFemaTriState(
      a.pet_accommodations_code,
      ['COHABIT', 'ONSITE', 'YES', 'Y', 'ALLOWED', 'PETS'],
      ['NONE', 'NO', 'N']
    );
    const petCode = cleanStr(a.pet_accommodations_code, 20).toUpperCase();
    const petDesc = cleanStr(a.pet_accommodations_desc, 100);
    const petsNote = petDesc || (petCode && petCode !== 'NONE' && petCode !== 'UNK' ? petCode : '');

    const genFlag = parseFemaTriState(a.generator_onsite, ['YES', 'Y', 'TRUE'], ['NO', 'N', 'FALSE']);
    const selfElec = parseFemaTriState(a.self_sufficient_electricity, ['YES', 'Y', 'TRUE'], ['NO', 'N', 'FALSE']);
    const generator = (genFlag === true || selfElec === true)
      ? true
      : (genFlag === false && selfElec !== null ? false : genFlag);

    const postCap = toFiniteCoord(a.post_impact_capacity);
    const evacCap = toFiniteCoord(a.evacuation_capacity);
    const capacity = (postCap !== null && postCap > 0)
      ? postCap
      : (evacCap !== null && evacCap > 0 ? evacCap : null);

    const shelterId = a.shelter_id !== null && a.shelter_id !== undefined && String(a.shelter_id).trim() !== ''
      ? String(a.shelter_id).trim()
      : '';
    const oid = a.objectid !== null && a.objectid !== undefined ? String(a.objectid).trim() : uid('fema');
    const id = shelterId ? `fema:${shelterId}` : `${source}:${oid}`;

    return normalizePlace(
      {
        id,
        source,
        kind: 'shelter',
        name: cleanStr(a.shelter_name, 120) || 'Emergency Shelter',
        address: cleanStr(a.address, 200) || cleanStr(a.address_1, 200),
        city: cleanStr(a.city, 80),
        state: cleanStr(a.state, 20),
        zip: cleanStr(a.zip, 10).slice(0, 5),
        phone: cleanStr(a.org_hotline_phone, 30) || cleanStr(a.org_main_phone, 30) || cleanStr(a.org_poc_phone, 30),
        lat,
        lon,
        status,
        capacity,
        pets,
        petsNote,
        ada,
        generator,
        emergency: true,
        hours: cleanFemaHours(a.hours_open, a.hours_close, a.org_hours_of_operation),
        orgName: cleanStr(a.org_name, 100) || cleanStr(a.org_organization_name, 100),
        updatedAt: fetchedAt
      },
      refLat,
      refLon
    );
  }

  /**
   * Deduplicates Open Shelters + Designated Shelters, prioritizing live OpenShelters/0
   * status while backfilling missing facility metadata (capacity, ADA, pets, generator, phone)
   * from matching FEMA_NSS/5 records.
   */
  function mergeAndSortShelters(openPlaces, designatedPlaces) {
    const byKey = new Map();

    const makeSecondaryKey = (p) =>
      `${p.name.toLowerCase()}|${p.address.toLowerCase()}|${p.zip.slice(0, 5)}`;

    const secondaryToPrimary = new Map();

    for (const p of openPlaces) {
      byKey.set(p.id, { ...p });
      secondaryToPrimary.set(makeSecondaryKey(p), p.id);
    }

    for (const d of designatedPlaces) {
      const secKey = makeSecondaryKey(d);
      const matchId = byKey.has(d.id) ? d.id : secondaryToPrimary.get(secKey);
      if (matchId && byKey.has(matchId)) {
        const cur = byKey.get(matchId);
        // Enrich nulls on live open shelter from permanent facility record
        byKey.set(matchId, {
          ...cur,
          address: cur.address || d.address,
          city: cur.city || d.city,
          state: cur.state || d.state,
          zip: cur.zip || d.zip,
          phone: cur.phone || d.phone,
          lat: cur.lat ?? d.lat,
          lon: cur.lon ?? d.lon,
          distanceMi: cur.distanceMi ?? d.distanceMi,
          bearing: cur.bearing || d.bearing,
          capacity: cur.capacity ?? d.capacity,
          pets: cur.pets ?? d.pets,
          petsNote: cur.petsNote || d.petsNote,
          ada: cur.ada ?? d.ada,
          generator: cur.generator ?? d.generator,
          hours: cur.hours || d.hours,
          orgName: cur.orgName || d.orgName
        });
      } else {
        byKey.set(d.id, { ...d });
        secondaryToPrimary.set(secKey, d.id);
      }
    }

    const rankStatus = (s) => (s === 'open' ? 0 : s === 'alert' ? 1 : 2);
    return [...byKey.values()]
      .toSorted((a, b) => {
        const sr = rankStatus(a.status) - rankStatus(b.status);
        if (sr !== 0) return sr;
        const da = a.distanceMi ?? 99999;
        const db = b.distanceMi ?? 99999;
        return da - db;
      })
      .slice(0, MAX_PLACES_PER_CATEGORY);
  }

  function normalizeUsgsFeature(feature, kind, refLat, refLon, fetchedAt = '') {
    const a = (feature && feature.attributes) || {};
    const g = (feature && feature.geometry) || {};
    const lat = toFiniteCoord(g.y);
    const lon = toFiniteCoord(g.x);
    const oid = a.permanent_identifier || a.objectid || uid('usgs');
    return normalizePlace(
      {
        id: `usgs_${kind}:${oid}`,
        source: 'usgs',
        kind,
        name: cleanStr(a.name, 120),
        address: cleanStr(a.address, 200),
        city: cleanStr(a.city, 80),
        state: cleanStr(a.state, 20),
        zip: cleanStr(a.zipcode, 10).slice(0, 5),
        phone: '',
        lat,
        lon,
        status: 'unknown',
        emergency: kind === 'hospital' || kind === 'fire',
        updatedAt: fetchedAt
      },
      refLat,
      refLon
    );
  }

  function normalizePhotonFeature(feature, kind, refLat, refLon, fetchedAt = '') {
    const p = (feature && feature.properties) || {};
    const coords = (feature && feature.geometry && feature.geometry.coordinates) || [];
    const lon = toFiniteCoord(coords[0]);
    const lat = toFiniteCoord(coords[1]);
    const streetAddress = [cleanStr(p.housenumber, 20), cleanStr(p.street, 160)]
      .filter(Boolean)
      .join(' ');
    const osmId = p.osm_id ? `${p.osm_type || 'N'}${p.osm_id}` : uid('osm');
    return normalizePlace(
      {
        id: `osm_${kind}:${osmId}`,
        source: 'osm',
        kind,
        name: cleanStr(p.name, 120),
        address: streetAddress,
        city: cleanStr(p.city || p.locality || p.district, 80),
        state: cleanStr(p.state, 20),
        zip: cleanStr(p.postcode, 10).slice(0, 5),
        phone: '',
        lat,
        lon,
        status: 'unknown',
        emergency: kind === 'hospital' || kind === 'fire' ? true : null,
        updatedAt: fetchedAt
      },
      refLat,
      refLon
    );
  }

  function normalizeNominatimItem(item, kind, refLat, refLon, fetchedAt = '') {
    const addr = (item && item.address) || {};
    const extra = (item && item.extratags) || {};
    const lat = toFiniteCoord(item && item.lat);
    const lon = toFiniteCoord(item && item.lon);
    const streetAddress = [cleanStr(addr.house_number, 20), cleanStr(addr.road, 160)]
      .filter(Boolean)
      .join(' ');
    const iso = cleanStr(addr['ISO3166-2-lvl4'], 10);
    const stateAbbr = iso.startsWith('US-')
      ? iso.slice(3)
      : (STATE_NAME_TO_ABBR[cleanStr(addr.state, 40).toLowerCase()] || cleanStr(addr.state, 20));

    return normalizePlace(
      {
        id: `osm_${kind}:${item && item.place_id ? item.place_id : uid('nom')}`,
        source: 'osm',
        kind,
        name: cleanStr((item && item.name) || (item && item.display_name && item.display_name.split(',')[0]), 120),
        address: streetAddress,
        city: cleanStr(addr.city || addr.town || addr.village || addr.municipality || addr.suburb, 80),
        state: stateAbbr,
        zip: cleanStr(addr.postcode, 10).slice(0, 5),
        phone: cleanStr(extra.phone || extra['contact:phone'], 30),
        lat,
        lon,
        status: 'unknown',
        emergency: extra.emergency === 'yes' ? true : (kind === 'hospital' || kind === 'fire' ? true : null),
        hours: cleanStr(extra.opening_hours, 120),
        updatedAt: fetchedAt
      },
      refLat,
      refLon
    );
  }

  function dedupeAndSortFacilities(places) {
    const kept = [];
    for (const candidate of places) {
      if (!candidate.name || candidate.name === 'Unnamed facility') continue;
      const normName = candidate.name.toLowerCase().replace(/[^a-z0-9]+/g, '');
      const isDupe = kept.some((existing) => {
        const exName = existing.name.toLowerCase().replace(/[^a-z0-9]+/g, '');
        if (normName !== exName) return false;
        if (existing.lat !== null && candidate.lat !== null) {
          const d = haversineMi(existing.lat, existing.lon, candidate.lat, candidate.lon);
          return d !== null && d < 0.2;
        }
        return existing.address.toLowerCase() === candidate.address.toLowerCase();
      });
      if (!isDupe) kept.push(candidate);
    }
    return kept
      .toSorted((a, b) => (a.distanceMi ?? 99999) - (b.distanceMi ?? 99999))
      .slice(0, MAX_PLACES_PER_CATEGORY);
  }

  function normalizeAlertFeature(feature) {
    const p = (feature && feature.properties) || {};
    return {
      id: cleanStr(p.id || (feature && feature.id), 140) || uid('alert'),
      event: cleanStr(p.event, 100) || 'Weather Alert',
      severity: cleanStr(p.severity, 30),
      urgency: cleanStr(p.urgency, 30),
      certainty: cleanStr(p.certainty, 30),
      headline: cleanStr(p.headline, 240),
      description: cleanMultiline(p.description, 600),
      instruction: cleanMultiline(p.instruction, 600),
      response: cleanStr(p.response, 40),
      areaDesc: cleanStr(p.areaDesc, 200),
      onset: cleanStr(p.onset || p.effective, 40),
      effective: cleanStr(p.effective, 40),
      expires: cleanStr(p.expires, 40),
      ends: cleanStr(p.ends || p.expires, 40),
      sender: cleanStr(p.senderName, 120)
    };
  }

  function lastUrlSegment(urlStr) {
    const s = cleanStr(urlStr, 200);
    if (!s) return '';
    const idx = s.lastIndexOf('/');
    return idx >= 0 ? s.slice(idx + 1) : s;
  }

  // ---- Individual Live Fetchers ----

  async function resolveZipCoordinates(zip, opts) {
    const offline = lookupZipOffline(zip);

    // 1. Primary: Zippopotam.us (4s timeout)
    try {
      const data = await fetchJson(`${ENDPOINTS.zipPrimary}${encodeURIComponent(zip)}`, {
        ...opts,
        timeoutMs: 4000
      });
      const pl = Array.isArray(data && data.places) ? data.places[0] : null;
      const lat = toFiniteCoord(pl && pl.latitude);
      const lon = toFiniteCoord(pl && pl.longitude);
      if (pl && isValidLatLon(lat, lon)) {
        const stateAbbr = cleanStr(pl['state abbreviation'], 4) || (offline ? offline.stateAbbr : '');
        return {
          city: cleanStr(pl['place name'], 80),
          stateAbbr,
          stateName: cleanStr(pl.state, 60) || STATE_NAMES[stateAbbr] || (offline ? offline.stateName : ''),
          county: '',
          lat,
          lon,
          elevationFt: null,
          elevationSource: null,
          timeZone: ''
        };
      }
    } catch (_) {
      // Fall through to Backup 1
    }

    // 2. Backup 1: Nominatim postalcode search (4s timeout)
    try {
      const u = new URL(ENDPOINTS.nominatimSearch);
      u.searchParams.set('postalcode', zip);
      u.searchParams.set('countrycodes', 'us');
      u.searchParams.set('addressdetails', '1');
      u.searchParams.set('format', 'jsonv2');
      u.searchParams.set('limit', '1');
      const arr = await fetchJson(u.toString(), { ...opts, timeoutMs: 4000 });
      const hit = Array.isArray(arr) ? arr[0] : null;
      const lat = toFiniteCoord(hit && hit.lat);
      const lon = toFiniteCoord(hit && hit.lon);
      if (hit && isValidLatLon(lat, lon)) {
        const addr = hit.address || {};
        const iso = cleanStr(addr['ISO3166-2-lvl4'], 10);
        const stateAbbr = iso.startsWith('US-')
          ? iso.slice(3)
          : (STATE_NAME_TO_ABBR[cleanStr(addr.state, 40).toLowerCase()] || (offline ? offline.stateAbbr : ''));
        return {
          city: cleanStr(addr.city || addr.town || addr.village || addr.municipality || addr.suburb, 80),
          stateAbbr,
          stateName: cleanStr(addr.state, 60) || STATE_NAMES[stateAbbr] || '',
          county: cleanStr(addr.county, 80),
          lat,
          lon,
          elevationFt: null,
          elevationSource: null,
          timeZone: ''
        };
      }
    } catch (_) {
      // Fall through to Backup 2
    }

    // 3. Backup 2: Open-Meteo Geocoding (4s timeout; includes elevation & timezone)
    const u = new URL(ENDPOINTS.openMeteoGeo);
    u.searchParams.set('name', zip);
    u.searchParams.set('count', '5');
    u.searchParams.set('language', 'en');
    u.searchParams.set('format', 'json');
    u.searchParams.set('countryCode', 'US');
    const data = await fetchJson(u.toString(), { ...opts, timeoutMs: 4000 });
    const results = Array.isArray(data && data.results) ? data.results : [];
    const hit =
      results.find((r) => Array.isArray(r.postcodes) && r.postcodes.includes(zip)) ||
      results[0];
    const lat = toFiniteCoord(hit && hit.latitude);
    const lon = toFiniteCoord(hit && hit.longitude);
    if (!hit || !isValidLatLon(lat, lon)) {
      throw new Error(`Could not geocode ZIP ${zip}`);
    }
    const admin1 = cleanStr(hit.admin1, 60);
    const stateAbbr = STATE_NAME_TO_ABBR[admin1.toLowerCase()] || (offline ? offline.stateAbbr : '');
    const elevM = toFiniteCoord(hit.elevation);
    return {
      city: cleanStr(hit.name, 80),
      stateAbbr,
      stateName: admin1 || STATE_NAMES[stateAbbr] || '',
      county: cleanStr(hit.admin2, 80),
      lat,
      lon,
      elevationFt: elevM !== null ? Math.round(elevM * 3.28084) : null,
      elevationSource: elevM !== null ? 'open-meteo' : null,
      timeZone: cleanStr(hit.timezone, 60)
    };
  }

  function buildArcGisPointQuery(baseUrl, lat, lon, distanceMi, recordCount = 25, outFields = '*') {
    const u = new URL(baseUrl);
    u.searchParams.set('where', '1=1');
    u.searchParams.set('geometry', `${lon},${lat}`);
    u.searchParams.set('geometryType', 'esriGeometryPoint');
    u.searchParams.set('inSR', '4326');
    u.searchParams.set('spatialRel', 'esriSpatialRelIntersects');
    u.searchParams.set('distance', String(distanceMi));
    u.searchParams.set('units', 'esriSRUnit_StatuteMile');
    u.searchParams.set('outFields', outFields);
    u.searchParams.set('returnGeometry', 'true');
    u.searchParams.set('outSR', '4326');
    u.searchParams.set('resultRecordCount', String(recordCount));
    u.searchParams.set('f', 'json');
    return u.toString();
  }

  async function fetchFemaShelters(lat, lon, fetchedAt, opts) {
    const openUrl = buildArcGisPointQuery(ENDPOINTS.femaOpenShelters, lat, lon, 50, 25, '*');
    const desig15Url = buildArcGisPointQuery(ENDPOINTS.femaDesignatedShelters, lat, lon, 15, 25, '*');

    const [openRes, desigRes] = await Promise.allSettled([
      fetchJson(openUrl, { ...opts, timeoutMs: 6000 }),
      fetchJson(desig15Url, { ...opts, timeoutMs: 6000 })
    ]);

    if (openRes.status === 'rejected' && desigRes.status === 'rejected') {
      throw openRes.reason || desigRes.reason;
    }

    const openFeatures = openRes.status === 'fulfilled' && Array.isArray(openRes.value.features)
      ? openRes.value.features
      : [];
    let desigFeatures = desigRes.status === 'fulfilled' && Array.isArray(desigRes.value.features)
      ? desigRes.value.features
      : [];

    // Expand designated shelter search radius to 30 miles for rural ZIPs when 15 mi returns 0
    if (desigFeatures.length === 0 && openFeatures.length === 0) {
      try {
        const desig30Url = buildArcGisPointQuery(ENDPOINTS.femaDesignatedShelters, lat, lon, 30, 25, '*');
        const wider = await fetchJson(desig30Url, { ...opts, timeoutMs: 6000 });
        if (Array.isArray(wider.features)) desigFeatures = wider.features;
      } catch (_) {
        // Keep empty list if wider search times out; 15mi query succeeded
      }
    }

    const openPlaces = openFeatures.map((f) => normalizeFemaFeature(f, 'fema_open', lat, lon, fetchedAt));
    const desigPlaces = desigFeatures.map((f) => normalizeFemaFeature(f, 'fema_designated', lat, lon, fetchedAt));
    return mergeAndSortShelters(openPlaces, desigPlaces);
  }

  async function fetchNwsPointMetadata(lat, lon, fetchedAt, opts) {
    const url = `${ENDPOINTS.nwsPoints}${lat.toFixed(4)},${lon.toFixed(4)}`;
    const data = await fetchJson(url, { ...opts, timeoutMs: 5000 });
    const p = (data && data.properties) || {};
    const nwr = p.nwr || {};
    return {
      meta: {
        office: cleanStr(p.cwa || p.gridId, 12),
        gridX: Number.isFinite(p.gridX) ? p.gridX : null,
        gridY: Number.isFinite(p.gridY) ? p.gridY : null,
        forecastZone: lastUrlSegment(p.forecastZone),
        countyZone: lastUrlSegment(p.county),
        fireWeatherZone: lastUrlSegment(p.fireWeatherZone),
        radarStation: cleanStr(p.radarStation, 12),
        nwr: {
          transmitter: cleanStr(nwr.transmitter, 20),
          sameCode: cleanStr(nwr.sameCode, 12)
        },
        fetchedAt
      },
      timeZone: cleanStr(p.timeZone, 60),
      forecastUrl: cleanStr(p.forecast, 240)
    };
  }

  async function fetchNwsActiveAlerts(lat, lon, opts) {
    const u = new URL(ENDPOINTS.nwsAlerts);
    u.searchParams.set('point', `${lat.toFixed(4)},${lon.toFixed(4)}`);
    const data = await fetchJson(u.toString(), { ...opts, timeoutMs: 5000 });
    const features = Array.isArray(data && data.features) ? data.features : [];
    return features.slice(0, 20).map(normalizeAlertFeature);
  }

  async function fetchElevation(lat, lon, forecastUrlPromise, opts) {
    try {
      const u = new URL(ENDPOINTS.openMeteoElevation);
      u.searchParams.set('latitude', String(lat));
      u.searchParams.set('longitude', String(lon));
      const data = await fetchJson(u.toString(), { ...opts, timeoutMs: 3500 });
      const elevM = Array.isArray(data && data.elevation) ? toFiniteCoord(data.elevation[0]) : null;
      if (elevM !== null) {
        return { elevationFt: Math.round(elevM * 3.28084), elevationSource: 'open-meteo' };
      }
    } catch (_) {
      // Fall back to NWS gridpoint forecast elevation if available
    }

    if (forecastUrlPromise) {
      const nwsRes = await forecastUrlPromise;
      const forecastUrl = nwsRes && nwsRes.forecastUrl;
      if (forecastUrl && forecastUrl.startsWith('https://api.weather.gov/')) {
        const fc = await fetchJson(forecastUrl, { ...opts, timeoutMs: 4500 });
        const elevM = toFiniteCoord(fc && fc.properties && fc.properties.elevation && fc.properties.elevation.value);
        if (elevM !== null) {
          return { elevationFt: Math.round(elevM * 3.28084), elevationSource: 'nws' };
        }
      }
    }
    throw new Error('Elevation unavailable');
  }

  async function fetchPhotonAmenity(lat, lon, queryWord, osmTag, kind, radiusMi, fetchedAt, opts) {
    const box = bboxAround(lat, lon, radiusMi);
    const u = new URL(ENDPOINTS.photonSearch);
    u.searchParams.set('q', queryWord);
    u.searchParams.set('lat', String(lat));
    u.searchParams.set('lon', String(lon));
    u.searchParams.set('bbox', `${box.west},${box.south},${box.east},${box.north}`);
    u.searchParams.set('osm_tag', osmTag);
    u.searchParams.set('limit', '20');
    const data = await fetchJson(u.toString(), { ...opts, timeoutMs: 5000 });
    const features = Array.isArray(data && data.features) ? data.features : [];
    return dedupeAndSortFacilities(
      features.map((f) => normalizePhotonFeature(f, kind, lat, lon, fetchedAt))
    );
  }

  async function fetchNominatimAmenity(lat, lon, bracketTag, kind, radiusMi, fetchedAt, opts) {
    const box = bboxAround(lat, lon, radiusMi);
    const u = new URL(ENDPOINTS.nominatimSearch);
    u.searchParams.set('q', bracketTag);
    u.searchParams.set('viewbox', `${box.west},${box.north},${box.east},${box.south}`);
    u.searchParams.set('bounded', '1');
    u.searchParams.set('addressdetails', '1');
    u.searchParams.set('extratags', '1');
    u.searchParams.set('format', 'jsonv2');
    u.searchParams.set('limit', '15');
    const arr = await fetchJson(u.toString(), { ...opts, timeoutMs: 5000 });
    const items = Array.isArray(arr) ? arr : [];
    const normalized = items
      .map((item) => normalizeNominatimItem(item, kind, lat, lon, fetchedAt))
      .filter((p) => kind !== 'pharmacy' || !/dispensary|cannabis|marijuana/i.test(p.name));
    return dedupeAndSortFacilities(normalized);
  }

  async function fetchHospitals(lat, lon, fetchedAt, opts) {
    try {
      const url = buildArcGisPointQuery(
        ENDPOINTS.usgsHospitals,
        lat,
        lon,
        12,
        20,
        'objectid,permanent_identifier,name,address,city,state,zipcode'
      );
      const data = await fetchJson(url, { ...opts, timeoutMs: 6000 });
      let features = Array.isArray(data && data.features) ? data.features : [];
      if (features.length === 0) {
        const widerUrl = buildArcGisPointQuery(
          ENDPOINTS.usgsHospitals,
          lat,
          lon,
          25,
          20,
          'objectid,permanent_identifier,name,address,city,state,zipcode'
        );
        const wider = await fetchJson(widerUrl, { ...opts, timeoutMs: 6000 });
        features = Array.isArray(wider && wider.features) ? wider.features : [];
      }
      return dedupeAndSortFacilities(
        features.map((f) => normalizeUsgsFeature(f, 'hospital', lat, lon, fetchedAt))
      );
    } catch (_) {
      return fetchPhotonAmenity(lat, lon, 'hospital', 'amenity:hospital', 'hospital', 15, fetchedAt, opts);
    }
  }

  async function fetchFireStations(lat, lon, fetchedAt, opts) {
    try {
      const url = buildArcGisPointQuery(
        ENDPOINTS.usgsFireStations,
        lat,
        lon,
        10,
        20,
        'objectid,permanent_identifier,name,address,city,state,zipcode'
      );
      const data = await fetchJson(url, { ...opts, timeoutMs: 6000 });
      const features = Array.isArray(data && data.features) ? data.features : [];
      return dedupeAndSortFacilities(
        features.map((f) => normalizeUsgsFeature(f, 'fire', lat, lon, fetchedAt))
      );
    } catch (_) {
      return fetchPhotonAmenity(lat, lon, 'fire', 'amenity:fire_station', 'fire', 12, fetchedAt, opts);
    }
  }

  async function fetchPharmacies(lat, lon, fetchedAt, opts) {
    try {
      const list = await fetchPhotonAmenity(
        lat,
        lon,
        'pharmacy',
        'amenity:pharmacy',
        'pharmacy',
        10,
        fetchedAt,
        opts
      );
      if (list.length > 0) return list;
      return await fetchNominatimAmenity(lat, lon, '[amenity=pharmacy]', 'pharmacy', 10, fetchedAt, opts);
    } catch (_) {
      return fetchNominatimAmenity(lat, lon, '[amenity=pharmacy]', 'pharmacy', 10, fetchedAt, opts);
    }
  }

  // ---- State Normalization, Merge, TTL & Persistence ----

  function normalizeSourceStatus(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const norm = (v) => (v === 'ok' || v === 'error' || v === 'skipped' ? v : 'skipped');
    const shelters = norm(r.shelters !== undefined ? r.shelters : r.fema);
    const hospitals = norm(r.hospitals);
    const pharmacies = norm(r.pharmacies);
    const fireStations = norm(r.fireStations);
    const anyFacilityOk = hospitals === 'ok' || pharmacies === 'ok' || fireStations === 'ok';
    const allFacilityErr = hospitals === 'error' && pharmacies === 'error' && fireStations === 'error';
    const overpass = r.overpass === 'ok' || r.overpass === 'error'
      ? r.overpass
      : (anyFacilityOk ? 'ok' : (allFacilityErr ? 'error' : 'skipped'));

    return {
      zip: norm(r.zip),
      shelters,
      fema: shelters,
      nws: norm(r.nws),
      alerts: norm(r.alerts),
      elevation: norm(r.elevation),
      hospitals,
      pharmacies,
      fireStations,
      overpass
    };
  }

  function normalizeIntel(raw) {
    if (!raw || typeof raw !== 'object') return clone(DEFAULT_INTEL);
    const zipMatch = /^(\d{5})/.exec(cleanStr(raw.zip, 10));
    const zip = zipMatch ? zipMatch[1] : '';
    const offline = zip ? lookupZipOffline(zip) : null;

    const pRaw = raw.place && typeof raw.place === 'object' ? raw.place : {};
    const lat = toFiniteCoord(pRaw.lat);
    const lon = toFiniteCoord(pRaw.lon);
    const validCoords = isValidLatLon(lat, lon);
    const elevFt = toFiniteCoord(pRaw.elevationFt);
    const validElevSrc = new Set(['open-meteo', 'nws', 'manual']);

    const stateAbbr = cleanStr(pRaw.stateAbbr, 4).toUpperCase() || (offline ? offline.stateAbbr : '');
    const stateName = cleanStr(pRaw.stateName, 60) || STATE_NAMES[stateAbbr] || (offline ? offline.stateName : '');

    const place = {
      city: cleanStr(pRaw.city, 80),
      stateAbbr,
      stateName,
      county: cleanStr(pRaw.county, 80),
      lat: validCoords ? lat : null,
      lon: validCoords ? lon : null,
      elevationFt: elevFt !== null ? Math.round(elevFt) : null,
      elevationSource: validElevSrc.has(pRaw.elevationSource) ? pRaw.elevationSource : null,
      timeZone: cleanStr(pRaw.timeZone, 60)
    };

    const nRaw = raw.nws && typeof raw.nws === 'object' ? raw.nws : {};
    const nwrRaw = nRaw.nwr && typeof nRaw.nwr === 'object' ? nRaw.nwr : {};
    const nws = {
      office: cleanStr(nRaw.office, 12),
      gridX: Number.isFinite(nRaw.gridX) ? nRaw.gridX : null,
      gridY: Number.isFinite(nRaw.gridY) ? nRaw.gridY : null,
      forecastZone: cleanStr(nRaw.forecastZone, 30),
      countyZone: cleanStr(nRaw.countyZone, 30),
      fireWeatherZone: cleanStr(nRaw.fireWeatherZone, 30),
      radarStation: cleanStr(nRaw.radarStation, 12),
      nwr: {
        transmitter: cleanStr(nwrRaw.transmitter, 20),
        sameCode: cleanStr(nwrRaw.sameCode, 12)
      },
      fetchedAt: cleanStr(nRaw.fetchedAt, 40)
    };

    const normBucket = (b, fallbackKind) => {
      const obj = b && typeof b === 'object' ? b : {};
      const arr = Array.isArray(obj.items) ? obj.items : [];
      return {
        fetchedAt: cleanStr(obj.fetchedAt, 40),
        items: arr
          .slice(0, MAX_PLACES_PER_CATEGORY)
          .map((item) => normalizePlace({ ...item, kind: item && item.kind ? item.kind : fallbackKind }, place.lat, place.lon))
      };
    };

    const alertsRaw = raw.alerts && typeof raw.alerts === 'object' ? raw.alerts : {};
    const alertItems = Array.isArray(alertsRaw.items)
      ? alertsRaw.items.slice(0, 20).map((a) => ({
          id: cleanStr(a && a.id, 140) || uid('alert'),
          event: cleanStr(a && a.event, 100) || 'Weather Alert',
          severity: cleanStr(a && a.severity, 30),
          urgency: cleanStr(a && a.urgency, 30),
          certainty: cleanStr(a && a.certainty, 30),
          headline: cleanStr(a && a.headline, 240),
          description: cleanMultiline(a && a.description, 600),
          instruction: cleanMultiline(a && a.instruction, 600),
          response: cleanStr(a && a.response, 40),
          areaDesc: cleanStr(a && a.areaDesc, 200),
          onset: cleanStr(a && a.onset, 40),
          effective: cleanStr(a && a.effective, 40),
          expires: cleanStr(a && a.expires, 40),
          ends: cleanStr(a && a.ends, 40),
          sender: cleanStr(a && a.sender, 120)
        }))
      : [];

    const pinnedArr = Array.isArray(raw.pinned)
      ? raw.pinned.map((p) => normalizePlace({ ...p, source: (p && p.source) || 'manual' }, place.lat, place.lon))
      : [];

    const rawHazards = Array.isArray(raw.suggestedHazards) && raw.suggestedHazards.length > 0
      ? raw.suggestedHazards.filter((h) => VALID_HAZARDS.has(h))
      : (offline ? offline.hazards : [...(STATE_HAZARDS[stateAbbr] || [])]);

    const portalEntry = STATE_EM_PORTALS[stateAbbr] || null;
    const statePortal = raw.statePortal && typeof raw.statePortal === 'object'
      ? {
          stateAbbr: cleanStr(raw.statePortal.stateAbbr || stateAbbr, 4),
          stateName: cleanStr(raw.statePortal.stateName || stateName, 60),
          agency: cleanStr(raw.statePortal.agency, 120),
          url: cleanStr(raw.statePortal.url, 200)
        }
      : (portalEntry ? { stateAbbr, stateName, agency: portalEntry.agency, url: portalEntry.url } : null);

    const highAltitudeHint = Boolean(
      (place.elevationFt !== null && place.elevationFt >= 5000) ||
      (offline && offline.highAltitudeHint) ||
      raw.highAltitudeHint
    );

    return {
      schemaVersion: 1,
      zip,
      fetchedAt: cleanStr(raw.fetchedAt, 40),
      place,
      nws,
      alerts: { fetchedAt: cleanStr(alertsRaw.fetchedAt, 40), items: alertItems },
      shelters: normBucket(raw.shelters, 'shelter'),
      hospitals: normBucket(raw.hospitals, 'hospital'),
      pharmacies: normBucket(raw.pharmacies, 'pharmacy'),
      fireStations: normBucket(raw.fireStations, 'fire'),
      pinned: pinnedArr,
      suggestedHazards: [...new Set(rawHazards)],
      highAltitudeHint,
      statePortal,
      sourceStatus: normalizeSourceStatus(raw.sourceStatus),
      autoRefreshAlerts: raw.autoRefreshAlerts !== false
    };
  }

  /**
   * Merges a fresh fetch result into existing cached intel.
   * - Replaces each category ONLY when that category's sourceStatus === 'ok'.
   * - Preserves prior cached categories (and their original fetchedAt) on partial network failure.
   * - NEVER overwrites user-pinned places (`pinned[]`).
   */
  function mergeIntel(existing, fresh) {
    const prev = normalizeIntel(existing);
    const next = normalizeIntel(fresh);
    const st = next.sourceStatus;

    const mergedPlace = st.zip === 'ok'
      ? {
          city: next.place.city || prev.place.city,
          stateAbbr: next.place.stateAbbr || prev.place.stateAbbr,
          stateName: next.place.stateName || prev.place.stateName,
          county: next.place.county || prev.place.county,
          lat: next.place.lat ?? prev.place.lat,
          lon: next.place.lon ?? prev.place.lon,
          elevationFt: st.elevation === 'ok' || next.place.elevationFt !== null
            ? next.place.elevationFt
            : prev.place.elevationFt,
          elevationSource: st.elevation === 'ok' || next.place.elevationSource !== null
            ? next.place.elevationSource
            : prev.place.elevationSource,
          timeZone: next.place.timeZone || prev.place.timeZone
        }
      : {
          ...prev.place,
          elevationFt: st.elevation === 'ok' ? next.place.elevationFt : prev.place.elevationFt,
          elevationSource: st.elevation === 'ok' ? next.place.elevationSource : prev.place.elevationSource
        };

    // Preserve pinned[] from existing unconditionally (and recompute distance from updated coords)
    const pinnedById = new Map();
    for (const p of prev.pinned) {
      pinnedById.set(p.id, normalizePlace(p, mergedPlace.lat, mergedPlace.lon));
    }
    for (const p of next.pinned) {
      if (!pinnedById.has(p.id)) {
        pinnedById.set(p.id, normalizePlace(p, mergedPlace.lat, mergedPlace.lon));
      }
    }

    const anySucceeded = Object.values(st).some((v) => v === 'ok');

    return normalizeIntel({
      schemaVersion: 1,
      zip: next.zip || prev.zip,
      fetchedAt: anySucceeded ? (next.fetchedAt || new Date().toISOString()) : (prev.fetchedAt || next.fetchedAt),
      place: mergedPlace,
      nws: st.nws === 'ok' ? next.nws : prev.nws,
      alerts: st.alerts === 'ok' ? next.alerts : prev.alerts,
      shelters: st.shelters === 'ok' ? next.shelters : prev.shelters,
      hospitals: st.hospitals === 'ok' ? next.hospitals : prev.hospitals,
      pharmacies: st.pharmacies === 'ok' ? next.pharmacies : prev.pharmacies,
      fireStations: st.fireStations === 'ok' ? next.fireStations : prev.fireStations,
      pinned: [...pinnedById.values()],
      suggestedHazards: next.suggestedHazards.length > 0 ? next.suggestedHazards : prev.suggestedHazards,
      highAltitudeHint:
        (mergedPlace.elevationFt !== null && mergedPlace.elevationFt >= 5000) ||
        next.highAltitudeHint ||
        prev.highAltitudeHint,
      statePortal: next.statePortal || prev.statePortal,
      sourceStatus: st,
      autoRefreshAlerts: prev.autoRefreshAlerts
    });
  }

  /**
   * User-initiated live fetch for all local emergency intel around a 5-digit US ZIP.
   * Uses Promise.allSettled so individual API outages never block the rest of the bundle.
   */
  async function fetchAll(zipInput, options = {}) {
    const { signal, onProgress, fetchImpl, existingIntel } = options;
    const emit = (payload) => {
      if (typeof onProgress === 'function') {
        try {
          onProgress(payload);
        } catch (_) {
          // Ignore UI progress listener errors
        }
      }
    };

    const m = /^(\d{5})(?:-\d{4})?$/.exec(cleanStr(zipInput, 12));
    if (!m) {
      throw new Error('Please enter a valid 5-digit US ZIP code.');
    }
    const zip = m[1];
    const nowIso = new Date().toISOString();
    const offline = lookupZipOffline(zip);
    const netOpts = { signal, fetchImpl };

    const sourceStatus = {
      zip: 'skipped',
      shelters: 'skipped',
      fema: 'skipped',
      nws: 'skipped',
      alerts: 'skipped',
      elevation: 'skipped',
      hospitals: 'skipped',
      pharmacies: 'skipped',
      fireStations: 'skipped',
      overpass: 'skipped'
    };

    emit({ step: 'zip', status: 'loading', label: 'ZIP location', detail: `Looking up ${zip}…`, sourceStatus: { ...sourceStatus } });

    let resolvedPlace;
    try {
      resolvedPlace = await resolveZipCoordinates(zip, netOpts);
      sourceStatus.zip = 'ok';
      emit({
        step: 'zip',
        status: 'ok',
        label: 'ZIP location',
        detail: [resolvedPlace.city, resolvedPlace.stateAbbr].filter(Boolean).join(', ') || zip,
        sourceStatus: { ...sourceStatus }
      });
    } catch (err) {
      sourceStatus.zip = 'error';
      emit({
        step: 'zip',
        status: 'error',
        label: 'ZIP location',
        detail: offline ? `Offline fallback: ${offline.stateName}` : 'Could not resolve ZIP location',
        sourceStatus: { ...sourceStatus }
      });
      const partialFail = normalizeIntel({
        zip,
        fetchedAt: nowIso,
        place: offline
          ? { stateAbbr: offline.stateAbbr, stateName: offline.stateName }
          : {},
        suggestedHazards: offline ? offline.hazards : [],
        highAltitudeHint: offline ? offline.highAltitudeHint : false,
        statePortal: offline ? offline.portal : null,
        sourceStatus
      });
      return existingIntel ? mergeIntel(existingIntel, partialFail) : partialFail;
    }

    const { lat, lon } = resolvedPlace;

    // Launch all spatial/weather lookups concurrently
    const steps = [
      ['shelters', 'FEMA emergency shelters'],
      ['nws', 'National Weather Service'],
      ['alerts', 'Active weather alerts'],
      ['elevation', 'Elevation'],
      ['hospitals', 'Nearby hospitals'],
      ['pharmacies', 'Nearby pharmacies'],
      ['fireStations', 'Fire & EMS stations']
    ];
    for (const [step, label] of steps) {
      emit({ step, status: 'loading', label, detail: 'Fetching…', sourceStatus: { ...sourceStatus } });
    }

    const nwsPromise = fetchNwsPointMetadata(lat, lon, nowIso, netOpts);
    const nwsSafeForElev = nwsPromise.catch(() => null);

    const elevPromise = resolvedPlace.elevationFt !== null
      ? Promise.resolve({ elevationFt: resolvedPlace.elevationFt, elevationSource: resolvedPlace.elevationSource || 'open-meteo' })
      : fetchElevation(lat, lon, nwsSafeForElev, netOpts);

    const [
      sheltersRes,
      nwsRes,
      alertsRes,
      elevRes,
      hospitalsRes,
      pharmaciesRes,
      fireRes
    ] = await Promise.allSettled([
      fetchFemaShelters(lat, lon, nowIso, netOpts),
      nwsPromise,
      fetchNwsActiveAlerts(lat, lon, netOpts),
      elevPromise,
      fetchHospitals(lat, lon, nowIso, netOpts),
      fetchPharmacies(lat, lon, nowIso, netOpts),
      fetchFireStations(lat, lon, nowIso, netOpts)
    ]);

    const fresh = clone(DEFAULT_INTEL);
    fresh.zip = zip;
    fresh.fetchedAt = nowIso;
    fresh.place = { ...resolvedPlace };

    if (sheltersRes.status === 'fulfilled') {
      sourceStatus.shelters = 'ok';
      sourceStatus.fema = 'ok';
      fresh.shelters = { fetchedAt: nowIso, items: sheltersRes.value };
      emit({ step: 'shelters', status: 'ok', label: 'FEMA emergency shelters', detail: `${sheltersRes.value.length} found`, sourceStatus: { ...sourceStatus } });
    } else {
      sourceStatus.shelters = 'error';
      sourceStatus.fema = 'error';
      emit({ step: 'shelters', status: 'error', label: 'FEMA emergency shelters', detail: 'Unavailable', sourceStatus: { ...sourceStatus } });
    }

    if (nwsRes.status === 'fulfilled') {
      sourceStatus.nws = 'ok';
      fresh.nws = nwsRes.value.meta;
      if (!fresh.place.timeZone && nwsRes.value.timeZone) {
        fresh.place.timeZone = nwsRes.value.timeZone;
      }
      emit({ step: 'nws', status: 'ok', label: 'National Weather Service', detail: nwsRes.value.meta.office || 'OK', sourceStatus: { ...sourceStatus } });
    } else {
      sourceStatus.nws = 'error';
      emit({ step: 'nws', status: 'error', label: 'National Weather Service', detail: 'Unavailable', sourceStatus: { ...sourceStatus } });
    }

    if (alertsRes.status === 'fulfilled') {
      sourceStatus.alerts = 'ok';
      fresh.alerts = { fetchedAt: nowIso, items: alertsRes.value };
      emit({ step: 'alerts', status: 'ok', label: 'Active weather alerts', detail: `${alertsRes.value.length} active`, sourceStatus: { ...sourceStatus } });
    } else {
      sourceStatus.alerts = 'error';
      emit({ step: 'alerts', status: 'error', label: 'Active weather alerts', detail: 'Unavailable', sourceStatus: { ...sourceStatus } });
    }

    if (elevRes.status === 'fulfilled') {
      sourceStatus.elevation = 'ok';
      fresh.place.elevationFt = elevRes.value.elevationFt;
      fresh.place.elevationSource = elevRes.value.elevationSource;
      emit({ step: 'elevation', status: 'ok', label: 'Elevation', detail: `${elevRes.value.elevationFt} ft`, sourceStatus: { ...sourceStatus } });
    } else {
      sourceStatus.elevation = 'error';
      emit({ step: 'elevation', status: 'error', label: 'Elevation', detail: 'Unavailable', sourceStatus: { ...sourceStatus } });
    }

    if (hospitalsRes.status === 'fulfilled') {
      sourceStatus.hospitals = 'ok';
      fresh.hospitals = { fetchedAt: nowIso, items: hospitalsRes.value };
      emit({ step: 'hospitals', status: 'ok', label: 'Nearby hospitals', detail: `${hospitalsRes.value.length} found`, sourceStatus: { ...sourceStatus } });
    } else {
      sourceStatus.hospitals = 'error';
      emit({ step: 'hospitals', status: 'error', label: 'Nearby hospitals', detail: 'Unavailable', sourceStatus: { ...sourceStatus } });
    }

    if (pharmaciesRes.status === 'fulfilled') {
      sourceStatus.pharmacies = 'ok';
      fresh.pharmacies = { fetchedAt: nowIso, items: pharmaciesRes.value };
      emit({ step: 'pharmacies', status: 'ok', label: 'Nearby pharmacies', detail: `${pharmaciesRes.value.length} found`, sourceStatus: { ...sourceStatus } });
    } else {
      sourceStatus.pharmacies = 'error';
      emit({ step: 'pharmacies', status: 'error', label: 'Nearby pharmacies', detail: 'Unavailable', sourceStatus: { ...sourceStatus } });
    }

    if (fireRes.status === 'fulfilled') {
      sourceStatus.fireStations = 'ok';
      fresh.fireStations = { fetchedAt: nowIso, items: fireRes.value };
      emit({ step: 'fireStations', status: 'ok', label: 'Fire & EMS stations', detail: `${fireRes.value.length} found`, sourceStatus: { ...sourceStatus } });
    } else {
      sourceStatus.fireStations = 'error';
      emit({ step: 'fireStations', status: 'error', label: 'Fire & EMS stations', detail: 'Unavailable', sourceStatus: { ...sourceStatus } });
    }

    sourceStatus.overpass =
      sourceStatus.hospitals === 'ok' || sourceStatus.pharmacies === 'ok' || sourceStatus.fireStations === 'ok'
        ? 'ok'
        : 'error';
    fresh.sourceStatus = sourceStatus;

    // Build suggested hazards from state + elevation + offline prefix
    const stateAbbr = fresh.place.stateAbbr || (offline ? offline.stateAbbr : '');
    const hazardSet = new Set(offline ? offline.hazards : (STATE_HAZARDS[stateAbbr] || []));
    if (fresh.place.elevationFt !== null && fresh.place.elevationFt >= 5000) {
      hazardSet.add('freeze_cold');
      hazardSet.add('winter_storm');
    }
    fresh.suggestedHazards = [...hazardSet].filter((h) => VALID_HAZARDS.has(h));
    fresh.highAltitudeHint = Boolean(
      (fresh.place.elevationFt !== null && fresh.place.elevationFt >= 5000) ||
      (offline && offline.highAltitudeHint)
    );
    const portalEntry = STATE_EM_PORTALS[stateAbbr] || null;
    fresh.statePortal = portalEntry
      ? { stateAbbr, stateName: STATE_NAMES[stateAbbr] || stateAbbr, agency: portalEntry.agency, url: portalEntry.url }
      : (offline ? offline.portal : null);

    const finalIntel = existingIntel
      ? mergeIntel(existingIntel, fresh)
      : normalizeIntel(fresh);

    emit({ step: 'done', status: 'ok', label: 'Complete', detail: `${zip} updated`, sourceStatus: { ...finalIntel.sourceStatus } });
    return finalIntel;
  }

  function addPinnedPlace(intel, placeInput) {
    const base = normalizeIntel(intel);
    const normalized = normalizePlace(
      {
        ...placeInput,
        id: (placeInput && placeInput.id) || uid('pin'),
        source: (placeInput && placeInput.source) || 'manual',
        kind: (placeInput && placeInput.kind) || 'other',
        updatedAt: (placeInput && placeInput.updatedAt) || new Date().toISOString()
      },
      base.place.lat,
      base.place.lon
    );
    const existingIdx = base.pinned.findIndex((p) => p.id === normalized.id);
    const nextPinned = existingIdx >= 0
      ? base.pinned.with(existingIdx, normalized)
      : [...base.pinned, normalized];
    return { ...base, pinned: nextPinned };
  }

  function removePinnedPlace(intel, id) {
    const base = normalizeIntel(intel);
    const targetId = cleanStr(id, 120);
    return {
      ...base,
      pinned: base.pinned.filter((p) => p.id !== targetId)
    };
  }

  function isStale(intel, kind = 'facilities', nowMs = Date.now()) {
    if (!intel || typeof intel !== 'object') return true;
    const k = String(kind || 'facilities').trim();

    let ts = '';
    let ttl = TTL_MS.facilities;

    if (k === 'alerts' || k === 'alert') {
      ts = (intel.alerts && intel.alerts.fetchedAt) || intel.fetchedAt || '';
      ttl = TTL_MS.alerts;
    } else if (k === 'shelters' || k === 'shelter' || k === 'fema') {
      ts = (intel.shelters && intel.shelters.fetchedAt) || intel.fetchedAt || '';
      ttl = TTL_MS.shelters;
    } else if (k === 'hospitals' || k === 'hospital') {
      ts = (intel.hospitals && intel.hospitals.fetchedAt) || intel.fetchedAt || '';
    } else if (k === 'pharmacies' || k === 'pharmacy') {
      ts = (intel.pharmacies && intel.pharmacies.fetchedAt) || intel.fetchedAt || '';
    } else if (k === 'fireStations' || k === 'fire') {
      ts = (intel.fireStations && intel.fireStations.fetchedAt) || intel.fetchedAt || '';
    } else if (k === 'nws') {
      ts = (intel.nws && intel.nws.fetchedAt) || intel.fetchedAt || '';
    } else {
      // 'facilities' — check oldest among hospitals, pharmacies, fireStations
      const stamps = [
        intel.hospitals && intel.hospitals.fetchedAt,
        intel.pharmacies && intel.pharmacies.fetchedAt,
        intel.fireStations && intel.fireStations.fetchedAt
      ].filter(Boolean);
      if (stamps.length > 0) {
        const parsedStamps = stamps.map((s) => Date.parse(s)).filter((n) => !Number.isNaN(n));
        if (parsedStamps.length === 0) return true;
        return nowMs - Math.min(...parsedStamps) > ttl;
      }
      ts = intel.fetchedAt || '';
    }

    if (!ts) return true;
    const parsed = Date.parse(ts);
    if (Number.isNaN(parsed)) return true;
    return nowMs - parsed > ttl;
  }

  function detectPlatform() {
    if (typeof navigator === 'undefined') return 'google';
    const ua = navigator.userAgent || '';
    if (/android/i.test(ua)) return 'android';
    if (/iPad|iPhone|iPod/i.test(ua)) return 'ios';
    return 'google';
  }

  /**
   * Builds a safe, properly encoded directions URI without trusting API-supplied URLs.
   * platform: 'android' | 'geo' | 'ios' | 'apple' | 'google' | 'web' | 'auto'
   */
  function buildDirectionsUrl(place, platform = 'auto') {
    if (!place || typeof place !== 'object') return '';
    const plat = platform === 'auto' ? detectPlatform() : String(platform).toLowerCase();
    const lat = toFiniteCoord(place.lat);
    const lon = toFiniteCoord(place.lon);
    const hasCoords = isValidLatLon(lat, lon);
    const label = cleanStr(place.name, 100);
    const addrParts = [
      cleanStr(place.name, 100),
      cleanStr(place.address, 160),
      cleanStr(place.city, 60),
      cleanStr(place.state, 20),
      cleanStr(place.zip, 10)
    ].filter(Boolean);

    if (!hasCoords && addrParts.length === 0) return '';

    if (plat === 'android' || plat === 'geo') {
      if (hasCoords) {
        const q = label ? `${lat},${lon}(${label})` : `${lat},${lon}`;
        return `geo:${lat},${lon}?q=${encodeURIComponent(q)}`;
      }
      return `geo:0,0?q=${encodeURIComponent(addrParts.join(', '))}`;
    }

    if (plat === 'ios' || plat === 'apple') {
      const u = new URL('https://maps.apple.com/');
      if (hasCoords) {
        u.searchParams.set('daddr', `${lat},${lon}`);
        if (label) u.searchParams.set('q', label);
      } else {
        u.searchParams.set('daddr', addrParts.join(', '));
      }
      return u.toString();
    }

    const u = new URL('https://www.google.com/maps/dir/');
    u.searchParams.set('api', '1');
    if (hasCoords) {
      u.searchParams.set('destination', `${lat},${lon}`);
    } else {
      u.searchParams.set('destination', addrParts.join(', '));
    }
    return u.toString();
  }

  function resolveStorage(customStorage) {
    if (customStorage && typeof customStorage.getItem === 'function') return customStorage;
    try {
      if (typeof root.localStorage !== 'undefined' && root.localStorage) {
        return root.localStorage;
      }
    } catch (_) {
      // Blocked localStorage (e.g. strict browser privacy settings)
    }
    return null;
  }

  function loadIntel(customStorage) {
    const store = resolveStorage(customStorage);
    try {
      const raw = store ? store.getItem(INTEL_STORAGE_KEY) : memoryStore;
      if (!raw) return clone(DEFAULT_INTEL);
      return normalizeIntel(JSON.parse(raw));
    } catch (_) {
      return clone(DEFAULT_INTEL);
    }
  }

  function saveIntel(intel, customStorage) {
    const normalized = normalizeIntel(intel);
    const serialized = JSON.stringify(normalized);
    memoryStore = serialized;
    const store = resolveStorage(customStorage);
    if (!store) return true;
    try {
      store.setItem(INTEL_STORAGE_KEY, serialized);
      return true;
    } catch (_) {
      return false;
    }
  }

  function clearIntel(customStorage) {
    memoryStore = null;
    const store = resolveStorage(customStorage);
    if (!store) return true;
    try {
      store.removeItem(INTEL_STORAGE_KEY);
      return true;
    } catch (_) {
      return false;
    }
  }

  const PrepIntel = {
    INTEL_STORAGE_KEY,
    DEFAULT_INTEL,
    TTL_MS,
    ENDPOINTS,
    STATE_NAMES,
    STATE_HAZARDS,
    STATE_EM_PORTALS,
    ZIP3_RANGES,
    loadIntel,
    saveIntel,
    clearIntel,
    normalizeIntel,
    normalizePlace,
    normalizeFemaFeature,
    normalizeUsgsFeature,
    normalizePhotonFeature,
    normalizeNominatimItem,
    normalizeAlertFeature,
    mergeAndSortShelters,
    lookupZipOffline,
    applyOfflineZip,
    fetchAll,
    mergeIntel,
    addPinnedPlace,
    removePinnedPlace,
    isStale,
    haversineMi,
    bearing8,
    bboxAround,
    buildDirectionsUrl,
    sanitizeTel
  };

  if (root) {
    root.PrepIntel = PrepIntel;
  }
  if (typeof window !== 'undefined') {
    window.PrepIntel = PrepIntel;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PrepIntel;
  }
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);
