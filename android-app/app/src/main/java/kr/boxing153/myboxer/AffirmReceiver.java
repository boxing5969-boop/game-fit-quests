/* 153 확언 — 알림창 고정 확언 · 홈 위젯 (2026-12-06 대표님 「예씨의 모든 기능이 다 들어가야 돼」 → 3단계 · 「알림창 고정 + 홈 위젯」) */
package kr.boxing153.myboxer;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** 휴대폰을 다시 켰을 때 · 앱이 업데이트됐을 때 알림창 확언을 다시 · 알림의 「다음 확언」 */
public class AffirmReceiver extends BroadcastReceiver {
    static final String ACTION_NEXT = "kr.boxing153.myboxer.AFFIRM_NEXT";

    @Override
    public void onReceive(Context c, Intent i) {
        if (ACTION_NEXT.equals(i.getAction())) {
            AffirmStore.bumpOffset(c, AffirmNotifier.todayKst());
            AffirmNotifier.render(c);
            return;
        }
        if (AffirmStore.hasToken(c)) AffirmScheduler.kick(c);
    }
}
