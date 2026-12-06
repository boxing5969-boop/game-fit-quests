/* 153 확언 — 알림창 고정 확언 · 홈 위젯 (2026-12-06 대표님 「예씨의 모든 기능이 다 들어가야 돼」 → 3단계 · 「알림창 고정 + 홈 위젯」) */
package kr.boxing153.myboxer;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/**
 * 알림창 고정 확언 — 알림창에 늘 떠 있고 휴대폰을 켜면 잠금화면 알림에 보인다(소리 · 진동 없음).
 * 한 시간마다 다음 확언(6시 전 = 칸 1 = 앱 「오늘의 확언」 · 7시 = 칸 2 …) · 「다음 확언」 단추 · 누르면 앱의 확언 칸.
 */
final class AffirmNotifier {
    static final String CHANNEL = "affirm153";
    static final int NOTI_ID = 1530;
    private static final TimeZone KST = TimeZone.getTimeZone("Asia/Seoul");

    private AffirmNotifier() {}

    static final class Pick {
        String text;
        String label;
        String theme = "night";
        boolean ready;
    }

    static String todayKst() {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        f.setTimeZone(KST);
        return f.format(new Date());
    }

    static int hourKst() {
        return Calendar.getInstance(KST).get(Calendar.HOUR_OF_DAY);
    }

    static Pick pick(Context c) {
        Pick p = new Pick();
        String raw = AffirmStore.payload(c);
        if (!AffirmStore.hasToken(c) || raw == null) {
            p.label = "153 확언";
            p.text = AffirmStore.hasToken(c) ? "확언을 불러오는 중이에요" : "마이복서153 → 153마인드셋 → 확언에서 「알림창 확언 켜기」";
            return p;
        }
        try {
            JSONObject o = new JSONObject(raw);
            p.theme = o.optString("theme", "night");
            String day = todayKst();
            JSONArray list = null;
            if (day.equals(o.optString("day"))) list = o.optJSONArray("list");
            else if (day.equals(o.optString("next_day"))) list = o.optJSONArray("next");
            if (list == null) list = o.optJSONArray("list");
            if (list == null || list.length() == 0) throw new IllegalStateException("empty");
            int slot = Math.max(1, hourKst() - 5) + AffirmStore.offset(c, day);
            JSONObject it = list.getJSONObject((slot - 1) % list.length());
            p.text = it.optString("text", "");
            p.label = it.optString("label", "오늘의 확언");
            p.ready = p.text.length() > 0;
        } catch (Exception e) {
            p.label = "153 확언";
            p.text = "확언을 불러오는 중이에요";
        }
        return p;
    }

    /** 알림창 + 홈 위젯을 지금 것으로 */
    static void render(Context c) {
        Pick p = pick(c);
        if (p.ready) show(c, p);
        AffirmWidgetProvider.updateAll(c, p);
    }

    static void cancel(Context c) {
        NotificationManagerCompat.from(c).cancel(NOTI_ID);
    }

    static PendingIntent openApp(Context c) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("https://myboxer153.com/myboxer/visualization?affirm=1"), c, LauncherActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, 1, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void show(Context c, Pick p) {
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return;
        }
        NotificationManagerCompat nm = NotificationManagerCompat.from(c);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "153 확언", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("알림창 · 잠금화면에 늘 떠 있는 오늘의 확언");
            ch.setShowBadge(false);
            ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(ch);
        }
        Intent next = new Intent(c, AffirmReceiver.class).setAction(AffirmReceiver.ACTION_NEXT);
        PendingIntent nextPi = PendingIntent.getBroadcast(c, 2, next, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new NotificationCompat.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_notification_icon)
                .setContentTitle(p.label)
                .setContentText(p.text)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(p.text))
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setShowWhen(false)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setContentIntent(openApp(c))
                .addAction(0, "다음 확언", nextPi)
                .build();
        try {
            nm.notify(NOTI_ID, n);
        } catch (SecurityException ignored) {
            // 알림 권한이 없으면 위젯에만
        }
    }
}
