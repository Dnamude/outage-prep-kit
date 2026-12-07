/* Emergency & Cyber Outage Prep Kit — Offline-First App Engine (v2 UI)
   Zero external runtime dependencies; zero unsafe innerHTML; all user & API text rendered via textContent/DOM nodes.
   Depends on: data.js (PREP_DATA), state-engine.js (PrepState), local-intel.js (PrepIntel), kit-extras.js (PREP_EXTRAS), shop-builder.js (PREP_SHOP_BUILDER). */
(() => {
  'use strict';

  const DATA = window.PREP_DATA;
  const S = window.PrepState;
  const I = window.PrepIntel;
  const X = window.PREP_EXTRAS || {};
  const B = window.PREP_SHOP_BUILDER || {};
  if (!DATA || !S || !I) return;

  let state = S.loadState();
  let intel = I.loadIntel();
  let storageReadiness = null;
  let deferredInstallPrompt = null;
  let timerInterval = null;
  let toastTimer = null;
  let zipAbortController = null;
  let zipProgressLog = [];
  let pendingPresetId = null;
  let showAllAlerts = false;
  let showPresetChooser = false;
  let showCustomDuration = false;
  let crisisIntelFilter = 'all';
  let activeMemberId = null;
  let activePetId = null;
  let customItemCtx = { mode: 'shop', id: null };
  const openPlaybooks = new Set();
  let shutoffPhotos = {};
  const photoUrls = new Map();
  let activePhotoSlot = null;
  let printCleanupTimer = null;
  let reopenShopBuilderAfterPrint = false;
  let activeBuyTab = 'pick';
  let buySearchQuery = '';
  let buyHideOwned = true;
  const openBuyBuckets = new Set();
  let buyCatalogCache = null;
  let lastBuyCopyMsg = '';
  const copyStatusTimers = new WeakMap();

  const getP = () => S.deriveProfile(state, intel, S.todayISO());
  const getReadinessEnv = () => (storageReadiness
    ? { persisted: storageReadiness.persisted, iosNonStandalone: storageReadiness.iosNonStandalone }
    : { persisted: null, iosNonStandalone: S.envInfo().iosNonStandalone });

  function persist(immediate = false) {
    if (immediate) {
      S.flushSave();
      S.saveState(state);
    } else {
      S.scheduleSave(state);
    }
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
      else if (k === 'disabled') node.disabled = Boolean(v);
      else if (k === 'selected') node.selected = Boolean(v);
      else if (k === 'value') node.value = String(v);
      else if (k === 'hidden') node.hidden = Boolean(v);
      else if (k === 'open') node.open = Boolean(v);
      else node.setAttribute(k, String(v));
    }
    for (const child of children.flat(Infinity)) {
      if (child === null || child === undefined || child === false) continue;
      node.appendChild(typeof child === 'string' || typeof child === 'number'
        ? document.createTextNode(String(child))
        : child);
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
        frag.appendChild(el('button', {
          type: 'button',
          class: 'guide-jump-btn',
          style: 'padding:0.1rem 0.4rem;min-block-size:24px;font-size:0.8em;vertical-align:baseline',
          onclick: () => jumpToGuideSection(seg.sec)
        }, txt));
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

  /* ==================== ACCESSIBLE FORM BUILDERS ==================== */
  let fieldSeq = 0;
  function nextId(prefix) { return `${prefix}-${++fieldSeq}`; }

  function makeField({ id, label, type = 'text', value = '', placeholder = '', hint = '', error = '', list = null, attrs = {}, oninput, onchange }) {
    const fid = id || nextId('fld');
    const hintId = hint ? `${fid}-hint` : null;
    const errId = `${fid}-err`;
    const describedBy = [hintId, errId].filter(Boolean).join(' ');
    let control;
    if (type === 'textarea') {
      control = el('textarea', {
        id: fid, value: value ?? '', placeholder, 'aria-describedby': describedBy, ...attrs,
        oninput: oninput || null, onchange: onchange || null
      });
    } else if (type === 'select') {
      const { options = [], ...selectAttrs } = attrs;
      control = el('select', {
        id: fid, 'aria-describedby': describedBy, ...selectAttrs,
        onchange: onchange || null
      }, ...options.map((opt) => {
        const val = typeof opt === 'string' ? opt : opt.key;
        const lbl = typeof opt === 'string' ? (opt || '—') : opt.label;
        return el('option', { value: val, selected: String(value ?? '') === String(val) }, lbl);
      }));
    } else {
      control = el('input', {
        id: fid, type, value: value ?? '', placeholder, list: list || null,
        'aria-describedby': describedBy, ...attrs,
        oninput: oninput || null, onchange: onchange || null
      });
    }
    const errEl = el('p', { id: errId, class: 'field-error', hidden: !error }, error || '');
    return {
      wrap: el('div', { class: 'form-field' },
        el('label', { for: fid }, label),
        control,
        hint ? el('p', { id: hintId, class: 'field-hint' }, hint) : null,
        errEl
      ),
      control, errEl, id: fid
    };
  }

  function makeCheckboxChip(label, checked, onChange, name = '') {
    return el('label', { class: 'chip-input' },
      el('input', {
        type: 'checkbox', name: name || null, checked: Boolean(checked),
        onchange: (e) => onChange(e.target.checked, e)
      }),
      el('span', {}, label)
    );
  }

  function makeRadioChips(name, options, currentVal, onChange) {
    return el('div', { class: 'chip-group' },
      ...options.map((opt) => {
        const val = typeof opt === 'string' ? opt : opt.key;
        const lbl = typeof opt === 'string' ? (opt || 'Not set') : opt.label;
        return el('label', { class: 'chip-input' },
          el('input', {
            type: 'radio', name, value: val, checked: String(currentVal ?? '') === String(val),
            onchange: () => onChange(val)
          }),
          el('span', {}, lbl)
        );
      })
    );
  }

  function makeStepper(value, min, max, label, onChange) {
    const valSpan = el('span', { class: 'stepper-val' }, String(value));
    const dec = el('button', {
      type: 'button', 'aria-label': `Decrease ${label}`, disabled: value <= min,
      onclick: () => onChange(Math.max(min, value - 1))
    }, '−');
    const inc = el('button', {
      type: 'button', 'aria-label': `Increase ${label}`, disabled: value >= max,
      onclick: () => onChange(Math.min(max, value + 1))
    }, '+');
    return el('div', { class: 'inline-stepper', role: 'group', 'aria-label': label }, dec, valSpan, inc);
  }

  /* ==================== UNITS & DISPLAY FORMATTING ==================== */
  function isMetric() { return state.prefs?.units === 'metric'; }
  function fmtGal(gal) {
    const g = Number(gal) || 0;
    if (!isMetric()) return `${g.toLocaleString('en-US')} gal`;
    const l = Math.round(g * 3.78541);
    return `${l.toLocaleString('en-US')} L (${g} gal)`;
  }
  function fmtGalDay(gal) {
    const g = Number(gal) || 0;
    if (!isMetric()) return `${g} gal/day`;
    return `${(Math.round(g * 3.78541 * 10) / 10)} L/day`;
  }
  function fmtLb(lb) {
    if (lb === null || lb === undefined || lb === '') return '';
    const n = Number(lb);
    if (!Number.isFinite(n)) return '';
    if (!isMetric()) return `${n} lb`;
    return `${Math.round(n * 0.453592 * 10) / 10} kg`;
  }
  function fmtFt(ft) {
    const n = Number(ft);
    if (!Number.isFinite(n)) return '';
    if (!isMetric()) return `${n.toLocaleString('en-US')} ft`;
    return `${Math.round(n * 0.3048).toLocaleString('en-US')} m`;
  }
  function fmtMi(mi) {
    const n = Number(mi);
    if (!Number.isFinite(n)) return '';
    if (!isMetric()) return `${n.toFixed(1)} mi`;
    return `${(n * 1.60934).toFixed(1)} km`;
  }
  function fmtTempF(f) {
    const n = Number(f);
    if (!Number.isFinite(n)) return '';
    if (!isMetric()) return `${n}°F`;
    return `${Math.round((n - 32) * (5 / 9))}°C`;
  }
  function fmtTimestamp(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16);
    return d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  function fmtMemberHeadline(m, idx) {
    const name = S.displayName(m, idx);
    const mo = S.ageInMonths(m);
    const ageStr = mo !== null ? S.formatAge(mo) : (S.AGE_GROUPS.find((g) => g.key === m.ageGroup)?.label || '');
    return { name, ageStr };
  }
  function applyTextScale(scale) {
    const valid = [1, 1.15, 1.3].includes(Number(scale)) ? Number(scale) : 1;
    state.prefs.textScale = valid;
    document.documentElement.style.setProperty('--text-scale', String(valid));
  }

  /* ==================== NAVIGATION ==================== */
  function setView(viewName, skipHash = false) {
    const valid = ['start', 'shop', 'crisis', 'guides', 'card'];
    if (!valid.includes(viewName)) viewName = 'start';
    state.view = viewName;
    persist();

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
        const majorId = secCode.split('.')[0];
        const detailsEl = document.getElementById('guide-sec-' + majorId);
        if (detailsEl) detailsEl.open = true;
        const exactEl = document.getElementById('guide-anchor-' + secCode) || detailsEl;
        if (exactEl) exactEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }

  function openBuilderSection(secKey) {
    state.onboarding.openSection = secKey;
    persist();
    setView('start');
    requestAnimationFrame(() => {
      const target = document.getElementById('builder-sec-' + secKey);
      if (target) {
        target.open = true;
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }

  function handleAlertAction(action) {
    if (!action) return;
    if (action.type === 'editMember') openMemberDialog(action.target);
    else if (action.type === 'editPet') openPetDialog(action.target);
    else if (action.type === 'openItem') {
      state.shopFilter.tier = 'all';
      state.shopFilter.hideSkipped = false;
      state.shopFilter.hideDone = false;
      state.shopFilter.query = '';
      persist();
      setView('shop');
      requestAnimationFrame(() => {
        const esc = (window.CSS && typeof window.CSS.escape === 'function') ? window.CSS.escape(action.target) : action.target;
        const card = document.querySelector(`[data-item-id="${esc}"]`);
        if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    } else if (action.type === 'openSection') {
      if (action.target === 'contacts') setView('card');
      else if (action.target === 'power') openBuilderSection('vehicles');
      else openBuilderSection(action.target);
    } else if (action.type === 'openIntel') {
      setView('crisis');
      requestAnimationFrame(() => {
        document.getElementById('crisis-intel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } else if (action.type === 'openSettings') {
      syncSettingsUI();
      document.getElementById('settings-dialog')?.showModal();
    }
  }

  function renderActiveView() {
    buyCatalogCache = null;
    if (state.view === 'start') renderStartView();
    else if (state.view === 'shop') renderShopView();
    else if (state.view === 'crisis') renderCrisisView();
    else if (state.view === 'guides') renderGuidesView();
    else if (state.view === 'card') renderCardView();
  }

  /* ==================== ZIP & LOCAL INTEL ACTIONS ==================== */
  function syncHighAltitude(nextIntel) {
    if (nextIntel?.highAltitudeHint || (nextIntel?.place?.elevationFt !== null && nextIntel?.place?.elevationFt >= 5000)) {
      if (!state.waterCalc.highAlt) {
        state.waterCalc.highAlt = true;
        persist();
      }
    }
  }

  function applyZipOfflineOnly(zip) {
    intel = I.applyOfflineZip(intel, zip);
    if (intel.place.stateAbbr && !state.scenario.stateAbbr) {
      state.scenario.stateAbbr = intel.place.stateAbbr;
    }
    syncHighAltitude(intel);
    I.saveIntel(intel);
    persist(true);
  }

  async function runZipFetch(zip) {
    const cleanZip = String(zip || '').trim();
    if (!/^\d{5}$/.test(cleanZip)) return false;

    applyZipOfflineOnly(cleanZip);
    if (navigator.onLine === false) {
      zipProgressLog = [{ step: 'offline', status: 'error', label: 'Offline', detail: `Saved ${intel.place.stateName || cleanZip} hazard defaults offline. Connect once and refresh for shelters & hospitals.` }];
      renderActiveView();
      showToast(`Offline defaults saved for ${cleanZip}`);
      return true;
    }

    if (zipAbortController) zipAbortController.abort();
    zipAbortController = new AbortController();
    const map = new Map();
    zipProgressLog = [];

    const updateProgressDom = () => {
      const ul = document.getElementById('intel-progress');
      if (!ul) return;
      ul.replaceChildren(...zipProgressLog.map((ev) => {
        const icon = ev.status === 'ok' ? '✓' : ev.status === 'error' ? '⚠' : '…';
        return el('li', {}, `${icon} ${ev.label}: ${ev.detail}`);
      }));
    };

    try {
      const fresh = await I.fetchAll(cleanZip, {
        signal: zipAbortController.signal,
        existingIntel: intel,
        onProgress: (ev) => {
          if (ev.step === 'done') return;
          map.set(ev.step, ev);
          zipProgressLog = [...map.values()];
          updateProgressDom();
        }
      });
      intel = fresh;
      if (intel.place.stateAbbr) state.scenario.stateAbbr = intel.place.stateAbbr;
      syncHighAltitude(intel);
      I.saveIntel(intel);
      persist(true);
      refreshReadiness();
      renderActiveView();
      showToast(`Saved local info for ${intel.place.city ? `${intel.place.city}, ${intel.place.stateAbbr}` : cleanZip}`);
      return true;
    } catch (err) {
      if (err && err.name === 'AbortError') return false;
      zipProgressLog.push({ step: 'err', status: 'error', label: 'Lookup', detail: 'Could not reach online services — offline state defaults are saved.' });
      updateProgressDom();
      showToast('Offline defaults saved; live lookup unavailable');
      return false;
    }
  }

  /* ==================== VIEW 1: START & PERSONALIZE ==================== */
  function hasCustomizedRoster() {
    if (state.onboarding.completed) return true;
    return state.household.members.some((m) =>
      !m.placeholder || m.meds.length > 0 || m.allergies.length > 0 || m.devices.length > 0 || m.conditions.length > 0 || Boolean(m.notes)
    );
  }

  function choosePreset(presetId) {
    if (hasCustomizedRoster() && state.household.members.length > 0) {
      pendingPresetId = presetId;
      const preset = S.PRESETS.find((p) => p.id === presetId);
      const desc = document.getElementById('preset-confirm-desc');
      if (desc && preset) {
        desc.textContent = `Apply "${preset.label}" (${preset.description})? You can replace your current roster or add these people to it.`;
      }
      document.getElementById('confirm-preset-dialog')?.showModal();
      return;
    }
    state = S.applyPreset(state, presetId, 'replace', S.todayISO());
    showPresetChooser = false;
    persist(true);
    renderStartView();
    if (presetId === 'blank' && state.household.members[0]) openMemberDialog(state.household.members[0].id);
  }

  function renderStartView() {
    const root = document.getElementById('view-start');
    if (!root) return;
    root.replaceChildren();
    const P = getP();
    const today = S.todayISO();
    const alerts = S.calcAlerts(state, P, intel, today, getReadinessEnv());

    // 1. Compact Hero
    root.appendChild(el('div', { class: 'hero-card stack-sm' },
      el('div', { class: 'row-between' },
        el('h1', { id: 'start-h1' }, 'Emergency & Cyber Outage Prep Kit'),
        el('button', {
          type: 'button',
          class: 'btn-danger',
          style: 'font-size:0.84rem;padding:0.4rem 0.75rem',
          onclick: () => setView('crisis')
        }, '🚨 Open Crisis Mode')
      ),
      el('p', { class: 'hero-subtitle' },
        'A calm, zero-waste plan for blackouts, boil-water notices, cyber outages, and local hazards. Works 100% offline on your phone.'
      )
    ));

    // Migration banner (shown once until dismissed)
    if (state.migration && state.migration.notes && state.migration.notes.length) {
      root.appendChild(el('div', { class: 'callout info stack-sm' },
        el('div', { class: 'row-between' },
          el('strong', {}, 'Updated your plan safely to v2'),
          el('button', {
            type: 'button', class: 'btn-secondary', style: 'font-size:0.78rem;padding:0.25rem 0.6rem',
            onclick: () => { state.migration = null; persist(true); renderStartView(); }
          }, 'Got it')
        ),
        el('ul', { class: 'guide-list', style: 'font-size:0.82rem' },
          ...state.migration.notes.map((n) => el('li', {}, n))
        )
      ));
    }

    // 2. Plan Summary Bar
    root.appendChild(el('div', { class: 'plan-summary-bar' },
      el('p', {}, S.formatPlanSummary(P, intel)),
      el('div', { class: 'row' },
        el('button', {
          type: 'button', class: 'btn-secondary', style: 'font-size:0.84rem',
          onclick: () => openBuilderSection(state.onboarding.openSection || 'people')
        }, 'Edit scenario'),
        state.onboarding.completed ? el('button', {
          type: 'button', class: 'btn-secondary', style: 'font-size:0.84rem',
          'aria-expanded': String(showPresetChooser),
          onclick: () => { showPresetChooser = !showPresetChooser; renderStartView(); }
        }, showPresetChooser ? 'Hide presets' : 'Switch preset') : null
      )
    ));

    // 3. Quick-Start Presets (first run or toggled)
    if (!state.onboarding.completed || showPresetChooser) {
      root.appendChild(el('section', { class: 'card stack-sm', 'aria-labelledby': 'preset-h2' },
        el('fieldset', { class: 'field-fieldset bare' },
          el('legend', { id: 'preset-h2' }, 'Who is in your home? (Quick start — customize anytime)'),
          el('div', { class: 'preset-grid' },
            ...S.PRESETS.map((pr) => el('label', { class: 'preset-card' },
              el('input', {
                type: 'radio', name: 'quick-preset', value: pr.id,
                checked: state.onboarding.presetId === pr.id,
                onchange: () => choosePreset(pr.id)
              }),
              el('span', { class: 'preset-title' }, `${pr.emoji} ${pr.label}`),
              el('span', { class: 'preset-sub' }, pr.description)
            ))
          )
        ),
        el('div', { class: 'callout tip' },
          el('p', {}, el('strong', {}, 'You do not need to buy everything. '),
            'Finish Tier 0 tonight ($0), knock out Tier 1 over one weekend, and you are already ahead of most households.')
        )
      ));
    }

    // 4. Target Outage Duration
    const durLabels = { 3: '3 days (min)', 7: '7 days (1 wk)', 14: '14 days (rec)', 28: '28 days (deep)' };
    const isStdDur = S.DURATIONS.includes(P.D);
    root.appendChild(el('section', { class: 'card stack-sm', 'aria-labelledby': 'dur-h2' },
      el('fieldset', { class: 'field-fieldset bare' },
        el('div', { class: 'row-between' },
          el('legend', { id: 'dur-h2', style: 'margin-bottom:0' }, 'Target Outage Length'),
          el('button', {
            type: 'button', class: 'guide-jump-btn',
            onclick: () => { showCustomDuration = !showCustomDuration; renderStartView(); }
          }, showCustomDuration || !isStdDur ? 'Standard choices' : 'Custom days')
        ),
        el('div', { class: 'seg-group', style: 'margin-top:0.45rem' },
          ...S.DURATIONS.map((d) => el('label', {},
            el('input', {
              type: 'radio', name: 'plan-duration', value: String(d), checked: P.D === d,
              onchange: () => { state.scenario.durationDays = d; showCustomDuration = false; persist(); renderStartView(); }
            }),
            el('span', {}, durLabels[d])
          ))
        ),
        (showCustomDuration || !isStdDur) ? el('div', { class: 'row', style: 'margin-top:0.5rem' },
          makeField({
            id: 'custom-dur-input', label: 'Custom days (1–90)', type: 'number', value: P.D,
            attrs: { min: 1, max: 90, inputmode: 'numeric', style: 'max-inline-size:8rem' },
            onchange: (e) => {
              const v = Math.min(90, Math.max(1, Math.round(Number(e.target.value) || 14)));
              state.scenario.durationDays = v;
              persist();
              renderStartView();
            }
          }).wrap
        ) : null,
        el('output', { class: 'field-hint', 'aria-live': 'polite' },
          `Ready for ${P.D} days: ${fmtGal(P.water.targetGal)} water · ${P.calories.perDayLo.toLocaleString('en-US')}–${P.calories.perDayHi.toLocaleString('en-US')} kcal/day`)
      )
    ));

    // 5. ZIP Code & Local Emergency Info
    const isOnline = navigator.onLine !== false;
    const zipErr = el('p', { id: 'zip-err', class: 'field-error', hidden: true });
    const zipInput = el('input', {
      id: 'zip-input', name: 'zip', type: 'text', inputmode: 'numeric', autocomplete: 'postal-code',
      pattern: '[0-9]{5}', maxlength: '5', enterkeyhint: 'search',
      placeholder: 'e.g. 94107', value: intel.zip || '',
      'aria-describedby': 'zip-help zip-err',
      oninput: (e) => {
        e.target.removeAttribute('aria-invalid');
        zipErr.hidden = true;
        const val = e.target.value.replace(/\D/g, '').slice(0, 5);
        if (val !== e.target.value) e.target.value = val;
        if (val.length === 5 && navigator.onLine === false) {
          applyZipOfflineOnly(val);
          renderStartView();
        }
      }
    });

    const newSuggested = (intel.suggestedHazards || []).filter((h) => !P.H.has(h));
    const zipForm = el('form', {
      class: 'zip-form', novalidate: true,
      onsubmit: async (e) => {
        e.preventDefault();
        const val = zipInput.value.trim();
        if (!/^\d{5}$/.test(val)) {
          zipInput.setAttribute('aria-invalid', 'true');
          zipErr.textContent = 'Enter a 5-digit US ZIP code, like 94107.';
          zipErr.hidden = false;
          zipInput.focus();
          return;
        }
        await runZipFetch(val);
      }
    },
      el('label', { for: 'zip-input', class: 'field-label' }, 'Local Shelters, Hospitals & Weather Alerts (by ZIP)'),
      el('div', { class: 'zip-row' },
        zipInput,
        el('button', {
          type: 'submit', id: 'btn-zip-fetch',
          class: isOnline ? 'btn-primary' : 'btn-secondary'
        }, isOnline ? 'Get & Save Local Info' : 'Save State Defaults (Offline)')
      ),
      zipErr,
      el('p', { id: 'zip-help', class: 'field-hint' },
        isOnline
          ? 'Privacy: only your 5-digit ZIP is sent to public services (Zippopotam.us, weather.gov, FEMA, USGS, OpenStreetMap). Household names, medications & card details never leave this device.'
          : 'You are offline right now — submitting a ZIP applies state & hazard defaults offline. Connect once to download shelters, hospitals, and weather alerts.'
      ),
      el('ul', { id: 'intel-progress', class: 'intel-progress', 'aria-live': 'polite' },
        ...zipProgressLog.map((ev) => el('li', {}, `${ev.status === 'ok' ? '✓' : ev.status === 'error' ? '⚠' : '…'} ${ev.label}: ${ev.detail}`))
      )
    );

    const zipCard = el('section', { class: 'card stack-sm', 'aria-labelledby': 'zip-h2' },
      el('h2', { id: 'zip-h2', class: 'sr-only' }, 'Local Emergency Lookup'),
      zipForm
    );

    if (newSuggested.length > 0 && intel.place?.stateName) {
      zipCard.appendChild(el('div', { class: 'callout info stack-sm' },
        el('div', { class: 'row-between' },
          el('span', { style: 'font-size:0.84rem;font-weight:700' }, `Suggested hazards for ${intel.place.stateName}:`),
          el('button', {
            type: 'button', class: 'btn-secondary', style: 'font-size:0.78rem;padding:0.25rem 0.6rem',
            onclick: () => {
              state.scenario.hazards = [...new Set([...state.scenario.hazards, ...newSuggested])];
              if (intel.place.stateAbbr === 'CA') state.scenario.regionPreset = 'ca';
              persist();
              renderStartView();
              showToast(`Added ${newSuggested.length} local hazards`);
            }
          }, `Add all (${newSuggested.length})`)
        ),
        el('div', { class: 'chip-group' },
          ...newSuggested.map((hk) => {
            const h = S.HAZARDS.find((x) => x.key === hk);
            if (!h) return null;
            return el('button', {
              type: 'button', class: 'chip',
              onclick: () => {
                if (!state.scenario.hazards.includes(hk)) state.scenario.hazards.push(hk);
                persist();
                renderStartView();
              }
            }, `+ ${h.emoji} ${h.label}`);
          })
        )
      ));
    }
    if (intel.highAltitudeHint || P.highAltitude) {
      zipCard.appendChild(el('p', { class: 'field-hint' },
        `⛰️ High altitude${P.elevationFt !== null ? ` (${fmtFt(P.elevationFt)})` : ''}: the Crisis water calculator uses the 3-minute rolling boil rule.`));
    }
    root.appendChild(zipCard);

    // 6. Exclusive Scenario Builder Accordion
    root.appendChild(renderBuilderAccordion(P));

    // 7. Needs Attention Alerts
    if (alerts.length > 0) {
      const shown = showAllAlerts ? alerts : alerts.slice(0, 3);
      const sevLabel = (lvl) => (lvl === 'red' ? '🔴 Gap' : lvl === 'amber' ? '🟠 Check' : '🔵 Info');
      root.appendChild(el('section', { class: 'card stack-sm', 'aria-labelledby': 'alerts-h2' },
        el('div', { class: 'row-between' },
          el('h2', { id: 'alerts-h2' }, `Needs Attention (${alerts.length})`),
          alerts.length > 3 ? el('button', {
            type: 'button', class: 'btn-secondary', style: 'font-size:0.8rem',
            onclick: () => { showAllAlerts = !showAllAlerts; renderStartView(); }
          }, showAllAlerts ? 'Show top 3' : `See all (${alerts.length})`) : null
        ),
        el('div', { class: 'alert-list' },
          ...shown.map((a) => el('div', { class: `alert-card ${a.level}` },
            el('div', { class: 'row-between' },
              el('span', { class: 'alert-badge' }, sevLabel(a.level)),
              a.action ? el('button', {
                type: 'button', class: 'guide-jump-btn',
                onclick: () => handleAlertAction(a.action)
              }, a.action.type === 'editMember' || a.action.type === 'editPet' ? 'Fix →'
                : a.action.type === 'openItem' ? 'View item →'
                  : a.action.type === 'openIntel' ? 'View alert →'
                    : a.action.type === 'openSettings' ? 'Backup →' : 'Review →') : null
            ),
            el('strong', { style: 'font-size:0.9rem' }, a.title),
            el('p', { style: 'margin:0;font-size:0.82rem' }, a.detail)
          ))
        )
      ));
    }

    // 8. Your {D}-Day Household Baseline
    root.appendChild(renderBaselineMetrics(P, today));

    // 9. Local Emergency Info Summary Card (if cached)
    if (intel.zip || intel.fetchedAt) {
      root.appendChild(renderLocalIntelSummaryCard());
    }

    // 10. Preparedness Tier Cards
    const t0 = S.computeTierStats(DATA, 0, P, state, { alerts });
    const t1 = S.computeTierStats(DATA, 1, P, state, { alerts });
    const t2 = S.computeTierStats(DATA, 2, P, state, { alerts });
    const t3 = S.computeTierStats(DATA, 3, P, state, { alerts });
    const calm = state.prefs.calmMode;
    const tierMeta = [
      { n: 0, cls: 't0', badge: '🟣 TIER 0 · FREE / DO TODAY', desc: 'Offline maps, Satellite SOS, alerts, printed folder, Rx buffer & cash reserve.', stats: t0, costLine: calm ? `${t0.total} tasks` : '$0 gear spend' },
      { n: 1, cls: 't1', badge: '🟠 TIER 1 · MUST BUY', desc: 'Sleep-Well Baseline: water, no-cook food, light, radio, CO/fire safety, locked meds & personalized basics.', stats: t1, costLine: calm ? `${t1.done}/${t1.total} done` : `Remaining: ${S.formatMoneyRange(t1.remLo, t1.remHi)} (of ${S.formatMoneyRange(t1.totalLo, t1.totalHi)})` },
      { n: 2, cls: 't2', badge: '🟢 TIER 2 · NICE TO BUY', desc: 'Full self-sufficiency: complete water, LFP solar power, camp stove, two-bucket toilet, clean air & Go-Bag.', stats: t2, costLine: calm ? `${t2.done}/${t2.total} done` : `Remaining: ${S.formatMoneyRange(t2.remLo, t2.remHi)} (of ${S.formatMoneyRange(t2.totalLo, t2.totalHi)})` },
      { n: 3, cls: 't3', badge: '⚪ TIER 3 · OPTIONAL', desc: 'À la carte upgrades matched to your scenario: V2L cord / fridge station, WaterBOB, books & Kiwix drive.', stats: t3, costLine: 'Pick only what fits your needs' }
    ];

    const budgetCap = state.scenario.budgetCap;
    const t12Rem = S.formatMoneyRange(t1.remLo + t2.remLo, t1.remHi + t2.remHi);
    let budgetMsg = calm ? '' : `Tiers 1+2 Remaining: ${t12Rem}`;
    if (!calm && budgetCap !== null && budgetCap > 0) {
      const within = (t1.totalLo + t2.totalLo) <= budgetCap ? 'within' : 'above';
      budgetMsg += ` · Plan is ${within} your $${budgetCap.toLocaleString('en-US')} cap`;
    }

    root.appendChild(el('section', { class: 'stack-sm', 'aria-labelledby': 'tiers-h2' },
      el('div', { class: 'row-between' },
        el('h2', { id: 'tiers-h2' }, 'Pick Your Preparedness Tier'),
        budgetMsg ? el('span', { style: 'font-size:0.82rem;font-weight:700;color:var(--accent-ink)' }, budgetMsg) : null
      ),
      el('div', { class: 'tier-cards' },
        ...tierMeta.map((tm) => el('button', {
          type: 'button', class: 'tier-summary-card',
          onclick: () => { state.shopFilter.tier = String(tm.n); setView('shop'); }
        },
          el('div', { class: 'row-between' },
            el('span', { class: 'tier-pill ' + tm.cls }, tm.badge),
            el('span', { style: 'font-size:0.8rem;font-weight:700;font-variant-numeric:tabular-nums' }, `${tm.stats.done}/${tm.stats.total} (${tm.stats.pct}%)`)
          ),
          el('p', { style: 'margin:0;font-size:0.83rem;color:var(--ink-muted)' }, tm.desc),
          el('div', { class: 'progress-track' }, el('div', { class: 'progress-fill ' + tm.cls, style: `width:${tm.stats.pct}%` })),
          el('div', { class: 'row-between', style: 'font-size:0.78rem;font-weight:600;color:var(--ink)' },
            el('span', {}, tm.costLine),
            el('span', { style: 'color:var(--link)' }, 'Open list →')
          )
        ))
      )
    ));

    // 11. Offline Readiness Vault & Quick Upkeep
    root.appendChild(renderReadinessCard());
    root.appendChild(renderIcsReminderCard(P));
  }

  function renderBuilderAccordion(P) {
    const sc = state.scenario;
    const openKey = state.onboarding.openSection;

    const makeSec = (key, title, metaText, bodyNodes) => {
      const det = el('details', {
        id: 'builder-sec-' + key, class: 'builder-sec', name: 'builder', open: openKey === key,
        ontoggle: (e) => {
          if (e.currentTarget.open) {
            state.onboarding.openSection = key;
            document.querySelectorAll('#builder-accordion details.builder-sec').forEach((other) => {
              if (other !== e.currentTarget && other.open) other.open = false;
            });
            persist();
          } else if (state.onboarding.openSection === key) {
            state.onboarding.openSection = null;
            persist();
          }
        }
      },
        el('summary', {}, el('span', {}, title), el('span', { class: 'builder-summary-meta' }, metaText)),
        el('div', { class: 'builder-sec-body' }, ...bodyNodes)
      );
      return det;
    };

    // 1. People & Medications
    const totalMeds = P.allMembers.reduce((s, m) => s + m.meds.length, 0);
    const peopleSummary = `${P.people} in plan` + (totalMeds ? ` · ${totalMeds} med${totalMeds === 1 ? '' : 's'}` : '');
    const peopleRows = state.household.members.map((m, idx) => {
      const { name, ageStr } = fmtMemberHeadline(m, idx);
      const bits = [ageStr];
      if (m.gender !== 'unspecified') bits.push(m.gender);
      if (m.weightLb) bits.push(fmtLb(m.weightLb));
      if (m.meds.length) bits.push(`${m.meds.length} med${m.meds.length === 1 ? '' : 's'}`);
      if (m.allergies.length) bits.push(`${m.allergies.length} allerg${m.allergies.length === 1 ? 'y' : 'ies'}`);
      if (m.devices.length) bits.push(m.devices.map((d) => S.DEVICES.find((x) => x.key === d.type)?.label || d.type).join(', '));
      if (m.care.breastfeeding) bits.push('nursing');
      if (m.care.pregnant) bits.push('pregnant');
      if (m.countInPlan === false) bits.push('not counted in supplies');
      return el('div', { class: 'roster-row' },
        el('div', { style: 'min-inline-size:0;flex:1 1 200px' },
          el('div', { style: 'font-weight:700;font-size:0.92rem' }, name,
            m.placeholder ? el('span', { class: 'tag-badge', style: 'margin-left:0.4rem' }, 'Preset') : null,
            m.countInPlan === false ? el('span', { class: 'tag-badge cond', style: 'margin-left:0.4rem' }, 'Card only') : null),
          el('div', { class: 'roster-meta' }, bits.filter(Boolean).join(' · ') || 'Adult')
        ),
        el('div', { class: 'row' },
          el('button', { type: 'button', class: 'btn-secondary', style: 'font-size:0.8rem', onclick: () => openMemberDialog(m.id) }, 'Edit'),
          state.household.members.length > 1 ? el('button', {
            type: 'button', class: 'btn-danger', style: 'font-size:0.8rem',
            onclick: () => {
              state.household.members = state.household.members.filter((x) => x.id !== m.id);
              persist(true);
              renderStartView();
              showToast(`Removed ${name}`);
            }
          }, 'Remove') : null
        )
      );
    });

    // 2. Pets
    const petsSummary = state.household.pets.length
      ? `${P.petCounts.total} pet${P.petCounts.total === 1 ? '' : 's'}`
      : 'None';
    const petRows = state.household.pets.map((p) => {
      const label = p.name || (p.type === 'small_mammal' ? 'Small pet' : p.type[0].toUpperCase() + p.type.slice(1));
      const bits = [p.type.replace('_', ' ')];
      if (p.count > 1) bits.push(`×${p.count}`);
      if (p.weightLb) bits.push(fmtLb(p.weightLb));
      bits.push(p.hasCarrier ? 'carrier ready' : 'no carrier listed');
      if (p.meds.length) bits.push(`${p.meds.length} med${p.meds.length === 1 ? '' : 's'}`);
      return el('div', { class: 'roster-row' },
        el('div', { style: 'flex:1 1 180px' },
          el('div', { style: 'font-weight:700;font-size:0.92rem' }, label),
          el('div', { class: 'roster-meta' }, bits.join(' · '))
        ),
        el('div', { class: 'row' },
          el('button', { type: 'button', class: 'btn-secondary', style: 'font-size:0.8rem', onclick: () => openPetDialog(p.id) }, 'Edit'),
          el('button', {
            type: 'button', class: 'btn-danger', style: 'font-size:0.8rem',
            onclick: () => {
              state.household.pets = state.household.pets.filter((x) => x.id !== p.id);
              persist(true);
              renderStartView();
            }
          }, 'Remove')
        )
      );
    });

    // 3. Hazards
    const hazardSummary = sc.hazards.length
      ? sc.hazards.slice(0, 2).map((k) => S.HAZARDS.find((h) => h.key === k)?.short || k).join(', ') + (sc.hazards.length > 2 ? ` +${sc.hazards.length - 2}` : '')
      : 'None selected';

    // 4. Home & Shutoffs
    const homeLabel = S.HOUSING_TYPES.find((h) => h.key === sc.housing.type)?.label || 'Home';
    const homeSummary = `${homeLabel} · ${sc.housing.floors} fl · ${sc.waterSource === 'well' ? 'Well' : 'City water'}`;

    // 5. Vehicles & Power
    const vehSummary = sc.vehicles.length
      ? `${sc.vehicles.length} vehicle${sc.vehicles.length > 1 ? 's' : ''} (${sc.vehicles.map((v) => S.VEHICLE_KINDS.find((k) => k.key === v.kind)?.label || v.kind).slice(0, 2).join(', ')})`
      : 'No car / transit';

    // 6. Budget & Prefs
    const prefsSummary = [
      sc.budgetCap ? `Cap $${sc.budgetCap}` : null,
      state.prefs.textScale !== 1 ? `Text ${Math.round(state.prefs.textScale * 100)}%` : null,
      state.prefs.calmMode ? 'Calm Mode' : null
    ].filter(Boolean).join(' · ') || 'Standard';

    return el('section', { id: 'builder-accordion', class: 'builder-accordion', 'aria-label': 'Customize household & scenario' },
      makeSec('people', '👪 People & Medications', peopleSummary, [
        el('div', { class: 'roster-list' }, ...peopleRows),
        el('div', { class: 'row' },
          el('button', {
            type: 'button', class: 'btn-primary',
            onclick: () => {
              const nm = S.makeMember({ name: '', ageGroup: 'adult' });
              state.household.members.push(nm);
              state.onboarding.completed = true;
              persist(true);
              openMemberDialog(nm.id);
            }
          }, '+ Add person')
        )
      ]),
      makeSec('pets', '🐾 Pets', petsSummary, [
        petRows.length ? el('div', { class: 'roster-list' }, ...petRows) : el('p', { class: 'field-hint' }, 'Add dogs, cats, or other pets so water, food, carriers, and pet-friendly shelters adjust automatically.'),
        el('div', { class: 'row' },
          el('button', {
            type: 'button', class: 'btn-primary',
            onclick: () => {
              const np = S.makePet({ type: 'dog', name: '' });
              state.household.pets.push(np);
              persist(true);
              openPetDialog(np.id);
            }
          }, '+ Add pet')
        )
      ]),
      makeSec('hazards', '⚠️ Regional Hazards', hazardSummary, [
        el('div', { class: 'row-between' },
          el('span', { class: 'field-hint', style: 'margin:0' }, 'Select any emergencies you want your checklist tailored for.'),
          el('button', {
            type: 'button', class: 'chip', 'aria-pressed': String(sc.regionPreset === 'ca'),
            onclick: () => {
              if (sc.regionPreset === 'ca') {
                sc.regionPreset = null;
              } else {
                sc.regionPreset = 'ca';
                sc.stateAbbr = sc.stateAbbr || 'CA';
                for (const h of ['earthquake', 'wildfire_smoke', 'psps']) if (!sc.hazards.includes(h)) sc.hazards.push(h);
              }
              persist();
              renderStartView();
            }
          }, '🌎 California preset')
        ),
        el('div', { class: 'chip-group' },
          ...S.HAZARDS.map((h) => makeCheckboxChip(`${h.emoji} ${h.label}`, sc.hazards.includes(h.key), (ck) => {
            sc.hazards = ck ? [...new Set([...sc.hazards, h.key])] : sc.hazards.filter((x) => x !== h.key);
            persist();
            renderStartView();
          }, 'hazards'))
        )
      ]),
      makeSec('home', '🏠 Home, Utilities & Shutoffs', homeSummary, [
        el('fieldset', { class: 'field-fieldset bare' },
          el('legend', {}, 'Home type'),
          makeRadioChips('housing-type', S.HOUSING_TYPES, sc.housing.type, (v) => {
            sc.housing.type = v;
            if (v === 'apartment') sc.housing.hasGarage = false;
            else if (sc.housing.type !== 'apartment' && v === 'house') sc.housing.hasGarage = true;
            persist();
            renderStartView();
          })
        ),
        el('div', { class: 'form-grid' },
          el('div', { class: 'form-field' },
            el('label', {}, 'Floors (sleeping / fuel appliances)'),
            makeStepper(sc.housing.floors, 1, 10, 'floors', (n) => { sc.housing.floors = n; persist(); renderStartView(); })
          ),
          sc.housing.type === 'apartment' ? makeField({
            label: 'Your apartment floor', type: 'number', value: sc.housing.unitFloor ?? '',
            attrs: { min: 1, max: 150, inputmode: 'numeric' },
            oninput: (e) => { sc.housing.unitFloor = e.target.value === '' ? null : Number(e.target.value); persist(); }
          }).wrap : null,
          makeField({
            label: 'Heating fuel', type: 'select', value: sc.heatingFuel,
            attrs: { options: S.HEATING_FUELS.map((k) => ({ key: k, label: k.replace('_', ' ') })) },
            onchange: (e) => { sc.heatingFuel = e.target.value; persist(); renderStartView(); }
          }).wrap,
          makeField({
            label: 'Cooking fuel', type: 'select', value: sc.cookingFuel,
            attrs: { options: S.COOKING_FUELS },
            onchange: (e) => { sc.cookingFuel = e.target.value; persist(); renderStartView(); }
          }).wrap,
          makeField({
            label: 'Water heater', type: 'select', value: sc.housing.waterHeater,
            attrs: { options: S.WATER_HEATERS },
            onchange: (e) => { sc.housing.waterHeater = e.target.value; persist(); renderStartView(); }
          }).wrap,
          makeField({
            label: 'Manual elevation (ft — optional)', type: 'number', value: sc.elevationFtManual ?? '',
            placeholder: intel.place?.elevationFt ? `Detected: ${intel.place.elevationFt} ft` : 'e.g. 5280',
            attrs: { min: -300, max: 15000, inputmode: 'numeric' },
            onchange: (e) => { sc.elevationFtManual = e.target.value === '' ? null : Number(e.target.value); persist(); renderStartView(); }
          }).wrap
        ),
        el('div', { class: 'chip-group' },
          makeCheckboxChip('Elevator-dependent', sc.housing.elevatorDependent, (ck) => { sc.housing.elevatorDependent = ck; persist(); renderStartView(); }),
          sc.housing.type !== 'apartment' ? makeCheckboxChip('Electric garage door', sc.housing.hasGarage, (ck) => { sc.housing.hasGarage = ck; persist(); renderStartView(); }) : null,
          makeCheckboxChip('Private well water', sc.waterSource === 'well', (ck) => { sc.waterSource = ck ? 'well' : 'municipal'; persist(); renderStartView(); }),
          makeCheckboxChip('Enrolled in utility Medical Baseline', state.home.utilities.medicalBaselineEnrolled, (ck) => { state.home.utilities.medicalBaselineEnrolled = ck; persist(); })
        ),
        el('fieldset', { class: 'field-fieldset' },
          el('legend', {}, 'Quick shutoff & emergency locations (shown in Crisis Mode)'),
          el('div', { class: 'form-grid' },
            makeField({ label: 'Gas shutoff valve location', value: state.home.gasShutoff.location, placeholder: 'e.g. Side yard meter, west wall', oninput: (e) => { state.home.gasShutoff.location = e.target.value; persist(); } }).wrap,
            makeField({ label: 'Gas wrench location', value: state.home.gasShutoff.toolLocation, placeholder: 'e.g. Zip-tied to meter pipe', oninput: (e) => { state.home.gasShutoff.toolLocation = e.target.value; persist(); } }).wrap,
            makeField({ label: 'House water main shutoff', value: state.home.waterMain.location, placeholder: 'e.g. Front flower bed / basement', oninput: (e) => { state.home.waterMain.location = e.target.value; persist(); } }).wrap,
            makeField({ label: 'Main electrical breaker panel', value: state.home.breakerPanel.location, placeholder: 'e.g. Garage north wall', oninput: (e) => { state.home.breakerPanel.location = e.target.value; persist(); } }).wrap,
            makeField({ label: 'Emergency cash location', value: state.home.cash.location, placeholder: 'e.g. Fireproof pouch in closet', oninput: (e) => { state.home.cash.location = e.target.value; persist(); } }).wrap,
            makeField({ label: 'Cash on hand ($)', type: 'number', value: state.home.cash.amount ?? '', placeholder: `Target: $${P.consumables.cashTarget}`, attrs: { min: 0, inputmode: 'numeric' }, oninput: (e) => { state.home.cash.amount = e.target.value === '' ? null : Number(e.target.value); persist(); } }).wrap,
            makeField({ label: 'Documents pouch location', value: state.home.documents.location, placeholder: 'e.g. Top shelf hall closet', oninput: (e) => { state.home.documents.location = e.target.value; persist(); } }).wrap
          )
        )
      ]),
      makeSec('vehicles', '🚗 Vehicles & Backup Power', vehSummary, [
        sc.vehicles.length === 0
          ? el('div', { class: 'callout tip' }, el('p', {}, 'No vehicle listed — we added evacuation ride planning to your alerts and Tier 0 checklist.'))
          : el('div', { class: 'stack-sm' },
            ...sc.vehicles.map((v, vi) => el('div', { class: 'repeatable-card' },
              el('div', { class: 'form-grid' },
                makeField({
                  label: `Vehicle ${vi + 1} type`, type: 'select', value: v.kind,
                  attrs: { options: S.VEHICLE_KINDS },
                  onchange: (e) => { v.kind = e.target.value; persist(); renderStartView(); }
                }).wrap,
                makeField({
                  label: 'Label (optional)', value: v.label, placeholder: 'e.g. Model Y, Civic',
                  oninput: (e) => { v.label = e.target.value; persist(); }
                }).wrap,
                ['ev_std', 'ev_v2l', 'phev'].includes(v.kind) ? makeField({
                  label: 'Battery size (kWh — optional)', type: 'number', value: v.batteryKWh ?? '', placeholder: 'e.g. 75',
                  attrs: { min: 1, max: 300, inputmode: 'decimal' },
                  onchange: (e) => { v.batteryKWh = e.target.value === '' ? null : Number(e.target.value); persist(); renderStartView(); }
                }).wrap : null
              ),
              el('div', { class: 'row', style: 'justify-content:flex-end' },
                el('button', {
                  type: 'button', class: 'btn-danger', style: 'font-size:0.78rem',
                  onclick: () => { sc.vehicles = sc.vehicles.filter((x) => x.id !== v.id); persist(); renderStartView(); }
                }, 'Remove vehicle')
              )
            ))
          ),
        el('div', { class: 'row' },
          el('button', {
            type: 'button', class: 'btn-secondary',
            onclick: () => { sc.vehicles.push(S.makeVehicle({ kind: 'gas', label: `Car ${sc.vehicles.length + 1}` })); persist(); renderStartView(); }
          }, '+ Add vehicle')
        ),
        el('fieldset', { class: 'field-fieldset' },
          el('legend', {}, 'Home backup power you already own'),
          el('div', { class: 'form-grid' },
            makeField({
              label: 'Backup power type', type: 'select', value: sc.backupPower.kind,
              attrs: { options: [
                { key: 'none', label: 'None yet' },
                { key: 'power_station', label: 'Portable power station (LiFePO4)' },
                { key: 'generator_portable', label: 'Portable gas/propane generator' },
                { key: 'generator_standby', label: 'Whole-home standby generator' },
                { key: 'solar_battery', label: 'Home solar + wall battery' }
              ] },
              onchange: (e) => { sc.backupPower.kind = e.target.value; persist(); renderStartView(); }
            }).wrap,
            ['power_station', 'solar_battery'].includes(sc.backupPower.kind) ? makeField({
              label: 'Battery capacity (Wh)', type: 'number', value: sc.backupPower.capacityWh ?? '', placeholder: 'e.g. 512 or 1024',
              attrs: { min: 0, inputmode: 'numeric' },
              onchange: (e) => { sc.backupPower.capacityWh = e.target.value === '' ? null : Number(e.target.value); persist(); renderStartView(); }
            }).wrap : null,
            ['power_station', 'solar_battery'].includes(sc.backupPower.kind) ? makeField({
              label: 'Solar panels (Watts)', type: 'number', value: sc.backupPower.solarW ?? '', placeholder: 'e.g. 100 or 200',
              attrs: { min: 0, inputmode: 'numeric' },
              onchange: (e) => { sc.backupPower.solarW = e.target.value === '' ? null : Number(e.target.value); persist(); renderStartView(); }
            }).wrap : null
          ),
          el('div', { class: 'chip-group', style: 'margin-top:0.5rem' },
            makeCheckboxChip('Keep refrigerator cold during outages (+1–1.8 kWh/d)', sc.backupPower.keepFridgeCold, (ck) => { sc.backupPower.keepFridgeCold = ck; persist(); renderStartView(); }),
            makeCheckboxChip('Keep Wi-Fi router / ONT powered (+240 Wh/d)', sc.backupPower.runRouter, (ck) => { sc.backupPower.runRouter = ck; persist(); renderStartView(); })
          )
        )
      ]),
      makeSec('prefs', '💵 Budget & Display Preferences', prefsSummary, [
        el('div', { class: 'form-grid' },
          makeField({
            label: 'Optional shopping budget cap ($)', type: 'number', value: sc.budgetCap ?? '', placeholder: 'Leave blank for no cap',
            attrs: { min: 0, inputmode: 'numeric' },
            onchange: (e) => { sc.budgetCap = e.target.value === '' ? null : Number(e.target.value); persist(); renderStartView(); }
          }).wrap,
          makeField({
            label: 'Units', type: 'select', value: state.prefs.units,
            attrs: { options: [{ key: 'imperial', label: 'US (gallons, lb, °F, mi)' }, { key: 'metric', label: 'Metric (liters, kg, °C, km)' }] },
            onchange: (e) => { state.prefs.units = e.target.value; persist(); renderStartView(); }
          }).wrap
        ),
        el('div', { class: 'field-label' }, 'Text Size'),
        makeRadioChips('start-text-scale', [
          { key: '1', label: 'Normal (100%)' }, { key: '1.15', label: 'Large (115%)' }, { key: '1.3', label: 'Largest (130%)' }
        ], String(state.prefs.textScale), (v) => { applyTextScale(v); persist(); }),
        el('div', { class: 'chip-group' },
          makeCheckboxChip('Calm Mode (hide prices & store links)', state.prefs.calmMode, (ck) => { state.prefs.calmMode = ck; persist(); renderStartView(); })
        )
      ])
    );
  }

  function renderBaselineMetrics(P, today) {
    const calcBreakdown = (lines, notes = []) => el('details', { class: 'metric-calc-details' },
      el('summary', {}, 'How we calculated'),
      el('ul', {}, ...lines.map((l) => el('li', {}, l)), ...notes.map((n) => el('li', {}, n)))
    );

    // Water
    const wVal = fmtGal(P.water.targetGal);
    const wSub = `${fmtGalDay(P.water.perDay)} · Buffer ${fmtGal(P.water.bufferGal)}`;

    // Calories
    const fVal = `${P.calories.totalLo.toLocaleString('en-US')}–${P.calories.totalHi.toLocaleString('en-US')}`;
    const fSub = `${P.calories.perDayLo.toLocaleString('en-US')}–${P.calories.perDayHi.toLocaleString('en-US')} kcal/day`;

    // Power
    const pw = P.power;
    let pVal = `${pw.lo}–${pw.hi} Wh/d`;
    let pSub = pw.autonomyDays ? `Your battery: ~${pw.autonomyDays === Infinity ? 'Solar self-sustaining' : pw.autonomyDays + ' days'}`
      : `Rec: ${pw.recommendedWh} Wh LFP + ${pw.recommendedSolarW} W solar`;
    if (P.hasV2L) {
      pVal = `V2L EV (~${pw.evDays}d)`;
      pSub = `Home load ${pw.lo}–${pw.hi} Wh/d (+ fridge)`;
    } else if (pw.extras.length) {
      pSub += ` (+ ${pw.extras.map((e) => e.label.split(' ')[0]).join(', ')})`;
    }

    // Med Runway
    const nonPrn = [...P.meds, ...P.petMeds].filter((x) => !x.med.prn);
    const medLines = [...P.meds, ...P.petMeds].map((x) => {
      if (x.med.prn) return `${x.med.name || 'PRN med'} (${x.ownerName}): as needed${x.med.expires ? `, exp ${x.med.expires}` : ''}`;
      const d = S.medDaysNow(x.med, today);
      return `${x.med.name || 'Med'} (${x.ownerName}): ${d === null ? 'days not entered' : `${d} days left`}`;
    });
    let medVal = 'No daily meds';
    let medSub = P.meds.length ? 'As-needed meds only' : 'Add meds in People or My Card';
    if (nonPrn.length) {
      const known = nonPrn.map((x) => ({ x, d: S.medDaysNow(x.med, today) })).filter((k) => k.d !== null).sort((a, b) => a.d - b.d);
      if (known.length) {
        medVal = `${Math.max(0, known[0].d)} days`;
        medSub = `Shortest: ${known[0].x.med.name || 'med'} (${known[0].x.ownerName})`;
      } else {
        medVal = 'Add days';
        medSub = `${nonPrn.length} daily med(s) without count`;
      }
    }

    // Vehicle / Evac
    let vehVal = '≥60–80% Nightly';
    let vehSub = 'Top EVs to 90–100% before storms';
    if (P.noVehicle) {
      vehVal = state.contacts.evacRide ? 'Ride Planned' : 'Ride Needed';
      vehSub = state.contacts.evacRide || 'Set an evacuation driver in My Card';
    } else if (P.hasGasVehicle && !P.hasEV) {
      vehVal = '≥½ Tank Always';
      vehSub = 'Gas pumps fail in blackouts';
    } else if (P.hasGasVehicle && P.hasEV) {
      vehVal = 'EV ≥60% · Gas ≥½';
      vehSub = 'Cover both electric & gas vehicles';
    }

    // Cash
    const cashVal = `$${P.consumables.cashTarget.toLocaleString('en-US')}`;
    const cashSub = state.home.cash.amount !== null
      ? `Saved: $${state.home.cash.amount.toLocaleString('en-US')} (small bills)`
      : 'Small bills ($1, $5, $10, $20) for cyber/ATM outages';

    return el('section', { class: 'card stack-sm', 'aria-labelledby': 'targets-h2' },
      el('h2', { id: 'targets-h2' }, `Your ${P.D}-Day Household Baseline`),
      el('div', { class: 'metrics-grid' },
        el('div', { class: 'metric-box' },
          el('div', { class: 'metric-label' }, '💧 Stored Water'),
          el('div', { class: 'metric-val' }, wVal),
          el('div', { class: 'metric-sub' }, wSub),
          calcBreakdown(P.water.lines, P.water.notes)
        ),
        el('div', { class: 'metric-box' },
          el('div', { class: 'metric-label' }, '🥫 Pantry Calories'),
          el('div', { class: 'metric-val' }, fVal + ' kcal'),
          el('div', { class: 'metric-sub' }, fSub),
          calcBreakdown(P.calories.lines)
        ),
        el('div', { class: 'metric-box' },
          el('div', { class: 'metric-label' }, '🔋 Power Strategy'),
          el('div', { class: 'metric-val' }, pVal),
          el('div', { class: 'metric-sub' }, pSub),
          calcBreakdown(pw.lines)
        ),
        el('div', { class: 'metric-box' },
          el('div', { class: 'metric-label' }, '💊 Medication Runway'),
          el('div', { class: 'metric-val' }, medVal),
          el('div', { class: 'metric-sub' }, medSub),
          medLines.length ? calcBreakdown(medLines) : null
        ),
        el('div', { class: 'metric-box' },
          el('div', { class: 'metric-label' }, P.noVehicle ? '🚶 Evacuation Ride' : '🚗 Vehicle Floor'),
          el('div', { class: 'metric-val' }, vehVal),
          el('div', { class: 'metric-sub' }, vehSub)
        ),
        el('div', { class: 'metric-box' },
          el('div', { class: 'metric-label' }, '💵 Cash Reserve'),
          el('div', { class: 'metric-val' }, cashVal),
          el('div', { class: 'metric-sub' }, cashSub)
        )
      )
    );
  }

  function renderLocalIntelSummaryCard() {
    const pl = intel.place || {};
    const title = [pl.city, pl.stateAbbr || pl.stateName, intel.zip].filter(Boolean).join(', ') || intel.zip;
    const openCount = (intel.shelters?.items || []).filter((s) => s.status === 'open').length;
    const nwr = intel.nws?.nwr || {};
    const bits = [];
    if (pl.elevationFt !== null) bits.push(`Elev ${fmtFt(pl.elevationFt)}`);
    if (intel.nws?.office) bits.push(`NWS ${intel.nws.office}`);
    if (nwr.transmitter) bits.push(`NOAA Radio ${nwr.transmitter}${nwr.sameCode ? ` (SAME ${nwr.sameCode})` : ''}`);

    return el('section', { class: 'card stack-sm', 'aria-labelledby': 'local-sum-h2' },
      el('div', { class: 'row-between' },
        el('div', {},
          el('h2', { id: 'local-sum-h2' }, `📍 Offline Local Info: ${title}`),
          bits.length ? el('div', { class: 'roster-meta' }, bits.join(' · ')) : null
        ),
        el('div', { class: 'row' },
          navigator.onLine !== false && intel.zip ? el('button', {
            type: 'button', class: 'btn-secondary', style: 'font-size:0.8rem',
            onclick: () => runZipFetch(intel.zip)
          }, 'Refresh') : null,
          el('button', {
            type: 'button', class: 'btn-primary', style: 'font-size:0.8rem',
            onclick: () => {
              setView('crisis');
              requestAnimationFrame(() => document.getElementById('crisis-intel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
            }
          }, 'Open in Crisis Mode →')
        )
      ),
      el('div', { class: 'meta-strip' },
        el('span', { class: openCount ? 'status-pill open' : 'status-pill' }, `${intel.shelters?.items?.length || 0} Shelters (${openCount} open)`),
        el('span', { class: 'status-pill' }, `${intel.hospitals?.items?.length || 0} Hospitals`),
        el('span', { class: 'status-pill' }, `${intel.pharmacies?.items?.length || 0} Pharmacies`),
        el('span', { class: 'status-pill' }, `${intel.fireStations?.items?.length || 0} Fire/EMS`),
        intel.pinned?.length ? el('span', { class: 'status-pill pinned' }, `${intel.pinned.length} Pinned`) : null,
        intel.alerts?.items?.length ? el('span', { class: 'status-pill closed' }, `${intel.alerts.items.length} Active NWS Alert(s)`) : null
      ),
      intel.fetchedAt
        ? el('p', { class: 'field-hint' }, `Saved locally on ${fmtTimestamp(intel.fetchedAt)} — works offline.`)
        : el('p', { class: 'field-hint' }, 'State & hazard defaults applied offline. Connect once and tap Refresh to download shelters, hospitals, and alerts.')
    );
  }

  function renderReadinessCard() {
    const items = storageReadiness?.items || [];
    const dstDone = state.ritualLastDone.dst;
    return el('section', { class: 'card stack-sm', 'aria-labelledby': 'readiness-h2' },
      el('div', { class: 'row-between' },
        el('h2', { id: 'readiness-h2' }, '🔒 Offline Readiness Vault & Upkeep'),
        el('button', { type: 'button', class: 'guide-jump-btn', onclick: () => setView('card') }, 'Print My Card →')
      ),
      storageReadiness?.iosNonStandalone ? el('div', { class: 'callout tip' },
        el('p', {}, 'Safari on iPhone/iPad may erase data from sites not opened for 7 days. Tap ', el('strong', {}, 'Share → Add to Home Screen'), ' and export a backup copy.')
      ) : null,
      items.length ? el('ul', { class: 'readiness-list' },
        ...items.map((it) => el('li', { class: 'readiness-item' },
          el('div', {},
            el('strong', {}, `${it.ok ? '✓' : '○'} ${it.label}`),
            el('div', { class: 'roster-meta' }, it.detail)
          ),
          it.key === 'persisted' && !it.ok ? el('button', {
            type: 'button', class: 'btn-secondary', style: 'font-size:0.78rem',
            onclick: handlePersistRequest
          }, 'Keep my plan safe') : null,
          it.key === 'backup' ? el('button', {
            type: 'button', class: 'btn-secondary', style: 'font-size:0.78rem',
            onclick: exportBackup
          }, 'Export JSON') : null
        ))
      ) : null,
      el('div', { class: 'roster-meta', style: 'margin-top:0.2rem' },
        el('strong', {}, '15-Minute Maintenance Ritual: '),
        dstDone ? `Last completed ${dstDone}. ` : 'Run twice a year on Daylight Saving weekends (+ 3-month kid growth checks). ',
        el('button', { type: 'button', class: 'guide-jump-btn', onclick: () => jumpToGuideSection('D3') }, 'Open Checklist →')
      )
    );
  }

  async function refreshReadiness() {
    try {
      storageReadiness = await S.getStorageReadiness(state, intel);
      if (storageReadiness.persisted !== null) state.storageMeta.persisted = storageReadiness.persisted;
      if (state.view === 'start') renderStartView();
      syncSettingsStorageUI();
    } catch {}
  }

  async function handlePersistRequest() {
    state.storageMeta.persistRequested = true;
    const res = await S.requestPersistentStorage();
    state.storageMeta.persisted = res.persisted;
    persist(true);
    await refreshReadiness();
    showToast(res.persisted ? 'Phone storage locked against auto-cleanup' : 'Persistent storage not granted — export a JSON backup');
  }

  /* ==================== MODAL DIALOGS (MEMBER, PET, CUSTOM ITEM, CUSTOM PLACE) ==================== */
  function attachDialogCloseGuards(dlg, onClose) {
    if (!dlg) return;
    dlg.addEventListener('close', () => {
      const rv = dlg.returnValue;
      dlg.returnValue = '';
      onClose(rv);
    });
  }

  function renderMedCards(meds, listWrap, onChanged) {
    listWrap.replaceChildren();
    if (!meds.length) {
      listWrap.appendChild(el('p', { class: 'field-hint' }, 'No medications added yet.'));
      return;
    }
    meds.forEach((med, mi) => {
      const card = el('div', { class: 'repeatable-card' });
      const prnBox = el('div', { hidden: med.prn });
      const coldBox = el('div', { hidden: !med.coldChain });
      const customFreqWrap = el('div', { hidden: med.schedule !== 'custom' });

      const schedField = makeField({
        label: 'How often', type: 'select', value: med.schedule,
        attrs: { options: [...S.MED_SCHEDULES, { key: 'custom', label: 'Custom times/day' }] },
        onchange: (e) => {
          med.schedule = e.target.value;
          const found = S.MED_SCHEDULES.find((s) => s.key === med.schedule);
          if (found) med.timesPerDay = found.timesPerDay;
          med.prn = med.schedule === 'prn';
          prnBox.hidden = med.prn;
          customFreqWrap.hidden = med.schedule !== 'custom';
          persist();
        }
      });

      const supField = makeField({
        label: med.supply.mode === 'count' ? 'Pills / units on hand' : 'Days on hand',
        type: 'number',
        value: med.supply.mode === 'count' ? (med.supply.unitsOnHand ?? '') : (med.supply.days ?? ''),
        placeholder: med.supply.mode === 'count' ? 'e.g. 60' : 'e.g. 30',
        attrs: { min: 0, inputmode: 'numeric' },
        oninput: (e) => {
          const v = e.target.value === '' ? null : Number(e.target.value);
          if (med.supply.mode === 'count') med.supply.unitsOnHand = v;
          else med.supply.days = v;
          if (!med.supply.asOf && v !== null) med.supply.asOf = S.todayISO();
          persist();
        }
      });

      const rtDays = makeField({
        label: 'Room-temp limit (days)', type: 'number', value: med.roomTempLimitDays ?? '',
        placeholder: 'e.g. 28', attrs: { min: 0, inputmode: 'numeric' },
        oninput: (e) => { med.roomTempLimitDays = e.target.value === '' ? null : Number(e.target.value); persist(); }
      });
      const rtMaxF = makeField({
        label: 'Max temp (°F)', type: 'number', value: med.roomTempMaxF ?? '',
        placeholder: 'e.g. 86 or 77', attrs: { min: 32, max: 120, inputmode: 'numeric' },
        oninput: (e) => { med.roomTempMaxF = e.target.value === '' ? null : Number(e.target.value); persist(); }
      });

      prnBox.appendChild(el('div', { class: 'form-grid' },
        makeField({
          label: 'Supply tracking', type: 'select', value: med.supply.mode,
          attrs: { options: [{ key: 'days', label: 'Days on hand' }, { key: 'count', label: 'Pills / units count' }] },
          onchange: (e) => { med.supply.mode = e.target.value; persist(); renderMedCards(meds, listWrap, onChanged); }
        }).wrap,
        supField.wrap,
        med.supply.mode === 'count' ? makeField({
          label: 'Units per dose', type: 'number', value: med.unitsPerDose,
          attrs: { min: 0.25, max: 20, step: 0.25, inputmode: 'decimal' },
          oninput: (e) => { med.unitsPerDose = Number(e.target.value) || 1; persist(); }
        }).wrap : null,
        makeField({
          label: 'Counted on date', type: 'date', value: med.supply.asOf || S.todayISO(),
          onchange: (e) => { med.supply.asOf = e.target.value; persist(); }
        }).wrap
      ));

      coldBox.appendChild(el('div', { class: 'stack-sm', style: 'margin-top:0.35rem' },
        el('div', { class: 'form-grid' }, rtDays.wrap, rtMaxF.wrap),
        el('div', { class: 'field-hint' }, 'Typical FDA label limits (always verify your carton — varies by brand & unopened vs. in-use):'),
        el('div', { class: 'chip-group' },
          ...S.MED_ROOM_TEMP_PRESETS.map((pr) => el('button', {
            type: 'button', class: 'chip', title: pr.note || '',
            onclick: () => {
              med.roomTempLimitDays = pr.roomTempLimitDays;
              med.roomTempMaxF = pr.roomTempMaxF;
              rtDays.control.value = String(pr.roomTempLimitDays);
              rtMaxF.control.value = String(pr.roomTempMaxF);
              persist();
            }
          }, `${pr.label}: ${pr.roomTempLimitDays}d ≤${pr.roomTempMaxF}°F`))
        ),
        el('div', { class: 'field-hint' }, 'Note: An evaporative Frio wallet protects against heat spikes in dry/moderate air, but does NOT refrigerate to 36–46°F or extend a drug\'s room-temp day limit.')
      ));

      customFreqWrap.appendChild(makeField({
        label: 'Times per day', type: 'number', value: med.timesPerDay,
        attrs: { min: 0.1, max: 24, step: 0.5, inputmode: 'decimal' },
        oninput: (e) => { med.timesPerDay = Number(e.target.value) || 1; persist(); }
      }).wrap);

      card.appendChild(el('div', { class: 'row-between' },
        el('strong', {}, `Medication ${mi + 1}`),
        el('button', {
          type: 'button', class: 'btn-danger', style: 'font-size:0.75rem;padding:0.2rem 0.55rem',
          onclick: () => { meds.splice(mi, 1); persist(); renderMedCards(meds, listWrap, onChanged); if (onChanged) onChanged(); }
        }, 'Remove')
      ));
      card.appendChild(el('div', { class: 'form-grid' },
        makeField({ label: 'Name', value: med.name, list: 'common-meds-list', placeholder: 'e.g. Insulin glargine', oninput: (e) => { med.name = e.target.value; persist(); } }).wrap,
        makeField({ label: 'Strength / dose', value: med.strength, placeholder: 'e.g. 100 units/mL or 500 mg', oninput: (e) => { med.strength = e.target.value; persist(); } }).wrap,
        schedField.wrap,
        customFreqWrap,
        makeField({ label: 'Expires (month/year)', type: 'month', value: med.expires, onchange: (e) => { med.expires = e.target.value; persist(); } }).wrap,
        makeField({ label: 'Rx # / pharmacy note', value: med.rxNumber, placeholder: 'Optional', oninput: (e) => { med.rxNumber = e.target.value; persist(); } }).wrap
      ));
      card.appendChild(el('div', { class: 'chip-group' },
        makeCheckboxChip('As needed (PRN)', med.prn, (ck) => {
          med.prn = ck;
          if (ck) med.schedule = 'prn';
          else if (med.schedule === 'prn') { med.schedule = 'daily'; med.timesPerDay = 1; }
          schedField.control.value = med.schedule;
          prnBox.hidden = med.prn;
          persist();
        }),
        makeCheckboxChip('Critical / life-sustaining', med.critical, (ck) => { med.critical = ck; persist(); }),
        makeCheckboxChip('Needs refrigeration (cold-chain)', med.coldChain, (ck) => { med.coldChain = ck; coldBox.hidden = !ck; persist(); })
      ));
      card.appendChild(prnBox);
      card.appendChild(coldBox);
      card.appendChild(makeField({ label: 'Notes', value: med.notes, placeholder: 'Instructions, pharmacy phone…', oninput: (e) => { med.notes = e.target.value; persist(); } }).wrap);
      listWrap.appendChild(card);
    });
  }

  function renderAllergyCards(allergies, listWrap, onChanged) {
    listWrap.replaceChildren();
    if (!allergies.length) {
      listWrap.appendChild(el('p', { class: 'field-hint' }, 'No allergies listed.'));
      return;
    }
    allergies.forEach((al, ai) => {
      listWrap.appendChild(el('div', { class: 'repeatable-card' },
        el('div', { class: 'row-between' },
          el('strong', {}, `Allergy ${ai + 1}`),
          el('button', {
            type: 'button', class: 'btn-danger', style: 'font-size:0.75rem;padding:0.2rem 0.55rem',
            onclick: () => { allergies.splice(ai, 1); persist(); renderAllergyCards(allergies, listWrap, onChanged); if (onChanged) onChanged(); }
          }, 'Remove')
        ),
        el('div', { class: 'form-grid' },
          makeField({ label: 'Allergen', value: al.name, placeholder: 'e.g. Penicillin, Peanuts', oninput: (e) => { al.name = e.target.value; persist(); } }).wrap,
          makeField({ label: 'Type', type: 'select', value: al.kind, attrs: { options: S.ALLERGY_KINDS }, onchange: (e) => { al.kind = e.target.value; persist(); } }).wrap,
          makeField({ label: 'Reaction', value: al.reaction, placeholder: 'e.g. Hives, swelling', oninput: (e) => { al.reaction = e.target.value; persist(); } }).wrap,
          makeField({ label: 'Severity', type: 'select', value: al.severity, attrs: { options: [{ key: '', label: 'Not specified' }, { key: 'mild', label: 'Mild' }, { key: 'severe', label: 'Severe' }, { key: 'anaphylaxis', label: 'Anaphylaxis (life-threatening)' }] }, onchange: (e) => { al.severity = e.target.value; persist(); } }).wrap
        ),
        makeCheckboxChip('Carries epinephrine (EpiPen / Auvi-Q)', al.epinephrine, (ck) => { al.epinephrine = ck; persist(); })
      ));
    });
  }

  function openMemberDialog(memberId) {
    const m = state.household.members.find((x) => x.id === memberId);
    if (!m) return;
    activeMemberId = memberId;
    const dlg = document.getElementById('member-dialog');
    const body = document.getElementById('member-dialog-body');
    const foot = document.getElementById('member-dialog-foot');
    const titleEl = document.getElementById('member-dlg-title');
    if (!dlg || !body || !foot) return;

    const idx = state.household.members.indexOf(m);
    if (titleEl) titleEl.textContent = m.name ? `Edit: ${m.name}` : `Edit Person ${idx + 1}`;
    body.replaceChildren();

    // Shared medication datalist
    const datalist = el('datalist', { id: 'common-meds-list' },
      ...['Insulin glargine', 'Insulin lispro', 'Metformin', 'Albuterol HFA', 'EpiPen / Epinephrine', 'Dupixent', 'Levothyroxine', 'Lisinopril', 'Atorvastatin', 'Keppra (Levetiracetam)', 'Fluticasone', 'Vitamin D drops'].map((n) => el('option', { value: n }))
    );
    body.appendChild(datalist);

    // Dynamic age-dependent sections visibility
    const babyFieldset = el('fieldset', { class: 'field-fieldset' });
    const dueWrap = el('div', { hidden: !m.care.pregnant, style: 'margin-top:0.4rem' },
      makeField({ label: 'Estimated due date (optional)', type: 'date', value: m.care.dueDate, onchange: (e) => { m.care.dueDate = e.target.value; persist(); } }).wrap
    );
    const birthWrap = el('div', { hidden: !m.care.postpartum, style: 'margin-top:0.4rem' },
      makeField({ label: 'Baby birth date (optional)', type: 'date', value: m.care.birthDate, onchange: (e) => { m.care.birthDate = e.target.value; persist(); } }).wrap
    );
    const anyCare = Object.values(m.care).some(Boolean);
    const careDetails = el('details', { class: 'guide-sec', open: anyCare },
      el('summary', {}, 'Pregnancy, Postpartum & Body Care'),
      el('div', { class: 'guide-sec-body' },
        el('div', { class: 'chip-group' },
          makeCheckboxChip('Pregnant', m.care.pregnant, (ck) => { m.care.pregnant = ck; dueWrap.hidden = !ck; persist(); }),
          makeCheckboxChip('Recently gave birth (postpartum)', m.care.postpartum, (ck) => { m.care.postpartum = ck; birthWrap.hidden = !ck; persist(); }),
          makeCheckboxChip('Breastfeeding / chestfeeding', m.care.breastfeeding, (ck) => { m.care.breastfeeding = ck; persist(); }),
          makeCheckboxChip('Menstruates (adds no-water supplies)', m.care.menstruating, (ck) => { m.care.menstruating = ck; persist(); }),
          makeCheckboxChip('Uses incontinence supplies', m.care.incontinence, (ck) => { m.care.incontinence = ck; persist(); })
        ),
        dueWrap, birthWrap
      )
    );

    const renderAgeSections = () => {
      const mo = S.ageInMonths(m) ?? (S.AGE_GROUPS.find((g) => g.key === m.ageGroup)?.defaultMonths || 480);
      babyFieldset.hidden = mo >= 60;
      careDetails.hidden = mo < 120;
      babyFieldset.replaceChildren(
        el('legend', {}, 'Baby & Toddler Feeding / Diapers'),
        mo < 18 ? el('div', { class: 'stack-sm' },
          el('div', { class: 'field-label' }, 'Infant feeding'),
          makeRadioChips('mem-inf-feed', S.INFANT_FEEDING, m.infantFeeding || '', (v) => { m.infantFeeding = v; m.placeholder = false; persist(); })
        ) : null,
        el('div', { class: 'stack-sm', style: mo < 18 ? 'margin-top:0.5rem' : null },
          el('div', { class: 'field-label' }, 'Diapers'),
          makeRadioChips('mem-diapers', S.DIAPER_OPTS, m.diapers || 'none', (v) => { m.diapers = v; m.placeholder = false; persist(); })
        )
      );
    };

    const nameF = makeField({
      id: 'mem-name', label: 'Name', value: m.name, placeholder: 'e.g. Maya, Dad, Adult 1',
      attrs: { autocomplete: 'off' },
      oninput: (e) => {
        m.name = e.target.value;
        m.placeholder = false;
        if (titleEl) titleEl.textContent = m.name ? `Edit: ${m.name}` : `Edit Person ${idx + 1}`;
        persist();
      }
    });
    const ageValF = makeField({
      id: 'mem-age-val', label: 'Age (exact — auto-updates over time)', type: 'number',
      value: m.age.value ?? '', placeholder: 'Optional',
      attrs: { min: 0, max: 130, step: 0.5, inputmode: 'decimal' },
      oninput: (e) => {
        const raw = e.target.value;
        if (raw === '') {
          m.age.value = null;
          renderAgeSections();
        } else {
          const n = Number(raw);
          if (Number.isFinite(n) && n >= 0) {
            m.age.value = n;
            m.age.recordedAt = S.todayISO();
            m.ageGroup = S.memberGroup(m);
            m.placeholder = false;
            ageValF.errEl.hidden = true;
            ageValF.control.removeAttribute('aria-invalid');
            renderAgeSections();
          }
        }
        persist();
      }
    });
    const ageUnitF = makeField({
      id: 'mem-age-unit', label: 'Age unit', type: 'select', value: m.age.unit,
      attrs: { options: [{ key: 'years', label: 'Years' }, { key: 'months', label: 'Months' }] },
      onchange: (e) => { m.age.unit = e.target.value; if (m.age.value !== null) m.age.recordedAt = S.todayISO(); renderAgeSections(); persist(); }
    });
    const weightF = makeField({
      id: 'mem-weight', label: 'Weight (lbs — for pediatric dosing & formula)', type: 'number',
      value: m.weightLb ?? '', placeholder: 'Optional (e.g. 28)',
      attrs: { min: 1, max: 600, step: 0.5, inputmode: 'decimal' },
      oninput: (e) => {
        const raw = e.target.value;
        if (raw === '') { m.weightLb = null; weightF.errEl.hidden = true; weightF.control.removeAttribute('aria-invalid'); }
        else {
          const n = Number(raw);
          if (n >= 1 && n <= 600) { m.weightLb = n; m.placeholder = false; weightF.errEl.hidden = true; weightF.control.removeAttribute('aria-invalid'); }
        }
        persist();
      }
    });

    // Basics
    body.appendChild(el('fieldset', { class: 'field-fieldset' },
      el('legend', {}, 'Basics'),
      el('div', { class: 'form-grid' },
        nameF.wrap,
        makeField({
          label: 'Gender', type: 'select', value: m.gender,
          hint: 'Only used for food calorie estimates; pregnancy, nursing & period care are separate below.',
          attrs: { options: S.GENDERS },
          onchange: (e) => { m.gender = e.target.value; persist(); }
        }).wrap,
        ageValF.wrap,
        ageUnitF.wrap,
        weightF.wrap
      ),
      el('div', { class: 'stack-sm', style: 'margin-top:0.5rem' },
        el('div', { class: 'field-label' }, 'Or pick an age group (if exact age is unknown)'),
        makeRadioChips('mem-age-grp', S.AGE_GROUPS, m.ageGroup, (v) => {
          m.ageGroup = v; m.age.value = null; ageValF.control.value = ''; m.placeholder = false;
          renderAgeSections(); persist();
        })
      ),
      el('div', { style: 'margin-top:0.5rem' },
        makeCheckboxChip('Count this person in household food & water totals', m.countInPlan !== false, (ck) => { m.countInPlan = ck; persist(); })
      )
    ));

    // Baby & Toddler + Pregnancy & Body Care
    renderAgeSections();
    body.appendChild(babyFieldset);
    body.appendChild(careDetails);

    // Medications
    const medsList = el('div', { class: 'stack-sm' });
    const medsSummary = el('summary', {}, `Medications (${m.meds.length})`);
    const refreshMedsCount = () => { medsSummary.textContent = `Medications (${m.meds.length})`; };
    renderMedCards(m.meds, medsList, refreshMedsCount);
    body.appendChild(el('details', { class: 'guide-sec', open: m.meds.length > 0 },
      medsSummary,
      el('div', { class: 'guide-sec-body' },
        medsList,
        el('button', {
          type: 'button', class: 'btn-secondary',
          onclick: () => { m.meds.push(S.makeMed({ supply: { mode: 'days', days: null, unitsOnHand: null, asOf: S.todayISO() } })); persist(); renderMedCards(m.meds, medsList, refreshMedsCount); refreshMedsCount(); }
        }, '+ Add medication')
      )
    ));

    // Allergies
    const allergiesList = el('div', { class: 'stack-sm' });
    const allergiesSummary = el('summary', {}, `Allergies (${m.allergies.length})`);
    const refreshAllergiesCount = () => { allergiesSummary.textContent = `Allergies (${m.allergies.length})`; };
    renderAllergyCards(m.allergies, allergiesList, refreshAllergiesCount);
    body.appendChild(el('details', { class: 'guide-sec', open: m.allergies.length > 0 },
      allergiesSummary,
      el('div', { class: 'guide-sec-body' },
        allergiesList,
        el('button', {
          type: 'button', class: 'btn-secondary',
          onclick: () => { m.allergies.push({ id: S.uid('al'), name: '', kind: 'unknown', reaction: '', severity: '', epinephrine: false }); persist(); renderAllergyCards(m.allergies, allergiesList, refreshAllergiesCount); refreshAllergiesCount(); }
        }, '+ Add allergy')
      )
    ));

    // Conditions
    body.appendChild(el('details', { class: 'guide-sec', open: m.conditions.length > 0 },
      el('summary', {}, `Health Conditions (${m.conditions.length})`),
      el('div', { class: 'guide-sec-body' },
        el('div', { class: 'chip-group' },
          ...S.CONDITIONS.map((c) => makeCheckboxChip(c.label, m.conditions.includes(c.key), (ck) => {
            m.conditions = ck ? [...new Set([...m.conditions, c.key])] : m.conditions.filter((x) => x !== c.key);
            persist();
          }))
        )
      )
    ));

    // Medical Devices & Aids
    const devSpecsBox = el('div', { class: 'stack-sm' });
    const renderDevSpecs = () => {
      devSpecsBox.replaceChildren();
      for (const dev of m.devices) {
        const meta = S.DEVICES.find((x) => x.key === dev.type);
        if (!meta) continue;
        if (!meta.powered && dev.type !== 'hearing_aids' && dev.type !== 'other') continue;
        devSpecsBox.appendChild(el('div', { class: 'repeatable-card' },
          el('strong', { style: 'font-size:0.86rem' }, meta.label),
          dev.type === 'hearing_aids' ? el('div', { class: 'form-grid' },
            makeField({ label: 'Battery type / size', value: dev.battery, placeholder: 'e.g. 312 zinc or Rechargeable', oninput: (e) => { dev.battery = e.target.value; persist(); } }).wrap
          ) : el('div', { class: 'form-grid' },
            makeField({ label: 'Watts (optional)', type: 'number', value: dev.watts ?? (meta.watts ?? ''), placeholder: meta.watts ? `Default ~${meta.watts}W` : 'Optional', attrs: { min: 0, inputmode: 'numeric' }, oninput: (e) => { dev.watts = e.target.value === '' ? null : Number(e.target.value); persist(); } }).wrap,
            makeField({ label: 'Hours / day', type: 'number', value: dev.hoursPerDay ?? (meta.hours ?? ''), placeholder: meta.hours ? `Default ${meta.hours}h` : 'Optional', attrs: { min: 0, max: 24, step: 0.5, inputmode: 'decimal' }, oninput: (e) => { dev.hoursPerDay = e.target.value === '' ? null : Number(e.target.value); persist(); } }).wrap
          ),
          (dev.type === 'cpap' || dev.type === 'bipap') ? makeCheckboxChip('Uses heated humidifier (+200–400 Wh/night)', dev.humidifier, (ck) => { dev.humidifier = ck; persist(); }) : null
        ));
      }
    };
    renderDevSpecs();
    body.appendChild(el('details', { class: 'guide-sec', open: m.devices.length > 0 },
      el('summary', {}, `Medical Devices & Aids (${m.devices.length})`),
      el('div', { class: 'guide-sec-body' },
        el('div', { class: 'chip-group' },
          ...S.DEVICES.map((d) => makeCheckboxChip(d.label, m.devices.some((x) => x.type === d.key), (ck) => {
            if (ck && !m.devices.some((x) => x.type === d.key)) m.devices.push({ id: S.uid('dv'), type: d.key, watts: d.watts ?? null, hoursPerDay: d.hours ?? null, humidifier: false, battery: '', notes: '' });
            else if (!ck) m.devices = m.devices.filter((x) => x.type !== d.key);
            renderDevSpecs();
            persist();
          }))
        ),
        devSpecsBox
      )
    ));

    // Mobility, Sensory & Diet
    const msdCount = m.mobility.length + m.sensory.length + m.diet.length;
    body.appendChild(el('details', { class: 'guide-sec', open: msdCount > 0 },
      el('summary', {}, `Mobility, Hearing/Vision & Diet (${msdCount})`),
      el('div', { class: 'guide-sec-body stack-sm' },
        el('div', { class: 'field-label' }, 'Mobility'),
        el('div', { class: 'chip-group' }, ...S.MOBILITY_OPTS.map((o) => makeCheckboxChip(o.label, m.mobility.includes(o.key), (ck) => { m.mobility = ck ? [...new Set([...m.mobility, o.key])] : m.mobility.filter((x) => x !== o.key); persist(); }))),
        el('div', { class: 'field-label', style: 'margin-top:0.4rem' }, 'Hearing, Vision & Communication'),
        el('div', { class: 'chip-group' }, ...S.SENSORY_OPTS.map((o) => makeCheckboxChip(o.label, m.sensory.includes(o.key), (ck) => { m.sensory = ck ? [...new Set([...m.sensory, o.key])] : m.sensory.filter((x) => x !== o.key); persist(); }))),
        el('div', { class: 'field-label', style: 'margin-top:0.4rem' }, 'Diet & Nutrition'),
        el('div', { class: 'chip-group' }, ...S.DIET_OPTS.map((o) => makeCheckboxChip(o.label, m.diet.includes(o.key), (ck) => { m.diet = ck ? [...new Set([...m.diet, o.key])] : m.diet.filter((x) => x !== o.key); persist(); })))
      )
    ));

    // Medical ID & Notes
    body.appendChild(el('details', { class: 'guide-sec', open: Boolean(m.bloodType || m.tetanusDate || m.notes) },
      el('summary', {}, 'Medical ID, Tetanus & Notes'),
      el('div', { class: 'guide-sec-body' },
        el('div', { class: 'form-grid' },
          makeField({ label: 'Blood type', type: 'select', value: m.bloodType, attrs: { options: S.BLOOD_TYPES.map((b) => ({ key: b, label: b || 'Not specified' })) }, onchange: (e) => { m.bloodType = e.target.value; persist(); } }).wrap,
          makeField({ label: 'Last tetanus shot', type: 'text', value: m.tetanusDate, placeholder: 'e.g. 2024-06 (5-yr dirty-wound rule)', oninput: (e) => { m.tetanusDate = e.target.value; persist(); } }).wrap
        ),
        makeField({ label: 'Additional medical / comfort notes', type: 'textarea', value: m.notes, placeholder: 'Anything responders or family should know…', oninput: (e) => { m.notes = e.target.value; persist(); } }).wrap
      )
    ));

    // Legacy v1 notes
    if (m.legacy) {
      const legText = [m.legacy.role && `Role: ${m.legacy.role}`, m.legacy.allergiesText && `Allergies: ${m.legacy.allergiesText}`, m.legacy.medsText && `Meds: ${m.legacy.medsText}`, m.legacy.coldChainText && `Cold-chain: ${m.legacy.coldChainText}`].filter(Boolean).join(' · ');
      body.appendChild(el('div', { class: 'callout info stack-sm' },
        el('strong', {}, 'From your previous Medication Card'),
        el('p', { style: 'font-size:0.82rem' }, legText),
        el('div', { class: 'row' },
          el('button', {
            type: 'button', class: 'btn-secondary', style: 'font-size:0.78rem',
            onclick: () => { m.notes = [m.notes, legText].filter(Boolean).join('\n'); m.legacy = null; persist(true); openMemberDialog(m.id); }
          }, 'Copy to notes'),
          el('button', {
            type: 'button', class: 'btn-secondary', style: 'font-size:0.78rem',
            onclick: () => { m.legacy = null; persist(true); openMemberDialog(m.id); }
          }, 'Dismiss')
        )
      ));
    }

    // Footer with Delete + Done
    foot.replaceChildren(
      state.household.members.length > 1 ? el('button', {
        type: 'button', class: 'btn-danger', style: 'margin-inline-end:auto',
        onclick: () => {
          state.household.members = state.household.members.filter((x) => x.id !== m.id);
          activeMemberId = null;
          persist(true);
          dlg.close('deleted');
          renderActiveView();
          showToast('Removed person');
        }
      }, 'Delete person') : null,
      el('button', { type: 'submit', value: 'done', class: 'btn-primary' }, 'Done')
    );

    if (!dlg.open) dlg.showModal();
  }

  function openPetDialog(petId) {
    const pet = state.household.pets.find((x) => x.id === petId);
    if (!pet) return;
    activePetId = petId;
    const dlg = document.getElementById('pet-dialog');
    const body = document.getElementById('pet-dialog-body');
    const foot = document.getElementById('pet-dialog-foot');
    const titleEl = document.getElementById('pet-dlg-title');
    if (!dlg || !body || !foot) return;

    if (titleEl) titleEl.textContent = pet.name ? `Edit Pet: ${pet.name}` : 'Edit Pet';
    body.replaceChildren();

    const medsList = el('div', { class: 'stack-sm' });
    renderMedCards(pet.meds, medsList);

    body.appendChild(el('div', { class: 'form-grid' },
      makeField({ label: 'Pet type', type: 'select', value: pet.type, attrs: { options: S.PET_TYPES.map((t) => ({ key: t, label: t.replace('_', ' ') })) }, onchange: (e) => { pet.type = e.target.value; pet.placeholder = false; persist(); } }).wrap,
      makeField({ label: 'Name', value: pet.name, placeholder: 'e.g. Rex, Luna', oninput: (e) => { pet.name = e.target.value; pet.placeholder = false; persist(); } }).wrap,
      makeField({ label: 'How many', type: 'number', value: pet.count, attrs: { min: 1, max: 50, inputmode: 'numeric' }, oninput: (e) => { pet.count = Math.max(1, Math.min(50, Math.round(Number(e.target.value) || 1))); persist(); } }).wrap,
      makeField({ label: 'Weight (lbs — for dog food/water)', type: 'number', value: pet.weightLb ?? '', placeholder: 'e.g. 45', attrs: { min: 0.5, max: 2500, step: 0.5, inputmode: 'decimal' }, oninput: (e) => { pet.weightLb = e.target.value === '' ? null : Number(e.target.value); persist(); } }).wrap,
      makeField({ label: 'Vet clinic name', value: pet.vet.name, placeholder: 'Optional', oninput: (e) => { pet.vet.name = e.target.value; persist(); } }).wrap,
      makeField({ label: 'Vet phone', type: 'tel', value: pet.vet.phone, placeholder: '(xxx) xxx-xxxx', oninput: (e) => { pet.vet.phone = e.target.value; persist(); } }).wrap,
      makeField({ label: 'Microchip ID', value: pet.microchipId, placeholder: 'Optional', oninput: (e) => { pet.microchipId = e.target.value; persist(); } }).wrap,
      makeField({ label: 'Rabies / vaccines date', type: 'month', value: pet.vaccinesDate, onchange: (e) => { pet.vaccinesDate = e.target.value; persist(); } }).wrap
    ));
    body.appendChild(makeCheckboxChip('Has a carrier / crate / leash ready to grab', pet.hasCarrier, (ck) => { pet.hasCarrier = ck; persist(); }));
    body.appendChild(el('details', { class: 'guide-sec', open: pet.meds.length > 0 },
      el('summary', {}, `Pet Medications (${pet.meds.length})`),
      el('div', { class: 'guide-sec-body' },
        medsList,
        el('button', {
          type: 'button', class: 'btn-secondary',
          onclick: () => { pet.meds.push(S.makeMed({ supply: { mode: 'days', days: null, unitsOnHand: null, asOf: S.todayISO() } })); persist(); renderMedCards(pet.meds, medsList); }
        }, '+ Add pet medication')
      )
    ));
    body.appendChild(makeField({ label: 'Pet notes', type: 'textarea', value: pet.notes, placeholder: 'Diet, anxiety tips, boarding clinic…', oninput: (e) => { pet.notes = e.target.value; persist(); } }).wrap);

    foot.replaceChildren(
      el('button', {
        type: 'button', class: 'btn-danger', style: 'margin-inline-end:auto',
        onclick: () => {
          state.household.pets = state.household.pets.filter((x) => x.id !== pet.id);
          activePetId = null;
          persist(true);
          dlg.close('deleted');
          renderActiveView();
        }
      }, 'Delete pet'),
      el('button', { type: 'submit', value: 'done', class: 'btn-primary' }, 'Done')
    );

    if (!dlg.open) dlg.showModal();
  }

  function openCustomItemDialog(mode = 'shop', itemId = null) {
    const dlg = document.getElementById('custom-item-dialog');
    const form = document.getElementById('custom-item-dialog-form');
    const body = document.getElementById('custom-item-dialog-body');
    const foot = document.getElementById('custom-item-dialog-foot');
    const titleEl = document.getElementById('custom-item-dlg-title');
    if (!dlg || !form || !body || !foot) return;

    customItemCtx = { mode, id: itemId };
    body.replaceChildren();

    if (mode === 'gobag') {
      if (titleEl) titleEl.textContent = 'Add Custom Go-Bag Item';
      const draft = { group: 'backpack', text: '' };
      const groupF = makeField({
        label: 'Which bag?', type: 'select', value: draft.group,
        attrs: { options: [{ key: 'lastMinute', label: 'Last-Minute Grab List' }, { key: 'backpack', label: 'Pre-Packed Backpack' }, { key: 'carTote', label: 'Pre-Packed Car Tote / Second Bag' }] },
        onchange: (e) => { draft.group = e.target.value; }
      });
      const textF = makeField({ label: 'Item to pack', value: '', placeholder: 'e.g. Spare house key, comfort blanket', attrs: { required: true }, oninput: (e) => { draft.text = e.target.value; textF.errEl.hidden = true; textF.control.removeAttribute('aria-invalid'); } });
      body.appendChild(groupF.wrap);
      body.appendChild(textF.wrap);
      form.onsubmit = (e) => {
        if (e.submitter && e.submitter.value !== 'save') return;
        const txt = textF.control.value.trim();
        if (!txt) {
          e.preventDefault();
          textF.control.setAttribute('aria-invalid', 'true');
          textF.errEl.textContent = 'Enter an item to add.';
          textF.errEl.hidden = false;
          textF.control.focus();
          return;
        }
        state.custom.gobagItems.push(S.makeCustomGobagItem({ group: groupF.control.value, text: txt }));
        persist(true);
        renderActiveView();
        showToast('Added Go-Bag item');
      };
      foot.replaceChildren(
        el('button', { type: 'submit', value: 'cancel', formnovalidate: true, class: 'btn-secondary' }, 'Cancel'),
        el('button', { type: 'submit', value: 'save', class: 'btn-primary' }, 'Save Item')
      );
      dlg.showModal();
      return;
    }

    // Shop custom item
    const existing = itemId ? state.custom.shopItems.find((x) => x.id === itemId) : null;
    if (titleEl) titleEl.textContent = existing ? 'Edit Custom Shopping Item' : 'Add Custom Shopping Item';
    const draft = existing ? { ...existing } : S.makeCustomShopItem();

    const nameF = makeField({ label: 'Item name', value: draft.title, placeholder: 'e.g. Spare prescription sunglasses', attrs: { required: true }, oninput: (e) => { draft.title = e.target.value; nameF.errEl.hidden = true; nameF.control.removeAttribute('aria-invalid'); } });
    const tierF = makeField({
      label: 'Tier', type: 'select', value: String(draft.tier),
      attrs: { options: [{ key: '0', label: 'Tier 0 · Free / Do Today' }, { key: '1', label: 'Tier 1 · Must Buy' }, { key: '2', label: 'Tier 2 · Nice to Buy' }, { key: '3', label: 'Tier 3 · Optional' }] },
      onchange: (e) => { draft.tier = Number(e.target.value); }
    });
    const qtyF = makeField({ label: 'Quantity', value: draft.qty, placeholder: 'e.g. 2 bottles', oninput: (e) => { draft.qty = e.target.value; } });
    const loF = makeField({ label: 'Estimated cost low ($)', type: 'number', value: draft.costLo ?? '', placeholder: 'Optional', attrs: { min: 0, inputmode: 'numeric' }, oninput: (e) => { draft.costLo = e.target.value === '' ? null : Number(e.target.value); } });
    const hiF = makeField({ label: 'Estimated cost high ($)', type: 'number', value: draft.costHi ?? '', placeholder: 'Optional', attrs: { min: 0, inputmode: 'numeric' }, oninput: (e) => { draft.costHi = e.target.value === '' ? null : Number(e.target.value); } });
    const memF = makeField({
      label: 'For person (optional)', type: 'select', value: draft.memberId || '',
      attrs: { options: [{ key: '', label: 'Whole household' }, ...state.household.members.map((m, idx) => ({ key: m.id, label: S.displayName(m, idx) }))] },
      onchange: (e) => { draft.memberId = e.target.value || null; }
    });
    const notesF = makeField({ label: 'Notes / where stored', type: 'textarea', value: draft.notes, placeholder: 'Optional notes…', oninput: (e) => { draft.notes = e.target.value; } });

    body.appendChild(el('div', { class: 'form-grid' }, nameF.wrap, tierF.wrap, qtyF.wrap, memF.wrap, loF.wrap, hiF.wrap));
    body.appendChild(notesF.wrap);

    form.onsubmit = (e) => {
      if (e.submitter && e.submitter.value !== 'save') return;
      const t = nameF.control.value.trim();
      if (!t) {
        e.preventDefault();
        nameF.control.setAttribute('aria-invalid', 'true');
        nameF.errEl.textContent = 'Enter an item name.';
        nameF.errEl.hidden = false;
        nameF.control.focus();
        return;
      }
      draft.title = t;
      const item = S.makeCustomShopItem(draft);
      if (existing) {
        const i = state.custom.shopItems.findIndex((x) => x.id === existing.id);
        if (i >= 0) state.custom.shopItems[i] = item;
      } else {
        state.custom.shopItems.push(item);
      }
      persist(true);
      renderActiveView();
      showToast(existing ? 'Updated item' : 'Added custom item');
    };

    foot.replaceChildren(
      existing ? el('button', {
        type: 'button', class: 'btn-danger', style: 'margin-inline-end:auto',
        onclick: () => {
          state.custom.shopItems = state.custom.shopItems.filter((x) => x.id !== existing.id);
          delete state.checked[existing.id];
          persist(true);
          dlg.close('deleted');
          renderActiveView();
        }
      }, 'Delete') : null,
      el('button', { type: 'submit', value: 'cancel', formnovalidate: true, class: 'btn-secondary' }, 'Cancel'),
      el('button', { type: 'submit', value: 'save', class: 'btn-primary' }, 'Save Item')
    );

    dlg.showModal();
  }

  function openCustomPlaceDialog() {
    const dlg = document.getElementById('custom-place-dialog');
    const form = document.getElementById('custom-place-dialog-form');
    const body = document.getElementById('custom-place-dialog-body');
    const foot = document.getElementById('custom-place-dialog-foot');
    if (!dlg || !form || !body || !foot) return;

    const draft = { kind: 'shelter', name: '', address: '', city: intel.place?.city || '', state: intel.place?.stateAbbr || '', zip: intel.zip || '', phone: '', pets: false, ada: false, hours: '' };
    body.replaceChildren();

    const nameF = makeField({ label: 'Place name', value: '', placeholder: 'e.g. Lincoln Community Center, Aunt Maria\'s House', attrs: { required: true }, oninput: (e) => { draft.name = e.target.value; nameF.errEl.hidden = true; nameF.control.removeAttribute('aria-invalid'); } });
    const kindF = makeField({
      label: 'Type', type: 'select', value: 'shelter',
      attrs: { options: [{ key: 'shelter', label: 'Shelter' }, { key: 'cooling', label: 'Cooling / Warming Center' }, { key: 'hospital', label: 'Hospital / Urgent Care' }, { key: 'pharmacy', label: 'Pharmacy' }, { key: 'meetup', label: 'Family Meetup Spot' }, { key: 'other', label: 'Other' }] },
      onchange: (e) => { draft.kind = e.target.value; }
    });
    const addrF = makeField({ label: 'Street address', value: '', placeholder: '123 Main St', oninput: (e) => { draft.address = e.target.value; } });
    const phoneF = makeField({ label: 'Phone (optional)', type: 'tel', value: '', placeholder: '(xxx) xxx-xxxx', oninput: (e) => { draft.phone = e.target.value; } });
    const cityF = makeField({ label: 'City', value: draft.city, oninput: (e) => { draft.city = e.target.value; } });
    const stateF = makeField({ label: 'State', value: draft.state, attrs: { maxlength: 2 }, oninput: (e) => { draft.state = e.target.value.toUpperCase(); } });
    const notesF = makeField({ label: 'Hours / notes', value: '', placeholder: 'e.g. Backup generator, enter east door', oninput: (e) => { draft.hours = e.target.value; } });

    body.appendChild(el('div', { class: 'form-grid' }, nameF.wrap, kindF.wrap, addrF.wrap, phoneF.wrap, cityF.wrap, stateF.wrap));
    body.appendChild(el('div', { class: 'chip-group' },
      makeCheckboxChip('Pets allowed', false, (ck) => { draft.pets = ck; }),
      makeCheckboxChip('Wheelchair / ADA accessible', false, (ck) => { draft.ada = ck; })
    ));
    body.appendChild(notesF.wrap);

    form.onsubmit = (e) => {
      if (e.submitter && e.submitter.value !== 'save') return;
      const n = nameF.control.value.trim();
      if (!n) {
        e.preventDefault();
        nameF.control.setAttribute('aria-invalid', 'true');
        nameF.errEl.textContent = 'Enter a place name.';
        nameF.errEl.hidden = false;
        nameF.control.focus();
        return;
      }
      draft.name = n;
      intel = I.addPinnedPlace(intel, draft);
      I.saveIntel(intel);
      renderActiveView();
      showToast(`Pinned "${n}" offline`);
    };

    foot.replaceChildren(
      el('button', { type: 'submit', value: 'cancel', formnovalidate: true, class: 'btn-secondary' }, 'Cancel'),
      el('button', { type: 'submit', value: 'save', class: 'btn-primary' }, 'Save Place')
    );

    dlg.showModal();
  }

  /* ==================== VIEW 2: TIERED SHOPPING LIST ==================== */
  function ensureBuyListState() {
    if (!state.buyList || typeof state.buyList !== 'object') {
      state.buyList = S.normalize(state).buyList;
    }
    return state.buyList;
  }

  function getBuyCatalog(force = false) {
    if (!B || typeof B.buildBuyCatalog !== 'function') {
      return { groups: [], skuById: {}, groupById: {} };
    }
    if (force || !buyCatalogCache) {
      const P = getP();
      const alerts = S.calcAlerts(state, P, intel, S.todayISO(), getReadinessEnv());
      buyCatalogCache = B.buildBuyCatalog(DATA, P, state, alerts);
    }
    return buyCatalogCache;
  }

  function getSelectedBuyCount() {
    const bl = ensureBuyListState();
    if (B && typeof B.summarizeSelection === 'function') {
      return B.summarizeSelection(getBuyCatalog(), bl).totalSkus;
    }
    return Object.values(bl.selected || {}).filter(Boolean).length;
  }

  function syncShopBuyButton() {
    const btn = document.getElementById('btn-open-buy-builder');
    if (!btn) return;
    const selCount = getSelectedBuyCount();
    btn.textContent = selCount > 0 ? `🛒 Buy List (${selCount})` : '🛒 Build Buy List';
  }

  function renderShopView() {
    const root = document.getElementById('view-shop');
    if (!root) return;
    root.replaceChildren();
    buyCatalogCache = null;

    const sf = state.shopFilter;
    const tierOptions = [
      ['all', 'All Tiers'], ['0', '🟣 Tier 0 Free'], ['1', '🟠 Tier 1 Must-Buy'], ['2', '🟢 Tier 2 Nice'], ['3', '⚪ Tier 3 Optional']
    ];

    const searchInput = el('input', {
      type: 'search', class: 'search-input',
      placeholder: 'Search items, models, brands (e.g. Sawyer, Jackery, HEPA, bleach)…',
      'aria-label': 'Filter shopping items',
      value: sf.query,
      oninput: (e) => { state.shopFilter.query = e.target.value; persist(); renderShopListOnly(); }
    });

    const selCount = getSelectedBuyCount();

    root.appendChild(el('div', { class: 'sticky-controls stack-sm' },
      el('div', { class: 'row-between' },
        el('h1', { id: 'shop-h1', style: 'font-size:1.25rem' }, 'Shopping List (By Tier)'),
        el('div', { class: 'row' },
          el('span', { id: 'shop-count-badge', style: 'font-size:0.8rem;font-weight:700;color:var(--ink-muted)' }, ''),
          el('button', {
            type: 'button', class: 'btn-secondary', style: 'font-size:0.78rem;padding:0.3rem 0.65rem',
            onclick: () => openCustomItemDialog('shop')
          }, '+ Add my own item'),
          el('button', {
            type: 'button',
            id: 'btn-open-buy-builder',
            class: 'btn-primary',
            style: 'font-size:0.78rem;padding:0.35rem 0.7rem',
            onclick: () => openShopBuilderDialog()
          }, selCount > 0 ? `🛒 Buy List (${selCount})` : '🛒 Build Buy List')
        )
      ),
      el('div', { class: 'tier-tabs-scroll', role: 'group', 'aria-label': 'Filter by tier' },
        ...tierOptions.map(([val, lbl]) => el('button', {
          type: 'button', class: 'tier-filter-btn', 'aria-pressed': String(sf.tier === val),
          onclick: () => { state.shopFilter.tier = val; persist(); renderShopView(); }
        }, lbl))
      ),
      searchInput,
      el('div', { class: 'row', style: 'font-size:0.8rem;gap:0.85rem' },
        el('label', { class: 'row', style: 'gap:0.35rem;cursor:pointer;min-block-size:32px' },
          el('input', {
            type: 'checkbox', checked: sf.hideSkipped, style: 'width:18px;height:18px;accent-color:var(--accent)',
            onchange: (e) => { state.shopFilter.hideSkipped = e.target.checked; persist(); renderShopListOnly(); }
          }),
          'Match my household profile'
        ),
        el('label', { class: 'row', style: 'gap:0.35rem;cursor:pointer;min-block-size:32px' },
          el('input', {
            type: 'checkbox', checked: sf.hideDone, style: 'width:18px;height:18px;accent-color:var(--accent)',
            onchange: (e) => { state.shopFilter.hideDone = e.target.checked; persist(); renderShopListOnly(); }
          }),
          'Hide completed'
        )
      )
    ));

    root.appendChild(el('div', { id: 'shop-list-wrap', class: 'stack-sm' }));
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

    const P = getP();
    const alerts = S.calcAlerts(state, P, intel, S.todayISO(), getReadinessEnv());
    const fullList = S.buildShopList(DATA, P, state, alerts);
    const sf = state.shopFilter;
    const q = (sf.query || '').trim().toLowerCase();
    const calm = state.prefs.calmMode;

    const inTier = fullList.filter((e) => sf.tier === 'all' || String(e.plan.effectiveTier) === sf.tier);
    const hiddenByProfileCount = inTier.filter((e) => !e.plan.relevant).length;

    const filtered = inTier.filter((e) => {
      if (sf.hideSkipped && !e.plan.relevant) return false;
      if (sf.hideDone && state.checked[e.item.id]) return false;
      if (q) {
        const it = e.item;
        const hay = [
          it.title, it.category, it.why || '', e.plan.qtyText || '',
          e.plan.reasons.join(' '), (it.runs || []).map((r) => r.t).join(' '), (it.tags || []).join(' ')
        ].join(' ').toLowerCase();
        if (!q.split(/\s+/).filter(Boolean).every((tok) => hay.includes(tok))) return false;
      }
      return true;
    });

    const doneCount = filtered.filter((e) => state.checked[e.item.id]).length;
    if (badge) badge.textContent = `${doneCount}/${filtered.length} done`;

    if (!filtered.length) {
      wrap.appendChild(el('div', { class: 'callout info' },
        el('p', {}, 'No items match your current filters. Try switching to "All Tiers" or turning off "Match my household profile".')
      ));
      return;
    }

    const tierNames = {
      0: ['t0', '🟣 TIER 0 · FREE / DO TODAY — $0 Gear Spend'],
      1: ['t1', '🟠 TIER 1 · MUST BUY — Sleep-Well Baseline'],
      2: ['t2', '🟢 TIER 2 · NICE TO BUY — Self-Sufficiency & Comfort'],
      3: ['t3', '⚪ TIER 3 · OPTIONAL — Deep Prep & Custom Upgrades']
    };

    let lastTier = null;
    let lastCat = null;
    const isOnline = navigator.onLine !== false;

    for (const entry of filtered) {
      const { item, plan } = entry;
      const effTier = plan.effectiveTier;

      if (effTier !== lastTier) {
        lastTier = effTier;
        lastCat = null;
        const [tcls, ttitle] = tierNames[effTier];
        const st = S.computeTierStats(DATA, effTier, P, state, { list: fullList, alerts });
        wrap.appendChild(el('div', {
          class: 'row-between',
          style: `margin-top:0.65rem;padding:0.55rem 0.75rem;border-radius:10px;background:var(--${tcls}-bg);color:var(--${tcls}-ink);font-weight:700;font-size:0.86rem`
        },
          el('span', {}, ttitle),
          !calm && (effTier === 1 || effTier === 2)
            ? el('span', { style: 'font-size:0.8rem' }, `Rem: ${S.formatMoneyRange(st.remLo, st.remHi)}`)
            : el('span', { style: 'font-size:0.8rem' }, `${st.done}/${st.total}`)
        ));
      }

      if (item.category !== lastCat) {
        lastCat = item.category;
        wrap.appendChild(el('div', { class: 'cat-header' }, item.category));
      }

      const isChecked = Boolean(state.checked[item.id]);
      let descRuns = item.runs || [];
      if (descRuns.length > 1) {
        const firstT = (descRuns[0].t || '').trim();
        if (firstT === item.title || firstT.replace(/[—–:\s]+$/, '') === item.title) {
          descRuns = descRuns.slice(1).map((r, idx) => idx === 0 ? { ...r, t: (r.t || '').replace(/^\s*[—–:]\s*/, '') } : r);
        }
      }

      const costStr = !calm && plan.cost ? S.formatMoneyRange(plan.cost[0], plan.cost[1]) : '';
      const card = el('article', { class: 'shop-item' + (isChecked ? ' checked' : ''), 'data-item-id': item.id },
        el('label', { class: 'check-wrap' },
          el('input', {
            type: 'checkbox', checked: isChecked, 'aria-label': 'Mark done: ' + item.title,
            onchange: (e) => { state.checked[item.id] = e.target.checked; buyCatalogCache = null; persist(); renderShopListOnly(); }
          })
        ),
        el('div', { class: 'item-body' },
          el('div', { class: 'item-title' }, item.title),
          el('div', { class: 'meta-strip' },
            plan.priority === 'boost' ? el('span', { class: 'badge-boost' }, '▲ Priority for your hazards') : null,
            plan.promoted ? el('span', { class: 'badge-promoted' }, `Moved up from Tier ${item.tier}`) : null,
            item.custom ? el('span', { class: 'badge-yours' }, 'Yours') : null,
            ...(item.tags || []).filter((t) => t !== '[Yours]' && t !== '[For You]').map((t) => el('span', { class: 'tag-badge ' + tagClass(t) }, t)),
            plan.qtyText ? el('span', { class: 'tag-badge' }, 'Qty: ' + plan.qtyText) : null,
            costStr ? el('span', { class: 'cost-chip' }, costStr) : null
          ),
          descRuns.length ? el('div', { class: 'item-desc' }, renderRuns(descRuns)) : null,
          plan.reasons.length ? el('div', { style: 'font-size:0.8rem;color:var(--accent-ink);font-weight:600' }, 'Why for you: ' + plan.reasons.join(' · ')) : null,
          ...plan.dietNotes.map((dn) => el('div', { class: 'diet-callout' }, dn)),
          item.why ? el('div', { style: 'font-size:0.8rem;color:var(--ink-muted)' }, 'Why: ' + item.why) : null,
          el('div', { class: 'item-actions' },
            !calm ? (item.links || []).map((lk) => el('a', {
              class: 'buy-link', href: lk.url, target: '_blank', rel: 'noopener noreferrer',
              title: isOnline ? 'Open verified retailer link' : 'Offline — link opens when internet returns'
            }, lk.label + (isOnline ? ' ↗' : ' (online)'))) : null,
            item.detailSec ? el('button', {
              type: 'button', class: 'guide-jump-btn', onclick: () => jumpToGuideSection(item.detailSec)
            }, `Guide: ${item.detailSec} →`) : null,
            item.custom ? el('button', {
              type: 'button', class: 'guide-jump-btn', onclick: () => openCustomItemDialog('shop', item.id)
            }, 'Edit') : null,
            item.custom ? el('button', {
              type: 'button', class: 'guide-jump-btn',
              onclick: () => {
                state.custom.shopItems = state.custom.shopItems.filter((x) => x.id !== item.id);
                delete state.checked[item.id];
                buyCatalogCache = null;
                persist(true);
                renderShopListOnly();
              }
            }, 'Remove') : null
          )
        )
      );
      wrap.appendChild(card);
    }

    if (sf.hideSkipped && hiddenByProfileCount > 0) {
      wrap.appendChild(el('div', { class: 'callout info row-between', style: 'margin-top:0.5rem' },
        el('span', {}, `${hiddenByProfileCount} item${hiddenByProfileCount === 1 ? '' : 's'} hidden because they don't apply to your household profile.`),
        el('button', {
          type: 'button', class: 'btn-secondary', style: 'font-size:0.8rem',
          onclick: () => { state.shopFilter.hideSkipped = false; persist(); renderShopView(); }
        }, 'Show all')
      ));
    }

    if (sf.tier === 'all' && !q && !calm && DATA.reconciliation?.length) {
      wrap.appendChild(el('details', { class: 'guide-sec', style: 'margin-top:1rem' },
        el('summary', {}, '🧮 Budget Reconciliation (Baseline Guide Reference)'),
        el('div', { class: 'guide-sec-body' },
          ...DATA.reconciliation.map((tbl) => el('div', { class: 'stack-sm' },
            el('div', { class: 'guide-h3' }, tbl.title),
            buildSimpleTable(tbl.headers, tbl.rows.map((r) => r.map((c) => [{ t: c }])), tbl.title)
          ))
        )
      ));
    }
    syncShopBuyButton();
  }

  /* ==================== BUY LIST & AGENT PROMPT BUILDER MODAL ==================== */
  function isSafeHttpUrl(url) {
    return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
  }

  function formatScaledCost(costRange, qty, defaultQty) {
    if (!Array.isArray(costRange) || costRange.length < 2) return '';
    const factor = Math.max(1, Number(qty) || 1) / Math.max(1, Number(defaultQty) || 1);
    return S.formatMoneyRange(Math.round(costRange[0] * factor), Math.round(costRange[1] * factor));
  }

  function getSkuQty(sku) {
    const bl = ensureBuyListState();
    const raw = bl.qty?.[sku.skuId];
    return raw !== undefined && raw !== null ? raw : sku.defaultQty;
  }

  function updateBuySummaryUI() {
    const bl = ensureBuyListState();
    const cat = getBuyCatalog();
    const sum = typeof B.summarizeSelection === 'function'
      ? B.summarizeSelection(cat, bl)
      : { totalSkus: 0, tier0Count: 0, purchaseCount: 0, estLo: 0, estHi: 0, completedParentIds: [] };

    const footerEl = document.getElementById('buy-footer-summary');
    if (footerEl) {
      if (sum.totalSkus === 0) {
        footerEl.textContent = '0 items selected';
      } else {
        const parts = [`${sum.totalSkus} item${sum.totalSkus === 1 ? '' : 's'} selected`];
        if (sum.purchaseCount > 0 && sum.estHi > 0) {
          parts.push(`est. ${S.formatMoneyRange(sum.estLo, sum.estHi)}`);
        }
        if (sum.tier0Count > 0) {
          parts.push(`${sum.tier0Count} free $0`);
        }
        let txt = parts.join(' · ');
        if (bl.budgetCap && sum.estLo > bl.budgetCap) {
          txt += ` (over $${bl.budgetCap.toLocaleString('en-US')} cap)`;
        }
        footerEl.textContent = txt;
      }
    }

    const empty = sum.totalSkus === 0;
    for (const btnId of [
      'btn-share-agent-prompt',
      'btn-dl-agent-prompt',
      'btn-mark-owned-agent',
      'btn-print-shoplist',
      'btn-share-human-list',
      'btn-dl-human-list',
      'btn-mark-owned-human'
    ]) {
      const b = document.getElementById(btnId);
      if (!b) continue;
      if (empty) b.setAttribute('aria-disabled', 'true');
      else b.removeAttribute('aria-disabled');
    }

    syncShopBuyButton();
    return sum;
  }

  function buildBuyStepper(sku, onQtyChanged) {
    const cur = getSkuQty(sku);
    const valSpan = el('span', { class: 'buy-qty-val' }, `${cur} ${sku.unit}`);
    const decBtn = el('button', {
      type: 'button',
      'aria-label': `Decrease quantity for ${sku.name}`,
      disabled: cur <= 1
    }, '−');
    const incBtn = el('button', {
      type: 'button',
      'aria-label': `Increase quantity for ${sku.name}`,
      disabled: cur >= 999
    }, '+');

    const applyDelta = (delta) => {
      const bl = ensureBuyListState();
      const now = getSkuQty(sku);
      const next = Math.min(999, Math.max(1, now + delta));
      if (next === sku.defaultQty) delete bl.qty[sku.skuId];
      else bl.qty[sku.skuId] = next;
      persist();
      valSpan.textContent = `${next} ${sku.unit}`;
      decBtn.disabled = next <= 1;
      incBtn.disabled = next >= 999;
      if (decBtn.disabled && document.activeElement === decBtn) incBtn.focus({ preventScroll: true });
      if (incBtn.disabled && document.activeElement === incBtn) decBtn.focus({ preventScroll: true });
      if (onQtyChanged) onQtyChanged(next);
      updateBuySummaryUI();
    };

    decBtn.addEventListener('click', () => applyDelta(-1));
    incBtn.addEventListener('click', () => applyDelta(1));

    return el('div', {
      class: 'buy-qty-stepper',
      role: 'group',
      'aria-label': `Quantity for ${sku.name}`
    }, decBtn, valSpan, incBtn);
  }

  function renderBuyPickerItems() {
    const container = document.getElementById('buy-items-container');
    if (!container) return;
    const cat = getBuyCatalog();
    const bl = ensureBuyListState();

    const q = buySearchQuery.trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    const filtered = (cat.groups || []).filter((g) => {
      if (buyHideOwned && g.owned) return false;
      if (tokens.length) {
        const hay = [
          g.title, g.category, g.why,
          ...(g.skus || []).flatMap((s) => [s.name, s.spec, s.guardrail, s.unit])
        ].join(' ').toLowerCase();
        if (!tokens.every((tok) => hay.includes(tok))) return false;
      }
      return true;
    });

    if (!filtered.length) {
      container.replaceChildren(el('div', { class: 'callout info stack-sm' },
        el('p', {}, q
          ? `No items match "${buySearchQuery.trim()}". Try another keyword or uncheck "Hide already owned items".`
          : 'All matching items for your household are already marked Owned. Uncheck "Hide already owned items" to select replacements or extras.'),
        (q || buyHideOwned) ? el('div', { class: 'row' },
          el('button', {
            type: 'button',
            class: 'btn-secondary',
            style: 'font-size:0.8rem',
            onclick: () => {
              buySearchQuery = '';
              buyHideOwned = false;
              const sEl = document.getElementById('buy-search-input');
              const hEl = document.getElementById('buy-hide-owned');
              if (sEl) sEl.value = '';
              if (hEl) hEl.checked = false;
              renderBuyPickerItems();
            }
          }, 'Show all items')
        ) : null
      ));
      updateBuySummaryUI();
      return;
    }

    const tierMeta = {
      0: ['t0', '🟣 TIER 0 · FREE ONLINE PREP & FORMS ($0 — Safe Agent Tasks)'],
      1: ['t1', '🟠 TIER 1 · MUST BUY — Sleep-Well Baseline'],
      2: ['t2', '🟢 TIER 2 · NICE TO BUY — Self-Sufficiency & Comfort'],
      3: ['t3', '⚪ TIER 3 · OPTIONAL — Deep Prep & Custom Upgrades']
    };

    const byTier = { 0: [], 1: [], 2: [], 3: [] };
    for (const g of filtered) {
      const t = [0, 1, 2, 3].includes(g.tier) ? g.tier : 1;
      byTier[t].push(g);
    }

    const frag = document.createDocumentFragment();
    for (const tierNum of [0, 1, 2, 3]) {
      const list = byTier[tierNum];
      if (!list.length) continue;
      const [tcls, ttitle] = tierMeta[tierNum];
      frag.appendChild(el('div', { class: `buy-tier-hdr tier-pill ${tcls}` }, ttitle));

      for (const group of list) {
        if (group.skus.length === 1) {
          const sku = group.skus[0];
          const isSel = Boolean(bl.selected[sku.skuId]);
          const priceSpan = group.tier === 0
            ? el('span', { class: 'tag-badge buy-free-pill' }, '$0 · Agent task')
            : (group.costRange ? el('span', { class: 'cost-chip' }, formatScaledCost(group.costRange, getSkuQty(sku), sku.defaultQty)) : null);

          const row = el('div', {
            class: 'buy-single-row' + (isSel ? ' selected' : '') + (group.owned ? ' owned' : '')
          });
          const chk = el('input', {
            type: 'checkbox',
            checked: isSel,
            'aria-label': `Select ${group.title}`,
            onchange: (e) => {
              bl.selected = B.toggleSkuSelection(sku, group, bl, e.target.checked);
              persist();
              row.classList.toggle('selected', e.target.checked);
              updateBuySummaryUI();
            }
          });

          const controlsRow = el('div', { class: 'buy-single-controls' },
            group.tier > 0 ? buildBuyStepper(sku, (nextQty) => {
              if (priceSpan && group.costRange) {
                priceSpan.textContent = formatScaledCost(group.costRange, nextQty, sku.defaultQty);
              }
            }) : null,
            priceSpan,
            group.owned ? el('span', { class: 'status-pill open' }, 'Owned') : null,
            group.tier > 0 ? el('span', { class: 'tag-badge' }, B.STORE_GROUPS?.[sku.storeGroup]?.label || sku.storeGroup) : null
          );

          row.append(
            el('label', { class: 'check-wrap' }, chk),
            el('div', { class: 'buy-item-main' },
              el('div', { class: 'buy-item-title' }, group.title),
              controlsRow,
              sku.guardrail ? el('div', { class: 'buy-sku-warn' }, `⚠️ ${sku.guardrail}`) : null
            )
          );
          frag.appendChild(row);
        } else {
          let gs = B.getGroupSelectionState(group, bl);
          const bucket = el('div', {
            class: 'buy-bucket' + (gs.state === 'all' ? ' all' : (gs.state === 'partial' ? ' partial' : '')) + (group.owned ? ' owned' : '')
          });

          const formatCountLabel = (st) => {
            const pureChoice = group.skus.every((s) => Boolean(s.choiceGroup)) && group.choiceGroups.length === 1;
            if (pureChoice && st.selectedCount === 1) return '1 model picked';
            return `${st.selectedCount}/${st.totalCount} selected`;
          };

          const countBadge = el('span', { class: 'tag-badge buy-count-badge' }, formatCountLabel(gs));
          const parentChk = el('input', {
            type: 'checkbox',
            checked: gs.state === 'all',
            'aria-label': `Select ${group.title}`
          });
          parentChk.indeterminate = (gs.state === 'partial');

          const skuCheckboxes = new Map();
          const skuRows = new Map();

          const syncBucketUI = () => {
            gs = B.getGroupSelectionState(group, bl);
            parentChk.checked = (gs.state === 'all');
            parentChk.indeterminate = (gs.state === 'partial');
            bucket.classList.toggle('all', gs.state === 'all');
            bucket.classList.toggle('partial', gs.state === 'partial');
            countBadge.textContent = formatCountLabel(gs);
            for (const s of group.skus) {
              const sChk = skuCheckboxes.get(s.skuId);
              const sRow = skuRows.get(s.skuId);
              const on = Boolean(bl.selected[s.skuId]);
              if (sChk) sChk.checked = on;
              if (sRow) sRow.classList.toggle('selected', on);
            }
            updateBuySummaryUI();
          };

          parentChk.addEventListener('change', (e) => {
            bl.selected = B.toggleGroupSelection(group, bl, e.target.checked);
            persist();
            syncBucketUI();
          });

          const priceSpan = group.tier === 0
            ? el('span', { class: 'tag-badge buy-free-pill' }, '$0 · Agent tasks')
            : (group.costRange ? el('span', { class: 'cost-chip' }, S.formatMoneyRange(group.costRange[0], group.costRange[1])) : null);

          const headRow = el('div', { class: 'buy-bucket-head' },
            el('label', { class: 'check-wrap' }, parentChk),
            el('div', { class: 'buy-item-main' },
              el('div', { class: 'buy-item-top' },
                el('span', { class: 'buy-bucket-title' }, group.title),
                priceSpan
              ),
              el('div', { class: 'meta-strip' },
                countBadge,
                group.hasChoiceGroup ? el('span', { class: 'tag-badge' }, 'Pick 1 model') : null,
                group.owned ? el('span', { class: 'status-pill open' }, 'Owned') : null
              )
            )
          );

          const detailsEl = el('details', {
            class: 'buy-bucket-details',
            open: openBuyBuckets.has(group.parentId),
            ontoggle: (e) => {
              if (e.currentTarget.open) openBuyBuckets.add(group.parentId);
              else openBuyBuckets.delete(group.parentId);
            }
          },
            el('summary', { class: 'buy-bucket-summary' }, `Choose exact items (${group.skus.length})`),
            el('div', { class: 'buy-bucket-body' },
              ...group.skus.map((sku) => {
                const sOn = Boolean(bl.selected[sku.skuId]);
                const sChk = el('input', {
                  type: 'checkbox',
                  checked: sOn,
                  'aria-label': `Select ${sku.name}`,
                  onchange: (e) => {
                    bl.selected = B.toggleSkuSelection(sku, group, bl, e.target.checked);
                    persist();
                    syncBucketUI();
                  }
                });
                const sRow = el('div', { class: 'buy-sku-row' + (sOn ? ' selected' : '') },
                  el('label', { class: 'check-wrap' }, sChk),
                  el('div', { class: 'buy-item-main' },
                    el('div', { class: 'buy-sku-name' }, sku.name),
                    el('div', { class: 'meta-strip' },
                      sku.choiceGroup ? el('span', { class: 'tag-badge' }, 'Pick one') : null,
                      sku.recommended ? el('span', { class: 'status-pill open' }, 'Recommended') : null,
                      !sku.choiceGroup && sku.defaultSelect === false ? el('span', { class: 'tag-badge' }, 'Optional') : null,
                      group.tier > 0 ? el('span', { class: 'tag-badge' }, B.STORE_GROUPS?.[sku.storeGroup]?.label || sku.storeGroup) : null
                    ),
                    group.tier > 0 ? buildBuyStepper(sku) : null,
                    sku.spec ? el('div', { class: 'buy-sku-spec' }, sku.spec) : null,
                    sku.guardrail ? el('div', { class: 'buy-sku-warn' }, `⚠️ ${sku.guardrail}`) : null
                  )
                );
                skuCheckboxes.set(sku.skuId, sChk);
                skuRows.set(sku.skuId, sRow);
                return sRow;
              })
            )
          );

          bucket.append(headRow, detailsEl);
          frag.appendChild(bucket);
        }
      }
    }

    container.replaceChildren(frag);
    updateBuySummaryUI();
  }

  function renderBuyPrefsControls() {
    const bl = ensureBuyListState();
    const storeWrap = document.getElementById('buy-store-chips');
    if (storeWrap) {
      const selectedStores = new Set(bl.stores || []);
      storeWrap.replaceChildren(
        ...(B.PREFERRED_STORES || []).map((st) =>
          makeCheckboxChip(st.label, selectedStores.has(st.key), (ck) => {
            const cur = new Set(bl.stores || []);
            if (ck) cur.add(st.key);
            else cur.delete(st.key);
            bl.stores = [...cur];
            persist();
            renderBuyPromptAndChecklistOnly();
          }, 'buy-stores')
        )
      );
    }

    const fulfillWrap = document.getElementById('buy-fulfillment-chips');
    if (fulfillWrap) {
      const opts = [
        { key: 'either', label: 'Either' },
        { key: 'delivery', label: 'Delivery' },
        { key: 'pickup', label: 'Pickup' }
      ];
      fulfillWrap.replaceChildren(
        ...opts.map((opt) => el('label', { class: 'chip-input' },
          el('input', {
            type: 'radio',
            name: 'buy-fulfillment',
            value: opt.key,
            checked: (bl.fulfillment || 'either') === opt.key,
            onchange: () => {
              bl.fulfillment = opt.key;
              persist();
              renderBuyPromptAndChecklistOnly();
            }
          }),
          el('span', {}, opt.label)
        ))
      );
    }

    const budgetEl = document.getElementById('buy-budget-cap');
    if (budgetEl && document.activeElement !== budgetEl) {
      budgetEl.value = bl.budgetCap ?? '';
    }
  }

  function renderBuyPromptAndChecklistOnly() {
    const bl = ensureBuyListState();
    const cat = getBuyCatalog();
    const P = getP();

    const preEl = document.getElementById('buy-agent-prompt');
    if (preEl && typeof B.generateAgentPrompt === 'function') {
      const promptObj = B.generateAgentPrompt(cat, bl, P, intel);
      preEl.textContent = promptObj.text;
    }

    const previewEl = document.getElementById('buy-human-preview');
    if (previewEl && typeof B.generateHumanChecklist === 'function') {
      const humanObj = B.generateHumanChecklist(cat, bl, P);
      if (!humanObj.groups.length) {
        previewEl.replaceChildren(
          el('div', { class: 'callout info' },
            el('p', {}, 'No items selected yet. Go to ', el('strong', {}, '1. Pick Items'), ' and check items or tap a quick preset like ', el('strong', {}, 'Unowned Tier 1'), '.'))
        );
      } else {
        const metaLines = [
          `${humanObj.totalSkus} item${humanObj.totalSkus === 1 ? '' : 's'} (${humanObj.purchaseCount} to buy${humanObj.purchaseCount > 0 && humanObj.estHi > 0 ? `, est. ${S.formatMoneyRange(humanObj.estLo, humanObj.estHi)}` : ''}${humanObj.tier0Count > 0 ? `, ${humanObj.tier0Count} free $0` : ''})`
        ];
        if (bl.budgetCap) metaLines.push(`Budget Cap: $${bl.budgetCap.toLocaleString('en-US')}`);
        if (bl.customNote) metaLines.push(`Notes: ${bl.customNote}`);

        previewEl.replaceChildren(
          el('div', { class: 'callout info stack-sm' },
            ...metaLines.map((ln) => el('p', { style: 'font-size:0.82rem;margin:0' }, ln))
          ),
          ...humanObj.groups.map((g) => el('section', { class: 'card card-tight stack-sm buy-human-group' },
            el('div', { class: 'row-between' },
              el('strong', { style: 'font-size:0.92rem' }, `${g.icon} ${g.label}`),
              el('span', { class: 'tag-badge' }, `${g.items.length}`)
            ),
            el('ul', { class: 'buy-human-list' },
              ...g.items.map((it) => {
                const safeLinks = (it.links || []).filter((l) => isSafeHttpUrl(l.url));
                return el('li', { class: 'buy-human-item' },
                  el('span', { class: 'buy-check-box', 'aria-hidden': 'true' }, '☐'),
                  el('div', { class: 'buy-human-item-body' },
                    el('div', { class: 'buy-human-item-title' },
                      el('strong', {}, it.name),
                      it.tier > 0 ? ` — ${it.qty} ${it.unit}` : ''
                    ),
                    it.guardrail ? el('div', { class: 'buy-sku-warn' }, `⚠️ ${it.guardrail}`) : null,
                    safeLinks.length ? el('div', { class: 'item-actions' },
                      ...safeLinks.map((lk) => el('a', {
                        class: 'buy-link',
                        href: lk.url,
                        target: '_blank',
                        rel: 'noopener noreferrer'
                      }, `${lk.label} ↗`))
                    ) : null
                  )
                );
              })
            )
          ))
        );
      }
    }

    updateBuySummaryUI();
  }

  function renderBuyOutputs() {
    renderBuyPrefsControls();
    renderBuyPromptAndChecklistOnly();
  }

  function setBuyTab(tabKey, moveFocus = false) {
    const valid = ['pick', 'agent', 'human'];
    if (!valid.includes(tabKey)) tabKey = 'pick';
    activeBuyTab = tabKey;

    document.querySelectorAll('#shop-builder-tablist [role="tab"]').forEach((tab) => {
      const isSel = tab.dataset.buyTab === tabKey;
      tab.setAttribute('aria-selected', String(isSel));
      tab.tabIndex = isSel ? 0 : -1;
      if (isSel) {
        tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        if (moveFocus) tab.focus();
      }
    });

    for (const key of valid) {
      const panel = document.getElementById('buy-panel-' + key);
      if (panel) panel.hidden = (key !== tabKey);
    }

    if (tabKey === 'agent' || tabKey === 'human') {
      renderBuyOutputs();
    }

    const nextBtn = document.getElementById('btn-buy-next-step');
    if (nextBtn) {
      if (tabKey === 'pick') nextBtn.textContent = 'Next: Agent Prompt →';
      else if (tabKey === 'agent') nextBtn.textContent = 'Next: Checklist →';
      else nextBtn.textContent = 'Back to Pick Items';
    }

    const sheetBody = document.querySelector('#shop-builder-dialog .sheet-body');
    if (sheetBody) sheetBody.scrollTop = 0;
  }

  function openShopBuilderDialog() {
    const dlg = document.getElementById('shop-builder-dialog');
    if (!dlg) return;
    const bl = ensureBuyListState();
    buyCatalogCache = null;

    const searchEl = document.getElementById('buy-search-input');
    if (searchEl) searchEl.value = buySearchQuery;
    const hideOwnedEl = document.getElementById('buy-hide-owned');
    if (hideOwnedEl) hideOwnedEl.checked = buyHideOwned;
    const noteEl = document.getElementById('buy-custom-note');
    if (noteEl && document.activeElement !== noteEl) {
      noteEl.value = bl.customNote || '';
    }
    const budgetEl = document.getElementById('buy-budget-cap');
    if (budgetEl && document.activeElement !== budgetEl) {
      budgetEl.value = bl.budgetCap ?? '';
    }

    renderBuyPickerItems();
    renderBuyOutputs();
    setBuyTab(activeBuyTab, false);
    if (!dlg.open) dlg.showModal();
  }

  function legacyCopyText(text) {
    const previousFocus = document.activeElement;
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0;font-size:16px';
    document.body.append(field);
    field.select();
    try { field.setSelectionRange(0, text.length); } catch {}
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      field.remove();
      if (previousFocus && typeof previousFocus.focus === 'function') {
        try { previousFocus.focus({ preventScroll: true }); } catch {}
      }
    }
  }

  async function copyTextWithFeedback(text, statusElId) {
    let ok = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        ok = true;
      } else {
        ok = legacyCopyText(text);
      }
    } catch {
      ok = legacyCopyText(text);
    }

    const statusEl = document.getElementById(statusElId);
    if (!statusEl) {
      showToast(ok ? 'Copied to clipboard' : 'Copy failed — try Download instead');
      return ok;
    }
    clearTimeout(copyStatusTimers.get(statusEl));
    let msg = ok ? 'Copied' : 'Copy failed';
    if (msg === lastBuyCopyMsg) msg += '\u00A0';
    lastBuyCopyMsg = msg;

    statusEl.textContent = '';
    statusEl.classList.remove('show', 'error');
    if (!ok) statusEl.classList.add('error');
    requestAnimationFrame(() => {
      statusEl.textContent = msg;
      statusEl.classList.add('show');
    });
    copyStatusTimers.set(statusEl, setTimeout(() => {
      statusEl.classList.remove('show', 'error');
      statusEl.textContent = '';
    }, 2200));
    return ok;
  }

  function downloadTextFile(text, filename, mime) {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 1500);
    showToast(`Downloaded ${filename}`);
  }

  async function shareOrDownloadText(title, text, filename, mime) {
    const sum = updateBuySummaryUI();
    if (sum.totalSkus === 0) {
      showToast('Select at least 1 item in "1. Pick Items" first');
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text });
        showToast('Shared successfully');
        return;
      } catch (err) {
        if (err && (err.name === 'AbortError' || /abort/i.test(String(err.name || '')))) {
          return;
        }
      }
    }
    downloadTextFile(text, filename, mime);
  }

  function markSelectedAsOwned() {
    const bl = ensureBuyListState();
    const cat = getBuyCatalog();
    const sum = typeof B.summarizeSelection === 'function'
      ? B.summarizeSelection(cat, bl)
      : { totalSkus: 0, completedParentIds: [] };

    if (sum.totalSkus === 0) {
      showToast('Select at least 1 item in "1. Pick Items" first');
      return;
    }
    if (!sum.completedParentIds.length) {
      showToast('No complete items to mark Owned — partial buckets stay checked in your Buy List');
      return;
    }

    for (const parentId of sum.completedParentIds) {
      state.checked[parentId] = true;
      const grp = cat.groupById?.[parentId];
      for (const sku of (grp?.skus || [])) {
        delete bl.selected[sku.skuId];
      }
    }
    buyCatalogCache = null;
    persist(true);
    renderActiveView();
    renderBuyPickerItems();
    renderBuyOutputs();
    showToast(`Marked ${sum.completedParentIds.length} item(s) as Owned & cleared from Buy List`);
  }

  /* ==================== VIEW 3: CRISIS MODE ==================== */
  function startPowerOutTimers(P) {
    let started = 0;
    if (!state.timers.some((t) => t.label === 'Fridge Closed Limit' && t.endAt > Date.now())) {
      startTimer('Fridge Closed Limit', 4 * 3600, { silent: true });
      started++;
    }
    for (const x of P.coldChainMeds) {
      const days = Number(x.med.roomTempLimitDays);
      if (Number.isFinite(days) && days > 0) {
        const exists = state.timers.some((t) => t.medId === x.med.id && t.endAt > Date.now());
        if (!exists) {
          startTimer(`${x.med.name || 'Cold-chain med'} (${x.ownerName})`, Math.round(days * 86400), { kind: 'coldchain', medId: x.med.id, silent: true });
          started++;
        }
      }
    }
    renderActiveTimers();
    showToast(started ? `Started ${started} outage timer${started === 1 ? '' : 's'}` : 'Outage timers are already running');
    document.getElementById('timers-sec')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderCrisisView() {
    const root = document.getElementById('view-crisis');
    if (!root) return;
    root.replaceChildren();
    const P = getP();
    const today = S.todayISO();

    // Header + Power Just Went Out
    root.appendChild(el('div', { class: 'callout danger stack-sm' },
      el('div', { class: 'row-between' },
        el('h1', { id: 'crisis-h1', style: 'font-size:1.25rem;color:var(--danger-ink)' }, '🚨 Crisis Mode — 100% Offline Toolbelt'),
        el('div', { class: 'row' },
          el('button', {
            type: 'button', class: 'btn-primary', style: 'font-size:0.8rem',
            onclick: () => startPowerOutTimers(P)
          }, '⚡ Power Just Went Out'),
          el('button', {
            type: 'button', class: 'btn-secondary', style: 'font-size:0.78rem;padding:0.3rem 0.65rem',
            onclick: () => toggleRedLight()
          }, document.documentElement.dataset.redlight === 'on' ? 'Exit Red-Light' : '🔦 Red-Light')
        )
      ),
      el('p', {}, '24/7 hotlines, saved local shelters & hospitals, your household medical sheet, pediatric dosing, bleach water calculator, safety timers, utility shutoffs, and evacuation checklists.')
    ));

    // 1. 24/7 Hotlines (+ saved user contacts/utility numbers)
    const hotlines = DATA.hotlines.filter((h) => !h.name.includes('DMHC') || P.isCA || !P.stateAbbr);
    const customPhones = [
      ['Utility Electric Outage', state.home.utilities.electricName || 'Electric company', state.home.utilities.outagePhone],
      ['Gas Company', 'Gas emergency / leak', state.home.utilities.gasPhone],
      ['Water Utility', 'Water emergency', state.home.utilities.waterPhone],
      ['Pediatrician', 'Saved on My Card', state.contacts.pediatrician],
      ['Primary Doctor / OB', 'Saved on My Card', state.contacts.pcp || state.contacts.obDoctor],
      ['Pharmacy', 'Saved on My Card', state.contacts.pharmacy],
      ['Veterinarian', 'Saved on My Card', state.contacts.vet]
    ].map(([name, note, raw]) => ({ name, note, raw, tel: I.sanitizeTel(raw) })).filter((x) => x.tel);

    root.appendChild(el('section', { class: 'card stack-sm', 'aria-labelledby': 'hotlines-h2' },
      el('h2', { id: 'hotlines-h2' }, '☎️ 24/7 Emergency & Saved Contacts'),
      el('div', { class: 'hotline-grid' },
        ...hotlines.map((h) => el('a', { class: 'hotline-btn' + (h.urgent ? ' urgent' : ''), href: 'tel:' + h.tel },
          el('div', { style: 'min-inline-size:0' },
            el('div', { style: 'font-weight:700;font-size:0.88rem' }, h.name),
            el('div', { style: 'font-size:0.76rem;color:var(--ink-muted)' }, h.note)
          ),
          el('span', { class: 'hotline-num' }, h.display)
        )),
        ...customPhones.map((c) => el('a', { class: 'hotline-btn', href: 'tel:' + c.tel },
          el('div', { style: 'min-inline-size:0' },
            el('div', { style: 'font-weight:700;font-size:0.88rem' }, c.name),
            el('div', { style: 'font-size:0.76rem;color:var(--ink-muted)' }, c.note)
          ),
          el('span', { class: 'hotline-num' }, c.tel)
        ))
      )
    ));

    // 1.5 First 15 Minutes — Action Playbooks
    const pbCard = renderPlaybooksCard(P);
    if (pbCard) root.appendChild(pbCard);

    // 2. Household Critical Medical & Evac Sheet
    root.appendChild(renderCrisisRosterSection(P, today));

    // 3. Offline Saved Shelters, Hospitals & Local Intel
    root.appendChild(renderCrisisIntelSection(P));

    // 4. Pediatric Fever & Pain Dosing Calculator (AAP)
    const kidShortcuts = state.household.members
      .map((m, idx) => ({ m, idx, mo: S.ageInMonths(m) ?? (S.AGE_GROUPS.find((g) => g.key === m.ageGroup)?.defaultMonths || 480) }))
      .filter((x) => x.m.weightLb && x.m.weightLb >= 6 && x.mo < 156);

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
        el('span', { style: 'color:var(--ink-muted);font-weight:600' }, 'From Household:'),
        ...kidShortcuts.map(({ m, idx, mo }) => el('button', {
          type: 'button', class: 'chip', 'aria-pressed': String(state.doseMemberId === m.id),
          onclick: () => {
            state.doseMemberId = m.id;
            state.doseWeight = Number(m.weightLb);
            state.doseAge = mo < 3 ? 'lt3m' : mo < 6 ? '3to5m' : mo < 24 ? '6to23m' : '2plus';
            persist();
            renderCrisisView();
          }
        }, `${S.displayName(m, idx)} (${fmtLb(m.weightLb)})`))
      ));
    }

    const ages = [['lt3m', 'Under 3 mo'], ['3to5m', '3–5 months'], ['6to23m', '6–23 months'], ['2plus', '2+ years']];
    doseSec.appendChild(el('div', {},
      el('div', { class: 'field-label' }, '1. Child Age'),
      el('div', { class: 'chip-group' },
        ...ages.map(([val, lbl]) => el('button', {
          type: 'button', class: 'chip', 'aria-pressed': String(state.doseAge === val),
          onclick: () => { state.doseAge = val; persist(); renderCrisisView(); }
        }, lbl))
      )
    ));

    const wInput = el('input', {
      id: 'dose-weight-in', type: 'number', min: 6, max: 95, step: 1, value: state.doseWeight,
      'aria-label': 'Child weight in pounds',
      style: 'width:88px;text-align:center;font-weight:700;font-family:var(--font-mono);background:var(--surface-2);border:1px solid var(--border-strong);border-radius:8px;padding:0.35rem',
      oninput: (e) => {
        const v = Number(e.target.value);
        if (v >= 6 && v <= 95) { state.doseWeight = v; persist(); updateDoseReadout(); }
      }
    });
    const wRange = el('input', {
      type: 'range', min: 10, max: 95, step: 1, value: Math.min(95, Math.max(10, state.doseWeight)),
      'aria-label': 'Slide child weight in pounds',
      style: 'flex:1;min-inline-size:160px;accent-color:var(--accent)',
      oninput: (e) => { state.doseWeight = Number(e.target.value); wInput.value = String(state.doseWeight); persist(); updateDoseReadout(); }
    });
    doseSec.appendChild(el('div', {},
      el('label', { for: 'dose-weight-in', class: 'field-label' }, '2. Child Current Weight (lbs)'),
      el('div', { class: 'row' }, wRange, wInput, el('span', { style: 'font-weight:700' }, 'lbs'))
    ));
    doseSec.appendChild(el('div', { id: 'dose-readout' }));
    doseSec.appendChild(el('details', { class: 'guide-sec', style: 'margin-top:0.4rem' },
      el('summary', {}, '⛔ 9 Absolute Pediatric Bans & Immediate ER Red Flags'),
      el('div', { class: 'guide-sec-body' },
        el('div', { class: 'callout danger' }, el('p', {}, el('strong', {}, 'NEVER GIVE CHILDREN:')), el('ul', { class: 'guide-list' }, ...DATA.dosing.bans.map((b) => el('li', {}, b)))),
        el('div', { class: 'callout tip' }, el('p', {}, el('strong', {}, 'CALL PEDIATRICIAN OR SEEK ER IMMEDIATELY FOR:')), el('ul', { class: 'guide-list' }, ...DATA.dosing.erRedFlags.map((f) => el('li', {}, f))))
      )
    ));
    root.appendChild(doseSec);
    updateDoseReadout();

    // 5. Water Disinfection Calculator
    const wc = state.waterCalc;
    root.appendChild(el('section', { class: 'card stack-sm', 'aria-labelledby': 'water-calc-h2' },
      el('div', { class: 'row-between' },
        el('h2', { id: 'water-calc-h2' }, '💧 Emergency Water Disinfection Calculator (EPA / CDC)'),
        el('button', { type: 'button', class: 'guide-jump-btn', onclick: () => jumpToGuideSection('A1.5') }, 'Treatment Table →')
      ),
      el('p', { class: 'field-hint', style: 'margin:0' }, `Your household needs about ${fmtGalDay(P.water.perDay)} (${fmtGal(P.water.targetGal)} for ${P.D} days).${P.highAltitude ? ' High-altitude 3-min boil is pre-checked.' : ''}`),
      el('div', { class: 'form-grid' },
        el('div', { class: 'form-field' },
          el('label', { for: 'wc-gal' }, 'Water Volume (Gallons)'),
          el('input', {
            id: 'wc-gal', type: 'number', min: 1, max: 100, step: 0.5, value: wc.gallons,
            oninput: (e) => { wc.gallons = Math.max(0.5, Number(e.target.value) || 1); persist(); updateWaterReadout(); }
          })
        ),
        el('div', { class: 'form-field' },
          el('label', { for: 'wc-str' }, 'Plain Unscented Bleach Concentration'),
          el('select', {
            id: 'wc-str',
            onchange: (e) => { wc.strength = e.target.value; persist(); updateWaterReadout(); }
          },
            el('option', { value: '6', selected: wc.strength === '6' }, '6% sodium hypochlorite (8 drops/gal)'),
            el('option', { value: '7.5', selected: wc.strength === '7.5' }, '7.5% sodium hypochlorite (8 drops/gal per CDC 5–9%)'),
            el('option', { value: '8.25', selected: wc.strength === '8.25' }, '8.25% sodium hypochlorite (6 drops/gal)')
          )
        )
      ),
      el('div', { class: 'row', style: 'font-size:0.84rem;gap:1rem' },
        el('label', { class: 'row', style: 'cursor:pointer;gap:0.35rem' },
          el('input', { type: 'checkbox', checked: wc.cloudy, style: 'width:18px;height:18px;accent-color:var(--accent)', onchange: (e) => { wc.cloudy = e.target.checked; persist(); updateWaterReadout(); } }),
          'Cloudy or cold water (2× drops)'
        ),
        el('label', { class: 'row', style: 'cursor:pointer;gap:0.35rem' },
          el('input', { type: 'checkbox', checked: wc.highAlt, style: 'width:18px;height:18px;accent-color:var(--accent)', onchange: (e) => { wc.highAlt = e.target.checked; persist(); updateWaterReadout(); } }),
          'Altitude ≥ 5,000 ft (3-min boil — EPA; CDC uses 6,500 ft)'
        )
      ),
      el('div', { id: 'water-readout' })
    ));
    updateWaterReadout();

    // 6. Persistent Timers
    const presets = [
      ['Fridge Closed Limit', 4 * 3600, '4 hr closed (>2h >40°F or >1h >90°F discard)'],
      ['RTF Formula Open', 2 * 3600, '2 hr unrefrigerated'],
      ['RTF Feed Started', 1 * 3600, '1 hr discard timer'],
      ['Breast Milk Room Temp', 4 * 3600, '4 hr (≤77°F, CDC)'],
      ['Breast Milk Cooler', 24 * 3600, '24 hr w/ frozen packs'],
      ['Bleach Wait', 30 * 60, '30 min disinfection'],
      ['Bleach Repeat Dose', 15 * 60, '15 min if no faint odor'],
      ['ClO₂ Tablet Wait', 4 * 3600, '4 hr out of sunlight'],
      ['Bottle Boil Sanitize', 5 * 60, '5 min daily boil'],
      ['Water Boil (1 min)', 60, 'Rolling boil <5,000 ft'],
      ['Water Boil (3 min)', 180, 'Rolling boil ≥5,000 ft (EPA)']
    ];
    root.appendChild(el('section', { id: 'timers-sec', class: 'card stack-sm', 'aria-labelledby': 'timers-h2' },
      el('h2', { id: 'timers-h2' }, '⏱️ Persistent Outage Safety Timers'),
      el('p', { style: 'margin:0;font-size:0.8rem;color:var(--ink-muted)' }, 'Saved by wall-clock timestamp — keeps accurate time even if you close the app or lock your phone.'),
      el('div', { id: 'active-timers', class: 'stack-sm' }),
      el('div', { class: 'timer-grid' },
        ...presets.map(([lbl, sec, sub]) => el('button', {
          type: 'button', class: 'timer-preset', onclick: () => startTimer(lbl, sec)
        },
          el('strong', { style: 'font-size:0.82rem' }, lbl),
          el('span', { style: 'font-size:0.74rem;color:var(--ink-muted)' }, sub)
        ))
      )
    ));
    renderActiveTimers();

    // 7. Home Shutoffs Quick Reference
    root.appendChild(renderShutoffsSection());

    // 8. Personalized 15-Minute Evacuation Go-Bag Checklists
    const gb = S.gobagPlan(DATA, P, state);
    root.appendChild(el('section', { class: 'card stack-sm', 'aria-labelledby': 'gobag-h2' },
      el('div', { class: 'row-between' },
        el('h2', { id: 'gobag-h2' }, '🎒 15-Minute Evacuation Go-Bag Checklists'),
        el('div', { class: 'row' },
          el('button', { type: 'button', class: 'btn-secondary', style: 'font-size:0.78rem', onclick: () => openCustomItemDialog('gobag') }, '+ Add Go-Bag Item'),
          el('button', { type: 'button', class: 'guide-jump-btn', onclick: () => jumpToGuideSection('C4') }, 'Full Go-Bag Guide →')
        )
      ),
      ...gb.groups.map((grp) => {
        const visibleItems = grp.items.filter((x) => !x.hidden);
        return el('details', { class: 'guide-sec' },
          el('summary', {}, `${grp.title} (${grp.doneCount}/${grp.visibleCount})`),
          el('div', { class: 'guide-sec-body' },
            ...visibleItems.map((it) => el('div', { class: 'row-between', style: 'padding:0.2rem 0' },
              el('label', { class: 'row', style: 'align-items:flex-start;gap:0.55rem;cursor:pointer;flex:1 1 200px' },
                el('input', {
                  type: 'checkbox', checked: it.checked,
                  style: 'width:20px;height:20px;margin-top:2px;flex-shrink:0;accent-color:var(--accent)',
                  onchange: (e) => { state.gobagChecked[it.id] = e.target.checked; persist(); renderCrisisView(); }
                }),
                el('span', {},
                  el('span', { style: it.checked ? 'text-decoration:line-through;color:var(--ink-muted)' : '' }, it.text),
                  it.hint ? el('div', { class: 'field-hint' }, it.hint) : null,
                  it.source === 'gen' ? el('span', { class: 'tag-badge', style: 'margin-left:0.35rem' }, 'For you') : null,
                  it.source === 'custom' ? el('span', { class: 'badge-yours', style: 'margin-left:0.35rem' }, 'Yours') : null
                )
              ),
              it.source === 'custom' ? el('button', {
                type: 'button', class: 'guide-jump-btn',
                onclick: () => {
                  state.custom.gobagItems = state.custom.gobagItems.filter((x) => x.id !== it.customId);
                  delete state.gobagChecked[it.id];
                  persist(true);
                  renderCrisisView();
                }
              }, 'Remove') : null
            ))
          )
        );
      })
    ));
  }

  function renderPlaybooksCard(P) {
    const playbooks = typeof X.sortPlaybooksForProfile === 'function'
      ? X.sortPlaybooksForProfile(P)
      : (Array.isArray(X.PLAYBOOKS) ? X.PLAYBOOKS.map((p) => ({ ...p, relevant: false })) : []);
    if (!playbooks.length) return null;

    const detailsNodes = playbooks.map((pb) => {
      const total = pb.steps.length;
      const countDone = () => pb.steps.filter((s) => Boolean(state.playbookChecked[s.id])).length;
      const initialDone = countDone();
      const progressBadge = el('span', {
        class: 'playbook-progress-pill' + (initialDone === total && total > 0 ? ' complete' : '')
      }, initialDone === total && total > 0 ? `✓ ${initialDone}/${total}` : `${initialDone}/${total}`);

      const updateProgress = () => {
        const d = countDone();
        progressBadge.textContent = d === total && total > 0 ? `✓ ${d}/${total}` : `${d}/${total}`;
        progressBadge.classList.toggle('complete', d === total && total > 0);
      };

      const stepRefs = [];
      const stepNodes = pb.steps.map((step) => {
        const isDone = Boolean(state.playbookChecked[step.id]);
        const itemEl = el('div', {
          class: 'playbook-step-item' + (step.urgent ? ' urgent' : '') + (isDone ? ' checked' : '')
        });
        const chkEl = el('input', {
          type: 'checkbox',
          checked: isDone,
          onchange: (e) => {
            if (e.currentTarget.checked) state.playbookChecked[step.id] = true;
            else delete state.playbookChecked[step.id];
            itemEl.classList.toggle('checked', e.currentTarget.checked);
            persist();
            updateProgress();
          }
        });
        stepRefs.push({ step, itemEl, chkEl });

        itemEl.appendChild(el('label', { class: 'playbook-step' },
          chkEl,
          el('span', { class: 'playbook-step-content' },
            el('span', { class: 'playbook-step-head' },
              step.urgent ? el('span', { class: 'playbook-urgent-pill' }, 'URGENT') : null,
              el('span', { class: 'playbook-step-text' }, step.text)
            ),
            step.detail && step.detail !== step.text
              ? el('span', { class: 'playbook-step-detail' }, step.detail)
              : null
          )
        ));

        if (step.timerAction) {
          const act = step.timerAction;
          itemEl.appendChild(el('div', { class: 'playbook-step-actions' },
            el('button', {
              type: 'button',
              class: 'btn-secondary playbook-timer-btn',
              onclick: () => {
                const durSec = Math.max(60, Math.round((Number(act.durationMin) || 240) * 60));
                const running = state.timers.some((t) =>
                  t.endAt > Date.now() && (
                    t.label === act.timerName ||
                    (act.durationMin === 240 && t.label === 'Fridge Closed Limit')
                  )
                );
                if (running) {
                  showToast(`${act.timerName} is already running`);
                } else {
                  startTimer(act.timerName, durSec, { silent: true });
                  showToast(act.durationMin === 240 ? 'Started 4h Fridge Timer' : `Started ${act.timerName}`);
                }
              }
            }, `⏱️ ${act.label}`)
          ));
        }

        return itemEl;
      });

      const sourceNode = (pb.sourceUrl && pb.sourceUrl.startsWith('https://'))
        ? el('a', {
          class: 'playbook-source-link',
          href: pb.sourceUrl,
          target: '_blank',
          rel: 'noopener noreferrer'
        }, `Source: ${pb.sourceLabel} ↗`)
        : el('span', { class: 'field-hint', style: 'margin:0' }, pb.sourceLabel || '');

      const resetBtn = el('button', {
        type: 'button',
        class: 'btn-secondary playbook-reset-btn',
        'aria-label': `Reset steps for ${pb.title}`,
        onclick: () => {
          for (const ref of stepRefs) {
            delete state.playbookChecked[ref.step.id];
            ref.chkEl.checked = false;
            ref.itemEl.classList.remove('checked');
          }
          persist(true);
          updateProgress();
          showToast(`Reset ${pb.title} steps`);
        }
      }, 'Reset steps');

      return el('details', {
        class: 'playbook-card' + (pb.relevant ? ' relevant' : ''),
        open: openPlaybooks.has(pb.id),
        ontoggle: (e) => {
          if (e.currentTarget.open) openPlaybooks.add(pb.id);
          else openPlaybooks.delete(pb.id);
        }
      },
        el('summary', { class: 'playbook-summary' },
          el('span', { class: 'playbook-icon', 'aria-hidden': 'true' }, pb.icon),
          el('span', { class: 'playbook-summary-text' },
            el('span', { class: 'playbook-title' }, pb.title),
            el('span', { class: 'playbook-subtitle' }, pb.subtitle)
          ),
          el('span', { class: 'playbook-summary-meta' },
            pb.relevant ? el('span', { class: 'playbook-relevant-pill' }, 'Matches your hazards') : null,
            progressBadge
          )
        ),
        el('div', { class: 'playbook-body' },
          ...stepNodes,
          el('div', { class: 'playbook-footer' }, sourceNode, resetBtn)
        )
      );
    });

    return el('section', { class: 'card stack-sm playbooks-section', 'aria-labelledby': 'playbooks-heading' },
      el('div', { class: 'stack-sm', style: 'gap:0.2rem' },
        el('h2', { id: 'playbooks-heading' }, '⚡ First 15 Minutes — Action Playbooks'),
        el('p', { class: 'field-hint', style: 'margin:0' }, 'Immediate triage checklists prioritized for your selected hazards. Open as many as you need — progress saves offline.')
      ),
      el('div', { class: 'playbooks-list' }, ...detailsNodes)
    );
  }

  function renderCrisisRosterSection(P, today) {
    const cards = state.household.members.map((m, idx) => {
      const { name, ageStr } = fmtMemberHeadline(m, idx);
      const critMeds = m.meds.map((med) => {
        const d = med.prn ? 'PRN' : S.medDaysNow(med, today);
        return `${med.name || 'Med'}${med.strength ? ` ${med.strength}` : ''}${med.critical ? ' [CRITICAL]' : ''}${med.coldChain ? ' [COLD]' : ''}${d !== null && !med.prn ? ` (${d}d)` : ''}`;
      });
      const devList = m.devices.map((d) => {
        const lbl = S.DEVICES.find((x) => x.key === d.type)?.label || d.type;
        return lbl;
      });
      return el('div', { class: 'repeatable-card' },
        el('div', { class: 'row-between' },
          el('strong', {}, name, ageStr ? ` · ${ageStr}` : '', m.weightLb ? ` · ${fmtLb(m.weightLb)}` : ''),
          m.bloodType ? el('span', { class: 'status-pill' }, `Blood: ${m.bloodType}`) : null
        ),
        critMeds.length ? el('div', { style: 'font-size:0.82rem' }, el('strong', {}, 'Meds: '), critMeds.join('; ')) : null,
        m.allergies.length ? el('div', { style: 'font-size:0.82rem;color:var(--danger-ink)' }, el('strong', {}, 'Allergies: '),
          m.allergies.map((a) => `${a.name}${a.epinephrine ? ' [EpiPen]' : ''}`).join(', ')) : null,
        devList.length ? el('div', { style: 'font-size:0.82rem' }, el('strong', {}, 'Devices: '), devList.join(', ')) : null,
        (m.mobility.length || m.sensory.length) ? el('div', { style: 'font-size:0.82rem' }, el('strong', {}, 'Evac / Support: '),
          [...m.mobility, ...m.sensory].map((k) => ([...S.MOBILITY_OPTS, ...S.SENSORY_OPTS].find((o) => o.key === k)?.label || k)).join(', ')) : null,
        (!critMeds.length && !m.allergies.length && !devList.length && !m.mobility.length && !m.sensory.length)
          ? el('div', { class: 'roster-meta' }, 'No critical meds, allergies, or devices listed.') : null
      );
    });
    if (P.power.deviceNightsCovered !== null && P.power.deviceNightsCovered !== Infinity) {
      cards.push(el('div', { class: 'callout tip', style: 'grid-column: 1 / -1' },
        el('p', {}, el('strong', {}, 'Medical Device Battery Coverage: '),
          `${P.power.deviceNightsCovered} nights on current backup (${P.power.devicesWhLo}–${P.power.devicesWhHi} Wh/day needed).`)
      ));
    }
    return el('section', { class: 'card stack-sm', 'aria-labelledby': 'crisis-roster-h2' },
      el('div', { class: 'row-between' },
        el('h2', { id: 'crisis-roster-h2' }, '🩺 Our Household Critical Medical & Evac Sheet'),
        el('button', { type: 'button', class: 'guide-jump-btn', onclick: () => setView('card') }, 'Open Full My Card →')
      ),
      el('div', { class: 'crisis-roster-grid' }, ...cards)
    );
  }

  function renderCrisisIntelSection(P) {
    const sec = el('section', { id: 'crisis-intel', class: 'card stack-sm', 'aria-labelledby': 'crisis-intel-h2' });
    const pl = intel.place || {};
    const nwr = intel.nws?.nwr || {};
    const portalUrl = intel.statePortal?.url && intel.statePortal.url.startsWith('https://') ? intel.statePortal.url : '';

    sec.appendChild(el('div', { class: 'row-between' },
      el('div', {},
        el('h2', { id: 'crisis-intel-h2' }, intel.zip ? `📍 Local Shelters, Hospitals & Alerts (${pl.city ? `${pl.city}, ${pl.stateAbbr}` : intel.zip})` : '📍 Local Shelters, Hospitals & Alerts'),
        el('div', { class: 'roster-meta' }, [
          intel.fetchedAt ? `Saved ${fmtTimestamp(intel.fetchedAt)}` : 'Not downloaded yet',
          nwr.transmitter ? `NOAA Weather Radio ${nwr.transmitter}${nwr.sameCode ? ` · SAME ${nwr.sameCode}` : ''}` : null
        ].filter(Boolean).join(' · '))
      ),
      el('div', { class: 'row' },
        el('button', { type: 'button', class: 'btn-secondary', style: 'font-size:0.8rem', onclick: () => openCustomPlaceDialog() }, '+ Add Place'),
        navigator.onLine !== false && intel.zip ? el('button', { type: 'button', class: 'btn-primary', style: 'font-size:0.8rem', onclick: () => runZipFetch(intel.zip) }, 'Refresh') : null
      )
    ));

    if (portalUrl) {
      sec.appendChild(el('div', { class: 'row', style: 'font-size:0.82rem' },
        el('span', {}, `State Emergency Agency: `),
        el('a', { href: portalUrl, target: '_blank', rel: 'noopener noreferrer' }, `${intel.statePortal.agency} ↗`)
      ));
    }

    // Active NWS Alerts
    const nwsAlerts = intel.alerts?.items || [];
    const alertsStale = intel.fetchedAt && I.isStale(intel, 'alerts');
    if (nwsAlerts.length) {
      sec.appendChild(el('div', { class: 'callout danger stack-sm' },
        el('div', { class: 'row-between' },
          el('strong', {}, `⚠️ Active Weather Alerts (${nwsAlerts.length})`),
          el('span', { style: 'font-size:0.75rem' }, `As of ${fmtTimestamp(intel.alerts.fetchedAt || intel.fetchedAt)}${alertsStale || navigator.onLine === false ? ' — may be outdated offline' : ''}`)
        ),
        ...nwsAlerts.map((a) => el('div', { style: 'border-top:1px solid var(--danger-border);padding-top:0.4rem' },
          el('div', { style: 'font-weight:700;font-size:0.88rem' }, `${a.event}${a.severity ? ` (${a.severity})` : ''}`),
          a.headline ? el('div', { style: 'font-size:0.82rem;font-weight:600' }, a.headline) : null,
          a.instruction ? el('div', { style: 'font-size:0.8rem;margin-top:0.2rem' }, a.instruction) : null,
          a.description ? el('div', { style: 'font-size:0.78rem;color:var(--ink-muted);margin-top:0.15rem' }, a.description) : null
        ))
      ));
    } else if (intel.fetchedAt) {
      sec.appendChild(el('p', { class: 'field-hint' },
        `No active NWS alerts as of ${fmtTimestamp(intel.alerts?.fetchedAt || intel.fetchedAt)}${alertsStale ? ' (cached — refresh when online)' : ''}.`));
    } else if (intel.zip) {
      sec.appendChild(el('div', { class: 'callout tip' },
        el('p', {}, `Offline defaults loaded for ${pl.stateName || intel.zip}. Connect once and tap Refresh to download nearby shelters, hospitals, pharmacies, and NWS alerts.`)
      ));
    }

    const sheltersRaw = intel.shelters?.items || [];
    const sheltersSorted = [...sheltersRaw].sort((a, b) => {
      if (P.hasPets && Boolean(a.pets) !== Boolean(b.pets)) return a.pets ? -1 : 1;
      if (P.hasMobility && Boolean(a.ada) !== Boolean(b.ada)) return a.ada ? -1 : 1;
      return (a.distanceMi ?? 9999) - (b.distanceMi ?? 9999);
    });
    const hospitals = intel.hospitals?.items || [];
    const pharmacies = intel.pharmacies?.items || [];
    const fireStations = intel.fireStations?.items || [];
    const pinned = intel.pinned || [];

    const tabs = [
      ['all', `All (${pinned.length + sheltersSorted.length + hospitals.length + pharmacies.length + fireStations.length})`],
      ['shelters', `Shelters (${sheltersSorted.length})`],
      ['hospitals', `Hospitals/ER (${hospitals.length})`],
      ['pharmacies', `Pharmacies (${pharmacies.length})`],
      ['fire', `Fire/EMS (${fireStations.length})`],
      ['pinned', `Pinned (${pinned.length})`]
    ];

    sec.appendChild(el('div', { class: 'tier-tabs-scroll', role: 'group', 'aria-label': 'Filter local places' },
      ...tabs.map(([k, lbl]) => el('button', {
        type: 'button', class: 'tier-filter-btn', 'aria-pressed': String(crisisIntelFilter === k),
        onclick: () => { crisisIntelFilter = k; renderCrisisView(); }
      }, lbl))
    ));

    if (P.hasPets || P.hasMobility) {
      const notes = [];
      if (P.hasPets) notes.push('pet-friendly shelters prioritized');
      if (P.hasMobility) notes.push('ADA-accessible shelters prioritized');
      sec.appendChild(el('p', { class: 'field-hint', style: 'margin:0' }, `Sorted for your household: ${notes.join(' · ')}.`));
    }

    const pinnedIds = new Set(pinned.map((x) => x.id));
    let shown = [];
    if (crisisIntelFilter === 'all') {
      shown = [...pinned.map((p) => ({ ...p, _pinned: true })), ...sheltersSorted.slice(0, 6), ...hospitals.slice(0, 4), ...pharmacies.slice(0, 4), ...fireStations.slice(0, 3)];
    } else if (crisisIntelFilter === 'shelters') shown = sheltersSorted;
    else if (crisisIntelFilter === 'hospitals') shown = hospitals;
    else if (crisisIntelFilter === 'pharmacies') shown = pharmacies;
    else if (crisisIntelFilter === 'fire') shown = fireStations;
    else if (crisisIntelFilter === 'pinned') shown = pinned.map((p) => ({ ...p, _pinned: true }));

    if (!shown.length) {
      sec.appendChild(el('div', { class: 'callout info row-between' },
        el('span', {}, intel.zip ? 'No places saved in this category yet.' : 'Enter your ZIP on the Start tab while online to cache nearby shelters, hospitals, and pharmacies — or add your own place offline.'),
        !intel.zip ? el('button', { type: 'button', class: 'btn-secondary', style: 'font-size:0.8rem', onclick: () => setView('start') }, 'Enter ZIP →') : null
      ));
      return sec;
    }

    sec.appendChild(el('div', { class: 'intel-list' },
      ...shown.map((p) => {
        const isPinned = Boolean(p._pinned || pinnedIds.has(p.id));
        const addrLine = [p.address, [p.city, p.state, p.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
        const tel = I.sanitizeTel(p.phone);
        const dirUrl = I.buildDirectionsUrl(p, 'auto');
        return el('article', { class: 'intel-card' },
          el('div', { class: 'row-between' },
            el('strong', { style: 'font-size:0.92rem' }, p.name),
            p.distanceMi !== null ? el('span', { style: 'font-size:0.8rem;font-weight:700;font-variant-numeric:tabular-nums' }, `${fmtMi(p.distanceMi)}${p.bearing ? ` ${p.bearing}` : ''}`) : null
          ),
          el('div', { class: 'intel-badges' },
            isPinned ? el('span', { class: 'status-pill pinned' }, 'Pinned') : null,
            p.status === 'open' ? el('span', { class: 'status-pill open' }, 'OPEN') : null,
            p.status === 'closed' ? el('span', { class: 'status-pill closed' }, 'Closed') : null,
            p.source === 'fema_designated' && p.status !== 'open' ? el('span', { class: 'status-pill' }, 'Designated Shelter') : null,
            p.pets === true ? el('span', { class: 'status-pill pets' }, `Pets OK${p.petsNote ? ` (${p.petsNote})` : ''}`) : null,
            p.ada === true ? el('span', { class: 'status-pill ada' }, 'ADA') : null,
            p.generator === true ? el('span', { class: 'status-pill' }, 'Generator') : null,
            p.kind ? el('span', { class: 'status-pill' }, p.kind) : null
          ),
          addrLine ? el('div', { style: 'font-size:0.82rem;color:var(--ink-muted)' }, addrLine) : null,
          (p.hours || p.orgName || p.capacity) ? el('div', { style: 'font-size:0.78rem;color:var(--ink-muted)' },
            [p.orgName, p.capacity ? `Cap ${p.capacity}` : null, p.hours].filter(Boolean).join(' · ')) : null,
          el('div', { class: 'item-actions' },
            addrLine ? el('button', {
              type: 'button', class: 'guide-jump-btn',
              onclick: async () => {
                try { await navigator.clipboard.writeText(addrLine); showToast('Address copied'); }
                catch { showToast(addrLine); }
              }
            }, 'Copy address') : null,
            tel ? el('a', { class: 'buy-link', href: 'tel:' + tel }, `Call ${tel}`) : null,
            dirUrl ? el('a', { class: 'buy-link', href: dirUrl, target: '_blank', rel: 'noopener noreferrer', title: 'Opens maps app (requires offline maps or connection)' }, 'Directions ↗') : null,
            el('button', {
              type: 'button', class: 'guide-jump-btn',
              onclick: () => {
                intel = isPinned ? I.removePinnedPlace(intel, p.id) : I.addPinnedPlace(intel, p);
                I.saveIntel(intel);
                renderCrisisView();
                showToast(isPinned ? 'Unpinned place' : 'Pinned place offline');
              }
            }, isPinned ? 'Unpin' : 'Pin')
          )
        );
      })
    ));
    return sec;
  }

  function renderShutoffsSection() {
    const h = state.home;
    const boxes = [
      ['gas', 'Gas Shutoff', h.gasShutoff.location || 'Not entered', h.gasShutoff.toolLocation ? `Wrench: ${h.gasShutoff.toolLocation}` : 'Only shut off gas if you smell gas or hear hissing'],
      ['water', 'Water Main', h.waterMain.location || 'Not entered', 'Shut off if pipes burst or sewage backs up'],
      ['breaker', 'Electrical Panel', h.breakerPanel.location || 'Not entered', 'Flip off before floodwater enters or on downed lines'],
      ['docs', 'Cash & Documents', h.documents.location || h.cash.location || 'Not entered', h.cash.amount !== null ? `Cash saved: $${h.cash.amount.toLocaleString('en-US')}` : 'Keep IDs, Rx list, and small bills together']
    ];
    return el('section', { class: 'card stack-sm', 'aria-labelledby': 'shutoffs-h2' },
      el('div', { class: 'row-between' },
        el('h2', { id: 'shutoffs-h2' }, '🔧 Home Shutoffs Quick Reference'),
        el('button', { type: 'button', class: 'guide-jump-btn', onclick: () => openBuilderSection('home') }, 'Edit Locations →')
      ),
      el('p', { class: 'photo-privacy-note' }, '🔒 Photos are compressed (~100–200 KB) and stored strictly on this device (IndexedDB) — never uploaded or included in JSON backups.'),
      el('div', { class: 'shutoff-grid' },
        ...boxes.map(([slotKey, title, loc, sub]) => el('div', { class: 'repeatable-card' },
          el('strong', { style: 'font-size:0.86rem' }, title),
          el('div', { style: 'font-size:0.86rem' }, loc),
          el('div', { class: 'field-hint', style: 'margin:0' }, sub),
          renderPhotoSlot(slotKey, title)
        ))
      )
    );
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
          : 'Weight is 96+ lbs — check the package label (adult / 12+ yrs dosing) or consult your doctor.')
      ));
      return;
    }

    const ibuBlocked = (age === '3to5m');
    const ibuDropsNA = (!ibuBlocked && band.ibuInfant === '—');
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
      el('div', { class: 'dose-box ' + (ibuBlocked ? 'blocked' : (ibuDropsNA ? 'warn' : 'safe')) },
        el('div', { style: 'font-size:0.76rem;font-weight:700' }, "Infants' Ibuprofen Drops"),
        el('div', { style: 'font-size:0.74rem;color:var(--ink-muted)' }, 'Concentrated: 50 mg / 1.25 mL'),
        el('div', { class: 'dose-big' }, ibuBlocked ? 'DO NOT GIVE' : (ibuDropsNA ? "Use Children's" : band.ibuInfant)),
        el('div', { style: 'font-size:0.74rem' }, ibuBlocked
          ? '⛔ NEVER give ibuprofen under 6 months.'
          : (ibuDropsNA
            ? `Band ${band.label} · At 60+ lbs, use Children's Ibuprofen Liquid (100 mg/5 mL) or chewables per label.`
            : `Band ${band.label} · Every 6–8 hrs (max 4 doses / 24h · ≥6 mo ONLY). Double-check concentration!`))
      ),
      el('div', { class: 'dose-box ' + (ibuBlocked ? 'blocked' : 'safe') },
        el('div', { style: 'font-size:0.76rem;font-weight:700' }, "Children's Ibuprofen Liquid"),
        el('div', { style: 'font-size:0.74rem;color:var(--ink-muted)' }, 'Suspension: 100 mg / 5 mL'),
        el('div', { class: 'dose-big' }, ibuBlocked ? 'DO NOT GIVE' : band.ibuChild),
        el('div', { style: 'font-size:0.74rem' }, ibuBlocked
          ? '⛔ NEVER give ibuprofen under 6 months.'
          : `Band ${band.label} · Every 6–8 hrs (max 4 doses / 24h · ≥6 mo ONLY). Different strength than Infants' drops!`)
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
            `For ${fmtGal(wc.gallons)} (${wc.cloudy ? 'cloudy/cold — 2× dose' : 'clear'}). Stir & wait 30 min; if no faint chlorine odor, repeat dose + wait 15 more min. ` +
            `Rolling boil alternative: ${boilMin} full min (${wc.highAlt ? '≥5,000 ft EPA; CDC uses 6,500 ft' : '<5,000 ft'}).`
          )
        ),
        el('button', {
          type: 'button', class: 'btn-primary', style: 'font-size:0.8rem',
          onclick: () => startTimer(`Bleach Wait (${wc.gallons} gal)`, 30 * 60)
        }, 'Start 30m Timer')
      ),
      el('p', { style: 'font-size:0.78rem;color:var(--danger-ink);margin-top:0.35rem' },
        '⚠️ Plain unscented sodium hypochlorite ONLY (no splashless/scented; 1-yr shelf life). Bleach does NOT kill Cryptosporidium — filter via Sawyer Squeeze first for questionable water. For infant formula: RTF first → sealed bottled → rolling boil (for <2 mo, premature, or immunocompromised babies, mix powder with boiled water cooled ≤5 min to ≥158°F/70°C to kill Cronobacter, then cool bottle quickly before feeding) → chemical last resort.'
      )
    ));
  }

  /* ==================== PERSISTENT TIMERS ==================== */
  function startTimer(label, seconds, opts = {}) {
    const id = 'tm-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
    state.timers.unshift({
      id, label, endAt: Date.now() + seconds * 1000, totalSec: seconds, alerted: false,
      kind: opts.kind || null, medId: opts.medId || null
    });
    persist(true);
    renderActiveTimers();
    ensureTimerLoop();
    if (!opts.silent) showToast(`Started timer: ${label}`);
  }

  function removeTimer(id) {
    state.timers = state.timers.filter((t) => t.id !== id);
    persist(true);
    renderActiveTimers();
  }

  function chimeAlert() {
    if (state.prefs.chime === false) return;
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
    const d = Math.floor(total / 86400);
    const h = Math.floor((total % 86400) / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = (n) => String(n).padStart(2, '0');
    if (d > 0) return `${d}d ${h}h ${pad(m)}m`;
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
      const endDate = new Date(tm.endAt);
      const endsStr = (tm.endAt - now > 86400000)
        ? `Ends ${endDate.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${endDate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
        : `Ends at ${endDate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
      box.appendChild(el('div', { class: 'timer-active-card' + (done ? ' done' : '') },
        el('div', {},
          el('div', { style: 'font-weight:700;font-size:0.86rem' }, tm.label),
          el('div', { style: 'font-size:0.74rem' }, done ? 'TIME UP — Check immediately' : endsStr)
        ),
        el('div', { class: 'row' },
          el('span', { class: 'timer-clock' }, done ? 'DONE' : formatCountdown(rem)),
          el('button', {
            type: 'button', class: 'btn-secondary',
            style: 'padding:0.25rem 0.55rem;min-block-size:32px;font-size:0.78rem',
            onclick: () => removeTimer(tm.id)
          }, 'Dismiss')
        )
      ));
    }
    if (changed) persist(true);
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
            persist(true);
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
      el('thead', {}, el('tr', {}, ...headers.map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {},
        ...rowsRuns.map((row) => el('tr', {},
          ...row.map((cellSegs, ci) => el(ci === 0 ? 'th' : 'td', ci === 0 ? { scope: 'row' } : {}, renderRuns(cellSegs)))
        ))
      )
    );
    return el('div', { class: 'table-wrapper', tabindex: '0', role: 'region', 'aria-label': captionText || 'Reference table' }, tbl);
  }

  function renderBlock(block, secId, idx) {
    if (block.type === 'h3') return el('h3', { class: 'guide-h3', id: block.id ? 'guide-anchor-' + block.id : null }, block.text);
    if (block.type === 'p') return el('p', { style: 'margin:0.15rem 0' }, renderRuns(block.runs));
    if (block.type === 'callout') {
      return el('div', { class: 'callout ' + (block.kind || 'info') },
        ...block.lines.map((ln) => el('p', { style: ln.sub ? 'margin-left:0.75rem' : null }, renderRuns(ln.runs)))
      );
    }
    if (block.type === 'table') return buildSimpleTable(block.headers, block.rows, `${secId} table ${idx + 1}`);
    if (block.type === 'check') {
      const ckKey = `${secId}-${idx}`;
      const isCk = Boolean(state.ritualChecked[ckKey]);
      return el('label', { class: 'row', style: 'align-items:flex-start;gap:0.5rem;cursor:pointer;padding:0.15rem 0' },
        el('input', {
          type: 'checkbox', checked: isCk, style: 'width:19px;height:19px;margin-top:2px;flex-shrink:0;accent-color:var(--accent)',
          onchange: (e) => { state.ritualChecked[ckKey] = e.target.checked; persist(); renderGuidesBody(); }
        }),
        el('span', { style: isCk ? 'text-decoration:line-through;color:var(--ink-muted)' : '' }, renderRuns(block.runs))
      );
    }
    return null;
  }

  function renderSectionBlocks(blocks, secId) {
    const frag = document.createDocumentFragment();
    let curList = null;
    const flushList = () => { if (curList) { frag.appendChild(curList); curList = null; } };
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
    if (!root) return;
    root.replaceChildren();

    const searchInput = el('input', {
      type: 'search', class: 'search-input',
      placeholder: 'Search ALL 4 appendices offline (e.g. bleach, Tesla 16V, BPC 4064, eczema, Kiwix)…',
      'aria-label': 'Search all offline reference guides',
      value: state.guideQuery,
      oninput: (e) => { state.guideQuery = e.target.value; persist(); renderGuidesBody(); }
    });

    root.appendChild(el('div', { class: 'sticky-controls stack-sm' },
      el('div', { class: 'row-between' },
        el('h1', { id: 'guides-h1', style: 'font-size:1.25rem' }, 'Offline Reference Guides'),
        el('button', {
          type: 'button', id: 'btn-toggle-all-guides', class: 'btn-secondary',
          style: 'font-size:0.78rem;padding:0.3rem 0.65rem', 'aria-expanded': 'false',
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
          type: 'button', class: 'tier-filter-btn', 'aria-pressed': String(state.guideTab === a.key && !state.guideQuery.trim()),
          onclick: () => { state.guideTab = a.key; state.guideQuery = ''; persist(); renderGuidesView(); }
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
      body.appendChild(el('div', { class: 'stack-sm' }, renderSectionBlocks(active.intro, active.key + '-intro')));
    }

    if (active.key === 'D') {
      const P = getP();
      body.appendChild(el('div', { class: 'callout ok row-between' },
        el('div', {},
          el('strong', {}, 'Maintenance Tracker: '),
          `DST Check: ${state.ritualLastDone.dst || 'Not logged yet'}` +
          (P.hasKids ? ` · Kid Growth Check: ${state.ritualLastDone.kidGrowth || 'Not logged yet'}` : '')
        ),
        el('div', { class: 'row' },
          el('button', {
            type: 'button', class: 'btn-secondary', style: 'font-size:0.78rem;padding:0.3rem 0.6rem',
            onclick: () => { state.ritualLastDone.dst = new Date().toLocaleDateString(); persist(true); renderGuidesBody(); showToast('Logged DST Maintenance check!'); }
          }, 'Log DST Done'),
          P.hasKids ? el('button', {
            type: 'button', class: 'btn-secondary', style: 'font-size:0.78rem;padding:0.3rem 0.6rem',
            onclick: () => { state.ritualLastDone.kidGrowth = new Date().toLocaleDateString(); persist(true); renderGuidesBody(); showToast('Logged Kid Growth check!'); }
          }, 'Log Kid Check') : null
        )
      ));
      body.appendChild(renderIcsReminderCard(P));
    }

    active.sections.forEach((sec, idx) => {
      body.appendChild(el('details', { class: 'guide-sec', id: 'guide-sec-' + sec.id, open: idx === 0 },
        el('summary', {}, sec.title),
        el('div', { class: 'guide-sec-body' },
          sec.id === 'D3' ? el('div', { class: 'row', style: 'margin-top:0.35rem' },
            el('button', {
              type: 'button', class: 'btn-secondary', style: 'font-size:0.82rem',
              onclick: () => triggerIcsDownload(getP())
            }, '📅 Add Reminders to Calendar (.ics)')
          ) : null,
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
    if (!root) return;
    root.replaceChildren();
    const P = getP();
    const today = S.todayISO();
    const mc = state.contacts;

    root.appendChild(el('div', { class: 'hero-card stack-sm' },
      el('div', { class: 'row-between' },
        el('h1', { id: 'card-h1' }, '🪪 My Offline Medication, Home & Meetup Card'),
        el('div', { class: 'row no-print card-top-actions' },
          el('button', {
            type: 'button', id: 'btn-print-fridge', class: 'btn-primary', style: 'font-size:0.82rem',
            onclick: () => printFridgeSheet()
          }, '📋 Print 1-Page Fridge / Caregiver Sheet'),
          el('button', {
            type: 'button', class: 'btn-secondary', style: 'font-size:0.82rem',
            onclick: () => { cleanupAllPrintModes(); window.print(); }
          }, '🖨️ Print Full Card'),
          el('button', {
            type: 'button', id: 'btn-share-plan-card', class: 'btn-secondary', style: 'font-size:0.82rem',
            onclick: () => sharePlanWithPartner()
          }, '📤 Share Plan with Partner'),
          el('button', {
            type: 'button', class: 'btn-secondary', style: 'font-size:0.82rem',
            onclick: () => {
              const nm = S.makeMember({ name: '' });
              state.household.members.push(nm);
              state.onboarding.completed = true;
              persist(true);
              openMemberDialog(nm.id);
            }
          }, '+ Add Person')
        )
      ),
      el('div', { class: 'callout ok' },
        el('p', {}, el('strong', {}, '100% Private & On-Device: '), 'Everything here stays strictly on this phone. Nothing is ever uploaded. Update child weights and medication supplies regularly so Crisis Mode stays accurate.')
      )
    ));

    // Household Members (Wallet Cards)
    const memSec = el('section', { class: 'card stack' },
      el('div', { class: 'row-between' },
        el('h2', {}, `Household Members (${state.household.members.length})`),
        el('button', {
          type: 'button', class: 'btn-secondary no-print', style: 'font-size:0.8rem',
          onclick: () => {
            const nm = S.makeMember({ name: '' });
            state.household.members.push(nm);
            state.onboarding.completed = true;
            persist(true);
            openMemberDialog(nm.id);
          }
        }, '+ Add Person')
      )
    );

    state.household.members.forEach((m, idx) => {
      const { name, ageStr } = fmtMemberHeadline(m, idx);
      const mo = S.ageInMonths(m) ?? (S.AGE_GROUPS.find((g) => g.key === m.ageGroup)?.defaultMonths || 480);
      const hasKidWeight = m.weightLb && m.weightLb >= 12 && m.weightLb <= 95 && mo < 156;

      memSec.appendChild(el('article', { class: 'wallet-card repeatable-card' },
        el('div', { class: 'row-between' },
          el('div', {},
            el('strong', { style: 'font-size:0.96rem' }, name),
            el('span', { class: 'roster-meta', style: 'margin-left:0.5rem' },
              [ageStr, m.gender !== 'unspecified' ? m.gender : null, m.weightLb ? fmtLb(m.weightLb) : null, m.bloodType ? `Blood: ${m.bloodType}` : null, m.tetanusDate ? `Tetanus: ${m.tetanusDate}` : null].filter(Boolean).join(' · ')
            )
          ),
          el('div', { class: 'row no-print' },
            hasKidWeight ? el('button', {
              type: 'button', class: 'guide-jump-btn',
              onclick: () => {
                state.doseMemberId = m.id;
                state.doseWeight = Number(m.weightLb);
                state.doseAge = mo < 3 ? 'lt3m' : mo < 6 ? '3to5m' : mo < 24 ? '6to23m' : '2plus';
                persist();
                setView('crisis');
              }
            }, `Dose Calc (${fmtLb(m.weightLb)}) →`) : null,
            el('button', { type: 'button', class: 'btn-secondary', style: 'font-size:0.78rem', onclick: () => openMemberDialog(m.id) }, 'Edit')
          )
        ),
        m.meds.length ? el('div', { style: 'font-size:0.84rem' },
          el('strong', {}, 'Medications: '),
          m.meds.map((med) => {
            const d = med.prn ? 'PRN' : S.medDaysNow(med, today);
            return `${med.name || 'Unnamed'}${med.strength ? ` (${med.strength})` : ''}${med.critical ? ' ★CRITICAL' : ''}${med.coldChain ? ` [Cold${med.roomTempLimitDays ? `, ${med.roomTempLimitDays}d ≤${fmtTempF(med.roomTempMaxF || 77)}` : ''}]` : ''}${d !== null && !med.prn ? ` · ${d}d on hand` : ''}${med.expires ? ` · exp ${med.expires}` : ''}`;
          }).join(' | ')
        ) : null,
        m.allergies.length ? el('div', { style: 'font-size:0.84rem;color:var(--danger-ink)' },
          el('strong', {}, 'Allergies: '),
          m.allergies.map((a) => `${a.name}${a.reaction ? ` (${a.reaction})` : ''}${a.severity ? ` [${a.severity}]` : ''}${a.epinephrine ? ' [EpiPen]' : ''}`).join(', ')
        ) : null,
        m.conditions.length ? el('div', { style: 'font-size:0.82rem' }, el('strong', {}, 'Conditions: '), m.conditions.map((k) => S.CONDITIONS.find((c) => c.key === k)?.label || k).join(', ')) : null,
        m.devices.length ? el('div', { style: 'font-size:0.82rem' }, el('strong', {}, 'Devices: '), m.devices.map((d) => S.DEVICES.find((x) => x.key === d.type)?.label || d.type).join(', ')) : null,
        (m.mobility.length || m.sensory.length || m.diet.length) ? el('div', { style: 'font-size:0.82rem' },
          el('strong', {}, 'Support & Diet: '),
          [...m.mobility, ...m.sensory, ...m.diet].map((k) => ([...S.MOBILITY_OPTS, ...S.SENSORY_OPTS, ...S.DIET_OPTS].find((o) => o.key === k)?.label || k)).join(', ')
        ) : null,
        m.notes ? el('div', { style: 'font-size:0.82rem;color:var(--ink-muted)' }, m.notes) : null,
        m.legacy ? el('div', { style: 'font-size:0.78rem;color:var(--ink-muted)' },
          `Legacy note: ${[m.legacy.role, m.legacy.allergiesText, m.legacy.medsText, m.legacy.coldChainText].filter(Boolean).join(' · ')}`) : null
      ));
    });
    root.appendChild(memSec);

    // Pets Summary
    root.appendChild(el('section', { class: 'card stack-sm wallet-card' },
      el('div', { class: 'row-between' },
        el('h2', {}, `Pets (${P.petCounts.total})`),
        el('button', {
          type: 'button', class: 'btn-secondary no-print', style: 'font-size:0.8rem',
          onclick: () => {
            const np = S.makePet({ type: 'dog', name: '' });
            state.household.pets.push(np);
            persist(true);
            openPetDialog(np.id);
          }
        }, '+ Add Pet')
      ),
      state.household.pets.length ? el('div', { class: 'roster-list' },
        ...state.household.pets.map((p) => el('div', { class: 'roster-row' },
          el('div', {},
            el('strong', {}, p.name || p.type),
            el('div', { class: 'roster-meta' }, [
              p.type.replace('_', ' '), p.count > 1 ? `×${p.count}` : null, p.weightLb ? fmtLb(p.weightLb) : null,
              p.microchipId ? `Chip: ${p.microchipId}` : null,
              p.vet.name || p.vet.phone ? `Vet: ${[p.vet.name, p.vet.phone].filter(Boolean).join(' ')}` : null
            ].filter(Boolean).join(' · '))
          ),
          el('button', { type: 'button', class: 'btn-secondary no-print', style: 'font-size:0.78rem', onclick: () => openPetDialog(p.id) }, 'Edit')
        ))
      ) : el('p', { class: 'field-hint' }, 'No pets added.')
    ));

    // Contacts, Doctors & Evacuation Routes
    const bindMc = (key, label, placeholder) => makeField({
      label, value: mc[key] || '', placeholder,
      oninput: (e) => { mc[key] = e.target.value; persist(); }
    }).wrap;

    root.appendChild(el('section', { class: 'card stack-sm wallet-card' },
      el('h2', {}, 'Doctors, Insurance & 3-Tier Family Meetup Plan'),
      el('div', { class: 'form-grid' },
        bindMc('pediatrician', 'Pediatrician Name & Phone', 'Dr. Name — (xxx) xxx-xxxx'),
        bindMc('obDoctor', 'OB-GYN / Specialist Phone', 'Clinic — (xxx) xxx-xxxx'),
        bindMc('pcp', 'Adult Primary Care Doctor', 'Clinic — (xxx) xxx-xxxx'),
        bindMc('pharmacy', 'Primary Pharmacy & Phone', 'Pharmacy address & phone'),
        bindMc('insurance', 'Health Insurance ID / BIN / PCN', 'Plan name, Member ID, Rx BIN/PCN'),
        bindMc('vet', 'Veterinarian & 24h Emergency Vet', 'Clinic — (xxx) xxx-xxxx'),
        bindMc('outOfStateContact', 'Out-of-State Check-In Contact', 'Name & cell (local lines congest first)'),
        bindMc('neighbor', 'Trusted Neighbor', 'Name, address & phone'),
        bindMc('evacRide', 'Evacuation Ride Contact (if no car / mobility help)', 'Who drives you + phone'),
        bindMc('meetupHome', 'Tier 1 Meetup (Right Outside Home)', 'e.g. Mailbox across street'),
        bindMc('meetupNeighborhood', 'Tier 2 Meetup (Neighborhood)', 'e.g. Elementary school north field'),
        bindMc('meetupOutOfArea', 'Tier 3 Meetup (Out-of-Area Evacuation)', 'e.g. Relative\'s address / town'),
        makeField({ label: 'Evacuation Route 1', value: mc.evacRoutes[0] || '', placeholder: 'Primary direction out of neighborhood', oninput: (e) => { mc.evacRoutes[0] = e.target.value; persist(); } }).wrap,
        makeField({ label: 'Evacuation Route 2', value: mc.evacRoutes[1] || '', placeholder: 'Alternate direction if Route 1 is blocked', oninput: (e) => { mc.evacRoutes[1] = e.target.value; persist(); } }).wrap
      )
    ));

    // Home Logistics, Utilities & Insurance
    const h = state.home;
    const cardPhotoSlots = [
      ['gas', 'Gas Shutoff', h.gasShutoff.location || 'Location not entered'],
      ['water', 'Water Main', h.waterMain.location || 'Location not entered'],
      ['breaker', 'Electrical Panel', h.breakerPanel.location || 'Location not entered'],
      ['docs', 'Docs & Meetup Map', h.documents.location || h.cash.location || 'Location not entered']
    ];
    root.appendChild(el('section', { class: 'card stack-sm wallet-card' },
      el('h2', {}, 'Home Shutoffs, Utilities & Insurance'),
      el('p', { class: 'photo-privacy-note no-print' }, '🔒 Photos are compressed (~100–200 KB) and stored strictly on this device (IndexedDB) — never uploaded or included in JSON backups.'),
      el('div', { class: 'form-grid' },
        makeField({ label: 'Gas shutoff location', value: h.gasShutoff.location, placeholder: 'Where is the meter valve?', oninput: (e) => { h.gasShutoff.location = e.target.value; persist(); } }).wrap,
        makeField({ label: 'Gas wrench location', value: h.gasShutoff.toolLocation, placeholder: 'Where is the 12–15 in wrench?', oninput: (e) => { h.gasShutoff.toolLocation = e.target.value; persist(); } }).wrap,
        makeField({ label: 'Water main shutoff', value: h.waterMain.location, placeholder: 'Basement / yard valve', oninput: (e) => { h.waterMain.location = e.target.value; persist(); } }).wrap,
        makeField({ label: 'Electrical breaker panel', value: h.breakerPanel.location, placeholder: 'Garage / hallway', oninput: (e) => { h.breakerPanel.location = e.target.value; persist(); } }).wrap,
        makeField({ label: 'Fireproof documents pouch', value: h.documents.location, placeholder: 'Closet shelf / go-bag', oninput: (e) => { h.documents.location = e.target.value; persist(); } }).wrap,
        makeField({ label: 'Spare key location', value: h.spareKey, placeholder: 'Trusted neighbor / lockbox', oninput: (e) => { h.spareKey = e.target.value; persist(); } }).wrap,
        makeField({ label: 'Smoke & CO alarms last tested', type: 'date', value: h.alarmsLastTested, onchange: (e) => { h.alarmsLastTested = e.target.value; persist(); } }).wrap,
        makeField({ label: 'Electric utility name', value: h.utilities.electricName, placeholder: 'e.g. PG&E, ConEd, Austin Energy', oninput: (e) => { h.utilities.electricName = e.target.value; persist(); } }).wrap,
        makeField({ label: 'Electric outage phone', value: h.utilities.outagePhone, placeholder: '24/7 outage line', oninput: (e) => { h.utilities.outagePhone = e.target.value; persist(); } }).wrap,
        makeField({ label: 'Electric account #', value: h.utilities.electricAccount, placeholder: 'For outage reporting', oninput: (e) => { h.utilities.electricAccount = e.target.value; persist(); } }).wrap,
        makeField({ label: 'Gas utility phone', value: h.utilities.gasPhone, placeholder: 'Gas leak emergency line', oninput: (e) => { h.utilities.gasPhone = e.target.value; persist(); } }).wrap,
        makeField({ label: 'Water utility phone', value: h.utilities.waterPhone, placeholder: 'Water agency line', oninput: (e) => { h.utilities.waterPhone = e.target.value; persist(); } }).wrap,
        makeField({ label: 'Home / renters insurance carrier', value: h.insurance.homeCarrier, placeholder: 'Insurance company', oninput: (e) => { h.insurance.homeCarrier = e.target.value; persist(); } }).wrap,
        makeField({ label: 'Policy #', value: h.insurance.policy, placeholder: 'Policy number', oninput: (e) => { h.insurance.policy = e.target.value; persist(); } }).wrap,
        makeField({ label: 'Insurance claims phone', value: h.insurance.phone, placeholder: '(xxx) xxx-xxxx', oninput: (e) => { h.insurance.phone = e.target.value; persist(); } }).wrap
      ),
      el('div', { class: 'shutoff-grid no-print' },
        ...cardPhotoSlots.map(([slotKey, label, loc]) => el('div', { class: 'repeatable-card' },
          el('strong', { style: 'font-size:0.86rem' }, label),
          el('div', { class: 'field-hint', style: 'margin:0' }, loc),
          renderPhotoSlot(slotKey, label)
        ))
      ),
      makeField({ label: 'Household notes', type: 'textarea', value: h.notes, placeholder: 'Gate codes, generator instructions, safe-room notes…', oninput: (e) => { h.notes = e.target.value; persist(); } }).wrap
    ));

    // Saved Shelters & Facilities Summary (Printable Table)
    const places = [
      ...(intel.pinned || []).map((p) => ({ cat: 'Pinned', ...p })),
      ...(intel.shelters?.items || []).slice(0, 3).map((p) => ({ cat: 'Shelter', ...p })),
      ...(intel.hospitals?.items || []).slice(0, 2).map((p) => ({ cat: 'Hospital/ER', ...p })),
      ...(intel.pharmacies?.items || []).slice(0, 2).map((p) => ({ cat: 'Pharmacy', ...p }))
    ];
    root.appendChild(el('section', { class: 'card stack-sm wallet-card' },
      el('div', { class: 'row-between' },
        el('h2', {}, 'Saved Shelters, Nearest ER & Pharmacy'),
        el('button', { type: 'button', class: 'guide-jump-btn no-print', onclick: () => setView('crisis') }, 'Full Local List →')
      ),
      places.length ? buildSimpleTable(
        ['Type', 'Name', 'Address', 'Distance / Notes'],
        places.map((p) => [
          [{ t: p.cat }],
          [{ t: p.name }],
          [{ t: [p.address, p.city, p.state].filter(Boolean).join(', ') || '—' }],
          [{ t: [p.distanceMi !== null ? `${fmtMi(p.distanceMi)} ${p.bearing || ''}` : null, p.phone, p.pets === true ? 'Pets OK' : null, p.ada === true ? 'ADA' : null].filter(Boolean).join(' · ') || '—' }]
        ]),
        'Saved emergency locations'
      ) : el('p', { class: 'field-hint' }, 'No local places cached yet. Enter your ZIP on Start (while online) or add pinned places in Crisis Mode.')
    ));
  }

  /* ==================== THEME, RED-LIGHT & SETTINGS DIALOG ==================== */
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

  function syncThemeColor() {
    let cur = 'system';
    try { cur = localStorage.getItem('prep_color_scheme') || 'system'; } catch {}
    const rl = document.documentElement.dataset.redlight === 'on';
    const sysDark = Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const isDark = rl || cur === 'dark' || (cur !== 'light' && sysDark);
    const color = rl ? '#0d0303' : (isDark ? '#161f29' : '#ffffff');
    const activeMeta = document.getElementById('theme-color-active');
    if (activeMeta) activeMeta.setAttribute('content', color);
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
    syncThemeColor();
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

  function ensureSettingsExtras() {
    const dlg = document.getElementById('settings-dialog');
    const stack = dlg?.querySelector('.stack');
    if (!stack || document.getElementById('settings-prefs-block')) return;

    const prefsBlock = el('div', { id: 'settings-prefs-block', class: 'stack-sm' },
      el('div', { class: 'field-label' }, 'Text Size, Units & Calm Mode'),
      el('div', { id: 'settings-scale-group', class: 'chip-group', role: 'group', 'aria-label': 'Text size scale' },
        ...[['1', '100%'], ['1.15', '115%'], ['1.3', '130%']].map(([v, lbl]) => el('button', {
          type: 'button', class: 'chip', 'data-scale-val': v, 'aria-pressed': String(String(state.prefs.textScale) === v),
          onclick: () => { applyTextScale(v); persist(true); syncSettingsUI(); }
        }, lbl))
      ),
      el('div', { id: 'settings-units-group', class: 'chip-group', role: 'group', 'aria-label': 'Display units' },
        ...[['imperial', 'US (gal / lb / °F)'], ['metric', 'Metric (L / kg / °C)']].map(([v, lbl]) => el('button', {
          type: 'button', class: 'chip', 'data-units-val': v, 'aria-pressed': String(state.prefs.units === v),
          onclick: () => { state.prefs.units = v; persist(true); syncSettingsUI(); renderActiveView(); }
        }, lbl))
      ),
      el('label', { class: 'row', style: 'cursor:pointer;font-size:0.86rem;min-block-size:var(--target-size)' },
        el('input', {
          id: 'chk-calm-mode', type: 'checkbox', checked: state.prefs.calmMode,
          style: 'width:20px;height:20px;accent-color:var(--accent)',
          onchange: (e) => { state.prefs.calmMode = e.target.checked; persist(true); renderActiveView(); }
        }),
        el('span', {}, el('strong', {}, 'Calm Mode'), ' (hide prices & buying links)')
      ),
      el('div', { id: 'settings-storage-box', class: 'callout info stack-sm' },
        el('div', { class: 'row-between' },
          el('strong', {}, 'Device Storage Protection'),
          el('button', { type: 'button', id: 'btn-req-persist', class: 'btn-secondary', style: 'font-size:0.78rem', onclick: handlePersistRequest }, 'Protect Storage')
        ),
        el('p', { id: 'settings-storage-out', style: 'font-size:0.8rem;margin:0' }, 'Checking device storage status…')
      )
    );

    const installPanel = document.getElementById('install-panel');
    if (installPanel) stack.insertBefore(prefsBlock, installPanel);
    else stack.appendChild(prefsBlock);
  }

  function syncSettingsStorageUI() {
    const out = document.getElementById('settings-storage-out');
    const btn = document.getElementById('btn-req-persist');
    if (!out) return;
    if (!storageReadiness) {
      out.textContent = 'Checking device storage status…';
      return;
    }
    const pTxt = storageReadiness.persisted === true
      ? '✓ Persistent storage granted — protected against automatic cleanup.'
      : storageReadiness.persisted === false
        ? 'Not locked yet. Tap "Protect Storage" (or Add to Home Screen on iOS) and export a JSON backup.'
        : 'Browser does not report persistence status — keep periodic JSON backups.';
    const uTxt = storageReadiness.usage !== null
      ? ` Used: ${Math.max(1, Math.round(storageReadiness.usage / 1024))} KB.`
      : '';
    out.textContent = pTxt + uTxt;
    if (btn) btn.hidden = storageReadiness.persisted === true;
  }

  function syncSettingsUI() {
    ensureSettingsExtras();
    syncThemeUI();
    document.querySelectorAll('#settings-scale-group [data-scale-val]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.scaleVal === String(state.prefs.textScale)));
    });
    document.querySelectorAll('#settings-units-group [data-units-val]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.unitsVal === state.prefs.units));
    });
    const calmChk = document.getElementById('chk-calm-mode');
    if (calmChk) calmChk.checked = Boolean(state.prefs.calmMode);
    syncSettingsStorageUI();
    renderIcsSummaryList(document.getElementById('ics-summary-list'), getP());
  }

  /* ==================== CALENDAR MAINTENANCE (.ICS), SHUTOFF PHOTOS, FRIDGE SHEET & PARTNER SHARE ==================== */
  function renderIcsSummaryList(container, P) {
    if (!container) return;
    const summary = typeof X.getMaintenanceSummary === 'function' ? X.getMaintenanceSummary(P) : [];
    const active = summary.filter((ev) => ev.included);
    if (!active.length) {
      container.replaceChildren(el('p', { class: 'field-hint', style: 'margin:0' }, 'Calendar maintenance reminders unavailable.'));
      return;
    }
    container.replaceChildren(
      el('ul', { class: 'ics-list' },
        ...active.map((ev) => el('li', { class: 'ics-item' },
          el('div', { class: 'ics-item-head' },
            el('strong', {}, ev.title),
            el('span', { class: 'ics-item-cadence' }, ev.cadence)
          ),
          el('div', { class: 'ics-item-reason' }, ev.reason)
        ))
      ),
      !P.hasKids
        ? el('p', { class: 'field-hint', style: 'margin:0.35rem 0 0' }, 'Quarterly Kid Weight & Dosing checks are added automatically when children are in your household.')
        : null
    );
  }

  function triggerIcsDownload(P) {
    if (typeof X.downloadMaintenanceICS !== 'function') {
      showToast('Calendar reminder export is unavailable');
      return;
    }
    const res = X.downloadMaintenanceICS(P);
    if (res && res.downloaded) {
      const count = typeof X.getMaintenanceSummary === 'function'
        ? X.getMaintenanceSummary(P).filter((ev) => ev.included).length
        : 3;
      showToast(`Downloaded ${count} calendar reminder${count === 1 ? '' : 's'} (.ics)`);
    } else {
      showToast('Could not export calendar reminders on this device');
    }
  }

  function renderIcsReminderCard(P) {
    const hId = nextId('ics-h2');
    const listWrap = el('div', { class: 'ics-summary-list' });
    renderIcsSummaryList(listWrap, P);
    return el('section', { class: 'card stack-sm ics-card', 'aria-labelledby': hId },
      el('div', { class: 'row-between' },
        el('h2', { id: hId }, '📅 Calendar Maintenance Reminders (.ics)'),
        el('button', {
          type: 'button',
          class: 'btn-secondary',
          style: 'font-size:0.82rem',
          onclick: () => triggerIcsDownload(getP())
        }, '📅 Add Reminders to Calendar (.ics)')
      ),
      el('p', { class: 'field-hint', style: 'margin:0' }, 'Import these offline recurring reminders into Apple Calendar, Google Calendar, or Outlook (1-day alert included):'),
      listWrap
    );
  }

  function revokeAllPhotoUrls() {
    for (const entry of photoUrls.values()) {
      try { URL.revokeObjectURL(entry.url); } catch {}
    }
    photoUrls.clear();
  }

  function revokeStaleUrls(urls) {
    if (!Array.isArray(urls) || !urls.length) return;
    for (const url of urls) {
      try { URL.revokeObjectURL(url); } catch {}
    }
  }

  function syncPhotoUrls(deferRevoke = false) {
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      photoUrls.clear();
      return [];
    }
    const stale = [];
    const nextKeys = new Set(Object.keys(shutoffPhotos || {}));
    for (const [slot, entry] of [...photoUrls.entries()]) {
      const rec = shutoffPhotos[slot];
      if (!nextKeys.has(slot) || !rec || !rec.blob || entry.blob !== rec.blob) {
        stale.push(entry.url);
        photoUrls.delete(slot);
      }
    }
    for (const [slot, rec] of Object.entries(shutoffPhotos || {})) {
      if (rec && rec.blob instanceof Blob && !photoUrls.has(slot)) {
        photoUrls.set(slot, { url: URL.createObjectURL(rec.blob), blob: rec.blob });
      }
    }
    if (!deferRevoke) revokeStaleUrls(stale);
    return stale;
  }

  async function loadShutoffPhotos(opts = {}) {
    if (!X.photoStore || typeof X.photoStore.getAllPhotos !== 'function') return [];
    try {
      const all = await X.photoStore.getAllPhotos();
      shutoffPhotos = all && typeof all === 'object' ? all : {};
      return syncPhotoUrls(Boolean(opts.deferRevoke));
    } catch {
      return [];
    }
  }

  async function handleAttachShutoffPhoto(slotKey, label, file) {
    if (!file) return;
    if (!X.photoStore || typeof X.photoStore.isSupported !== 'function' || !X.photoStore.isSupported()) {
      showToast('Offline photo storage is not supported in this browser');
      return;
    }
    if (file.type && !file.type.startsWith('image/')) {
      showToast('Please select an image file');
      return;
    }
    try {
      const compressed = await X.photoStore.compressImageFile(file, { maxEdge: 1200, quality: 0.78 });
      await X.photoStore.savePhoto(slotKey, {
        blob: compressed.blob,
        width: compressed.width,
        height: compressed.height,
        sizeBytes: compressed.sizeBytes,
        mimeType: compressed.mimeType,
        updatedAt: new Date().toISOString()
      });
      const stale = await loadShutoffPhotos({ deferRevoke: true });
      renderActiveView();
      revokeStaleUrls(stale);
      const kb = Math.max(1, Math.round((compressed.sizeBytes || 0) / 1024));
      showToast(`Saved ${label} photo (${kb} KB)`);
    } catch {
      showToast('Could not process image file — try a JPEG or PNG photo');
    }
  }

  async function handleDeleteShutoffPhoto(slotKey, label) {
    if (!X.photoStore || typeof X.photoStore.deletePhoto !== 'function') return false;
    try {
      await X.photoStore.deletePhoto(slotKey);
      const stale = await loadShutoffPhotos({ deferRevoke: true });
      renderActiveView();
      revokeStaleUrls(stale);
      showToast(`Removed ${label} photo`);
      return true;
    } catch {
      showToast('Could not remove photo');
      return false;
    }
  }

  function openPhotoViewer(slotKey, label) {
    const rec = shutoffPhotos[slotKey];
    const entry = photoUrls.get(slotKey);
    const dlg = document.getElementById('photo-viewer-dialog');
    const titleEl = document.getElementById('photo-viewer-title');
    const imgEl = document.getElementById('photo-viewer-img');
    const metaEl = document.getElementById('photo-viewer-meta');
    if (!rec || !entry?.url || !dlg || !imgEl) return;

    activePhotoSlot = { slotKey, label };
    if (titleEl) titleEl.textContent = `${label} Photo`;
    imgEl.src = entry.url;
    imgEl.alt = `${label} shutoff reference photo`;
    if (metaEl) {
      const kb = Math.max(1, Math.round((rec.sizeBytes || rec.blob?.size || 0) / 1024));
      const dims = rec.width && rec.height ? `${rec.width}×${rec.height} px` : '';
      const saved = rec.updatedAt ? `Saved ${fmtTimestamp(rec.updatedAt)}` : '';
      metaEl.textContent = [dims, `${kb} KB`, saved, 'Stored offline on this device only'].filter(Boolean).join(' · ');
    }
    if (!dlg.open) dlg.showModal();
  }

  function renderPhotoSlot(slotKey, label) {
    if (!X.photoStore || typeof X.photoStore.isSupported !== 'function' || !X.photoStore.isSupported()) {
      return el('div', { class: 'photo-slot' },
        el('p', { class: 'field-hint', style: 'margin:0' }, 'Offline photo storage is unavailable in this browser.')
      );
    }
    const makeUploadLabel = (btnText, ariaLabel) => el('label', { class: 'photo-upload-label' },
      btnText,
      el('input', {
        type: 'file',
        accept: 'image/*',
        class: 'sr-only',
        'aria-label': ariaLabel,
        onchange: async (e) => {
          const input = e.currentTarget;
          const file = input.files?.[0];
          input.value = '';
          if (file) await handleAttachShutoffPhoto(slotKey, label, file);
        }
      })
    );

    const rec = shutoffPhotos[slotKey];
    const entry = photoUrls.get(slotKey);
    if (rec && entry?.url) {
      const kb = Math.max(1, Math.round((rec.sizeBytes || rec.blob?.size || 0) / 1024));
      return el('div', { class: 'photo-slot has-photo' },
        el('div', { class: 'photo-slot-row' },
          el('button', {
            type: 'button',
            class: 'photo-thumb-btn',
            'aria-label': `View ${label} photo (${kb} KB)`,
            onclick: () => openPhotoViewer(slotKey, label)
          },
            el('img', {
              class: 'photo-thumb-img',
              src: entry.url,
              alt: `${label} reference thumbnail`,
              width: 56,
              height: 44
            }),
            el('span', { class: 'photo-thumb-meta' },
              el('strong', {}, 'View photo'),
              el('span', { style: 'color:var(--ink-muted)' }, `${kb} KB · Tap to zoom`)
            )
          ),
          el('div', { class: 'photo-slot-actions' },
            makeUploadLabel('🔄 Retake', `Retake photo for ${label}`),
            el('button', {
              type: 'button',
              class: 'btn-danger photo-remove-btn',
              'aria-label': `Remove ${label} photo`,
              onclick: () => handleDeleteShutoffPhoto(slotKey, label)
            }, 'Remove')
          )
        )
      );
    }

    return el('div', { class: 'photo-slot' },
      makeUploadLabel(`📷 Attach ${label} Photo`, `Attach photo for ${label}`)
    );
  }

  function cleanupAllPrintModes() {
    if (printCleanupTimer) {
      clearTimeout(printCleanupTimer);
      printCleanupTimer = null;
    }
    delete document.documentElement.dataset.printMode;
    const fridgeEl = document.getElementById('fridge-sheet-print');
    if (fridgeEl) {
      fridgeEl.setAttribute('aria-hidden', 'true');
      fridgeEl.replaceChildren();
    }
    const shopPrintEl = document.getElementById('shop-list-print');
    if (shopPrintEl) {
      shopPrintEl.setAttribute('aria-hidden', 'true');
      shopPrintEl.replaceChildren();
    }
    if (reopenShopBuilderAfterPrint) {
      reopenShopBuilderAfterPrint = false;
      const dlg = document.getElementById('shop-builder-dialog');
      if (dlg && !dlg.open) {
        try { dlg.showModal(); } catch {}
      }
    }
  }

  function printHumanChecklist() {
    const sum = updateBuySummaryUI();
    if (sum.totalSkus === 0) {
      showToast('Select at least 1 item in "1. Pick Items" first');
      return;
    }
    const container = document.getElementById('shop-list-print');
    if (!container || typeof B.generateHumanChecklist !== 'function') {
      cleanupAllPrintModes();
      window.print();
      return;
    }

    cleanupAllPrintModes();
    const bl = ensureBuyListState();
    const cat = getBuyCatalog();
    const P = getP();
    const humanObj = B.generateHumanChecklist(cat, bl, P);

    const dlg = document.getElementById('shop-builder-dialog');
    if (dlg && dlg.open) {
      reopenShopBuilderAfterPrint = true;
      dlg.close();
    }

    const metaParts = [
      `${P.people} ${P.people === 1 ? 'person' : 'people'} · ${P.D} days`,
      `${humanObj.totalSkus} item(s) (${humanObj.purchaseCount} to buy${humanObj.purchaseCount > 0 && humanObj.estHi > 0 ? `, est. ${S.formatMoneyRange(humanObj.estLo, humanObj.estHi)}` : ''}${humanObj.tier0Count > 0 ? `, ${humanObj.tier0Count} free $0` : ''})`
    ];
    if (bl.budgetCap) metaParts.push(`Budget Cap: $${bl.budgetCap.toLocaleString('en-US')}`);

    const header = el('div', { class: 'shoplist-print-header' },
      el('div', {},
        el('div', { class: 'shoplist-print-title' }, '🛒 OUTAGE PREP KIT — SHOPPING & ACTION CHECKLIST'),
        el('div', { class: 'shoplist-print-sub' }, metaParts.join(' · '))
      ),
      el('div', { class: 'shoplist-print-date' }, `Generated ${S.todayISO()}`)
    );

    const notesNode = bl.customNote
      ? el('div', { class: 'shoplist-print-notes' }, el('strong', {}, 'Notes: '), bl.customNote)
      : null;

    const groupsNodes = humanObj.groups.map((g) => el('section', { class: 'shoplist-print-group' },
      el('h2', { class: 'shoplist-print-group-title' }, `${g.icon} ${g.label} (${g.items.length})`),
      el('ul', { class: 'shoplist-print-items' },
        ...g.items.map((it) => {
          const safeLinks = (it.links || []).filter((l) => isSafeHttpUrl(l.url));
          return el('li', { class: 'shoplist-print-row' },
            el('span', { class: 'shoplist-print-box', 'aria-hidden': 'true' }),
            el('div', { class: 'shoplist-print-row-body' },
              el('div', { class: 'shoplist-print-row-main' },
                el('strong', {}, it.name),
                it.tier > 0 ? ` — ${it.qty} ${it.unit}` : ' ($0 task)'
              ),
              it.guardrail ? el('div', { class: 'shoplist-print-warn' }, `⚠️ ${it.guardrail}`) : null,
              safeLinks.length ? el('div', { class: 'shoplist-print-links' },
                safeLinks.map((l) => `${l.label}: ${l.url}`).join(' | ')
              ) : null
            )
          );
        })
      )
    ));

    container.replaceChildren(header, notesNode, ...groupsNodes);
    container.setAttribute('aria-hidden', 'false');
    document.documentElement.dataset.printMode = 'shoplist';
    window.addEventListener('afterprint', cleanupAllPrintModes, { once: true });
    printCleanupTimer = setTimeout(cleanupAllPrintModes, 60000);
    window.print();
  }

  function printFridgeSheet() {
    const container = document.getElementById('fridge-sheet-print');
    if (!container || typeof X.buildFridgeSheetData !== 'function') {
      cleanupAllPrintModes();
      window.print();
      return;
    }
    cleanupAllPrintModes();
    const P = getP();
    const sheet = X.buildFridgeSheetData(state, P, intel, DATA, S.todayISO());

    const makeDl = (pairs) => el('dl', { class: 'fridge-dl' },
      ...pairs.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v || '—')])
    );

    const header = el('div', { class: 'fridge-header' },
      el('div', {},
        el('div', { class: 'fridge-title' }, '🚨 HOUSEHOLD EMERGENCY & CAREGIVER FRIDGE SHEET'),
        el('div', { class: 'fridge-sub' }, [sheet.householdTitle, sheet.locationLabel].filter(Boolean).join(' · '))
      ),
      el('div', { class: 'fridge-meta' },
        el('div', {}, `Updated ${sheet.generatedDate}`),
        el('div', {}, '1-Page Fridge / Caregiver Copy')
      )
    );

    const hotlinesStrip = el('div', { class: 'fridge-hotlines' },
      ...sheet.hotlines.map((h) => el('div', { class: 'fridge-hotline-box' + (h.urgent ? ' urgent' : '') },
        el('div', { style: 'display:flex;justify-content:space-between;gap:6px;align-items:baseline' },
          el('strong', {}, h.name),
          el('span', { style: 'font-family:var(--font-mono);font-weight:800;white-space:nowrap;flex-shrink:0' }, h.number)
        ),
        h.note ? el('div', { class: 'fridge-note' }, h.note) : null
      ))
    );

    const kidsBox = el('div', { class: 'fridge-box' },
      el('h2', {}, '🩺 Kids Weight-Based Dosing (AAP)'),
      sheet.kids.length
        ? [
          el('table', { class: 'fridge-table' },
            el('thead', {},
              el('tr', {},
                el('th', { scope: 'col' }, 'Child'),
                el('th', { scope: 'col' }, 'Weight'),
                el('th', { scope: 'col' }, 'Acetaminophen'),
                el('th', { scope: 'col' }, 'Ibuprofen (≥6 mo)')
              )
            ),
            el('tbody', {},
              ...sheet.kids.map((k) => {
                const ibuTxt = (k.ibuInfantDose && k.ibuInfantDose !== '—' && k.ibuInfantDose !== k.ibuChildDose && !/^(NEVER|Add|Call|Confirm|Adult)/i.test(k.ibuInfantDose))
                  ? `${k.ibuChildDose} Child / ${k.ibuInfantDose} Inf`
                  : k.ibuDose;
                return el('tr', {},
                  el('th', { scope: 'row' }, `${k.name}${k.ageLabel ? ` (${k.ageLabel})` : ''}`),
                  el('td', {}, k.weightLb !== null ? `${k.weightLb} lb (${k.bandLabel})` : k.bandLabel),
                  el('td', {}, k.acetDose),
                  el('td', {}, ibuTxt)
                );
              })
            )
          ),
          el('ul', { class: 'fridge-list', style: 'margin-top:3px' },
            el('li', {}, 'Use ONLY the syringe packaged with that bottle (Acet: 160 mg/5 mL · Ibu Child: 100 mg/5 mL · Ibu Infant: 50 mg/1.25 mL).'),
            ...sheet.kids.filter((k) => k.warning).map((k) => el('li', {}, `${k.name}: ${k.warning}`))
          )
        ]
        : el('p', { class: 'fridge-note' }, 'No children under 18 listed. Always dose pediatric liquids by current weight with the bottle syringe.')
    );

    const hasUrgentAllergy = sheet.allergies.some((a) => a.severity === 'anaphylaxis' || a.hasEpi);
    const allergiesBox = el('div', { class: 'fridge-box' + (hasUrgentAllergy ? ' fridge-urgent-box' : '') },
      el('h2', {}, '🚨 Allergies & Epinephrine'),
      sheet.allergies.length
        ? el('ul', { class: 'fridge-list' },
          ...sheet.allergies.map((a) => el('li', {},
            el('strong', {}, `${a.memberName}: ${a.allergen}`),
            a.severity ? ` [${a.severity.toUpperCase()}]` : '',
            a.reaction ? ` — ${a.reaction}` : '',
            a.hasEpi ? ' · CARRIES EPINEPHRINE' : ''
          ))
        )
        : el('p', { class: 'fridge-note' }, 'No household allergies entered in My Card.')
    );

    const medsBox = el('div', { class: 'fridge-box' },
      el('h2', {}, '💊 Critical & Cold-Chain Medications'),
      sheet.criticalMeds.length
        ? el('ul', { class: 'fridge-list' },
          ...sheet.criticalMeds.map((m) => el('li', {},
            el('strong', {}, `${m.ownerName ? `${m.ownerName}: ` : ''}${m.name}`),
            m.strength ? ` (${m.strength})` : '',
            m.critical ? ' [CRITICAL]' : '',
            m.coldChain ? ` [COLD${m.roomTempLimitDays ? `, ${m.roomTempLimitDays}d ≤${m.roomTempMaxF || 77}°F` : ''}]` : '',
            m.notes ? ` — ${m.notes}` : ''
          ))
        )
        : el('p', { class: 'fridge-note' }, 'No critical or cold-chain medications listed in My Card.')
    );

    const bansBox = el('div', { class: 'fridge-box' },
      el('h2', {}, '⛔ Top Safety Bans & CO Rule'),
      el('ul', { class: 'fridge-list' },
        ...sheet.bans.map((b) => el('li', {}, b)),
        el('li', {}, 'NEVER run generators, gas stoves, grills, or hybrid cars indoors/garages — keep generators ≥20 ft from home.')
      )
    );

    const shutoffsBox = el('div', { class: 'fridge-box' },
      el('h2', {}, '🔧 Home Shutoffs & Documents'),
      makeDl([
        ['Gas shutoff:', sheet.shutoffs.gas],
        ['Gas wrench:', sheet.shutoffs.gasTool],
        ['Water main:', sheet.shutoffs.water],
        ['Breaker panel:', sheet.shutoffs.breaker],
        ['Docs pouch:', sheet.shutoffs.docs],
        ['Spare key:', sheet.shutoffs.spareKey]
      ]),
      el('p', { class: 'fridge-note' }, 'Shut gas OFF ONLY if you smell gas, hear hissing, or see a broken pipe/fast meter.')
    );

    const contactsBox = el('div', { class: 'fridge-box' },
      el('h2', {}, '☎️ Doctors, Pharmacy & Check-In'),
      makeDl([
        ['Pediatrician:', sheet.contacts.pediatrician],
        ['OB / Spec.:', sheet.contacts.obDoctor],
        ['Primary MD:', sheet.contacts.pcp],
        ['Pharmacy:', sheet.contacts.pharmacy],
        ['Out-of-state:', sheet.contacts.outOfStateContact],
        ['Neighbor:', sheet.contacts.neighbor],
        ['Evac ride:', sheet.contacts.evacRide]
      ])
    );

    const meetupBox = el('div', { class: 'fridge-box' },
      el('h2', {}, '📍 3-Tier Meetup & Evacuation Routes'),
      makeDl([
        ['Tier 1 (Home):', sheet.contacts.meetupHome],
        ['Tier 2 (Local):', sheet.contacts.meetupNeighborhood],
        ['Tier 3 (Away):', sheet.contacts.meetupOutOfArea],
        ['Routes:', sheet.contacts.evacRoutes.length ? sheet.contacts.evacRoutes.join(' · Alt: ') : '—']
      ])
    );

    const placeLine = (p) => {
      const addr = [p.address, p.city, p.state].filter(Boolean).join(', ');
      const bits = [
        p.distanceMi !== null && p.distanceMi !== undefined ? fmtMi(p.distanceMi) : null,
        addr || null,
        p.phone || null,
        p.pets === true ? 'Pets OK' : null,
        p.ada === true ? 'ADA' : null
      ].filter(Boolean);
      return el('li', {}, el('strong', {}, p.name || 'Location'), bits.length ? ` — ${bits.join(' · ')}` : '');
    };
    const placesBox = el('div', { class: 'fridge-box' },
      el('h2', {}, '🏥 Nearest Shelters & Hospitals'),
      (sheet.localPlaces.shelters.length || sheet.localPlaces.hospitals.length)
        ? el('ul', { class: 'fridge-list' },
          ...sheet.localPlaces.shelters.map((p) => placeLine({ ...p, name: `Shelter: ${p.name}` })),
          ...sheet.localPlaces.hospitals.map((p) => placeLine({ ...p, name: `Hospital: ${p.name}` }))
        )
        : el('p', { class: 'fridge-note' }, 'Enter your ZIP on Start while online (or pin places in Crisis Mode) to populate shelters and ERs.')
    );

    container.replaceChildren(
      header,
      hotlinesStrip,
      el('div', { class: 'fridge-grid' },
        el('div', { class: 'fridge-col' }, kidsBox, allergiesBox, medsBox, bansBox),
        el('div', { class: 'fridge-col' }, shutoffsBox, contactsBox, meetupBox, placesBox)
      )
    );

    container.setAttribute('aria-hidden', 'false');
    document.documentElement.dataset.printMode = 'fridge';
    window.addEventListener('afterprint', cleanupAllPrintModes, { once: true });
    printCleanupTimer = setTimeout(cleanupAllPrintModes, 60000);
    window.print();
  }

  async function sharePlanWithPartner() {
    if (typeof X.sharePlanBundle !== 'function') {
      exportBackup();
      return;
    }
    const includeMedical = document.getElementById('chk-export-medical')?.checked ?? true;
    const bundle = S.exportBundle(state, intel, { includeMedical });
    const text = includeMedical
      ? 'Our household emergency plan (includes medical card). Import via Outage Prep Kit → Menu → Import Backup.'
      : 'Our household emergency plan (medical details excluded). Import via Outage Prep Kit → Menu → Import Backup.';
    try {
      const res = await X.sharePlanBundle(bundle, { title: 'Household Emergency Plan', text });
      if (res && res.cancelled) return;
      if (res && res.shared) {
        state.storageMeta.lastExportAt = new Date().toISOString();
        persist(true);
        refreshReadiness();
        if (res.method === 'share') {
          showToast(includeMedical ? 'Shared plan with partner' : 'Shared plan (medical details excluded)');
        } else {
          showToast(includeMedical ? 'Plan JSON downloaded to share' : 'Plan JSON downloaded (medical details excluded)');
        }
      } else {
        showToast('Could not share or download plan file');
      }
    } catch {
      showToast('Could not share plan file');
    }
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

  function nudgeIosEdgeGuard() {
    const guard = document.getElementById('ios-edge-guard');
    if (!guard) return;
    guard.classList.remove('settled');
    void guard.offsetHeight;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        guard.classList.add('settled');
      });
    });
  }

  function initServiceWorker() {
    const inst = document.getElementById('install-instructions');
    const isIOS = S.envInfo().isIOS;
    if (inst) {
      inst.textContent = isIOS
        ? 'On iPhone / iPad (Safari): tap the Share button (square with up-arrow) → "Add to Home Screen" → Add. Open it once while online so Safari caches all offline data.'
        : 'On Android (Chrome): tap "Install App Now" below or tap ⋮ Menu → "Install app" / "Add to Home screen". On iPhone (Safari): Share → "Add to Home Screen".';
    }

    nudgeIosEdgeGuard();
    window.addEventListener('pageshow', nudgeIosEdgeGuard);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') nudgeIosEdgeGuard();
    });

    if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      let swReloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (hadController && !swReloading) {
          swReloading = true;
          window.location.reload();
        }
      });

      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
        if (reg.active) updateNetworkIndicator(true);
        reg.addEventListener('updatefound', () => {
          const nw = reg.installing;
          if (nw) nw.addEventListener('statechange', () => {
            if (nw.state === 'activated') { updateNetworkIndicator(true); refreshReadiness(); }
          });
        });
        window.addEventListener('online', () => { try { reg.update(); } catch {} });
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible' && navigator.onLine) {
            try { reg.update(); } catch {}
          }
        });
      }).catch(() => updateNetworkIndicator(false));
      navigator.serviceWorker.ready.then(() => { updateNetworkIndicator(true); refreshReadiness(); });
    } else {
      updateNetworkIndicator(false);
    }

    window.addEventListener('online', () => { updateNetworkIndicator(); renderActiveView(); });
    window.addEventListener('offline', () => { updateNetworkIndicator(); showToast('You are offline — full app remains available'); renderActiveView(); });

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
      if (d.ok) {
        state.storageMeta.lastVerifiedAt = new Date().toISOString();
        persist();
        const names = (d.urls || []).map((u) => u.replace(/^\.\//, '')).join(', ');
        out.textContent = `✓ Verified: all ${d.count}/${d.expected} assets cached in ${d.cacheName} (${names}). Safe in Airplane Mode!`;
      } else {
        const miss = (d.missing || []).join(', ');
        out.textContent = `Incomplete cache (${d.count || 0}/${d.expected || '?'}) — missing: ${miss || 'unknown'}. Reload while online.`;
      }
    };
    navigator.serviceWorker.controller.postMessage({ type: 'VERIFY_CACHE' }, [ch.port2]);
  }

  /* ==================== BACKUP EXPORT / IMPORT ==================== */
  function exportBackup() {
    const includeMedical = document.getElementById('chk-export-medical')?.checked ?? true;
    const bundle = S.exportBundle(state, intel, { includeMedical });
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `outage-prep-kit-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    state.storageMeta.lastExportAt = new Date().toISOString();
    persist(true);
    refreshReadiness();
    showToast(includeMedical ? 'Full backup JSON downloaded' : 'Backup downloaded (medical details excluded)');
  }

  function importBackup(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const { state: nextState, intel: nextIntel, from } = S.importBundle(String(reader.result || ''), S.todayISO());
        state = nextState;
        S.saveState(state);
        if (nextIntel) {
          intel = I.normalizeIntel(nextIntel);
          I.saveIntel(intel);
        }
        buyCatalogCache = null;
        applyTextScale(state.prefs.textScale);
        syncSettingsUI();
        renderActiveView();
        refreshReadiness();
        if (document.getElementById('shop-builder-dialog')?.open) {
          openShopBuilderDialog();
        }
        showToast(`Backup restored (${from})!`);
      } catch {
        showToast('Could not read backup file (invalid JSON or unknown format)');
      }
    };
    reader.readAsText(file);
  }

  /* ==================== BOOTSTRAP ==================== */
  function init() {
    applyTextScale(state.prefs.textScale);

    // Nav buttons
    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => setView(btn.dataset.nav));
    });

    // Red-light & Settings buttons
    document.getElementById('btn-redlight')?.addEventListener('click', () => toggleRedLight());
    document.getElementById('chk-redlight-modal')?.addEventListener('change', (e) => toggleRedLight(e.target.checked));

    const settingsDlg = document.getElementById('settings-dialog');
    const resetDlg = document.getElementById('confirm-reset-dialog');
    const presetDlg = document.getElementById('confirm-preset-dialog');
    const memberDlg = document.getElementById('member-dialog');
    const petDlg = document.getElementById('pet-dialog');
    const customItemDlg = document.getElementById('custom-item-dialog');
    const customPlaceDlg = document.getElementById('custom-place-dialog');
    const photoViewerDlg = document.getElementById('photo-viewer-dialog');
    const shopBuilderDlg = document.getElementById('shop-builder-dialog');

    document.getElementById('btn-settings')?.addEventListener('click', () => {
      syncSettingsUI();
      settingsDlg?.showModal();
    });

    // Safari fallback for closedby="any"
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

    // Prevent Enter inside sheet inputs from submitting the header "Close" button
    document.querySelectorAll('dialog.sheet form.sheet-form').forEach((frm) => {
      frm.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'radio') {
          const primary = frm.querySelector('.sheet-foot button[type="submit"].btn-primary');
          if (primary) {
            e.preventDefault();
            frm.requestSubmit(primary);
          }
        }
      });
    });

    // Member & Pet dialog close handlers (validate weight/age cleanly; re-render active view)
    const memberForm = document.getElementById('member-dialog-form');
    const petForm = document.getElementById('pet-dialog-form');
    memberForm?.addEventListener('submit', (e) => {
      if (e.submitter && e.submitter.value !== 'done') return;
      const wEl = document.getElementById('mem-weight');
      if (wEl && wEl.value !== '') {
        const wn = Number(wEl.value);
        if (!Number.isFinite(wn) || wn < 1 || wn > 600) {
          e.preventDefault();
          wEl.setAttribute('aria-invalid', 'true');
          const err = document.getElementById('mem-weight-err');
          if (err) { err.textContent = 'Enter a weight between 1 and 600 lbs.'; err.hidden = false; }
          wEl.focus();
          return;
        }
      }
      const aEl = document.getElementById('mem-age-val');
      if (aEl && aEl.value !== '') {
        const an = Number(aEl.value);
        if (!Number.isFinite(an) || an < 0 || an > 130) {
          e.preventDefault();
          aEl.setAttribute('aria-invalid', 'true');
          const err = document.getElementById('mem-age-val-err');
          if (err) { err.textContent = 'Enter a valid age.'; err.hidden = false; }
          aEl.focus();
          return;
        }
      }
      activeMemberId = null;
      state = S.normalize(state);
      persist(true);
      renderActiveView();
    });
    petForm?.addEventListener('submit', (e) => {
      if (e.submitter && e.submitter.value !== 'done') return;
      activePetId = null;
      state = S.normalize(state);
      persist(true);
      renderActiveView();
    });
    attachDialogCloseGuards(memberDlg, () => {
      if (activeMemberId === null) return;
      activeMemberId = null;
      state = S.normalize(state);
      persist(true);
      renderActiveView();
    });
    attachDialogCloseGuards(petDlg, () => {
      if (activePetId === null) return;
      activePetId = null;
      state = S.normalize(state);
      persist(true);
      renderActiveView();
    });
    attachDialogCloseGuards(customItemDlg, () => {});
    attachDialogCloseGuards(customPlaceDlg, () => {});
    attachDialogCloseGuards(photoViewerDlg, () => {
      activePhotoSlot = null;
      const imgEl = document.getElementById('photo-viewer-img');
      if (imgEl) {
        imgEl.removeAttribute('src');
        imgEl.alt = '';
      }
    });
    document.getElementById('btn-photo-viewer-delete')?.addEventListener('click', async () => {
      const current = activePhotoSlot;
      if (!current) return;
      await handleDeleteShutoffPhoto(current.slotKey, current.label);
      photoViewerDlg?.close();
    });

    // Buy List & Agent Prompt Builder dialog wiring
    document.getElementById('btn-close-buy-builder')?.addEventListener('click', () => {
      shopBuilderDlg?.close('close');
    });
    attachDialogCloseGuards(shopBuilderDlg, () => {
      syncShopBuyButton();
    });

    const buyTablist = document.getElementById('shop-builder-tablist');
    if (buyTablist) {
      const buyTabs = [...buyTablist.querySelectorAll('[role="tab"]')];
      buyTabs.forEach((tab) => {
        tab.addEventListener('click', () => setBuyTab(tab.dataset.buyTab, false));
      });
      buyTablist.addEventListener('keydown', (e) => {
        const idx = buyTabs.indexOf(document.activeElement);
        if (idx < 0) return;
        let nextIdx = -1;
        if (e.key === 'ArrowRight') nextIdx = (idx + 1) % buyTabs.length;
        else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + buyTabs.length) % buyTabs.length;
        else if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = buyTabs.length - 1;
        if (nextIdx >= 0) {
          e.preventDefault();
          setBuyTab(buyTabs[nextIdx].dataset.buyTab, true);
        }
      });
    }

    document.querySelectorAll('#shop-builder-dialog [data-buy-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (typeof B.applyQuickPreset !== 'function') return;
        const preset = btn.dataset.buyPreset;
        const cat = getBuyCatalog();
        state.buyList = B.applyQuickPreset(cat, ensureBuyListState(), preset);
        persist();
        renderBuyPickerItems();
        renderBuyOutputs();
        const sum = updateBuySummaryUI();
        if (preset === 'clear') showToast('Cleared buy list selections');
        else if (sum.totalSkus === 0) showToast('All matching items are already marked Owned');
        else if (preset === 'tier0_agent') showToast(`Added Tier 0 tasks (${sum.totalSkus} total selected)`);
        else showToast(`Selected ${sum.totalSkus} unowned item(s)`);
      });
    });

    document.getElementById('buy-search-input')?.addEventListener('input', (e) => {
      buySearchQuery = e.target.value;
      renderBuyPickerItems();
    });
    document.getElementById('buy-hide-owned')?.addEventListener('change', (e) => {
      buyHideOwned = e.target.checked;
      renderBuyPickerItems();
    });
    document.getElementById('buy-custom-note')?.addEventListener('input', (e) => {
      ensureBuyListState().customNote = String(e.target.value || '').slice(0, 1000);
      persist();
      if (activeBuyTab !== 'pick') renderBuyPromptAndChecklistOnly();
    });
    document.getElementById('buy-budget-cap')?.addEventListener('input', (e) => {
      const bl = ensureBuyListState();
      const raw = String(e.target.value || '').trim();
      if (!raw) {
        bl.budgetCap = null;
      } else {
        const n = Number(raw);
        bl.budgetCap = Number.isFinite(n) && n > 0 ? Math.min(99999, Math.round(n)) : null;
      }
      persist();
      renderBuyPromptAndChecklistOnly();
    });

    document.getElementById('btn-copy-agent-prompt')?.addEventListener('click', () => {
      if (typeof B.generateAgentPrompt !== 'function') return;
      const obj = B.generateAgentPrompt(getBuyCatalog(), ensureBuyListState(), getP(), intel);
      copyTextWithFeedback(obj.text, 'buy-agent-copy-status');
    });
    document.getElementById('btn-share-agent-prompt')?.addEventListener('click', () => {
      if (typeof B.generateAgentPrompt !== 'function') return;
      const obj = B.generateAgentPrompt(getBuyCatalog(), ensureBuyListState(), getP(), intel);
      shareOrDownloadText(
        'Outage Prep AI Shopping Prompt',
        obj.text,
        `outage-prep-agent-prompt-${S.todayISO()}.md`,
        'text/markdown;charset=utf-8'
      );
    });
    document.getElementById('btn-dl-agent-prompt')?.addEventListener('click', () => {
      if (updateBuySummaryUI().totalSkus === 0) {
        showToast('Select at least 1 item in "1. Pick Items" first');
        return;
      }
      if (typeof B.generateAgentPrompt !== 'function') return;
      const obj = B.generateAgentPrompt(getBuyCatalog(), ensureBuyListState(), getP(), intel);
      downloadTextFile(obj.text, `outage-prep-agent-prompt-${S.todayISO()}.md`, 'text/markdown;charset=utf-8');
    });
    document.getElementById('btn-mark-owned-agent')?.addEventListener('click', markSelectedAsOwned);

    document.getElementById('btn-copy-human-list')?.addEventListener('click', () => {
      if (typeof B.generateHumanChecklist !== 'function') return;
      const obj = B.generateHumanChecklist(getBuyCatalog(), ensureBuyListState(), getP());
      copyTextWithFeedback(obj.plainText, 'buy-human-copy-status');
    });
    document.getElementById('btn-print-shoplist')?.addEventListener('click', printHumanChecklist);
    document.getElementById('btn-share-human-list')?.addEventListener('click', () => {
      if (typeof B.generateHumanChecklist !== 'function') return;
      const obj = B.generateHumanChecklist(getBuyCatalog(), ensureBuyListState(), getP());
      shareOrDownloadText(
        'Outage Prep Shopping Checklist',
        obj.plainText,
        `outage-prep-shopping-list-${S.todayISO()}.txt`,
        'text/plain;charset=utf-8'
      );
    });
    document.getElementById('btn-dl-human-list')?.addEventListener('click', () => {
      if (updateBuySummaryUI().totalSkus === 0) {
        showToast('Select at least 1 item in "1. Pick Items" first');
        return;
      }
      if (typeof B.generateHumanChecklist !== 'function') return;
      const obj = B.generateHumanChecklist(getBuyCatalog(), ensureBuyListState(), getP());
      downloadTextFile(obj.plainText, `outage-prep-shopping-list-${S.todayISO()}.txt`, 'text/plain;charset=utf-8');
    });
    document.getElementById('btn-mark-owned-human')?.addEventListener('click', markSelectedAsOwned);

    document.getElementById('btn-buy-next-step')?.addEventListener('click', () => {
      if (activeBuyTab === 'pick') setBuyTab('agent', false);
      else if (activeBuyTab === 'agent') setBuyTab('human', false);
      else setBuyTab('pick', false);
    });

    // Preset confirmation dialog
    presetDlg?.addEventListener('close', () => {
      const rv = presetDlg.returnValue;
      presetDlg.returnValue = '';
      if ((rv === 'replace' || rv === 'append') && pendingPresetId) {
        const chosen = pendingPresetId;
        pendingPresetId = null;
        state = S.applyPreset(state, chosen, rv, S.todayISO());
        showPresetChooser = false;
        persist(true);
        renderStartView();
        showToast('Updated household roster');
        if (chosen === 'blank' && state.household.members[0]) openMemberDialog(state.household.members[0].id);
      } else {
        pendingPresetId = null;
        renderStartView();
      }
    });

    // Theme 3-state controls
    document.querySelectorAll('#theme-controls [data-theme-val]').forEach((b) => {
      b.addEventListener('click', () => applyTheme(b.dataset.themeVal));
    });
    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      if (mq.addEventListener) mq.addEventListener('change', syncThemeColor);
    }

    // Cross-tab storage sync
    window.addEventListener('storage', (e) => {
      if (e.key === 'prep_color_scheme' || e.key === 'prep_redlight') {
        syncThemeUI();
      } else if (e.key === S.STORAGE_KEY) {
        state = S.loadState();
        buyCatalogCache = null;
        applyTextScale(state.prefs.textScale);
        syncSettingsUI();
        renderActiveView();
        if (shopBuilderDlg?.open) openShopBuilderDialog();
      } else if (e.key === I.INTEL_STORAGE_KEY) {
        intel = I.loadIntel();
        buyCatalogCache = null;
        renderActiveView();
        if (shopBuilderDlg?.open) openShopBuilderDialog();
      }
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

    // Export / Import / Share / Calendar (.ics)
    document.getElementById('btn-share-plan')?.addEventListener('click', sharePlanWithPartner);
    document.getElementById('btn-export-ics')?.addEventListener('click', () => triggerIcsDownload(getP()));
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
        state = S.resetAll(undefined, { includeIntel: true });
        intel = I.loadIntel();
        zipProgressLog = [];
        showPresetChooser = false;
        openPlaybooks.clear();
        openBuyBuckets.clear();
        buySearchQuery = '';
        buyHideOwned = true;
        activeBuyTab = 'pick';
        buyCatalogCache = null;
        lastBuyCopyMsg = '';
        reopenShopBuilderAfterPrint = false;
        shutoffPhotos = {};
        revokeAllPhotoUrls();
        if (X.photoStore && typeof X.photoStore.clearAllPhotos === 'function') {
          X.photoStore.clearAllPhotos().catch(() => {});
        }
        applyTextScale(state.prefs.textScale);
        syncSettingsUI();
        setView(state.view, true);
        syncShopBuyButton();
        refreshReadiness();
        showToast('All device data cleared');
      }
    });

    window.addEventListener('pagehide', (e) => {
      if (!e.persisted) revokeAllPhotoUrls();
    });
    window.addEventListener('pageshow', (e) => {
      if (e.persisted && Object.keys(shutoffPhotos).length > 0 && photoUrls.size === 0) {
        syncPhotoUrls();
        if (state.view === 'crisis' || state.view === 'card') renderActiveView();
      }
    });

    // Initial route from hash
    const hash = (window.location.hash || '').replace(/^#/, '').toLowerCase();
    const initialView = ['start', 'shop', 'crisis', 'guides', 'card'].includes(hash) ? hash : state.view;
    syncSettingsUI();
    initServiceWorker();
    ensureTimerLoop();
    setView(initialView, true);
    refreshReadiness();
    loadShutoffPhotos().then(() => {
      if (state.view === 'crisis' || state.view === 'card') renderActiveView();
    });

    window.addEventListener('hashchange', () => {
      const h = (window.location.hash || '').replace(/^#/, '').toLowerCase();
      if (['start', 'shop', 'crisis', 'guides', 'card'].includes(h) && h !== state.view) {
        setView(h, true);
      }
    });
  }

  init();
})();
