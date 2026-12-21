/**
 * GeauxWeather
 * Copyright (C) 2026 TuneFriend / James
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * Language packs live in i18n-packs.js (generated with this file's API).
 * English is the default. A missing phrase stays English.
 */
(function (global) {
  var KEY = 'geauxweather_lang';
  var RTL = { ar: 1 };
  var LOCALES = {
    en: 'en',
    de: 'de',
    es: 'es',
    fr: 'fr',
    pt: 'pt',
    it: 'it',
    nl: 'nl',
    pl: 'pl',
    sv: 'sv',
    da: 'da',
    nb: 'nb',
    fi: 'fi',
    cs: 'cs',
    ro: 'ro',
    hu: 'hu',
    tr: 'tr',
    uk: 'uk',
    ru: 'ru',
    ar: 'ar',
    hi: 'hi',
    ja: 'ja',
    zh: 'zh-Hans',
    ko: 'ko',
  };
  var COMPASS = {
    en: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
    de: ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'],
    es: ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'],
    fr: ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'],
    pt: ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'],
    it: ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'],
    nl: ['N', 'NO', 'O', 'ZO', 'Z', 'ZW', 'W', 'NW'],
    pl: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
    sv: ['N', 'NO', 'O', 'SO', 'S', 'SV', 'V', 'NV'],
    da: ['N', 'NØ', 'Ø', 'SØ', 'S', 'SV', 'V', 'NV'],
    nb: ['N', 'NØ', 'Ø', 'SØ', 'S', 'SV', 'V', 'NV'],
    fi: ['P', 'KO', 'I', 'KA', 'E', 'LO', 'L', 'LU'],
    cs: ['S', 'SV', 'V', 'JV', 'J', 'JZ', 'Z', 'SZ'],
    ro: ['N', 'NE', 'E', 'SE', 'S', 'SV', 'V', 'NV'],
    hu: ['É', 'ÉK', 'K', 'DK', 'D', 'DNy', 'Ny', 'ÉNy'],
    tr: ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'],
    uk: ['Пн', 'ПнСх', 'Сх', 'ПдСх', 'Пд', 'ПдЗх', 'Зх', 'ПнЗх'],
    ru: ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'],
    ar: ['ش', 'شق', 'ق', 'جق', 'ج', 'جغ', 'غ', 'شغ'],
    hi: ['उ', 'उपू', 'पू', 'दपू', 'द', 'दप', 'प', 'उप'],
    ja: ['北', '北東', '東', '南東', '南', '南西', '西', '北西'],
    zh: ['北', '东北', '东', '东南', '南', '西南', '西', '西北'],
    ko: ['북', '북동', '동', '남동', '남', '남서', '서', '북서'],
  };

  function packs() {
    return global.GW_LANG_PACKS || {};
  }

  function lang() {
    var v = '';
    try {
      v = localStorage.getItem(KEY) || '';
    } catch (e) {}
    return LOCALES[v] ? v : 'en';
  }

  function locale() {
    return LOCALES[lang()] || 'en';
  }

  function t(key, vars) {
    if (key == null) return '';
    var code = lang();
    var pack = packs()[code] || {};
    var s = Object.prototype.hasOwnProperty.call(pack, key) ? pack[key] : key;
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        s = String(s).split('{' + k + '}').join(String(vars[k]));
      });
    }
    return s;
  }

  function compass(deg) {
    if (deg == null || isNaN(Number(deg))) return '';
    var dirs = COMPASS[lang()] || COMPASS.en;
    return dirs[Math.round(Number(deg) / 45) % 8];
  }

  function apply(root) {
    var code = lang();
    var html = document.documentElement;
    if (html) {
      html.lang = locale();
      html.dir = RTL[code] ? 'rtl' : 'ltr';
    }
    var scope = root || document;
    if (!scope.querySelectorAll) return;
    scope.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    scope.querySelectorAll('[data-i18n-aria]').forEach(function (el) {
      el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria')));
    });
    scope.querySelectorAll('[data-i18n-title]').forEach(function (el) {
      el.setAttribute('title', t(el.getAttribute('data-i18n-title')));
    });
    scope.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
      el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder')));
    });
  }

  function set(code) {
    if (!LOCALES[code]) code = 'en';
    try {
      localStorage.setItem(KEY, code);
    } catch (e) {}
    apply();
    try {
      document.dispatchEvent(new CustomEvent('gw-lang', { detail: code }));
    } catch (e2) {}
    return code;
  }

  global.GWi18n = {
    t: t,
    lang: lang,
    locale: locale,
    compass: compass,
    apply: apply,
    set: set,
  };

  if (document.readyState === 'complete') {
    apply();
  } else {
    document.addEventListener('DOMContentLoaded', function () {
      apply();
    });
  }
})(window);
