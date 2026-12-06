/* 153 확언 — 알림창 고정 확언 · 홈 위젯 (2026-12-06 대표님 「예씨의 모든 기능이 다 들어가야 돼」 → 3단계 · 「알림창 고정 + 홈 위젯」) */
package kr.boxing153.myboxer;

/** 웹 lib/affirm153 AFFIRM_THEMES 와 같은 테마 — 위젯 바탕 · 글자색 · 동물 그림 */
final class AffirmTheme {
    final int bg;
    final int ink;
    final int sub;
    final int accent;
    final int animal;

    private AffirmTheme(int bg, int ink, int sub, int accent, int animal) {
        this.bg = bg;
        this.ink = ink;
        this.sub = sub;
        this.accent = accent;
        this.animal = animal;
    }

    private static AffirmTheme dark(int bg) {
        return new AffirmTheme(bg, 0xFFFFFFFF, 0xB8FFFFFF, 0xFFFCD34D, 0);
    }

    private static AffirmTheme light(int bg, int animal) {
        return new AffirmTheme(bg, 0xFF191F28, 0xFF6B7684, 0xFF1FA383, animal);
    }

    static AffirmTheme of(String key) {
        String k = key == null ? "" : key;
        switch (k) {
            case "dawn": return dark(R.drawable.affirm_bg_dawn);
            case "mint": return dark(R.drawable.affirm_bg_mint);
            case "lavender": return light(R.drawable.affirm_bg_lavender, 0);
            case "sky": return light(R.drawable.affirm_bg_sky, 0);
            case "white": return light(R.drawable.affirm_bg_white, 0);
            case "puppy": return light(R.drawable.affirm_bg_puppy, R.drawable.affirm_animal_puppy);
            case "kitty": return light(R.drawable.affirm_bg_kitty, R.drawable.affirm_animal_kitty);
            case "bunny": return light(R.drawable.affirm_bg_bunny, R.drawable.affirm_animal_bunny);
            case "bear": return light(R.drawable.affirm_bg_bear, R.drawable.affirm_animal_bear);
            case "panda": return light(R.drawable.affirm_bg_panda, R.drawable.affirm_animal_panda);
            case "chick": return light(R.drawable.affirm_bg_chick, R.drawable.affirm_animal_chick);
            default: return dark(R.drawable.affirm_bg_night);
        }
    }
}
