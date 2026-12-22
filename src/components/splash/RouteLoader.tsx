/**
 * RouteLoader — 라우트 전환·Auth 로딩·ProtectedRoute 대기 중에 보이는
 * 로더.
 *
 * 설계 원칙
 *   • index.html 의 첫 화면(#boot)과 같은 바탕 · 같은 로고 — 받는 동안 화면이 번쩍이지 않게 (2026-12-22 · 문서 96).
 *     밝은 화면이 기본, 회원이 다크를 고르면 어두운 바탕.
 *   • 대신 로고가 **은은히 호흡하듯 opacity breathe** 만 수행. 진입·종료는
 *     순간 fade in/out.
 *   • reduced-motion 환경에선 breathe 도 멈추고 정적 표시.
 *
 * 사용처 (현재)
 *   • AppRoutes auth loading 분기
 *   • Suspense fallback (라우트 chunk lazy load)
 *   • ProtectedRoute 로딩 분기
 */

// 라우트 로딩 fallback — 기존 153 BOXING GYM 로고 유지 (사용자 의향).
import logoSrc from "@/assets/branding/153-logo-white.svg";

export interface RouteLoaderProps {
  /** 접근성용 안내 문구. 기본 "로딩 중". */
  label?: string;
}

export const RouteLoader = ({ label = "로딩 중" }: RouteLoaderProps) => (
  <div
    role="status"
    aria-label={label}
    className="route-loader-root flex min-h-screen items-center justify-center bg-background"
  >
    {/* 로고 — clamp 로 반응형. */}
    <div
      className="flex items-center justify-center"
      style={{
        width: "clamp(160px, 42vw, 280px)",
        maxHeight: "30vh",
        aspectRatio: "1000 / 420",
      }}
    >
      <img
        src={logoSrc}
        alt=""
        aria-hidden
        draggable={false}
        className="route-loader-logo h-full w-full select-none object-contain invert dark:invert-0"
      />
    </div>
  </div>
);

export default RouteLoader;
