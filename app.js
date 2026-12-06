/* Emergency & Cyber Outage Prep Kit — Offline-First App Engine
   Zero external runtime dependencies; all user inputs rendered strictly via textContent/DOM nodes. */
(() => {
  'use strict';

  const DATA = window.PREP_DATA;
  if (!DATA) return;

  const STORAGE_KEY = 'prep_kit_state_v1';
  const DEFAULT_STATE = {
    view: 'start',
    profile: {
      household: 'family4', // 'family4' | 'adults2'
      feeding: 'nursing',   // 'nursing' | 'formula' | 'none'
      ca: true,
      vehicle: 'ev_std',    // 'ev_std' | 'ev_v2l' | 'gas'
      extras: []            // ['cold','hurricane','tornado','desert','rural','apartment','pets','older','coldchain']
    },
    shopFilter: {
      tier: 'all',
      hideSkipped: true,
      hideDone: false,
      query: ''
    },
    checked: {},            // item_id -> true
    gobagChecked: {},       // 'backpack-0' -> true
    ritualChecked: {},      // 'dst-0' -> true
    ritualLastDone: { dst: '', kidGrowth: '' },
    guideTab: 'A',
    guideQuery: '',
    timers: [],             // [{id, label, endAt, totalSec}]
    doseWeight: 26,
    doseAge: '2plus',       // 'lt3m' | '3to5m' | '6to23m' | '2plus'
    waterCalc: { gallons: 5, strength: '6', cloudy: false, highAlt: false },
    medCard: {
      members: [
        { id: 'm1', name: 'Adult 1', role: 'Adult', weightLb: '', allergies: '', meds: '', tetanus: '', coldChain: '' },
        { id: 'm2', name: 'Toddler', role: 'Child (2.5 yr)', weightLb: '28', allergies: 'Eczema (avoid neomycin/fragrance)', meds: '', tetanus: '', coldChain: '' },
        { id: 'm3', name: 'Infant', role: 'Infant (4 mo)', weightLb: '15', allergies: 'No ibuprofen <6 mo; no honey <12 mo; no plain water <6 mo', meds: 'Vitamin D 400 IU/day', tetanus: '', coldChain: '' }
      ],
      pediatrician: '',
      obDoctor: '',
      pharmacy: '',
      insurance: '',
      outOfStateContact: '',
      meetupHome: '',
      meetupNeighborhood: '',
      meetupOutOfArea: ''
    }
  };

  let state = loadState();
  let deferredInstallPrompt = null;
  let timerInterval = null;
  let toastTimer = null;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return {
        ...structuredClone(DEFAULT_STATE),
        ...parsed,
        profile: { ...DEFAULT_STATE.profile, ...(parsed.profile || {}) },
        shopFilter: { ...DEFAULT_STATE.shopFilter, ...(parsed.shopFilter || {}) },
        waterCalc: { ...DEFAULT_STATE.waterCalc, ...(parsed.waterCalc || {}) },
        ritualLastDone: { ...DEFAULT_STATE.ritualLastDone, ...(parsed.ritualLastDone || {}) },
        medCard: {
          ...structuredClone(DEFAULT_STATE.medCard),
          ...(parsed.medCard || {}),
          members: Array.isArray(parsed.medCard?.members) ? parsed.medCard.members : structuredClone(DEFAULT_STATE.medCard.members)
        }
      };
    } catch {
      return structuredClone(DEFAULT_STATE);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }

  /* ==================== SAFE DOM HELPERS (ZERO UNSAFE innerHTML) ==================== */
  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'style' && typeof v === 'string') node.style.cssText = v;
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
      else if (k === 'checked') node.checked = Boolean(v);
      else if (k === 'value') node.value = String(v);
      else if (k === 'hidden') node.hidden = Boolean(v);
      else if (k === 'open') node.open = Boolean(v);
      else node.setAttribute(k, String(v));
    }
    for (const child of children.flat()) {
      if (child === null || child === undefined || child === false) continue;
      node.appendChild(typeof child === 'string' || typeof child === 'number' ? document.createTextNode(String(child)) : child);
    }
    return node;
  }

  function renderRuns(runs) {
    const frag = document.createDocumentFragment();
    for (const seg of (runs || [])) {
      const txt = seg.t || '';
      if (!txt) continue;
      if (txt === '\n') {
        frag.appendChild(document.createElement('br'));
        continue;
      }
      if (seg.u) {
        const a = el('a', { href: seg.u, target: '_blank', rel: 'noopener noreferrer' }, txt);
        if (seg.b) a.style.fontWeight = '700';
        frag.appendChild(a);
      } else if (seg.sec) {
        const btn = el('button', {
          type: 'button',
          class: 'guide-jump-btn',
          style: 'padding:0.1rem 0.4rem;min-block-size:24px;font-size:0.8em;vertical-align:baseline',
          onclick: () => jumpToGuideSection(seg.sec)
        }, txt);
        frag.appendChild(btn);
      } else if (seg.code) {
        frag.appendChild(el('code', { class: 'code-run' }, txt));
      } else if (seg.warn) {
        frag.appendChild(el('span', { class: 'warn-run' }, txt));
      } else if (seg.b && seg.i) {
        frag.appendChild(el('strong', {}, el('em', {}, txt)));
      } else if (seg.b) {
        frag.appendChild(el('strong', {}, txt));
      } else if (seg.i) {
        frag.appendChild(el('em', {}, txt));
      } else {
        frag.appendChild(document.createTextNode(txt));
      }
    }
    return frag;
  }

  function showToast(msg) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  /* ==================== HOUSEHOLD PROFILE & FILTERING LOGIC ==================== */
  function isItemRelevant(item) {
    const p = state.profile;
    const tags = item.tags || [];
    const has = (t) => tags.includes(t);

    // Feeding path mutual exclusion
    if (item.feedingPath) {
      if (p.household === 'adults2' || p.feeding === 'none') return false;
      if (item.feedingPath !== p.feeding) return false;
    }

    // Pure [Kids/Baby] items skipped if 2 adults (unless also [Universal])
    if (has('[Kids/Baby]') && !has('[Universal]') && p.household === 'adults2') {
      return false;
    }

    // CA Hazards
    if (has('[CA Hazards]') && !p.ca) {
      return false;
    }

    // Vehicle tags
    if (has('[EV]') && !has('[Gas/Hybrid]') && p.vehicle === 'gas') return false;
    if (has('[Gas/Hybrid]') && !has('[EV]') && p.vehicle !== 'gas') return false;

    // V2L specific items in Tier 3
    if (item.title.toLowerCase().includes('v2l ev owners') && p.vehicle !== 'ev_v2l') return false;
    if (item.title.toLowerCase().includes('non-v2l homes') && p.vehicle === 'ev_v2l') return false;

    // Regional specific add-ons
    if (item.regionKey) {
      const map = {
        cold: p.extras.includes('cold'),
        hurricane: p.extras.includes('hurricane'),
        tornado: p.extras.includes('tornado'),
        desert: p.extras.includes('desert'),
        rural: p.extras.includes('rural'),
        apartment: p.extras.includes('apartment'),
        pets: p.extras.includes('pets'),
        older: p.extras.includes('older'),
        smoke: p.ca || p.extras.includes('smoke')
      };
      if (!map[item.regionKey]) return false;
    } else if (has('[Regional]')) {
      const tl = item.title.toLowerCase();
      if (tl.includes('waterbrick') && !p.extras.includes('apartment')) return false;
      if (tl.includes('propane') && !p.extras.includes('cold')) return false;
      if (tl.includes('wr120') && !p.extras.includes('tornado') && !p.ca) return false;
    }

    // Conditional items
    if (has('[Conditional]')) {
      const tl = item.title.toLowerCase();
      if (tl.includes('frio') && !p.extras.includes('coldchain')) return false;
      if (tl.includes('medical baseline') && !p.extras.includes('coldchain') && !p.extras.includes('older')) return false;
      if (tl.includes('medical-device') && !p.extras.includes('older') && !p.extras.includes('coldchain')) return false;
    }

    // 2 adults skips Water Block B (Block A = 28 gal = 14 days for 2 adults)
    if (p.household === 'adults2' && item.title.toLowerCase().includes('water block b')) {
      return false;
    }

    return true;
  }

  function itemCostForProfile(item) {
    if (item.excludedFromTotals) return null;
    if (state.profile.household === 'adults2') {
      return item.cost2A;
    }
    return item.costFam;
  }

  function computeTierStats(tierNum) {
    const list = DATA.items.filter((i) => i.tier === tierNum && isItemRelevant(i));
    let done = 0;
    let totalLo = 0, totalHi = 0, remLo = 0, remHi = 0;
    for (const item of list) {
      const isDone = Boolean(state.checked[item.id]);
      if (isDone) done++;
      const c = itemCostForProfile(item);
      if (c) {
        totalLo += c[0];
        totalHi += c[1];
        if (!isDone) {
          remLo += c[0];
          remHi += c[1];
        }
      }
    }
    return {
      total: list.length,
      done,
      pct: list.length ? Math.round((done / list.length) * 100) : 100,
      totalLo: Math.round(totalLo),
      totalHi: Math.round(totalHi),
      remLo: Math.round(remLo),
      remHi: Math.round(remHi)
    };
  }

  function formatMoneyRange(lo, hi) {
    if (!lo && !hi) return '$0';
    if (lo === hi) return '$' + lo.toLocaleString();
    return '$' + lo.toLocaleString() + '–$' + hi.toLocaleString();
  }

  /* ==================== NAVIGATION ==================== */
  function setView(viewName, skipHash = false) {
    const valid = ['start', 'shop', 'crisis', 'guides', 'card'];
    if (!valid.includes(viewName)) viewName = 'start';
    state.view = viewName;
    saveState();

    for (const v of valid) {
      const sec = document.getElementById('view-' + v);
      if (sec) sec.hidden = (v !== viewName);
    }
    document.querySelectorAll('[data-nav]').forEach((btn) => {
      if (btn.dataset.nav === viewName) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });

    renderActiveView();
    if (!skipHash) {
      try { history.replaceState(null, '', '#' + viewName); } catch {}
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function jumpToGuideSection(secCode) {
    if (!secCode) return;
    const letter = secCode[0].toUpperCase();
    if (['A', 'B', 'C', 'D'].includes(letter)) {
      state.guideTab = letter;
      state.guideQuery = '';
      setView('guides');
      requestAnimationFrame(() => {
        const majorId = secCode.split('.')[0]; // e.g., A1 from A1.5
        const detailsEl = document.getElementById('guide-sec-' + majorId);
        if (detailsEl) detailsEl.open = true;
        const exactEl = document.getElementById('guide-anchor-' + secCode) || detailsEl;
        if (exactEl) exactEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }

  function renderActiveView() {
    if (state.view === 'start') renderStartView();
    else if (state.view === 'shop') renderShopView();
    else if (state.view === 'crisis') renderCrisisView();
    else if (state.view === 'guides') renderGuidesView();
    else if (state.view === 'card') renderCardView();
  }

  /* ==================== VIEW 1: START & PERSONALIZE ==================== */
  function renderStartView() {
    const root = document.getElementById('view-start');
    root.replaceChildren();
    const p = state.profile;

    // Hero
    root.appendChild(el('div', { class: 'hero-card stack-sm' },
      el('div', { class: 'row-between' },
        el('h1', { id: 'start-h1' }, 'Emergency & Cyber Outage Prep Kit'),
        el('button', {
          type: 'button',
          class: 'btn-danger',
          style: 'font-size:0.82rem;padding:0.35rem 0.7rem',
          onclick: () => setView('crisis')
        }, '🚨 Open Crisis Mode')
      ),
      el('p', { class: 'hero-subtitle' },
        'A calm, zero-waste 2–4 week plan for blackouts, boil-water notices, cyber outages, and regional hazards. Works 100% offline on your phone.'
      ),
      el('div', { class: 'callout tip', style: 'margin-top:0.25rem' },
        el('p', {},
          el('strong', {}, 'You do not need to buy everything. '),
          'Finish Tier 0 tonight ($0), knock out Tier 1 over one shopping weekend, and you are already ahead of most households. Tiers 2 and 3 are strictly optional upgrades.'
        )
      )
    ));

    // 5-Second Household Personalizer
    const makeChip = (label, active, onClick) => el('button', {
      type: 'button',
      class: 'chip',
      'aria-pressed': String(Boolean(active)),
      onclick: () => { onClick(); saveState(); renderStartView(); }
    }, label);

    const toggleExtra = (k) => {
      const idx = p.extras.indexOf(k);
      if (idx >= 0) p.extras.splice(idx, 1);
      else p.extras.push(k);
    };

    const extraOpts = [
      ['cold', '❄️ Cold / Freezing'],
      ['hurricane', '🌀 Hurricane / Flood'],
      ['tornado', '🌪️ Tornado'],
      ['desert', '☀️ Hot Desert'],
      ['rural', '🚜 Rural / Well'],
      ['apartment', '🏢 Apartment'],
      ['pets', '🐕 Pets'],
      ['older', '🩺 Older Adults / CPAP'],
      ['coldchain', '🧊 Refrigerated Meds']
    ];

    root.appendChild(el('section', { class: 'card stack', 'aria-labelledby': 'pers-h2' },
      el('div', { class: 'row-between' },
        el('h2', { id: 'pers-h2' }, 'Personalize Your Plan (5 Seconds)'),
        el('span', { style: 'font-size:0.78rem;color:var(--ink-muted)' }, 'Auto-filters your shopping list & targets')
      ),
      el('div', {},
        el('div', { class: 'field-label' }, 'Household Size'),
        el('div', { class: 'chip-group' },
          makeChip('Family of 4 (w/ Infant & Toddler)', p.household === 'family4', () => {
            p.household = 'family4';
            if (p.feeding === 'none') p.feeding = 'nursing';
          }),
          makeChip('2 Adults Only', p.household === 'adults2', () => {
            p.household = 'adults2';
            p.feeding = 'none';
          })
        )
      ),
      p.household === 'family4' ? el('div', {},
        el('div', { class: 'field-label' }, 'Infant Feeding Path'),
        el('div', { class: 'chip-group' },
          makeChip('Breastfeeding (+ 3–5d RTF backup)', p.feeding === 'nursing', () => { p.feeding = 'nursing'; }),
          makeChip('Formula-Fed (448 oz RTF + Powder)', p.feeding === 'formula', () => { p.feeding = 'formula'; }),
          makeChip('Older Kids Only (No Infant)', p.feeding === 'none', () => { p.feeding = 'none'; })
        )
      ) : null,
      el('div', {},
        el('div', { class: 'field-label' }, 'Vehicles'),
        el('div', { class: 'chip-group' },
          makeChip('EVs (Non-V2L, e.g., Tesla 3/Y)', p.vehicle === 'ev_std', () => { p.vehicle = 'ev_std'; }),
          makeChip('EV w/ Native V2L (Powers Fridge!)', p.vehicle === 'ev_v2l', () => { p.vehicle = 'ev_v2l'; }),
          makeChip('Gas or Hybrid', p.vehicle === 'gas', () => { p.vehicle = 'gas'; })
        )
      ),
      el('div', {},
        el('div', { class: 'field-label' }, 'Region & Special Needs'),
        el('div', { class: 'chip-group' },
          makeChip('🌎 California (Quake / Smoke / PSPS)', p.ca, () => { p.ca = !p.ca; }),
          ...extraOpts.map(([k, lbl]) => makeChip(lbl, p.extras.includes(k), () => toggleExtra(k)))
        )
      )
    ));

    // Personalized 2-Week Baseline Targets
    const isFam = p.household === 'family4';
    const heatMult = p.extras.includes('desert') ? 2 : 1;
    const waterVal = isFam
      ? (heatMult === 2 ? '112–120 gal' : '56–60 gal')
      : (heatMult === 2 ? '56 gal' : '28 gal');
    const waterSub = (isFam ? '4.0–4.25 gal/day (+0.25 if nursing)' : '2 gal/day')
      + (heatMult === 2 ? ' · 2× desert heat rule' : '')
      + (p.extras.includes('pets') ? ' · +0.5–1 gal/day/dog' : '');
    const foodVal = isFam ? '80k–87k kcal' : '56,000 kcal';
    const foodSub = isFam ? '5,700–6,200 kcal/day · Double for 4 wks' : '4,000 kcal/day · Double for 4 wks';
    const powerVal = p.vehicle === 'ev_v2l' ? '$40–$60 V2L Cord' : (isFam ? '~200–250 Wh/d' : '~100–150 Wh/d');
    const powerSub = p.vehicle === 'ev_v2l'
      ? 'EV runs fridge + HEPA 1–3+ wks (stop at 20–30% SoC)'
      : '286–512Wh LFP + 100W solar (+200–500Wh for HEPA)';
    const vehVal = p.vehicle === 'gas' ? '≥½ Tank Always' : '≥60–80% Nightly';
    const vehSub = p.vehicle === 'gas'
      ? 'Gas pumps fail in blackouts; never run hybrid in garage'
      : 'Top both EVs 90–100% 12–24h pre-storm/PSPS';

    root.appendChild(el('section', { class: 'card stack-sm', 'aria-labelledby': 'targets-h2' },
      el('h2', { id: 'targets-h2' }, 'Your 2-Week Household Baseline'),
      el('div', { class: 'metrics-grid' },
        el('div', { class: 'metric-box' },
          el('div', { class: 'metric-label' }, '💧 Stored Water'),
          el('div', { class: 'metric-val' }, waterVal),
          el('div', { class: 'metric-sub' }, waterSub)
        ),
        el('div', { class: 'metric-box' },
          el('div', { class: 'metric-label' }, '🥫 Pantry Calories'),
          el('div', { class: 'metric-val' }, foodVal),
          el('div', { class: 'metric-sub' }, foodSub)
        ),
        el('div', { class: 'metric-box' },
          el('div', { class: 'metric-label' }, '🔋 Power Strategy'),
          el('div', { class: 'metric-val' }, powerVal),
          el('div', { class: 'metric-sub' }, powerSub)
        ),
        el('div', { class: 'metric-box' },
          el('div', { class: 'metric-label' }, '🚗 Vehicle Floor'),
          el('div', { class: 'metric-val' }, vehVal),
          el('div', { class: 'metric-sub' }, vehSub)
        )
      )
    ));

    // Tier Progress Cards
    const t0 = computeTierStats(0);
    const t1 = computeTierStats(1);
    const t2 = computeTierStats(2);
    const t3 = computeTierStats(3);

    const tierMeta = [
      { n: 0, cls: 't0', badge: '🟣 TIER 0 · FREE / DO TODAY', desc: 'Offline maps, Satellite SOS, alerts, printed folder, 90-day Rx buffer & cash reserve ($500–$1,500).', stats: t0, costLine: '$0 gear spend' },
      { n: 1, cls: 't1', badge: '🟠 TIER 1 · MUST BUY', desc: 'Sleep-Well Baseline: 1 week water & no-cook food, light, radio, CO/fire safety, locked meds & baby basics.', stats: t1, costLine: `Remaining: ${formatMoneyRange(t1.remLo, t1.remHi)} (of ${formatMoneyRange(t1.totalLo, t1.totalHi)})` },
      { n: 2, cls: 't2', badge: '🟢 TIER 2 · NICE TO BUY', desc: 'Full 2–4 week comfort: complete water, LFP solar power, camp stove, two-bucket toilet, HEPA clean room & Go-Bag.', stats: t2, costLine: `Remaining: ${formatMoneyRange(t2.remLo, t2.remHi)} (of ${formatMoneyRange(t2.totalLo, t2.totalHi)})` },
      { n: 3, cls: 't3', badge: '⚪ TIER 3 · OPTIONAL', desc: 'À la carte upgrades matched to your profile: V2L cord / fridge battery, WaterBOB, reference books, Kiwix drive & regional items.', stats: t3, costLine: 'Pick only what fits your needs' }
    ];

    root.appendChild(el('section', { class: 'stack-sm', 'aria-labelledby': 'tiers-h2' },
      el('div', { class: 'row-between' },
        el('h2', { id: 'tiers-h2' }, 'Pick Your Preparedness Tier'),
        el('span', { style: 'font-size:0.82rem;font-weight:700;color:var(--accent-ink)' },
          `Tiers 1+2 Remaining: ${formatMoneyRange(t1.remLo + t2.remLo, t1.remHi + t2.remHi)}`
        )
      ),
      el('div', { class: 'tier-cards' },
        ...tierMeta.map((tm) => el('button', {
          type: 'button',
          class: 'tier-summary-card',
          onclick: () => {
            state.shopFilter.tier = String(tm.n);
            setView('shop');
          }
        },
          el('div', { class: 'row-between' },
            el('span', { class: 'tier-pill ' + tm.cls }, tm.badge),
            el('span', { style: 'font-size:0.8rem;font-weight:700;font-variant-numeric:tabular-nums' }, `${tm.stats.done}/${tm.stats.total} (${tm.stats.pct}%)`)
          ),
          el('p', { style: 'margin:0;font-size:0.83rem;color:var(--ink-muted)' }, tm.desc),
          el('div', { class: 'progress-track' },
            el('div', { class: 'progress-fill ' + tm.cls, style: `width:${tm.stats.pct}%` })
          ),
          el('div', { class: 'row-between', style: 'font-size:0.78rem;font-weight:600;color:var(--ink)' },
            el('span', {}, tm.costLine),
            el('span', { style: 'color:var(--link)' }, 'Open list →')
          )
        ))
      )
    ));

    // Quick Ways to Save & Maintenance Reminder
    const dstDone = state.ritualLastDone.dst;
    root.appendChild(el('section', { class: 'card stack-sm' },
      el('h2', {}, 'Quick Upkeep & Savings'),
      el('ul', { class: 'guide-list', style: 'font-size:0.86rem' },
        el('li', {}, el('strong', {}, 'Reuse camping gear'), ' (stove, lanterns, headlamps, filter, power station): save ', el('strong', {}, '$150–$350'), '.'),
        el('li', {}, el('strong', {}, 'Already own HEPA / strapped heater / extinguishers:'), ' save ', el('strong', {}, '$150–$350'), '.'),
        el('li', {}, el('strong', {}, '15-Minute Maintenance Ritual:'), dstDone ? ` Last completed ${dstDone}. ` : ' Run twice a year on Daylight Saving weekends (+ 3-month kid growth checks). ',
          el('button', { type: 'button', class: 'guide-jump-btn', onclick: () => jumpToGuideSection('D3') }, 'Open Maintenance Checklist →')
        )
      )
    ));
  }

  /* ==================== VIEW 2: TIERED SHOPPING LIST ==================== */
  function renderShopView() {
    const root = document.getElementById('view-shop');
    root.replaceChildren();

    const sf = state.shopFilter;
    const tierOptions = [
      ['all', 'All Tiers'],
      ['0', '🟣 Tier 0 Free'],
      ['1', '🟠 Tier 1 Must-Buy'],
      ['2', '🟢 Tier 2 Nice'],
      ['3', '⚪ Tier 3 Optional']
    ];

    const searchInput = el('input', {
      type: 'search',
      class: 'search-input',
      placeholder: 'Search items, models, brands (e.g. Sawyer, Jackery, HEPA, bleach)…',
      'aria-label': 'Filter shopping items',
      value: sf.query,
      oninput: (e) => {
        state.shopFilter.query = e.target.value;
        saveState();
        renderShopListOnly();
      }
    });

    const controls = el('div', { class: 'sticky-controls stack-sm' },
      el('div', { class: 'row-between' },
        el('h1', { id: 'shop-h1', style: 'font-size:1.25rem' }, 'Shopping List (By Tier)'),
        el('span', { id: 'shop-count-badge', style: 'font-size:0.8rem;font-weight:700;color:var(--ink-muted)' }, '')
      ),
      el('div', { class: 'tier-tabs-scroll', role: 'group', 'aria-label': 'Filter by tier' },
        ...tierOptions.map(([val, lbl]) => el('button', {
          type: 'button',
          class: 'tier-filter-btn',
          'aria-pressed': String(sf.tier === val),
          onclick: () => {
            state.shopFilter.tier = val;
            saveState();
            renderShopView();
          }
        }, lbl))
      ),
      searchInput,
      el('div', { class: 'row', style: 'font-size:0.8rem;gap:0.85rem' },
        el('label', { class: 'row', style: 'gap:0.35rem;cursor:pointer;min-block-size:32px' },
          el('input', {
            type: 'checkbox',
            checked: sf.hideSkipped,
            style: 'width:18px;height:18px;accent-color:var(--accent)',
            onchange: (e) => { state.shopFilter.hideSkipped = e.target.checked; saveState(); renderShopListOnly(); }
          }),
          'Match my household profile'
        ),
        el('label', { class: 'row', style: 'gap:0.35rem;cursor:pointer;min-block-size:32px' },
          el('input', {
            type: 'checkbox',
            checked: sf.hideDone,
            style: 'width:18px;height:18px;accent-color:var(--accent)',
            onchange: (e) => { state.shopFilter.hideDone = e.target.checked; saveState(); renderShopListOnly(); }
          }),
          'Hide completed'
        )
      )
    );

    const listWrap = el('div', { id: 'shop-list-wrap', class: 'stack-sm' });
    root.appendChild(controls);
    root.appendChild(listWrap);
    renderShopListOnly();
  }

  function tagClass(tag) {
    if (tag.includes('Kids')) return 'kids';
    if (tag.includes('CA')) return 'ca';
    if (tag.includes('EV')) return 'ev';
    if (tag.includes('Gas')) return 'gas';
    if (tag.includes('Regional')) return 'reg';
    if (tag.includes('Conditional')) return 'cond';
    return '';
  }

  function renderShopListOnly() {
    const wrap = document.getElementById('shop-list-wrap');
    const badge = document.getElementById('shop-count-badge');
    if (!wrap) return;
    wrap.replaceChildren();

    const sf = state.shopFilter;
    const q = (sf.query || '').trim().toLowerCase();

    const filtered = DATA.items.filter((item) => {
      if (sf.tier !== 'all' && String(item.tier) !== sf.tier) return false;
      if (sf.hideSkipped && !isItemRelevant(item)) return false;
      if (sf.hideDone && state.checked[item.id]) return false;
      if (q) {
        const hay = (item.title + ' ' + item.category + ' ' + (item.why || '') + ' ' + item.runs.map((r) => r.t).join(' ') + ' ' + item.tags.join(' ')).toLowerCase();
        const tokens = q.split(/\s+/).filter(Boolean);
        if (!tokens.every((tok) => hay.includes(tok))) return false;
      }
      return true;
    });

    const doneCount = filtered.filter((i) => state.checked[i.id]).length;
    if (badge) badge.textContent = `${doneCount}/${filtered.length} done`;

    if (!filtered.length) {
      wrap.appendChild(el('div', { class: 'callout info' },
        el('p', {}, 'No items match your current filters. Try switching to "All Tiers" or turning off "Match my household profile" to see every item.')
      ));
      return;
    }

    const tierNames = {
      0: ['t0', '🟣 TIER 0 · FREE / DO TODAY — $0 Gear Spend'],
      1: ['t1', '🟠 TIER 1 · MUST BUY — Sleep-Well Baseline'],
      2: ['t2', '🟢 TIER 2 · NICE TO BUY — 2–4 Week Comfort & Self-Sufficiency'],
      3: ['t3', '⚪ TIER 3 · OPTIONAL — Deep Prep & Custom Upgrades']
    };

    let lastTier = null;
    let lastCat = null;
    const isOnline = navigator.onLine !== false;

    for (const item of filtered) {
      if (item.tier !== lastTier) {
        lastTier = item.tier;
        lastCat = null;
        const [tcls, ttitle] = tierNames[item.tier];
        const st = computeTierStats(item.tier);
        wrap.appendChild(el('div', {
          class: 'row-between',
          style: `margin-top:0.65rem;padding:0.55rem 0.75rem;border-radius:10px;background:var(--${tcls}-bg);color:var(--${tcls}-ink);font-weight:700;font-size:0.86rem`
        },
          el('span', {}, ttitle),
          item.tier === 1 || item.tier === 2
            ? el('span', { style: 'font-size:0.8rem' }, `Rem: ${formatMoneyRange(st.remLo, st.remHi)}`)
            : el('span', { style: 'font-size:0.8rem' }, `${st.done}/${st.total}`)
        ));
      }

      if (item.category !== lastCat) {
        lastCat = item.category;
        wrap.appendChild(el('div', { class: 'cat-header' }, item.category));
      }

      const isChecked = Boolean(state.checked[item.id]);
      // Avoid duplicating the bold title at the start of item-desc
      let descRuns = item.runs || [];
      if (descRuns.length > 1) {
        const firstT = (descRuns[0].t || '').trim();
        if (firstT === item.title || firstT.replace(/[—–:\s]+$/, '') === item.title) {
          descRuns = descRuns.slice(1).map((r, idx) => idx === 0 ? { ...r, t: (r.t || '').replace(/^\s*[—–:]\s*/, '') } : r);
        }
      }
      const card = el('article', { class: 'shop-item' + (isChecked ? ' checked' : '') },
        el('label', { class: 'check-wrap' },
          el('input', {
            type: 'checkbox',
            checked: isChecked,
            'aria-label': 'Mark done: ' + item.title,
            onchange: (e) => {
              state.checked[item.id] = e.target.checked;
              saveState();
              renderShopListOnly();
            }
          })
        ),
        el('div', { class: 'item-body' },
          el('div', { class: 'item-title' }, item.title),
          el('div', { class: 'meta-strip' },
            ...item.tags.map((t) => el('span', { class: 'tag-badge ' + tagClass(t) }, t)),
            item.qty ? el('span', { class: 'tag-badge' }, 'Qty: ' + item.qty) : null,
            item.costText ? el('span', { class: 'cost-chip' }, item.costText) : null
          ),
          el('div', { class: 'item-desc' }, renderRuns(descRuns)),
          item.why ? el('div', { style: 'font-size:0.8rem;color:var(--ink-muted)' }, 'Why: ' + item.why) : null,
          el('div', { class: 'item-actions' },
            ...item.links.map((lk) => el('a', {
              class: 'buy-link',
              href: lk.url,
              target: '_blank',
              rel: 'noopener noreferrer',
              title: isOnline ? 'Open verified retailer link' : 'Offline — link opens when internet returns'
            }, lk.label + (isOnline ? ' ↗' : ' (online)'))),
            item.detailSec ? el('button', {
              type: 'button',
              class: 'guide-jump-btn',
              onclick: () => jumpToGuideSection(item.detailSec)
            }, `Guide: ${item.detailSec} →`) : null
          )
        )
      );
      wrap.appendChild(card);
    }

    // Collapsible Budget Reconciliation at bottom when viewing All
    if (sf.tier === 'all' && !q && DATA.reconciliation?.length) {
      const det = el('details', { class: 'guide-sec', style: 'margin-top:1rem' },
        el('summary', {}, '🧮 Budget Reconciliation (How Tiers Map Back to Original Guide)'),
        el('div', { class: 'guide-sec-body' },
          ...DATA.reconciliation.map((tbl) => el('div', { class: 'stack-sm' },
            el('div', { class: 'guide-h3' }, tbl.title),
            buildSimpleTable(tbl.headers, tbl.rows.map((r) => r.map((c) => [{ t: c }])), tbl.title)
          ))
        )
      );
      wrap.appendChild(det);
    }
  }

  /* ==================== VIEW 3: CRISIS MODE ==================== */
  function renderCrisisView() {
    const root = document.getElementById('view-crisis');
    root.replaceChildren();

    root.appendChild(el('div', { class: 'callout danger' },
      el('div', { class: 'row-between' },
        el('h1', { id: 'crisis-h1', style: 'font-size:1.25rem;color:var(--danger-ink)' }, '🚨 Crisis Mode — 100% Offline Toolbelt'),
        el('button', {
          type: 'button',
          class: 'btn-secondary',
          style: 'font-size:0.78rem;padding:0.3rem 0.65rem',
          onclick: () => toggleRedLight()
        }, document.documentElement.dataset.redlight === 'on' ? 'Exit Red-Light' : '🔦 Red-Light Mode')
      ),
      el('p', {}, 'Emergency hotlines, AAP pediatric dosing calculator, bleach water disinfection calculator, persistent outage safety timers, and 15-minute Go-Bag checklist.')
    ));

    // 1. 24/7 Hotlines
    root.appendChild(el('section', { class: 'card stack-sm', 'aria-labelledby': 'hotlines-h2' },
      el('h2', { id: 'hotlines-h2' }, '☎️ 24/7 Emergency & Disaster Rx Hotlines'),
      el('div', { class: 'hotline-grid' },
        ...DATA.hotlines.map((h) => el('a', {
          class: 'hotline-btn' + (h.urgent ? ' urgent' : ''),
          href: 'tel:' + h.tel
        },
          el('div', { style: 'min-inline-size:0' },
            el('div', { style: 'font-weight:700;font-size:0.88rem' }, h.name),
            el('div', { style: 'font-size:0.76rem;color:var(--ink-muted)' }, h.note)
          ),
          el('span', { class: 'hotline-num' }, h.display)
        ))
      )
    ));

    // 2. Pediatric Fever & Pain Dosing Calculator (AAP)
    const kidShortcuts = (state.medCard.members || []).filter((m) => m.weightLb && Number(m.weightLb) >= 6);
    const doseSec = el('section', { class: 'card stack-sm', 'aria-labelledby': 'dose-h2' },
      el('div', { class: 'row-between' },
        el('h2', { id: 'dose-h2' }, '🩺 Pediatric Fever & Pain Dosing Calculator (AAP)'),
        el('button', { type: 'button', class: 'guide-jump-btn', onclick: () => jumpToGuideSection('B2.4') }, 'Full Medical Guide →')
      ),
      el('p', { style: 'margin:0;font-size:0.82rem;color:var(--ink-muted)' },
        'Always dose by current weight (not age), confirm with your pediatrician, and use ONLY the syringe packaged with that exact bottle.'
      )
    );

    if (kidShortcuts.length) {
      doseSec.appendChild(el('div', { class: 'row', style: 'font-size:0.8rem' },
        el('span', { style: 'color:var(--ink-muted);font-weight:600' }, 'From My Card:'),
        ...kidShortcuts.map((k) => el('button', {
          type: 'button',
          class: 'chip',
          onclick: () => {
            state.doseWeight = Number(k.weightLb);
            const r = (k.role || '').toLowerCase();
            if (r.includes('4 mo') || r.includes('3 mo') || r.includes('5 mo')) state.doseAge = '3to5m';
            else if (r.includes('1 mo') || r.includes('2 mo') || r.includes('newborn')) state.doseAge = 'lt3m';
            else if (r.includes('mo')) state.doseAge = '6to23m';
            else state.doseAge = '2plus';
            saveState();
            renderCrisisView();
          }
        }, `${k.name} (${k.weightLb} lb)`))
      ));
    }

    // Age band chips
    const ages = [
      ['lt3m', 'Under 3 mo'],
      ['3to5m', '3–5 months'],
      ['6to23m', '6–23 months'],
      ['2plus', '2+ years']
    ];
    doseSec.appendChild(el('div', {},
      el('div', { class: 'field-label' }, '1. Child Age'),
      el('div', { class: 'chip-group' },
        ...ages.map(([val, lbl]) => el('button', {
          type: 'button',
          class: 'chip',
          'aria-pressed': String(state.doseAge === val),
          onclick: () => { state.doseAge = val; saveState(); renderCrisisView(); }
        }, lbl))
      )
    ));

    // Weight input + slider
    const wInput = el('input', {
      type: 'number',
      min: 6, max: 65, step: 1,
      value: state.doseWeight,
      'aria-label': 'Child weight in pounds',
      style: 'width:88px;text-align:center;font-weight:700;font-family:var(--font-mono);background:var(--surface-2);border:1px solid var(--border-strong);border-radius:8px;padding:0.35rem',
      oninput: (e) => {
        const v = Number(e.target.value);
        if (v >= 6 && v <= 90) { state.doseWeight = v; saveState(); updateDoseReadout(); }
      }
    });
    const wRange = el('input', {
      type: 'range',
      min: 10, max: 50, step: 1,
      value: Math.min(50, Math.max(10, state.doseWeight)),
      'aria-label': 'Slide child weight in pounds',
      style: 'flex:1;min-inline-size:160px;accent-color:var(--accent)',
      oninput: (e) => {
        state.doseWeight = Number(e.target.value);
        wInput.value = String(state.doseWeight);
        saveState();
        updateDoseReadout();
      }
    });

    doseSec.appendChild(el('div', {},
      el('div', { class: 'field-label' }, '2. Child Current Weight (lbs)'),
      el('div', { class: 'row' }, wRange, wInput, el('span', { style: 'font-weight:700' }, 'lbs'))
    ));

    const doseOut = el('div', { id: 'dose-readout' });
    doseSec.appendChild(doseOut);

    // Collapsible Bans & ER Red Flags right inside Crisis Dosing
    doseSec.appendChild(el('details', { class: 'guide-sec', style: 'margin-top:0.4rem' },
      el('summary', {}, '⛔ 9 Absolute Pediatric Bans & Immediate ER Red Flags'),
      el('div', { class: 'guide-sec-body' },
        el('div', { class: 'callout danger' },
          el('p', {}, el('strong', {}, 'NEVER GIVE CHILDREN:')),
          el('ul', { class: 'guide-list' }, ...DATA.dosing.bans.map((b) => el('li', {}, b)))
        ),
        el('div', { class: 'callout tip' },
          el('p', {}, el('strong', {}, 'CALL PEDIATRICIAN OR SEEK ER IMMEDIATELY FOR:')),
          el('ul', { class: 'guide-list' }, ...DATA.dosing.erRedFlags.map((f) => el('li', {}, f)))
        )
      )
    ));
    root.appendChild(doseSec);
    updateDoseReadout();

    // 3. Water Disinfection Calculator
    const wc = state.waterCalc;
    const waterSec = el('section', { class: 'card stack-sm', 'aria-labelledby': 'water-calc-h2' },
      el('div', { class: 'row-between' },
        el('h2', { id: 'water-calc-h2' }, '💧 Emergency Water Disinfection Calculator (EPA / CDC)'),
        el('button', { type: 'button', class: 'guide-jump-btn', onclick: () => jumpToGuideSection('A1.5') }, 'Treatment Table →')
      ),
      el('div', { class: 'form-grid' },
        el('div', { class: 'form-field' },
          el('label', { for: 'wc-gal' }, 'Water Volume (Gallons)'),
          el('input', {
            id: 'wc-gal', type: 'number', min: 1, max: 100, step: 0.5, value: wc.gallons,
            oninput: (e) => { wc.gallons = Math.max(0.5, Number(e.target.value) || 1); saveState(); updateWaterReadout(); }
          })
        ),
        el('div', { class: 'form-field' },
          el('label', { for: 'wc-str' }, 'Plain Unscented Bleach Concentration'),
          el('select', {
            id: 'wc-str',
            onchange: (e) => { wc.strength = e.target.value; saveState(); updateWaterReadout(); }
          },
            el('option', { value: '6', selected: wc.strength === '6' ? 'selected' : null }, '6% sodium hypochlorite (8 drops/gal)'),
            el('option', { value: '7.5', selected: wc.strength === '7.5' ? 'selected' : null }, '7.5% sodium hypochlorite (8 drops/gal per CDC 5–9%)'),
            el('option', { value: '8.25', selected: wc.strength === '8.25' ? 'selected' : null }, '8.25% sodium hypochlorite (6 drops/gal)')
          )
        )
      ),
      el('div', { class: 'row', style: 'font-size:0.84rem;gap:1rem' },
        el('label', { class: 'row', style: 'cursor:pointer;gap:0.35rem' },
          el('input', {
            type: 'checkbox', checked: wc.cloudy, style: 'width:18px;height:18px;accent-color:var(--accent)',
            onchange: (e) => { wc.cloudy = e.target.checked; saveState(); updateWaterReadout(); }
          }),
          'Cloudy or cold water (2× drops)'
        ),
        el('label', { class: 'row', style: 'cursor:pointer;gap:0.35rem' },
          el('input', {
            type: 'checkbox', checked: wc.highAlt, style: 'width:18px;height:18px;accent-color:var(--accent)',
            onchange: (e) => { wc.highAlt = e.target.checked; saveState(); updateWaterReadout(); }
          }),
          'Altitude > 5,000 ft (3-min boil)'
        )
      ),
      el('div', { id: 'water-readout' })
    );
    root.appendChild(waterSec);
    updateWaterReadout();

    // 4. Persistent Outage Safety Timers
    const presets = [
      ['Fridge Closed Limit', 4 * 3600, '4 hr (FoodSafety.gov)'],
      ['RTF Formula Open', 2 * 3600, '2 hr unrefrigerated'],
      ['RTF Feed Started', 1 * 3600, '1 hr discard timer'],
      ['Breast Milk Room Temp', 4 * 3600, '4 hr (≤77°F, CDC)'],
      ['Breast Milk Cooler', 24 * 3600, '24 hr w/ frozen packs'],
      ['Bleach Wait', 30 * 60, '30 min disinfection'],
      ['Bleach Repeat Dose', 15 * 60, '15 min if no faint odor'],
      ['ClO₂ Tablet Wait', 4 * 3600, '4 hr out of sunlight'],
      ['Bottle Boil Sanitize', 5 * 60, '5 min daily boil'],
      ['Water Boil (1 min)', 60, 'Rolling boil <5,000 ft'],
      ['Water Boil (3 min)', 180, 'Rolling boil >5,000 ft']
    ];

    root.appendChild(el('section', { class: 'card stack-sm', 'aria-labelledby': 'timers-h2' },
      el('h2', { id: 'timers-h2' }, '⏱️ Persistent Outage Safety Timers'),
      el('p', { style: 'margin:0;font-size:0.8rem;color:var(--ink-muted)' }, 'Saved by wall-clock timestamp — keeps accurate time even if you close the app or lock your phone.'),
      el('div', { id: 'active-timers', class: 'stack-sm' }),
      el('div', { class: 'timer-grid' },
        ...presets.map(([lbl, sec, sub]) => el('button', {
          type: 'button',
          class: 'timer-preset',
          onclick: () => startTimer(lbl, sec)
        },
          el('strong', { style: 'font-size:0.82rem' }, lbl),
          el('span', { style: 'font-size:0.74rem;color:var(--ink-muted)' }, sub)
        ))
      )
    ));
    renderActiveTimers();

    // 5. 15-Minute Evacuation Go-Bag Checklists
    const buildGobagGroup = (key, title, list) => {
      const done = list.filter((_, i) => state.gobagChecked[`${key}-${i}`]).length;
      return el('details', { class: 'guide-sec' },
        el('summary', {}, `${title} (${done}/${list.length})`),
        el('div', { class: 'guide-sec-body' },
          ...list.map((txt, i) => {
            const cid = `${key}-${i}`;
            const ck = Boolean(state.gobagChecked[cid]);
            return el('label', { class: 'row', style: 'align-items:flex-start;gap:0.55rem;cursor:pointer;padding:0.2rem 0' },
              el('input', {
                type: 'checkbox',
                checked: ck,
                style: 'width:20px;height:20px;margin-top:2px;flex-shrink:0;accent-color:var(--accent)',
                onchange: (e) => {
                  state.gobagChecked[cid] = e.target.checked;
                  saveState();
                  renderCrisisView();
                }
              }),
              el('span', { style: ck ? 'text-decoration:line-through;color:var(--ink-muted)' : '' }, txt)
            );
          })
        )
      );
    };

    root.appendChild(el('section', { class: 'card stack-sm', 'aria-labelledby': 'gobag-h2' },
      el('div', { class: 'row-between' },
        el('h2', { id: 'gobag-h2' }, '🎒 15-Minute Evacuation Go-Bag Checklists'),
        el('button', { type: 'button', class: 'guide-jump-btn', onclick: () => jumpToGuideSection('C4') }, 'Full Go-Bag Guide →')
      ),
      buildGobagGroup('lastMinute', '⚡ Last-Minute Grab List (CAL FIRE Six P\'s)', DATA.gobag.lastMinute),
      buildGobagGroup('backpack', '🎒 Pre-Packed Backpack', DATA.gobag.backpack),
      buildGobagGroup('carTote', '🚗 Pre-Packed Car Tote', DATA.gobag.carTote)
    ));
  }

  function updateDoseReadout() {
    const out = document.getElementById('dose-readout');
    if (!out) return;
    out.replaceChildren();

    const w = Number(state.doseWeight) || 0;
    const age = state.doseAge;

    if (age === 'lt3m') {
      out.appendChild(el('div', { class: 'callout danger' },
        el('p', {}, el('strong', {}, '🚨 STOP — INFANT UNDER 3 MONTHS: '),
          'ANY rectal temperature ≥100.4°F (38.0°C) is an urgent medical emergency. Call your pediatrician or go to the ER immediately — DO NOT give fever medicine beforehand (it can mask symptoms).')
      ));
      return;
    }

    const band = DATA.dosing.bands.find((b) => w >= b.minLb && w <= b.maxLb);
    if (!band) {
      out.appendChild(el('div', { class: 'callout tip' },
        el('p', {}, w < 12
          ? 'Weight is under 12 lbs — call your pediatrician for an exact mL dose.'
          : 'Weight is 48+ lbs — check the package label weight chart or consult your pediatrician for children 48–95+ lbs.')
      ));
      return;
    }

    const ibuBlocked = (age === '3to5m');
    const acetCaution = (age === '3to5m' || age === '6to23m')
      ? 'Under age 2: confirm dose with pediatrician. Every 4+ hrs (max 5 doses / 24h).'
      : 'Every 4+ hours as needed (max 5 doses in 24 hours).';

    out.appendChild(el('div', { class: 'dose-results' },
      el('div', { class: 'dose-box safe' },
        el('div', { style: 'font-size:0.76rem;font-weight:700' }, 'Acetaminophen Liquid'),
        el('div', { style: 'font-size:0.74rem;color:var(--ink-muted)' }, 'US Standard: 160 mg / 5 mL'),
        el('div', { class: 'dose-big' }, band.acet),
        el('div', { style: 'font-size:0.74rem' }, `Band ${band.label} · ${acetCaution}`)
      ),
      el('div', { class: 'dose-box ' + (ibuBlocked ? 'blocked' : 'safe') },
        el('div', { style: 'font-size:0.76rem;font-weight:700' }, "Infants' Ibuprofen Drops"),
        el('div', { style: 'font-size:0.74rem;color:var(--ink-muted)' }, 'Concentrated: 50 mg / 1.25 mL'),
        el('div', { class: 'dose-big' }, ibuBlocked ? 'DO NOT GIVE' : band.ibuInfant),
        el('div', { style: 'font-size:0.74rem' }, ibuBlocked
          ? '⛔ NEVER give ibuprofen under 6 months.'
          : `Band ${band.label} · Every 6–8 hrs (≥6 mo ONLY). Double-check concentration!`)
      ),
      el('div', { class: 'dose-box ' + (ibuBlocked ? 'blocked' : 'safe') },
        el('div', { style: 'font-size:0.76rem;font-weight:700' }, "Children's Ibuprofen Liquid"),
        el('div', { style: 'font-size:0.74rem;color:var(--ink-muted)' }, 'Suspension: 100 mg / 5 mL'),
        el('div', { class: 'dose-big' }, ibuBlocked ? 'DO NOT GIVE' : band.ibuChild),
        el('div', { style: 'font-size:0.74rem' }, ibuBlocked
          ? '⛔ NEVER give ibuprofen under 6 months.'
          : `Band ${band.label} · Every 6–8 hrs (≥6 mo ONLY). Different strength than Infants' drops!`)
      )
    ));
  }

  function updateWaterReadout() {
    const out = document.getElementById('water-readout');
    if (!out) return;
    out.replaceChildren();
    const wc = state.waterCalc;
    const perGal = wc.strength === '8.25' ? 6 : 8;
    const mult = wc.cloudy ? 2 : 1;
    const drops = Math.round(wc.gallons * perGal * mult);
    const boilMin = wc.highAlt ? 3 : 1;

    out.appendChild(el('div', { class: 'callout info' },
      el('div', { class: 'row-between' },
        el('div', {},
          el('div', { style: 'font-weight:800;font-size:1.05rem;font-family:var(--font-mono)' },
            `${drops} drops of ${wc.strength}% unscented bleach`
          ),
          el('div', { style: 'font-size:0.8rem' },
            `For ${wc.gallons} gal (${wc.cloudy ? 'cloudy/cold — 2× dose' : 'clear'}). Stir & wait 30 min; if no faint chlorine odor, repeat dose + wait 15 more min. ` +
            `Rolling boil alternative: ${boilMin} full min (${wc.highAlt ? '>5,000 ft' : '<5,000 ft'}).`
          )
        ),
        el('button', {
          type: 'button',
          class: 'btn-primary',
          style: 'font-size:0.8rem',
          onclick: () => startTimer(`Bleach Wait (${wc.gallons} gal)`, 30 * 60)
        }, 'Start 30m Timer')
      ),
      el('p', { style: 'font-size:0.78rem;color:var(--danger-ink);margin-top:0.35rem' },
        '⚠️ Plain unscented sodium hypochlorite ONLY (no splashless/scented; 1-yr shelf life). Bleach does NOT kill Cryptosporidium — filter via Sawyer Squeeze first for questionable water. For infant formula (<6 mo): RTF → sealed bottled → rolling boil → chemical last resort.'
      )
    ));
  }

  /* ==================== PERSISTENT TIMERS ==================== */
  function startTimer(label, seconds) {
    const id = 'tm-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
    state.timers.unshift({ id, label, endAt: Date.now() + seconds * 1000, totalSec: seconds, alerted: false });
    saveState();
    renderActiveTimers();
    ensureTimerLoop();
    showToast(`Started timer: ${label}`);
  }

  function removeTimer(id) {
    state.timers = state.timers.filter((t) => t.id !== id);
    saveState();
    renderActiveTimers();
  }

  function chimeAlert() {
    try {
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = 660;
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
      osc.start();
      osc.stop(ctx.currentTime + 0.45);
    } catch {}
  }

  function formatCountdown(ms) {
    if (ms <= 0) return '00:00';
    const total = Math.ceil(ms / 1000);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }

  function renderActiveTimers() {
    const box = document.getElementById('active-timers');
    if (!box) return;
    box.replaceChildren();
    const now = Date.now();
    let changed = false;
    for (const tm of state.timers) {
      const rem = tm.endAt - now;
      const done = rem <= 0;
      if (done && !tm.alerted) {
        tm.alerted = true;
        changed = true;
        chimeAlert();
        showToast(`Timer complete: ${tm.label}`);
      }
      box.appendChild(el('div', { class: 'timer-active-card' + (done ? ' done' : '') },
        el('div', {},
          el('div', { style: 'font-weight:700;font-size:0.86rem' }, tm.label),
          el('div', { style: 'font-size:0.74rem' }, done ? 'TIME UP — Check immediately' : `Ends at ${new Date(tm.endAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`)
        ),
        el('div', { class: 'row' },
          el('span', { class: 'timer-clock' }, done ? 'DONE' : formatCountdown(rem)),
          el('button', {
            type: 'button',
            class: 'btn-secondary',
            style: 'padding:0.25rem 0.55rem;min-block-size:32px;font-size:0.78rem',
            onclick: () => removeTimer(tm.id)
          }, 'Dismiss')
        )
      ));
    }
    if (changed) saveState();
  }

  function ensureTimerLoop() {
    if (timerInterval) return;
    timerInterval = setInterval(() => {
      if (state.timers.length && state.view === 'crisis') {
        renderActiveTimers();
      } else if (state.timers.length) {
        const now = Date.now();
        for (const tm of state.timers) {
          if (tm.endAt <= now && !tm.alerted) {
            tm.alerted = true;
            saveState();
            chimeAlert();
            showToast(`Timer done: ${tm.label}`);
          }
        }
      }
    }, 1000);
  }

  /* ==================== VIEW 4: FULL OFFLINE GUIDES (APPENDICES A-D) ==================== */
  function buildSimpleTable(headers, rowsRuns, captionText) {
    const tbl = el('table', {},
      el('caption', { class: 'sr-only' }, captionText || 'Reference table'),
      el('thead', {},
        el('tr', {}, ...headers.map((h) => el('th', { scope: 'col' }, h)))
      ),
      el('tbody', {},
        ...rowsRuns.map((row) => el('tr', {},
          ...row.map((cellSegs, ci) => el(ci === 0 ? 'th' : 'td', ci === 0 ? { scope: 'row' } : {}, renderRuns(cellSegs)))
        ))
      )
    );
    return el('div', { class: 'table-wrapper', tabindex: '0', role: 'region', 'aria-label': captionText || 'Reference table' }, tbl);
  }

  function renderBlock(block, secId, idx) {
    if (block.type === 'h3') {
      return el('h3', { class: 'guide-h3', id: block.id ? 'guide-anchor-' + block.id : null }, block.text);
    }
    if (block.type === 'p') {
      return el('p', { style: 'margin:0.15rem 0' }, renderRuns(block.runs));
    }
    if (block.type === 'callout') {
      return el('div', { class: 'callout ' + (block.kind || 'info') },
        ...block.lines.map((ln) => el('p', { style: ln.sub ? 'margin-left:0.75rem' : null }, renderRuns(ln.runs)))
      );
    }
    if (block.type === 'table') {
      return buildSimpleTable(block.headers, block.rows, `${secId} table ${idx + 1}`);
    }
    if (block.type === 'check') {
      const ckKey = `${secId}-${idx}`;
      const isCk = Boolean(state.ritualChecked[ckKey]);
      return el('label', { class: 'row', style: 'align-items:flex-start;gap:0.5rem;cursor:pointer;padding:0.15rem 0' },
        el('input', {
          type: 'checkbox',
          checked: isCk,
          style: 'width:19px;height:19px;margin-top:2px;flex-shrink:0;accent-color:var(--accent)',
          onchange: (e) => {
            state.ritualChecked[ckKey] = e.target.checked;
            saveState();
            renderGuidesBody();
          }
        }),
        el('span', { style: isCk ? 'text-decoration:line-through;color:var(--ink-muted)' : '' }, renderRuns(block.runs))
      );
    }
    return null;
  }

  function renderSectionBlocks(blocks, secId) {
    const frag = document.createDocumentFragment();
    let curList = null;
    const flushList = () => {
      if (curList) { frag.appendChild(curList); curList = null; }
    };
    blocks.forEach((b, i) => {
      if (b.type === 'li') {
        if (!curList) curList = el('ul', { class: 'guide-list' });
        curList.appendChild(el('li', { class: b.sub ? 'guide-sub' : null }, renderRuns(b.runs)));
      } else {
        flushList();
        const node = renderBlock(b, secId, i);
        if (node) frag.appendChild(node);
      }
    });
    flushList();
    return frag;
  }

  function blockPlainText(b) {
    if (b.text) return b.text;
    if (b.runs) return b.runs.map((r) => r.t).join('');
    if (b.lines) return b.lines.map((l) => l.runs.map((r) => r.t).join('')).join(' ');
    if (b.rows) return (b.headers || []).join(' ') + ' ' + b.rows.map((r) => r.map((c) => c.map((s) => s.t).join('')).join(' ')).join(' ');
    return '';
  }

  function renderGuidesView() {
    const root = document.getElementById('view-guides');
    root.replaceChildren();

    const searchInput = el('input', {
      type: 'search',
      class: 'search-input',
      placeholder: 'Search ALL 4 appendices offline (e.g. bleach, Tesla 16V, BPC 4064, eczema, Kiwix)…',
      'aria-label': 'Search all offline reference guides',
      value: state.guideQuery,
      oninput: (e) => {
        state.guideQuery = e.target.value;
        saveState();
        renderGuidesBody();
      }
    });

    root.appendChild(el('div', { class: 'sticky-controls stack-sm' },
      el('div', { class: 'row-between' },
        el('h1', { id: 'guides-h1', style: 'font-size:1.25rem' }, 'Offline Reference Guides'),
        el('button', {
          type: 'button',
          id: 'btn-toggle-all-guides',
          class: 'btn-secondary',
          style: 'font-size:0.78rem;padding:0.3rem 0.65rem',
          'aria-expanded': 'false',
          onclick: (e) => {
            const btn = e.currentTarget;
            const expand = btn.getAttribute('aria-expanded') !== 'true';
            document.querySelectorAll('#guides-body details.guide-sec').forEach((d) => { d.open = expand; });
            btn.setAttribute('aria-expanded', String(expand));
            btn.textContent = expand ? 'Collapse All' : 'Expand All';
          }
        }, 'Expand All')
      ),
      el('div', { class: 'tier-tabs-scroll', role: 'group', 'aria-label': 'Select Appendix' },
        ...DATA.appendices.map((a) => el('button', {
          type: 'button',
          class: 'tier-filter-btn',
          'aria-pressed': String(state.guideTab === a.key && !state.guideQuery.trim()),
          onclick: () => {
            state.guideTab = a.key;
            state.guideQuery = '';
            saveState();
            renderGuidesView();
          }
        }, `${a.emoji} ${a.key}: ${a.title}`))
      ),
      searchInput
    ));

    root.appendChild(el('div', { id: 'guides-body', class: 'stack-sm' }));
    renderGuidesBody();
  }

  function renderGuidesBody() {
    const body = document.getElementById('guides-body');
    if (!body) return;
    body.replaceChildren();
    const q = (state.guideQuery || '').trim().toLowerCase();

    if (q) {
      // Cross-appendix instant offline multi-word search!
      const tokens = q.split(/\s+/).filter(Boolean);
      let matches = 0;
      for (const app of DATA.appendices) {
        for (const sec of app.sections) {
          const text = (sec.title + ' ' + sec.blocks.map(blockPlainText).join(' ')).toLowerCase();
          if (tokens.every((tok) => text.includes(tok))) {
            matches++;
            body.appendChild(el('details', { class: 'guide-sec', id: 'guide-sec-' + sec.id, open: true },
              el('summary', {}, `${app.emoji} ${sec.title}`),
              el('div', { class: 'guide-sec-body' }, renderSectionBlocks(sec.blocks, sec.id))
            ));
          }
        }
      }
      if (!matches) {
        body.appendChild(el('div', { class: 'callout info' },
          el('p', {}, `No guide sections matched "${state.guideQuery}". Try shorter keywords like "water", "ibuprofen", "HEPA", "V2L", or "bleach".`)
        ));
      }
      return;
    }

    const active = DATA.appendices.find((a) => a.key === state.guideTab) || DATA.appendices[0];

    if (active.intro && active.intro.length) {
      const introCard = el('div', { class: 'stack-sm' }, renderSectionBlocks(active.intro, active.key + '-intro'));
      body.appendChild(introCard);
    }

    // Special DST / Kid Growth stamp bar on Appendix D
    if (active.key === 'D') {
      body.appendChild(el('div', { class: 'callout ok row-between' },
        el('div', {},
          el('strong', {}, 'Maintenance Tracker: '),
          `DST Check: ${state.ritualLastDone.dst || 'Not logged yet'} · Kid Growth Check: ${state.ritualLastDone.kidGrowth || 'Not logged yet'}`
        ),
        el('div', { class: 'row' },
          el('button', {
            type: 'button', class: 'btn-secondary', style: 'font-size:0.78rem;padding:0.3rem 0.6rem',
            onclick: () => {
              state.ritualLastDone.dst = new Date().toLocaleDateString();
              saveState(); renderGuidesBody(); showToast('Logged DST Maintenance check!');
            }
          }, 'Log DST Done'),
          el('button', {
            type: 'button', class: 'btn-secondary', style: 'font-size:0.78rem;padding:0.3rem 0.6rem',
            onclick: () => {
              state.ritualLastDone.kidGrowth = new Date().toLocaleDateString();
              saveState(); renderGuidesBody(); showToast('Logged Kid Growth check!');
            }
          }, 'Log Kid Check')
        )
      ));
    }

    active.sections.forEach((sec, idx) => {
      body.appendChild(el('details', { class: 'guide-sec', id: 'guide-sec-' + sec.id, open: idx === 0 },
        el('summary', {}, sec.title),
        el('div', { class: 'guide-sec-body' },
          renderSectionBlocks(sec.blocks, sec.id),
          el('div', { style: 'margin-top:0.5rem;padding-top:0.5rem;border-top:1px solid var(--border)' },
            el('button', { type: 'button', class: 'guide-jump-btn', onclick: () => setView('shop') }, '↩ Back to Shopping List')
          )
        )
      ));
    });
  }

  /* ==================== VIEW 5: PRIVATE ON-DEVICE MED & EMERGENCY CARD ==================== */
  function renderCardView() {
    const root = document.getElementById('view-card');
    root.replaceChildren();
    const mc = state.medCard;

    root.appendChild(el('div', { class: 'hero-card stack-sm' },
      el('div', { class: 'row-between' },
        el('h1', { id: 'card-h1' }, '🪪 My Offline Medication & Meetup Card'),
        el('div', { class: 'row no-print' },
          el('button', { type: 'button', class: 'btn-primary', style: 'font-size:0.82rem', onclick: () => window.print() }, '🖨️ Print / Save PDF')
        )
      ),
      el('div', { class: 'callout ok' },
        el('p', {}, el('strong', {}, '100% Private & On-Device: '), 'Everything you enter here stays strictly in this phone\'s local storage. Nothing is ever uploaded to any server. Update child weights every 3 months so Crisis Mode dosing stays current.')
      )
    ));

    // Family Members
    const memSec = el('section', { class: 'card stack' },
      el('div', { class: 'row-between' },
        el('h2', {}, 'Household Members, Weights & Medications'),
        el('button', {
          type: 'button', class: 'btn-secondary no-print', style: 'font-size:0.8rem',
          onclick: () => {
            mc.members.push({ id: 'm' + Date.now(), name: 'New Member', role: '', weightLb: '', allergies: '', meds: '', tetanus: '', coldChain: '' });
            saveState(); renderCardView();
          }
        }, '+ Add Person')
      )
    );

    mc.members.forEach((m, idx) => {
      const bindField = (key, label, placeholder, type = 'text') => el('div', { class: 'form-field' },
        el('label', {}, label),
        el('input', {
          type,
          value: m[key] || '',
          placeholder,
          oninput: (e) => { m[key] = e.target.value; saveState(); }
        })
      );

      const hasKidWeight = m.weightLb && Number(m.weightLb) >= 12 && Number(m.weightLb) <= 65;

      memSec.appendChild(el('div', { style: 'border:1px solid var(--border);border-radius:10px;padding:0.8rem;background:var(--surface-2)' },
        el('div', { class: 'row-between', style: 'margin-bottom:0.55rem' },
          el('strong', {}, m.name || `Member ${idx + 1}`),
          el('div', { class: 'row no-print' },
            hasKidWeight ? el('button', {
              type: 'button', class: 'guide-jump-btn',
              onclick: () => {
                state.doseWeight = Number(m.weightLb);
                saveState(); setView('crisis');
              }
            }, `Dose Calc (${m.weightLb} lb) →`) : null,
            mc.members.length > 1 ? el('button', {
              type: 'button', class: 'btn-danger', style: 'padding:0.2rem 0.55rem;min-block-size:30px;font-size:0.75rem',
              onclick: () => { mc.members.splice(idx, 1); saveState(); renderCardView(); }
            }, 'Remove') : null
          )
        ),
        el('div', { class: 'form-grid' },
          bindField('name', 'Name', 'e.g. Maya'),
          bindField('role', 'Role / Age', 'e.g. Toddler (2.5 yr)'),
          bindField('weightLb', 'Current Weight (lbs — for dosing)', 'e.g. 28', 'number'),
          bindField('tetanus', 'Last Tetanus Shot Date', 'e.g. 2024-06 (5-yr dirty-wound rule)'),
          bindField('allergies', 'Drug / Food Allergies & Reactions', 'e.g. Neomycin, Penicillin'),
          bindField('coldChain', 'Cold-Chain Med Room-Temp Limit', 'e.g. Insulin 59–86°F ≤28d; Dupixent ≤77°F ≤14d')
        ),
        el('div', { class: 'form-field', style: 'margin-top:0.55rem' },
          el('label', {}, 'Daily Prescriptions, Strengths & Doses'),
          el('textarea', {
            value: m.meds || '',
            placeholder: 'Generic + brand name, strength, dose schedule, Rx number…',
            oninput: (e) => { m.meds = e.target.value; saveState(); }
          })
        )
      ));
    });
    root.appendChild(memSec);

    // Key Contacts & 3-Tier Meetup Plan
    const bindMc = (key, label, placeholder) => el('div', { class: 'form-field' },
      el('label', {}, label),
      el('input', {
        type: 'text',
        value: mc[key] || '',
        placeholder,
        oninput: (e) => { mc[key] = e.target.value; saveState(); }
      })
    );

    root.appendChild(el('section', { class: 'card stack-sm' },
      el('h2', {}, 'Doctors, Insurance & 3-Tier Family Meetup Plan'),
      el('div', { class: 'form-grid' },
        bindMc('pediatrician', 'Pediatrician Name & Phone', 'Dr. Name — (xxx) xxx-xxxx'),
        bindMc('obDoctor', 'Adult PCP / OB-GYN Phone', 'Clinic — (xxx) xxx-xxxx'),
        bindMc('pharmacy', 'Primary Pharmacy & Phone', 'Pharmacy address & phone'),
        bindMc('insurance', 'Health Insurance ID / BIN / PCN', 'Plan name, Member ID, Rx BIN/PCN'),
        bindMc('outOfStateContact', 'Out-of-State Check-In Contact', 'Name & cell (local lines congest first)'),
        bindMc('meetupHome', 'Tier 1 Meetup (Right Outside Home)', 'e.g. Mailbox across street'),
        bindMc('meetupNeighborhood', 'Tier 2 Meetup (Neighborhood)', 'e.g. Elementary school north field'),
        bindMc('meetupOutOfArea', 'Tier 3 Meetup (Out-of-Area Evacuation)', 'e.g. Relative\'s address / town')
      )
    ));
  }

  /* ==================== THEME, RED-LIGHT & DIALOGS ==================== */
  function applyTheme(val) {
    const meta = document.querySelector('meta[name="color-scheme"]');
    try {
      if (val === 'light' || val === 'dark') {
        localStorage.setItem('prep_color_scheme', val);
        if (meta) meta.content = val;
      } else {
        localStorage.removeItem('prep_color_scheme');
        if (meta) meta.content = 'light dark';
      }
    } catch {
      if (meta) meta.content = (val === 'light' || val === 'dark') ? val : 'light dark';
    }
    syncThemeUI();
  }

  function syncThemeUI() {
    let cur = 'system';
    try { cur = localStorage.getItem('prep_color_scheme') || 'system'; } catch {}
    document.querySelectorAll('#theme-controls [data-theme-val]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.themeVal === cur));
    });
    const rl = document.documentElement.dataset.redlight === 'on';
    const topBtn = document.getElementById('btn-redlight');
    if (topBtn) topBtn.setAttribute('aria-pressed', String(rl));
    const chk = document.getElementById('chk-redlight-modal');
    if (chk) chk.checked = rl;
  }

  function toggleRedLight(forceVal) {
    const next = forceVal !== undefined ? Boolean(forceVal) : document.documentElement.dataset.redlight !== 'on';
    if (next) document.documentElement.dataset.redlight = 'on';
    else delete document.documentElement.dataset.redlight;
    try {
      if (next) localStorage.setItem('prep_redlight', 'on');
      else localStorage.removeItem('prep_redlight');
    } catch {}
    syncThemeUI();
    showToast(next ? 'OLED Red-Light Blackout Mode ON' : 'Red-Light Mode OFF');
  }

  /* ==================== SERVICE WORKER & OFFLINE STATUS ==================== */
  function updateNetworkIndicator(swReady = null) {
    const dot = document.getElementById('offline-dot');
    const lbl = document.getElementById('offline-label');
    if (!dot || !lbl) return;
    const isStandaloneFile = window.location.protocol === 'file:' || window.location.protocol === 'about:' || window.location.protocol === 'blob:';
    if (!navigator.onLine) {
      dot.className = 'status-dot offline';
      lbl.textContent = 'Offline Mode — Full App Active';
    } else if (isStandaloneFile) {
      dot.className = 'status-dot';
      lbl.textContent = 'Offline Standalone Ready';
    } else if (swReady === true || (navigator.serviceWorker && navigator.serviceWorker.controller)) {
      dot.className = 'status-dot';
      lbl.textContent = 'Offline Ready (Cached)';
    } else {
      dot.className = 'status-dot uncached';
      lbl.textContent = 'Caching for offline…';
    }
  }

  function initServiceWorker() {
    const inst = document.getElementById('install-instructions');
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (inst) {
      inst.textContent = isIOS
        ? 'On iPhone / iPad (Safari): tap the Share button (square with up-arrow) → "Add to Home Screen" → Add. Open it once while online so Safari caches all offline data.'
        : 'On Android (Chrome): tap "Install App Now" below or tap ⋮ Menu → "Install app" / "Add to Home screen". On iPhone (Safari): Share → "Add to Home Screen".';
    }

    if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').then((reg) => {
        if (reg.active) updateNetworkIndicator(true);
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (nw) nw.addEventListener('statechange', () => {
            if (nw.state === 'activated') updateNetworkIndicator(true);
          });
        });
      }).catch(() => updateNetworkIndicator(false));
      navigator.serviceWorker.ready.then(() => updateNetworkIndicator(true));
    } else {
      updateNetworkIndicator(false);
    }

    window.addEventListener('online', () => updateNetworkIndicator());
    window.addEventListener('offline', () => { updateNetworkIndicator(); showToast('You are offline — full app remains available'); });

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      const btn = document.getElementById('btn-pwa-install');
      if (btn) btn.hidden = false;
    });
  }

  function verifyOfflineCache() {
    const out = document.getElementById('cache-verify-out');
    if (!out) return;
    if (window.location.protocol === 'file:' || window.location.protocol === 'about:' || window.location.protocol === 'blob:') {
      out.textContent = '✓ Running as a self-contained single-file offline app — zero network needed.';
      return;
    }
    if (!navigator.serviceWorker || !navigator.serviceWorker.controller) {
      out.textContent = 'Service Worker is initializing. Reload once while online, then test in Airplane Mode.';
      return;
    }
    const ch = new MessageChannel();
    ch.port1.onmessage = (ev) => {
      const d = ev.data || {};
      out.textContent = d.ok
        ? `✓ Verified: ${d.count} app assets cached locally (${d.cacheName}). Safe to test in Airplane Mode!`
        : `Caching in progress (${d.count || 0}/${d.expected || 11} assets). Reload once while online.`;
    };
    navigator.serviceWorker.controller.postMessage({ type: 'VERIFY_CACHE' }, [ch.port2]);
  }

  /* ==================== BACKUP EXPORT / IMPORT ==================== */
  function exportBackup() {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), app: 'outage-prep-kit', state }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `outage-prep-kit-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Backup JSON downloaded');
  }

  function importBackup(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const nextState = parsed.state || parsed;
        if (!nextState || typeof nextState !== 'object') throw new Error('Invalid format');
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
        state = loadState();
        renderActiveView();
        showToast('Backup restored successfully!');
      } catch {
        showToast('Could not read backup file (invalid JSON)');
      }
    };
    reader.readAsText(file);
  }

  /* ==================== BOOTSTRAP ==================== */
  function init() {
    // Wire nav buttons
    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => setView(btn.dataset.nav));
    });

    // Red-light button
    document.getElementById('btn-redlight')?.addEventListener('click', () => toggleRedLight());
    document.getElementById('chk-redlight-modal')?.addEventListener('change', (e) => toggleRedLight(e.target.checked));

    // Settings dialog
    const settingsDlg = document.getElementById('settings-dialog');
    const resetDlg = document.getElementById('confirm-reset-dialog');
    document.getElementById('btn-settings')?.addEventListener('click', () => {
      syncThemeUI();
      settingsDlg?.showModal();
    });

    // Safari fallback for closedby="any" (per Modern Web Guidance dialog guide)
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e, d) => {
        const r = d.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      document.querySelectorAll('dialog[closedby="any"]').forEach((d) => {
        let downOut = false;
        d.addEventListener('pointerdown', (e) => { downOut = outside(e, d); });
        d.addEventListener('pointerup', (e) => { if (downOut && outside(e, d)) d.close(); });
      });
    }

    // Theme 3-state controls
    document.querySelectorAll('#theme-controls [data-theme-val]').forEach((b) => {
      b.addEventListener('click', () => applyTheme(b.dataset.themeVal));
    });
    window.addEventListener('storage', (e) => {
      if (e.key === 'prep_color_scheme' || e.key === 'prep_redlight') syncThemeUI();
    });

    // PWA Install & Cache Verify
    document.getElementById('btn-pwa-install')?.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      const res = await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      document.getElementById('btn-pwa-install').hidden = true;
      if (res.outcome === 'accepted') showToast('App installed to your home screen!');
    });
    document.getElementById('btn-verify-cache')?.addEventListener('click', verifyOfflineCache);

    // Export / Import
    document.getElementById('btn-export-json')?.addEventListener('click', exportBackup);
    document.getElementById('input-import-json')?.addEventListener('change', (e) => {
      importBackup(e.target.files?.[0]);
      e.target.value = '';
    });

    // Companion Google Doc link
    const gdocLink = document.getElementById('link-gdoc');
    if (gdocLink && DATA.googleDocUrl) gdocLink.href = DATA.googleDocUrl;

    // Reset confirmation modal
    document.getElementById('btn-open-reset')?.addEventListener('click', () => {
      settingsDlg?.close();
      resetDlg?.showModal();
    });
    resetDlg?.addEventListener('close', () => {
      const rv = resetDlg.returnValue;
      resetDlg.returnValue = '';
      if (rv === 'confirm') {
        try { localStorage.removeItem(STORAGE_KEY); } catch {}
        state = structuredClone(DEFAULT_STATE);
        renderActiveView();
        showToast('All device data cleared');
      }
    });

    // Initial route from hash
    const hash = (window.location.hash || '').replace(/^#/, '').toLowerCase();
    const initialView = ['start', 'shop', 'crisis', 'guides', 'card'].includes(hash) ? hash : state.view;
    syncThemeUI();
    initServiceWorker();
    ensureTimerLoop();
    setView(initialView, true);

    window.addEventListener('hashchange', () => {
      const h = (window.location.hash || '').replace(/^#/, '').toLowerCase();
      if (['start', 'shop', 'crisis', 'guides', 'card'].includes(h) && h !== state.view) {
        setView(h, true);
      }
    });
  }

  init();
})();
