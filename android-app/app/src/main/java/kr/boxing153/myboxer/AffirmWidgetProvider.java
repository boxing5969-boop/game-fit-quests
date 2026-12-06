/* 153 확언 — 알림창 고정 확언 · 홈 위젯 (2026-12-06 대표님 「예씨의 모든 기능이 다 들어가야 돼」 → 3단계 · 「알림창 고정 + 홈 위젯」) */
package kr.boxing153.myboxer;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;

/** 홈 화면 위젯 — 알림창과 같은 확언 · 앱에서 고른 테마(동물 그림 포함) · 누르면 앱의 확언 칸 */
public class AffirmWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        updateAll(c, AffirmNotifier.pick(c));
        if (AffirmStore.hasToken(c)) AffirmScheduler.kick(c);
    }

    static void updateAll(Context c, AffirmNotifier.Pick p) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, AffirmWidgetProvider.class));
        if (ids == null || ids.length == 0) return;
        AffirmTheme t = AffirmTheme.of(p.theme);
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.affirm_widget);
        v.setInt(R.id.affirm_root, "setBackgroundResource", t.bg);
        v.setTextViewText(R.id.affirm_label, p.label);
        v.setTextColor(R.id.affirm_label, t.accent);
        v.setTextViewText(R.id.affirm_text, p.text);
        v.setTextColor(R.id.affirm_text, t.ink);
        v.setTextColor(R.id.affirm_brand, t.sub);
        if (t.animal != 0) {
            v.setImageViewResource(R.id.affirm_animal, t.animal);
            v.setViewVisibility(R.id.affirm_animal, View.VISIBLE);
        } else {
            v.setViewVisibility(R.id.affirm_animal, View.GONE);
        }
        v.setOnClickPendingIntent(R.id.affirm_root, AffirmNotifier.openApp(c));
        m.updateAppWidget(ids, v);
    }
}
