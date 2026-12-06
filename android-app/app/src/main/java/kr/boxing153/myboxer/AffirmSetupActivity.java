/* 153 확언 — 알림창 고정 확언 · 홈 위젯 (2026-12-06 대표님 「예씨의 모든 기능이 다 들어가야 돼」 → 3단계 · 「알림창 고정 + 홈 위젯」) */
package kr.boxing153.myboxer;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.widget.Toast;

import java.util.regex.Pattern;

/**
 * 웹(153마인드셋 확언 칸)이 myboxer153://affirm/setup?t=열쇠&k=공개키 로 열면 열쇠를 저장하고 알림창 확언 · 위젯을 켠다.
 * myboxer153://affirm/off 는 끈다. 화면 없이 잠깐 열렸다 닫힌다(알림 권한을 물을 때만 창이 뜬다).
 */
public class AffirmSetupActivity extends Activity {
    private static final Pattern TOKEN = Pattern.compile("^[0-9a-f]{32}$");

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Uri u = getIntent() != null ? getIntent().getData() : null;
        if (u == null || !"affirm".equals(u.getHost())) {
            finish();
            return;
        }
        String path = u.getPath() == null ? "" : u.getPath();
        if (path.startsWith("/off")) {
            AffirmScheduler.stop(this);
            AffirmNotifier.cancel(this);
            AffirmStore.clear(this);
            AffirmNotifier.render(this);
            toast("알림창 확언을 껐어요");
            finish();
            return;
        }
        String t = u.getQueryParameter("t");
        String k = u.getQueryParameter("k");
        if (t == null || !TOKEN.matcher(t).matches() || k == null || k.length() < 10 || k.length() > 600) {
            toast("확언 연결 정보가 올바르지 않아요");
            finish();
            return;
        }
        AffirmStore.save(this, t, k);
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 153);
            return;
        }
        done(true);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        done(grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED);
    }

    private void done(boolean notifications) {
        AffirmScheduler.start(this);
        toast(notifications ? "알림창에 오늘의 확언이 떠요 · 홈 화면 위젯도 쓸 수 있어요" : "알림이 꺼져 있어서 홈 화면 위젯에만 보여요");
        finish();
    }

    private void toast(String s) {
        Toast.makeText(getApplicationContext(), s, Toast.LENGTH_LONG).show();
    }
}
