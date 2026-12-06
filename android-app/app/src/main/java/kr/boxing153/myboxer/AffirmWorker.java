/* 153 확언 — 알림창 고정 확언 · 홈 위젯 (2026-12-06 대표님 「예씨의 모든 기능이 다 들어가야 돼」 → 3단계 · 「알림창 고정 + 홈 위젯」) */
package kr.boxing153.myboxer;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** DB affirm_widget(열쇠만 · 로그인 없음)을 불러 저장하고 알림창 · 위젯을 그린다 */
public class AffirmWorker extends Worker {

    public AffirmWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context c = getApplicationContext();
        String token = AffirmStore.token(c);
        String key = AffirmStore.key(c);
        if (token != null && key != null) {
            String body = fetch(token, key);
            if (body != null) {
                try {
                    JSONObject o = new JSONObject(body);
                    if (o.optBoolean("ok", false)) {
                        AffirmStore.setPayload(c, body);
                    } else {
                        // 열쇠가 바뀌었거나 막힘 — 옛 확언을 계속 보여 주지 않는다
                        AffirmStore.clear(c);
                        AffirmNotifier.cancel(c);
                    }
                } catch (Exception ignored) {
                    // 답이 이상하면 마지막에 받은 것으로
                }
            }
        }
        AffirmNotifier.render(c);
        return Result.success();
    }

    static String fetch(String token, String key) {
        HttpURLConnection h = null;
        try {
            URL u = new URL(AffirmStore.SUPABASE_URL + "/rest/v1/rpc/affirm_widget");
            h = (HttpURLConnection) u.openConnection();
            h.setRequestMethod("POST");
            h.setConnectTimeout(15000);
            h.setReadTimeout(15000);
            h.setDoOutput(true);
            h.setRequestProperty("Content-Type", "application/json");
            h.setRequestProperty("apikey", key);
            JSONObject req = new JSONObject();
            req.put("p_token", token);
            req.put("p_n", 24);
            OutputStream os = h.getOutputStream();
            os.write(req.toString().getBytes(StandardCharsets.UTF_8));
            os.close();
            if (h.getResponseCode() != 200) return null;
            InputStream is = h.getInputStream();
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            while ((n = is.read(buf)) > 0) bo.write(buf, 0, n);
            is.close();
            return new String(bo.toByteArray(), StandardCharsets.UTF_8);
        } catch (Exception e) {
            return null;
        } finally {
            if (h != null) h.disconnect();
        }
    }
}
