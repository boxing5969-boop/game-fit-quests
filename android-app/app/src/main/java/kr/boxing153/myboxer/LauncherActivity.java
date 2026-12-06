/*
 * Copyright 2019-2020 Google Inc. (Bubblewrap 템플릿 — Apache License 2.0)
 * 마이복서153 안드로이드 앱(TWA)에 맞게 고침 — 2026-12-06 클로드
 */
package kr.boxing153.myboxer;

import android.content.pm.ActivityInfo;
import android.os.Build;
import android.os.Bundle;

public class LauncherActivity extends com.google.androidbrowserhelper.trusted.LauncherActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // 안드로이드 8.0 이하는 투명 배경에 방향을 정하면 앱이 꺼진다(bubblewrap #496)
        if (Build.VERSION.SDK_INT > Build.VERSION_CODES.O) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_USER_PORTRAIT);
        } else {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        }
        // 확언 알림창이 켜져 있으면 앱을 열 때 한 번 새로 받는다
        if (AffirmStore.hasToken(this)) AffirmScheduler.kick(this);
    }
}
