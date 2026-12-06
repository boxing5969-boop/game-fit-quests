/* 153 확언 — 알림창 고정 확언 · 홈 위젯 (2026-12-06 대표님 「예씨의 모든 기능이 다 들어가야 돼」 → 3단계 · 「알림창 고정 + 홈 위젯」) */
package kr.boxing153.myboxer;

import android.content.Context;
import android.content.SharedPreferences;

/**
 * 위젯 열쇠(DB affirm_widget_key) · 공개 키 · 마지막으로 받은 확언 목록을 이 기기에만 둔다.
 * 열쇠는 확언 읽기만 할 수 있고, 앱(웹)에서 다시 만들면 바로 막힌다. 로그인 정보는 쓰지 않는다.
 */
final class AffirmStore {
    static final String SUPABASE_URL = "https://whnczhxyjmyywhlfbgsd.supabase.co";

    private AffirmStore() {}

    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences("affirm153", Context.MODE_PRIVATE);
    }

    static boolean hasToken(Context c) {
        return prefs(c).getString("token", null) != null;
    }

    static String token(Context c) {
        return prefs(c).getString("token", null);
    }

    static String key(Context c) {
        return prefs(c).getString("key", null);
    }

    static void save(Context c, String token, String key) {
        prefs(c).edit().putString("token", token).putString("key", key).apply();
    }

    static void clear(Context c) {
        prefs(c).edit().clear().apply();
    }

    static String payload(Context c) {
        return prefs(c).getString("payload", null);
    }

    static void setPayload(Context c, String json) {
        prefs(c).edit().putString("payload", json).apply();
    }

    /** 알림의 「다음 확언」 — 그날만 센다 */
    static int offset(Context c, String day) {
        SharedPreferences p = prefs(c);
        return day.equals(p.getString("offsetDay", "")) ? p.getInt("offset", 0) : 0;
    }

    static void bumpOffset(Context c, String day) {
        prefs(c).edit().putString("offsetDay", day).putInt("offset", offset(c, day) + 1).apply();
    }
}
