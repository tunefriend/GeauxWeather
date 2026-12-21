/*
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

package com.geauxweather.app;

import android.content.Context;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

/**
 * Phrase lookup for the widget and notifications. Same dictionary as
 * www/js/i18n-packs.js, copied to assets as public/i18n/ui.json.
 * English is the key and the fallback. Language comes from Capacitor
 * Preferences key geauxweather_lang.
 */
public final class UiLang {
    private static final String PREFS = "CapacitorStorage";
    private static final String KEY_LANG = "geauxweather_lang";
    private static final String ASSET = "public/i18n/ui.json";
    private static volatile JSONObject packs;

    private UiLang() {}

    public static String lang(Context context) {
        if (context == null) return "en";
        try {
            String v = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .getString(KEY_LANG, "en");
            if (v == null) return "en";
            v = v.trim();
            if (v.length() >= 2 && v.charAt(0) == '"' && v.charAt(v.length() - 1) == '"') {
                v = v.substring(1, v.length() - 1);
            }
            if (v.length() < 2 || v.length() > 8) return "en";
            return v;
        } catch (Exception e) {
            return "en";
        }
    }

    public static String t(Context context, String key) {
        if (key == null) return "";
        String code = lang(context);
        if ("en".equals(code)) return key;
        JSONObject all = load(context);
        if (all == null) return key;
        JSONObject pack = all.optJSONObject(code);
        if (pack == null || !pack.has(key)) return key;
        String s = pack.optString(key, "");
        return s.isEmpty() ? key : s;
    }

    private static JSONObject load(Context context) {
        JSONObject cached = packs;
        if (cached != null) return cached;
        if (context == null) return null;
        synchronized (UiLang.class) {
            if (packs != null) return packs;
            try {
                InputStream in = context.getAssets().open(ASSET);
                BufferedReader br = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = br.readLine()) != null) sb.append(line);
                br.close();
                packs = new JSONObject(sb.toString());
            } catch (Exception e) {
                packs = new JSONObject();
            }
            return packs;
        }
    }
}
