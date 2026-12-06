# 마이복서153 안드로이드 앱 (구글 플레이 · kr.boxing153.myboxer)

- 방식: TWA(Trusted Web Activity) — https://myboxer153.com 을 크롬 엔진으로 주소창 없이 연다. 웹을 고치면 앱도 바로 바뀐다.
- 2026-12-06 대표님 「예씨의 모든 기능이 다 들어가야 돼」 → 3단계 · 「알림창 고정 + 홈 위젯」으로 앱 기능을 더함:
  - **알림창 고정 확언** — 알림창에 늘 떠 있고 휴대폰을 켜면 잠금화면 알림에 보인다(소리 · 진동 없음 · 중요도 낮음). 한 시간마다 다음 확언 · 「다음 확언」 단추 · 누르면 앱의 확언 칸.
  - **홈 화면 위젯** 「153 확언」 — 같은 확언 · 앱에서 고른 테마(동물 6종 그림 포함).
  - 웹(153마인드셋 → 확언 「알림창 확언 켜기」)이 `myboxer153://affirm/setup?t=열쇠&k=공개키` 로 앱(AffirmSetupActivity)을 열어 열쇠를 넘긴다. 열쇠 = DB `affirm_widget_key`(확언 읽기만 · 다시 만들면 바로 막힘). 앱은 한 시간마다(WorkManager) DB `affirm_widget` 을 부른다. 끄기 = `myboxer153://affirm/off`.
  - 특별 권한 없음: 인터넷 · 알림(안드로이드 13+ 물어봄) · 다시 켜졌을 때 이어 가기(RECEIVE_BOOT_COMPLETED)만. '다른 앱 위에 표시' · 포그라운드 서비스는 쓰지 않는다(구글 심사 쉬움).
- 10/20 처음 출시한 프로젝트 파일은 PC 에서 찾지 못해 Bubblewrap 1.27 템플릿(복덩이네 카트와 같은 판 · Apache 2.0)으로 다시 만들었다 — 웹 알림 통로(DelegationService) 켬 · 앱 링크(https://myboxer153.com) · 세로.
- 버전: `app/build.gradle` versionCode 2026120601 · versionName 2.0.0 (플레이에 올라간 판보다 커야 한다).

## 빌드 · 서명 · 올리기
1. GitHub 「안드로이드 앱 빌드」(`.github/workflows/android.yml`)가 서명 전 `app-release.aab` 를 만든다(결과물 myboxer-android-unsigned).
2. 그 .aab 를 PC `android-app\sign\` 에 두고 `00_myboxer_android_sign.bat` 실행 → **업로드 키 파일 고르기 + 비밀번호(대표님만 입력)** → 키 지문이 사이트 `public/.well-known/assetlinks.json` 지문(1C:BF… 또는 30:3B…)과 같은지 확인 → `myboxer-2.0.0.aab`.
3. 플레이 콘솔: 내부 테스트에 올려 폰에서 확인 → 프로덕션.
4. 웹만 고친 거면 앱은 그대로(자동 반영). 앱 기능 · 아이콘 · 이름을 바꿀 때만 versionCode +1 → 1~3.
