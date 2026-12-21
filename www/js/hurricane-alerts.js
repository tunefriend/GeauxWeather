/**
 * GeauxWeather
 * Copyright (C) 2026 TuneFriend / James
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see <https://www.gnu.org/licenses/>.
 */

/**
 * severe-storm alerts — Settings toggle; location-based NWS + nearby NHC
 * (file name kept for script tag compatibility)
 *
 * Alerts for home (active) or default location:
 *  - Tornado / severe thunderstorm / tropical NWS alerts at that point
 *  - NHC tropical cyclones within ~500 mi
 */
(function (global) {
  function tr(key, vars) {
    return global.GWi18n ? global.GWi18n.t(key, vars) : key;
  }
  function uiLocale() {
    return global.GWi18n ? global.GWi18n.locale() : undefined;
  }
  const PREF_KEY = 'geauxweather_hurricane_alerts'; // kept for existing installs
  const SEEN_KEY = 'geauxweather_severe_seen';
  const LOC_KEY = 'geauxweather_location';
  const DEFAULT_KEY = 'geauxweather_default';
  const POLL_MS = 15 * 60 * 1000;
  const TROPICAL_RADIUS_MI = 500;

  let pollTimer = null;
  let checking = false;

  function isEnabled() {
    // Missing key means on, so a new install can receive a tornado watch.
    // An explicit "off" stays off.
    return localStorage.getItem(PREF_KEY) !== 'off';
  }

  function setEnabledLocal(on) {
    localStorage.setItem(PREF_KEY, on ? 'on' : 'off');
  }

  async function syncPreferences(on) {
    setEnabledLocal(on);
    try {
      if (
        global.Capacitor &&
        global.Capacitor.Plugins &&
        global.Capacitor.Plugins.Preferences
      ) {
        await global.Capacitor.Plugins.Preferences.set({
          key: PREF_KEY,
          value: on ? 'on' : 'off',
        });
      }
    } catch (e) {
      console.warn('severe pref write', e);
    }
    try {
      if (
        global.Capacitor &&
        global.Capacitor.Plugins &&
        global.Capacitor.Plugins.GeauxWeatherNative &&
        typeof global.Capacitor.Plugins.GeauxWeatherNative.setHurricaneAlerts ===
          'function'
      ) {
        await global.Capacitor.Plugins.GeauxWeatherNative.setHurricaneAlerts({
          enabled: !!on,
        });
      }
    } catch (e) {
      console.warn('native setHurricaneAlerts', e);
    }
  }

  function loadSeen() {
    try {
      const raw =
        localStorage.getItem(SEEN_KEY) ||
        localStorage.getItem('geauxweather_hurricane_seen');
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  function saveSeen(map) {
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify(map));
    } catch (e) {
      /* ignore */
    }
  }

  function parseLoc(raw) {
    if (!raw) return null;
    try {
      const o = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (o && o.lat != null && o.lon != null) {
        return {
          lat: Number(o.lat),
          lon: Number(o.lon),
          label: o.label || o.name || tr('Your location'),
        };
      }
    } catch (e) {
      /* ignore */
    }
    return null;
  }

  async function resolveAlertLocation() {
    // Prefer active home location, then default city
    let loc = null;
    try {
      if (global.PureSkyLocation) {
        if (typeof global.PureSkyLocation.loadSavedLocation === 'function') {
          loc = parseLoc(await global.PureSkyLocation.loadSavedLocation());
        }
        if (
          !loc &&
          typeof global.PureSkyLocation.loadDefaultLocation === 'function'
        ) {
          loc = parseLoc(await global.PureSkyLocation.loadDefaultLocation());
        }
      }
    } catch (e) {
      /* ignore */
    }
    if (!loc) {
      try {
        if (
          global.Capacitor &&
          global.Capacitor.Plugins &&
          global.Capacitor.Plugins.Preferences
        ) {
          const Prefs = global.Capacitor.Plugins.Preferences;
          const a = await Prefs.get({ key: LOC_KEY });
          loc = parseLoc(a && a.value);
          if (!loc) {
            const b = await Prefs.get({ key: DEFAULT_KEY });
            loc = parseLoc(b && b.value);
          }
        }
      } catch (e2) {
        /* ignore */
      }
    }
    if (!loc) {
      loc = parseLoc(localStorage.getItem(LOC_KEY));
    }
    if (!loc) {
      loc = parseLoc(localStorage.getItem(DEFAULT_KEY));
    }
    return loc;
  }

  function haversineMiles(lat1, lon1, lat2, lon2) {
    const R = 3958.8;
    const toR = Math.PI / 180;
    const dLat = (lat2 - lat1) * toR;
    const dLon = (lon2 - lon1) * toR;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * toR) *
        Math.cos(lat2 * toR) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function isSevereEvent(event) {
    const e = (event || '').toLowerCase();
    return (
      e.indexOf('tornado') >= 0 ||
      e.indexOf('severe thunderstorm') >= 0 ||
      e.indexOf('flash flood') >= 0 ||
      e.indexOf('flood warning') >= 0 ||
      e.indexOf('flood emergency') >= 0 ||
      e.indexOf('hurricane') >= 0 ||
      e.indexOf('tropical storm') >= 0 ||
      e.indexOf('tropical depression') >= 0 ||
      e.indexOf('storm surge') >= 0 ||
      e.indexOf('extreme wind') >= 0
    );
  }

  function mapLayerForEvent(event) {
    const e = (event || '').toLowerCase();
    if (e.indexOf('tornado') >= 0) return 'tornado';
    if (e.indexOf('hurricane') >= 0 || e.indexOf('tropical') >= 0) return 'hurricane';
    if (e.indexOf('thunder') >= 0 || e.indexOf('flood') >= 0) return 'lightning';
    return 'tornado';
  }

  async function netFetch(url, as) {
    if (global.PureSkyNet && typeof global.PureSkyNet.fetch === 'function') {
      return global.PureSkyNet.fetch(url, { as: as || 'json' });
    }
    const res = await fetch(url, {
      cache: 'no-cache',
      headers: {
        Accept: 'application/geo+json,application/json',
        'User-Agent': 'GeauxWeather/1.0 (FOSS)',
      },
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return as === 'text' ? res.text() : res.json();
  }

  async function fetchNwsAtPoint(lat, lon) {
    const url =
      'https://api.weather.gov/alerts/active?status=actual&point=' +
      encodeURIComponent(lat.toFixed(4) + ',' + lon.toFixed(4));
    const geo = await netFetch(url, 'json');
    const features = (geo && geo.features) || [];
    const out = [];
    for (let i = 0; i < features.length; i++) {
      const props = features[i].properties || {};
      if (!isSevereEvent(props.event)) continue;
      out.push(props);
    }
    return out;
  }

  async function fetchNearbyTropical(lat, lon) {
    const json = await netFetch(
      'https://www.nhc.noaa.gov/CurrentStorms.json',
      'json'
    );
    const storms = (json && json.activeStorms) || [];
    const out = [];
    for (let i = 0; i < storms.length; i++) {
      const s = storms[i];
      if (s.latitudeNumeric == null || s.longitudeNumeric == null) continue;
      const dist = haversineMiles(
        lat,
        lon,
        s.latitudeNumeric,
        s.longitudeNumeric
      );
      if (dist <= TROPICAL_RADIUS_MI) {
        out.push({ storm: s, distMi: dist });
      }
    }
    return out;
  }

  function diffAndCollect(loc, nwsAlerts, tropical, opts) {
    opts = opts || {};
    const seedOnly = !!opts.seedOnly;
    const prev = loadSeen();
    const next = {};
    const alerts = [];
    const place = (loc && loc.label) || tr('your location');

    for (let i = 0; i < nwsAlerts.length; i++) {
      const p = nwsAlerts[i];
      const alertId =
        p.id || p.event + '|' + (p.sent || '') + '|' + (p.areaDesc || '');
      const key = 'nws:' + alertId;
      next[key] = { event: p.event, headline: p.headline || '' };
      if (seedOnly) continue;
      if (prev[key]) continue;
      const instruction = p.instruction || '';
      const description = p.description || '';
      let body =
        (p.severity ? p.severity + ' · ' : '') +
        (p.areaDesc || place) +
        ' · ' +
        tr('near {place}', { place: place });
      if (instruction) body += '\n\n' + String(instruction).slice(0, 400);
      else if (description) body += '\n\n' + String(description).slice(0, 400);
      alerts.push({
        title: p.event || tr('Severe weather'),
        body: body,
        id: key,
        detail: {
          kind: 'nws',
          key: key,
          event: p.event || tr('Severe weather'),
          headline: p.headline || p.event || '',
          area: p.areaDesc || place,
          severity: p.severity || '',
          description: String(description).slice(0, 1200),
          instruction: String(instruction).slice(0, 800),
          ends: p.ends || p.expires || '',
          lat: loc.lat,
          lon: loc.lon,
          place: place,
          layer: mapLayerForEvent(p.event),
        },
      });
    }

    for (let i = 0; i < tropical.length; i++) {
      const t = tropical[i];
      const s = t.storm;
      const id = s.id || s.name;
      if (!id) continue;
      const adv =
        (s.forecastTrack && s.forecastTrack.advNum) ||
        (s.publicAdvisory && s.publicAdvisory.advNum) ||
        '';
      const key = 'nhc:' + id;
      const fp = {
        name: s.name || id,
        classification: s.classification || '',
        intensity: String(s.intensity || ''),
        adv: String(adv),
        distMi: Math.round(t.distMi),
      };
      next[key] = fp;
      if (seedOnly) continue;
      const old = prev[key];
      const near = tr('{n} mi from {place}', {
        n: Math.round(t.distMi),
        place: place,
      });
      const stormDetail = {
        kind: 'nhc',
        key: key,
        event: tr('Tropical cyclone'),
        headline: (fp.classification || tr('Storm')) + ' ' + fp.name,
        description: near + (fp.intensity ? ' · ' + fp.intensity + ' kt' : ''),
        lat: s.latitudeNumeric,
        lon: s.longitudeNumeric,
        place: place,
        layer: 'hurricane',
        name: fp.name,
        classification: fp.classification,
        intensity: fp.intensity,
        distMi: fp.distMi,
      };
      if (!old) {
        alerts.push({
          title: tr('Tropical cyclone near you'),
          body:
            (fp.classification || tr('Storm')) +
            ' ' +
            fp.name +
            (fp.intensity ? ' · ' + fp.intensity + ' kt' : '') +
            ' · ' +
            near,
          id: key,
          detail: stormDetail,
        });
      } else if (old.adv !== fp.adv && fp.adv) {
        alerts.push({
          title: fp.name + ' — ' + tr('new advisory'),
          body: tr('Advisory #{n}', { n: fp.adv }) + ' · ' + near,
          id: key + '-adv-' + fp.adv,
          detail: Object.assign({}, stormDetail, {
            headline: fp.name + ' — ' + tr('Advisory #{n}', { n: fp.adv }),
          }),
        });
      } else if (
        old.intensity &&
        fp.intensity &&
        parseInt(fp.intensity, 10) > parseInt(old.intensity, 10) + 5
      ) {
        alerts.push({
          title: fp.name + ' ' + tr('strengthened'),
          body: old.intensity + ' → ' + fp.intensity + ' kt · ' + near,
          id: key + '-int-' + fp.intensity,
          detail: Object.assign({}, stormDetail, {
            headline: fp.name + ' ' + tr('strengthened'),
            description:
              old.intensity + ' → ' + fp.intensity + ' kt · ' + near,
          }),
        });
      }
    }

    saveSeen(next);
    return alerts;
  }

  async function notifyNative(title, body, tag, detail) {
    try {
      if (
        global.Capacitor &&
        global.Capacitor.Plugins &&
        global.Capacitor.Plugins.GeauxWeatherNative &&
        typeof global.Capacitor.Plugins.GeauxWeatherNative.showHurricaneAlert ===
          'function'
      ) {
        const payload = {
          title: title,
          body: body,
          tag: tag || 'severe',
        };
        if (detail) payload.detail = detail;
        await global.Capacitor.Plugins.GeauxWeatherNative.showHurricaneAlert(
          payload
        );
        return true;
      }
    } catch (e) {
      console.warn('showHurricaneAlert', e);
    }
    try {
      if (global.Notification && Notification.permission === 'granted') {
        new Notification(title, { body: body, tag: tag });
        return true;
      }
    } catch (e2) {
      /* ignore */
    }
    return false;
  }

  function alertRank(event) {
    const e = (event || '').toLowerCase();
    if (e.indexOf('tornado emergency') >= 0) return 0;
    if (e.indexOf('tornado warning') >= 0) return 1;
    if (e.indexOf('tornado watch') >= 0) return 2;
    if (e.indexOf('severe thunderstorm warning') >= 0) return 3;
    if (e.indexOf('severe thunderstorm watch') >= 0) return 4;
    if (e.indexOf('flash flood') >= 0) return 5;
    return 6;
  }

  function renderActiveAlerts(nwsAlerts) {
    const el = document.getElementById('active-alerts');
    if (!el) return;
    const list = (nwsAlerts || []).slice().sort(function (a, b) {
      return alertRank(a.event) - alertRank(b.event);
    });
    if (!list.length) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
    el.classList.remove('hidden');
    el.innerHTML = list
      .map(function (p, i) {
        const e = (p.event || '').toLowerCase();
        const watch = e.indexOf('watch') >= 0;
        const until = p.ends || p.expires || '';
        let untilText = '';
        if (until) {
          try {
            untilText = tr('Until {time}', {
              time: new Date(until).toLocaleString(uiLocale(), {
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              }),
            });
          } catch (_) {
            untilText = '';
          }
        }
        const meta = [p.areaDesc || '', untilText].filter(Boolean).join(' · ');
        return (
          '<button type="button" class="active-alert' +
          (watch ? ' watch' : '') +
          '" data-i="' +
          i +
          '">' +
          '<span class="active-alert-title">' +
          escapeHtml(p.event || tr('Severe weather')) +
          '</span>' +
          (meta
            ? '<span class="active-alert-meta">' + escapeHtml(meta) + '</span>'
            : '') +
          '</button>'
        );
      })
      .join('');
    el.querySelectorAll('.active-alert').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const p = list[+btn.getAttribute('data-i')];
        if (!p) return;
        showAlertSheet({
          kind: 'nws',
          event: p.event || tr('Severe weather'),
          headline: p.headline || p.event || '',
          area: p.areaDesc || '',
          severity: p.severity || '',
          description: String(p.description || '').slice(0, 1200),
          instruction: String(p.instruction || '').slice(0, 800),
          ends: p.ends || p.expires || '',
          layer: mapLayerForEvent(p.event),
        });
      });
    });
  }

  async function checkNow(opts) {
    opts = opts || {};
    if (checking) return { alerts: [] };
    checking = true;
    try {
      const loc = await resolveAlertLocation();
      if (!loc) {
        console.warn('Severe alerts: no home/default location');
        renderActiveAlerts([]);
        return { alerts: [], noLocation: true };
      }

      const seen = loadSeen();
      const firstRun = Object.keys(seen).length === 0 && !opts.allowSeedNotify;

      let nws = [];
      let tropical = [];
      try {
        nws = await fetchNwsAtPoint(loc.lat, loc.lon);
      } catch (e) {
        console.warn('NWS point alerts failed', e);
      }
      try {
        tropical = await fetchNearbyTropical(loc.lat, loc.lon);
      } catch (e) {
        console.warn('NHC nearby failed', e);
      }

      const alerts = diffAndCollect(loc, nws, tropical, { seedOnly: firstRun });
      renderActiveAlerts(nws);
      if (isEnabled() && !firstRun) {
        for (let i = 0; i < alerts.length; i++) {
          await notifyNative(
            alerts[i].title,
            alerts[i].body,
            alerts[i].id,
            alerts[i].detail || null
          );
        }
      }

      if (isEnabled()) {
        try {
          if (
            global.Capacitor &&
            global.Capacitor.Plugins &&
            global.Capacitor.Plugins.GeauxWeatherNative &&
            typeof global.Capacitor.Plugins.GeauxWeatherNative
              .checkHurricaneAlerts === 'function'
          ) {
            await global.Capacitor.Plugins.GeauxWeatherNative.checkHurricaneAlerts(
              { seedOnly: firstRun }
            );
          }
        } catch (e) {
          /* ignore */
        }
      }

      return {
        alerts: alerts,
        location: loc,
        nwsCount: nws.length,
        tropicalCount: tropical.length,
        seeded: firstRun,
      };
    } catch (e) {
      console.warn('severe check failed', e);
      return { alerts: [], error: String(e) };
    } finally {
      checking = false;
    }
  }

  function startPolling() {
    stopPolling();
    if (!isEnabled()) return;
    pollTimer = setInterval(function () {
      checkNow();
    }, POLL_MS);
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  async function setEnabled(on) {
    await syncPreferences(!!on);
    if (on) {
      try {
        await checkNow({ force: true, allowSeedNotify: false });
        // Ensure seed: if first run, checkNow already seeded
        const seen = loadSeen();
        if (Object.keys(seen).length === 0) {
          const loc = await resolveAlertLocation();
          if (loc) {
            let nws = [];
            let tropical = [];
            try {
              nws = await fetchNwsAtPoint(loc.lat, loc.lon);
            } catch (e) {}
            try {
              tropical = await fetchNearbyTropical(loc.lat, loc.lon);
            } catch (e) {}
            diffAndCollect(loc, nws, tropical, { seedOnly: true });
          }
        }
      } catch (e) {
        /* ignore */
      }
      startPolling();
    } else {
      stopPolling();
    }
  }

  function wireSettings() {
    const toggle = document.getElementById('hurricane-alerts-toggle');
    if (!toggle) return;
    toggle.checked = isEnabled();
    toggle.addEventListener('change', function () {
      setEnabled(!!toggle.checked);
    });
  }

  function updateHint() {
    const hint = document.getElementById('hurricane-alerts-hint');
    if (!hint) return;
    resolveAlertLocation().then(function (loc) {
      if (!hint) return;
      if (loc && loc.label) {
        hint.textContent = tr(
          'Active tornado and severe alerts for {place} show on Today. This switch posts a phone notification.',
          { place: loc.label }
        );
      } else {
        hint.textContent = tr(
          'Tornado, severe thunderstorm, flash flood & nearby tropical storms for your home or default location. Set a location first.'
        );
      }
      relabelSheet();
    });
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function ensureAlertSheet() {
    let sheet = document.getElementById('severe-alert-sheet');
    if (sheet) return sheet;
    sheet = document.createElement('div');
    sheet.id = 'severe-alert-sheet';
    sheet.className = 'severe-alert-sheet hidden';
    sheet.innerHTML =
      '<div class="severe-alert-card" role="dialog" aria-modal="true" aria-labelledby="severe-alert-title">' +
      '<button type="button" class="severe-alert-close" id="severe-alert-close" aria-label="' +
      tr('Close') +
      '">✕</button>' +
      '<div class="severe-alert-badge" id="severe-alert-badge">' +
      tr('Alert') +
      '</div>' +
      '<h2 id="severe-alert-title" class="severe-alert-title">—</h2>' +
      '<p class="severe-alert-meta muted small" id="severe-alert-meta"></p>' +
      '<div class="severe-alert-body" id="severe-alert-body"></div>' +
      '<div class="severe-alert-actions">' +
      '<button type="button" class="btn btn-primary btn-sm" id="severe-alert-maps">' +
      tr('Show on map') +
      '</button>' +
      '<button type="button" class="btn btn-secondary btn-sm" id="severe-alert-dismiss">' +
      tr('Dismiss') +
      '</button>' +
      '</div></div>';
    document.body.appendChild(sheet);
    sheet.addEventListener('click', function (e) {
      if (e.target === sheet) hideAlertSheet();
    });
    const closeBtn = document.getElementById('severe-alert-close');
    const dismissBtn = document.getElementById('severe-alert-dismiss');
    if (closeBtn) closeBtn.addEventListener('click', hideAlertSheet);
    if (dismissBtn) dismissBtn.addEventListener('click', hideAlertSheet);
    return sheet;
  }

  function relabelSheet() {
    const closeBtn = document.getElementById('severe-alert-close');
    if (closeBtn) closeBtn.setAttribute('aria-label', tr('Close'));
    const mapsBtn = document.getElementById('severe-alert-maps');
    if (mapsBtn) mapsBtn.textContent = tr('Show on map');
    const dismissBtn = document.getElementById('severe-alert-dismiss');
    if (dismissBtn) dismissBtn.textContent = tr('Dismiss');
  }

  function hideAlertSheet() {
    const sheet = document.getElementById('severe-alert-sheet');
    if (sheet) sheet.classList.add('hidden');
  }

  function showAlertSheet(detail) {
    const sheet = ensureAlertSheet();
    const title = document.getElementById('severe-alert-title');
    const meta = document.getElementById('severe-alert-meta');
    const body = document.getElementById('severe-alert-body');
    const badge = document.getElementById('severe-alert-badge');
    const mapsBtn = document.getElementById('severe-alert-maps');
    if (badge) {
      badge.textContent =
        detail.severity || detail.event || detail.kind || tr('Alert');
    }
    if (title) {
      title.textContent = detail.headline || detail.event || tr('Severe weather');
    }
    const metaBits = [];
    if (detail.area) metaBits.push(detail.area);
    if (detail.place) metaBits.push(tr('near {place}', { place: detail.place }));
    if (detail.distMi != null) {
      metaBits.push(tr('{n} mi away', { n: detail.distMi }));
    }
    if (detail.ends) {
      try {
        metaBits.push(
          tr('Until {time}', {
            time: new Date(detail.ends).toLocaleString(uiLocale(), {
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            }),
          })
        );
      } catch (_) {
        metaBits.push(tr('Until {time}', { time: detail.ends }));
      }
    }
    if (meta) meta.textContent = metaBits.join(' · ');
    let html = '';
    if (detail.instruction) {
      html +=
        '<p><strong>' + tr('What to do') + '</strong><br>' +
        escapeHtml(detail.instruction).replace(/\n/g, '<br>') +
        '</p>';
    }
    if (detail.description) {
      html +=
        '<p class="muted small">' +
        escapeHtml(detail.description).replace(/\n/g, '<br>') +
        '</p>';
    }
    if (!html) {
      html = '<p class="muted">' + tr('Open Maps for nearby severe weather layers.') + '</p>';
    }
    if (body) body.innerHTML = html;
    if (mapsBtn) {
      mapsBtn.onclick = function () {
        focusAlertOnMap(detail);
      };
    }
    sheet.classList.remove('hidden');
  }

  function focusAlertOnMap(detail) {
    try {
      // Switch to Maps tab (app.js exposes showScreen via bottom nav click)
      const mapsNav = document.querySelector('.nav-btn[data-screen="maps"]');
      if (mapsNav) mapsNav.click();
      else if (typeof global.__geauxShowScreen === 'function') {
        global.__geauxShowScreen('maps');
      }
    } catch (_) {}
    const layer = detail.layer || mapLayerForEvent(detail.event) || 'tornado';
    setTimeout(function () {
      try {
        if (global.PureSkyMaps) {
          if (typeof global.PureSkyMaps.setLayer === 'function') {
            global.PureSkyMaps.setLayer(layer);
          }
          if (
            detail.lat != null &&
            detail.lon != null &&
            typeof global.PureSkyMaps.setLocation === 'function'
          ) {
            global.PureSkyMaps.setLocation(
              {
                lat: Number(detail.lat),
                lon: Number(detail.lon),
                label: detail.place || detail.area || detail.event || tr('Alert'),
              },
              { forceView: true, zoom: 8, animate: true }
            );
          }
        }
      } catch (e) {
        console.warn('focusAlertOnMap', e);
      }
    }, 120);
  }

  /** Called from MainActivity when user taps a severe-weather notification. */
  function openFromNotification(detail) {
    if (!detail || typeof detail !== 'object') return;
    showAlertSheet(detail);
    focusAlertOnMap(detail);
  }

  function init() {
    wireSettings();
    updateHint();
    // Today lists alerts that cover home even when the phone notice is off.
    startPolling();
    setTimeout(function () {
      checkNow();
    }, 2500);
    // Cold-start deep link queued before this script finished loading
    if (global.__geauxPendingSevere) {
      try {
        openFromNotification(global.__geauxPendingSevere);
      } catch (_) {}
      global.__geauxPendingSevere = null;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  global.PureSkyHurricaneAlerts = {
    isEnabled: isEnabled,
    setEnabled: setEnabled,
    checkNow: checkNow,
    startPolling: startPolling,
    stopPolling: stopPolling,
    openFromNotification: openFromNotification,
    updateHint: updateHint,
  };
  global.PureSkySevereAlerts = global.PureSkyHurricaneAlerts;
  global.PureSkySevere = global.PureSkyHurricaneAlerts;
})(window);
