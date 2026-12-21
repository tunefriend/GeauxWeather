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
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.TimeUnit;

import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

/**
 * Fetches the saved home from Open-Meteo and refreshes the widget and the
 * status-bar temperature without opening the app. Severe alerts are checked
 * on their own 15-minute job.
 */
public final class WeatherRefreshHelper {

    static final String WORK_NAME = "geauxweather_weather_refresh";
    private static final String PREFS = "CapacitorStorage";
    private static final String KEY_LOC = "geauxweather_location";
    private static final String KEY_DEFAULT = "geauxweather_default";
    private static final String KEY_WIDGET = "geauxweather_widget";

    private WeatherRefreshHelper() {}

    public static void schedule(Context context) {
        Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();
        PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(
                WeatherRefreshWorker.class,
                15,
                TimeUnit.MINUTES
        )
                .setConstraints(constraints)
                .build();
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                WORK_NAME,
                ExistingPeriodicWorkPolicy.UPDATE,
                req
        );
    }

    public static void refresh(Context context) throws Exception {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONObject loc = readJson(prefs.getString(KEY_LOC, null));
        if (loc == null || !loc.has("lat") || !loc.has("lon")) {
            loc = readJson(prefs.getString(KEY_DEFAULT, null));
        }
        if (loc == null || !loc.has("lat") || !loc.has("lon")) return;

        double lat = loc.getDouble("lat");
        double lon = loc.getDouble("lon");
        String label = loc.optString("label", "GeauxWeather");
        if (label == null || label.isEmpty()) label = "GeauxWeather";

        JSONObject prev = readJson(prefs.getString(KEY_WIDGET, null));
        String units = prev != null ? prev.optString("units", "imperial") : "imperial";
        boolean metric = "metric".equals(units);
        String tempUnit = metric ? "celsius" : "fahrenheit";

        String url = String.format(
                Locale.US,
                "https://api.open-meteo.com/v1/forecast?latitude=%f&longitude=%f"
                        + "&current=temperature_2m,weather_code"
                        + "&daily=temperature_2m_max,temperature_2m_min"
                        + "&temperature_unit=%s&timezone=auto&forecast_days=1",
                lat,
                lon,
                tempUnit
        );
        String body = httpGet(url);
        if (body == null || body.isEmpty()) return;

        JSONObject root = new JSONObject(body);
        JSONObject current = root.optJSONObject("current");
        JSONObject daily = root.optJSONObject("daily");
        if (current == null) return;

        int code = current.optInt("weather_code", -1);
        int temp = (int) Math.round(current.optDouble("temperature_2m", Double.NaN));
        if (Double.isNaN(current.optDouble("temperature_2m", Double.NaN))) return;

        String high = extreme(daily, "temperature_2m_max");
        String low = extreme(daily, "temperature_2m_min");
        String[] cond = condition(context, code);

        JSONObject snap = new JSONObject();
        snap.put("label", label);
        snap.put("temp", temp + "°");
        snap.put("condition", cond[0] + " " + cond[1]);
        snap.put("weatherCode", code);
        snap.put("high", high);
        snap.put("low", low);
        snap.put("units", metric ? "metric" : "imperial");
        snap.put("updatedAt", System.currentTimeMillis());

        prefs.edit().putString(KEY_WIDGET, snap.toString()).apply();
        GeauxWeatherWidgetProvider.refreshAll(context);
        WeatherNotificationHelper.update(context);
    }

    private static String extreme(JSONObject daily, String key) {
        if (daily == null) return "—°";
        JSONArray arr = daily.optJSONArray(key);
        if (arr == null || arr.length() == 0) return "—°";
        double v = arr.optDouble(0, Double.NaN);
        if (Double.isNaN(v)) return "—°";
        return ((int) Math.round(v)) + "°";
    }

    private static JSONObject readJson(String raw) {
        if (raw == null || raw.isEmpty()) return null;
        try {
            return new JSONObject(raw);
        } catch (Exception e) {
            return null;
        }
    }

    private static String httpGet(String urlStr) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(20000);
        conn.setRequestProperty(
                "User-Agent",
                "GeauxWeather/1.0 (Android; FOSS; +https://github.com/tunefriend/GeauxWeather)"
        );
        conn.setRequestProperty("Accept", "application/json");
        try {
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) return null;
            BufferedReader br = new BufferedReader(
                    new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8)
            );
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) sb.append(line);
            br.close();
            return sb.toString();
        } finally {
            conn.disconnect();
        }
    }

    /** icon, text — same phrases as www/js/weather.js, in the saved language */
    private static String[] condition(Context context, int code) {
        switch (code) {
            case 0: return cond(context, "☀️", "Clear");
            case 1: return cond(context, "🌤", "Mainly clear");
            case 2: return cond(context, "⛅", "Partly cloudy");
            case 3: return cond(context, "☁️", "Overcast");
            case 45: return cond(context, "🌫", "Fog");
            case 48: return cond(context, "🌫", "Rime fog");
            case 51: return cond(context, "🌦", "Light drizzle");
            case 53: return cond(context, "🌦", "Drizzle");
            case 55: return cond(context, "🌧", "Heavy drizzle");
            case 61: return cond(context, "🌧", "Light rain");
            case 63: return cond(context, "🌧", "Rain");
            case 65: return cond(context, "🌧", "Heavy rain");
            case 71: return cond(context, "🌨", "Light snow");
            case 73: return cond(context, "❄️", "Snow");
            case 75: return cond(context, "❄️", "Heavy snow");
            case 80: return cond(context, "🌦", "Rain showers");
            case 81: return cond(context, "🌧", "Showers");
            case 82: return cond(context, "🌧", "Heavy showers");
            case 95: return cond(context, "⛈", "Thunderstorm");
            case 96: return cond(context, "⛈", "T-storm + hail");
            case 99: return cond(context, "⛈", "T-storm + heavy hail");
            default: return new String[]{"☁️", "—"};
        }
    }

    private static String[] cond(Context context, String icon, String phrase) {
        return new String[]{icon, UiLang.t(context, phrase)};
    }
}
