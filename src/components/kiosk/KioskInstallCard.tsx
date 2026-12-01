/**
 * 「153 얼굴출석」 앱으로 설치 — 키 입력 화면 · 진단 칸(직원용) · 카메라 화면 [앱으로 설치] 알약을 누르면 뜨는 창 (2026-11-30 · 12-01).
 * 앱으로 열려 있으면 안 보인다.
 *   안드로이드 크롬: [앱으로 설치] 단추(설치 창) · 삼성 인터넷: 주소창 ⬇ 아이콘 · 아이패드 · 아이폰: 공유 → 홈 화면에 추가 · 그 밖: 브라우저 메뉴
 */
import { CircleArrowDown, Download, Share } from "lucide-react";
import { useKioskInstall } from "@/hooks/useKioskInstall";
import { KIOSK_APP_NAME } from "@/lib/kioskInstall";

export function KioskInstallCard({ tone = "light" }: { tone?: "light" | "dark" }) {
  const { kind, install } = useKioskInstall();
  if (kind === "installed") return null;
  const box = tone === "dark" ? "bg-white/10 text-white" : "border border-border bg-card text-foreground";
  const sub = tone === "dark" ? "text-white/70" : "text-muted-foreground";
  return (
    <div className={`w-full max-w-sm rounded-2xl p-4 text-left ${box}`}>
      <p className="flex items-center gap-1.5 text-body font-bold">
        <Download className="h-4 w-4" /> 앱으로 설치하면 더 편해요
      </p>
      <p className={`mt-1 text-label ${sub}`}>주소창 없이 꽉 찬 화면 · 홈 화면 「{KIOSK_APP_NAME}」 아이콘으로 바로 열려요</p>
      {kind === "android" ? (
        <button
          onClick={() => void install()}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-body font-bold text-primary-foreground active:scale-95"
        >
          <Download className="h-5 w-5" /> 앱으로 설치
        </button>
      ) : kind === "ios" ? (
        <ol className={`mt-3 space-y-1 text-label ${sub}`}>
          <li>
            1. 사파리 <Share className="inline h-4 w-4 align-text-bottom" /> 공유 단추(아이폰은 아래 · 아이패드는 위)
          </li>
          <li>2. 「홈 화면에 추가」 → 「추가」</li>
          <li>3. 홈 화면 「{KIOSK_APP_NAME}」으로 열고 키를 한 번 넣어요</li>
        </ol>
      ) : kind === "samsung" ? (
        // 삼성 인터넷 — 설치 단추는 화면이 아니라 주소창에 있다(2026-12-01 대표님 「앱으로 설치 메뉴가 없는데」)
        <ol className={`mt-3 space-y-1 text-label ${sub}`}>
          <li>
            1. 주소창 오른쪽, 새로고침(↻) 왼쪽의 <CircleArrowDown className="inline h-4 w-4 align-text-bottom" /> 아이콘을 눌러요
          </li>
          <li>2. 「설치」 → 앱스 화면(앱 목록)에 「{KIOSK_APP_NAME}」이 생겨요</li>
          <li>3. 아이콘이 없으면 메뉴(⋮ 또는 ≡) → 「현재 페이지 추가」 → 「홈 화면」</li>
        </ol>
      ) : (
        <p className={`mt-3 text-label ${sub}`}>
          브라우저 메뉴(⋮)에서 「앱 설치」 또는 「홈 화면에 추가」를 눌러 주세요
        </p>
      )}
    </div>
  );
}
