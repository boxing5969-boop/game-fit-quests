/* 153 확언 — 알림창 고정 확언 · 홈 위젯 (2026-12-06 대표님 「예씨의 모든 기능이 다 들어가야 돼」 → 3단계 · 「알림창 고정 + 홈 위젯」) */
package kr.boxing153.myboxer;

import android.content.Context;

import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

import java.util.concurrent.TimeUnit;

/** 한 시간마다 확언을 새로 받아 알림창 · 위젯을 바꾼다(WorkManager — 휴대폰을 다시 켜도 이어진다) */
final class AffirmScheduler {
    private static final String HOURLY = "affirm-hourly";
    private static final String NOW = "affirm-now";

    private AffirmScheduler() {}

    static void start(Context c) {
        WorkManager wm = WorkManager.getInstance(c.getApplicationContext());
        wm.enqueueUniquePeriodicWork(HOURLY, ExistingPeriodicWorkPolicy.UPDATE,
                new PeriodicWorkRequest.Builder(AffirmWorker.class, 1, TimeUnit.HOURS).build());
        kick(c);
    }

    static void kick(Context c) {
        WorkManager.getInstance(c.getApplicationContext()).enqueueUniqueWork(NOW, ExistingWorkPolicy.REPLACE,
                new OneTimeWorkRequest.Builder(AffirmWorker.class).build());
    }

    static void stop(Context c) {
        WorkManager wm = WorkManager.getInstance(c.getApplicationContext());
        wm.cancelUniqueWork(HOURLY);
        wm.cancelUniqueWork(NOW);
    }
}
