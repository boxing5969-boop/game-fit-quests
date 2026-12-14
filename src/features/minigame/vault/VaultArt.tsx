/**
 * 🔐 금고 탈출 그림 — 자물쇠 · 금고 문 · 색 글러브 · 발자국 · 귀차몬 · 열쇠 카드 · 색종이.
 * 직접 그린 SVG(이모지 없음). 밝은 화면(화이트 톤) 위에 쇠 회색 + 153 민트 · 금색.
 */
import { useMemo } from "react";
import type { League } from "./vaultPuzzles";
import { LEAGUE_KO } from "./vaultPuzzles";

export const LEAGUE_STYLE: Record<League, { bg: string; fg: string; ring: string }> = {
  white: { bg: "#FFFFFF", fg: "#111827", ring: "#CBD5E1" },
  blue: { bg: "#2563EB", fg: "#FFFFFF", ring: "#1D4ED8" },
  red: { bg: "#DC2626", fg: "#FFFFFF", ring: "#B91C1C" },
  black: { bg: "#111827", fg: "#FFFFFF", ring: "#000000" },
};

export const MINT = "#16C79A";
export const MINT_DEEP = "#0E9F7E";
export const GOLD = "#E6B84C";
export const ALARM = "#EF4444";

/** 자물쇠 — open 이면 고리가 위로 튀어 오른다 */
export function Padlock({ open = false, size = 120, tint = MINT }: { open?: boolean; size?: number; tint?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden className="overflow-visible">
      <defs>
        <linearGradient id="vault-steel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F8FAFC" />
          <stop offset="0.5" stopColor="#CBD5E1" />
          <stop offset="1" stopColor="#94A3B8" />
        </linearGradient>
        <linearGradient id="vault-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#475569" />
          <stop offset="1" stopColor="#1E293B" />
        </linearGradient>
      </defs>
      <g
        style={{
          transform: open ? "translateY(-16px) rotate(-10deg)" : "none",
          transformOrigin: "86px 56px",
          transition: "transform 380ms cubic-bezier(.34,1.56,.64,1)",
        }}
      >
        <path d="M34 56V40a26 26 0 0 1 52 0v16" fill="none" stroke="url(#vault-steel)" strokeWidth="13" strokeLinecap="round" />
        <path d="M37 44a23 23 0 0 1 14-22" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="3" strokeLinecap="round" />
      </g>
      <rect x="18" y="52" width="84" height="60" rx="16" fill="url(#vault-body)" />
      <rect x="18" y="52" width="84" height="12" rx="6" fill="#fff" opacity=".12" />
      <circle cx="60" cy="78" r="9" fill={tint} />
      <path d="M57 84h6l2 14h-10Z" fill={tint} />
      <circle cx="57" cy="75" r="2.5" fill="#fff" opacity=".7" />
    </svg>
  );
}

/** 금고 문 — open 이면 손잡이가 돌고 문이 열린다 */
export function VaultDoor({ open = false, size = 220, glow = false }: { open?: boolean; size?: number; glow?: boolean }) {
  const bolts = useMemo(() => Array.from({ length: 12 }, (_, i) => (i * 30 * Math.PI) / 180), []);
  return (
    <div style={{ width: size, height: size, perspective: 900 }} className="relative" aria-hidden>
      {glow && (
        <div
          className="absolute inset-0 rounded-full"
          style={{ background: `radial-gradient(circle, ${GOLD}66, transparent 65%)`, transform: "scale(1.35)" }}
        />
      )}
      <svg
        viewBox="0 0 220 220"
        width={size}
        height={size}
        className="relative"
        style={{
          transformOrigin: "8% 50%",
          transform: open ? "rotateY(-72deg)" : "none",
          transition: "transform 1100ms cubic-bezier(.2,.8,.2,1) 250ms",
        }}
      >
        <defs>
          <radialGradient id="vault-door" cx="40%" cy="35%" r="75%">
            <stop offset="0" stopColor="#F1F5F9" />
            <stop offset="0.55" stopColor="#CBD5E1" />
            <stop offset="1" stopColor="#64748B" />
          </radialGradient>
          <radialGradient id="vault-hub" cx="40%" cy="35%" r="70%">
            <stop offset="0" stopColor="#64748B" />
            <stop offset="1" stopColor="#1E293B" />
          </radialGradient>
        </defs>
        <circle cx="110" cy="110" r="104" fill="#475569" />
        <circle cx="110" cy="110" r="96" fill="url(#vault-door)" stroke="#94A3B8" strokeWidth="3" />
        <circle cx="110" cy="110" r="74" fill="none" stroke="#94A3B8" strokeWidth="2" strokeDasharray="4 6" />
        {bolts.map((a, i) => (
          <circle key={i} cx={110 + Math.cos(a) * 86} cy={110 + Math.sin(a) * 86} r="5" fill="#475569" />
        ))}
        <g
          style={{
            transformOrigin: "110px 110px",
            transform: open ? "rotate(270deg)" : "none",
            transition: "transform 700ms ease-in-out",
          }}
        >
          {[0, 60, 120, 180, 240, 300].map((deg) => (
            <rect key={deg} x="106" y="44" width="8" height="66" rx="4" fill="#334155" transform={`rotate(${deg} 110 110)`} />
          ))}
          <circle cx="110" cy="110" r="26" fill="url(#vault-hub)" />
          <circle cx="110" cy="110" r="10" fill={MINT} />
        </g>
        <rect x="182" y="96" width="16" height="28" rx="6" fill="#334155" />
      </svg>
    </div>
  );
}

/** 색 글러브 (색깔 자물쇠 그림) */
export function GloveSvg({ league, size = 44 }: { league: League; size?: number }) {
  const st = LEAGUE_STYLE[league];
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={`${LEAGUE_KO[league]} 글러브`}>
      <path d="M14.8 33.6h19.4v6.9a3.3 3.3 0 0 1-3.3 3.3H18.1a3.3 3.3 0 0 1-3.3-3.3Z" fill={st.bg} stroke={st.ring} strokeWidth="1.6" />
      <rect x="14.8" y="36.3" width="19.4" height="2.4" fill={league === "white" ? "#CBD5E1" : "#fff"} opacity=".85" />
      <path
        d="M24.8 4.8c8.7 0 15.2 6.3 15.2 14.6v5.7c0 6.3-5 10.6-11.3 10.6H18.3c-4.4 0-7.9-3.5-7.9-7.9V19.4C10.4 11.1 16.4 4.8 24.8 4.8Z"
        fill={st.bg}
        stroke={st.ring}
        strokeWidth="1.6"
      />
      <path
        d="M10.6 24.4c0-3 2.4-5.4 5.4-5.4h6.6a3.6 3.6 0 0 1 0 7.2H17c-1.5 0-2.7 1.2-2.7 2.7v1.3"
        fill="none"
        stroke={league === "white" ? "#94A3B8" : "#000"}
        strokeOpacity=".35"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M17.6 10.3c1.8-1.7 4.1-2.7 6.7-2.9" stroke="#fff" strokeOpacity=".7" strokeWidth="2.4" strokeLinecap="round" fill="none" />
    </svg>
  );
}

/** 발자국 — 번호가 있으면 가운데 숫자 · size 를 안 주면 칸에 꽉 차게 */
export function Footprint({ n, size, flip = false }: { n?: number; size?: number; flip?: boolean }) {
  return (
    <svg
      width={size ?? "100%"}
      height={size ?? "100%"}
      viewBox="0 0 40 40"
      aria-hidden
      style={{ transform: flip ? "scaleX(-1)" : undefined }}
    >
      <ellipse cx="21" cy="25" rx="9" ry="12" fill={MINT} />
      <circle cx="13" cy="9" r="3.2" fill={MINT} />
      <circle cx="19" cy="6.5" r="3.4" fill={MINT} />
      <circle cx="25.5" cy="7.5" r="3" fill={MINT} />
      <circle cx="30" cy="11" r="2.6" fill={MINT} />
      {n != null && (
        <text
          x="21"
          y="30"
          textAnchor="middle"
          fontSize="13"
          fontWeight="900"
          fill="#fff"
          style={{ transform: flip ? "scaleX(-1)" : undefined, transformOrigin: "21px 25px" }}
        >
          {n}
        </text>
      )}
    </svg>
  );
}

/** 귀차몬 — 졸린 게으름 몬스터(무섭지 않게) */
export function Gwichamon({ size = 120, sad = false }: { size?: number; sad?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden>
      <ellipse cx="60" cy="108" rx="34" ry="6" fill="#0F172A" opacity=".08" />
      <path
        d="M22 78c0-28 16-52 38-52s38 24 38 52c0 18-16 26-38 26S22 96 22 78Z"
        fill="#A7B4C2"
      />
      <path d="M30 70c2-18 12-34 26-38" stroke="#fff" strokeOpacity=".45" strokeWidth="5" strokeLinecap="round" fill="none" />
      {/* 졸린 눈 */}
      <path d={sad ? "M40 66q6 6 12 0" : "M40 64q6-5 12 0"} stroke="#1E293B" strokeWidth="4" strokeLinecap="round" fill="none" />
      <path d={sad ? "M68 66q6 6 12 0" : "M68 64q6-5 12 0"} stroke="#1E293B" strokeWidth="4" strokeLinecap="round" fill="none" />
      <ellipse cx="60" cy="82" rx="7" ry={sad ? 3 : 5} fill="#1E293B" opacity=".8" />
      <circle cx="36" cy="76" r="5" fill="#F9A8A8" opacity=".5" />
      <circle cx="84" cy="76" r="5" fill="#F9A8A8" opacity=".5" />
      {/* 잠꼬대 Z */}
      {!sad && (
        <g fill="#64748B" fontWeight="900" fontFamily="system-ui">
          <text x="88" y="34" fontSize="16">Z</text>
          <text x="100" y="20" fontSize="12">z</text>
        </g>
      )}
    </svg>
  );
}

/** 열쇠 카드 — 리그 색 + 숫자 */
export function KeyCardView({
  league,
  digit,
  size = "md",
  hidden = false,
  pop = false,
}: {
  league: League;
  digit: string;
  size?: "sm" | "md" | "lg";
  hidden?: boolean;
  pop?: boolean;
}) {
  const st = LEAGUE_STYLE[league];
  const dims = size === "sm" ? "h-12 w-9 text-[22px]" : size === "lg" ? "h-36 w-28 text-[72px]" : "h-20 w-16 text-[40px]";
  return (
    <div
      className={`relative flex shrink-0 flex-col items-center justify-center rounded-xl font-number font-black shadow-md ${dims} ${
        pop ? "animate-[vault-pop_520ms_cubic-bezier(.34,1.56,.64,1)]" : ""
      }`}
      style={{ background: st.bg, color: st.fg, border: `3px solid ${st.ring}` }}
      aria-label={`${LEAGUE_KO[league]} 열쇠 카드 ${hidden ? "" : digit}`}
    >
      <span className="leading-none">{hidden ? "?" : digit}</span>
      {size !== "sm" && (
        <span className="absolute bottom-1 text-[11px] font-bold tracking-wide opacity-80">{LEAGUE_KO[league]}</span>
      )}
    </div>
  );
}

/** 색종이 — 줄이기 설정이면 그리지 않는다 */
export function Confetti({ count = 36 }: { count?: number }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        left: (i * 97) % 100,
        delay: (i % 12) * 0.09,
        dur: 1.8 + ((i * 37) % 10) / 10,
        color: [MINT, GOLD, "#2563EB", "#DC2626", "#111827"][i % 5],
        rot: (i * 53) % 360,
        w: 6 + (i % 3) * 3,
      })),
    [count],
  );
  return (
    <div className="pointer-events-none fixed inset-0 z-[80] overflow-hidden" aria-hidden>
      {pieces.map((p, i) => (
        <span
          key={i}
          className="absolute top-[-20px] block rounded-sm"
          style={{
            left: `${p.left}%`,
            width: p.w,
            height: p.w * 1.6,
            background: p.color,
            transform: `rotate(${p.rot}deg)`,
            animation: `vault-fall ${p.dur}s ease-in ${p.delay}s 1 forwards`,
          }}
        />
      ))}
    </div>
  );
}

/** 금고 탈출 전용 움직임 — 화면에 한 번만 넣는다 */
export const VAULT_KEYFRAMES = `
@keyframes vault-pop { 0% { transform: scale(.2) rotate(-12deg); opacity: 0 } 70% { transform: scale(1.12) rotate(3deg); opacity: 1 } 100% { transform: scale(1) rotate(0) } }
@keyframes vault-shake { 0%,100% { transform: translateX(0) } 15% { transform: translateX(-14px) } 30% { transform: translateX(12px) } 45% { transform: translateX(-9px) } 60% { transform: translateX(6px) } 75% { transform: translateX(-3px) } }
@keyframes vault-alarm { 0%,100% { opacity: .18 } 50% { opacity: .5 } }
@keyframes vault-fall { 0% { transform: translateY(0) rotate(0) } 100% { transform: translateY(110vh) rotate(540deg); opacity: .9 } }
@keyframes vault-breathe { 0%,100% { transform: scale(1) } 50% { transform: scale(1.04) } }
@keyframes vault-rise { 0% { transform: translateY(14px); opacity: 0 } 100% { transform: translateY(0); opacity: 1 } }
@keyframes vault-spin { 0% { transform: rotate(0) } 100% { transform: rotate(360deg) } }
@media (prefers-reduced-motion: reduce) {
  .vault-app *, .vault-app *::before, .vault-app *::after { animation-duration: 1ms !important; animation-iteration-count: 1 !important; transition-duration: 1ms !important; }
}
/* 금고 화면은 저마다 env(safe-area-inset-top) 여백을 둔다 — body 의 상태바 여백까지 더하면 아이폰에서 위가 두 배(미니게임과 같은 처리).
   상태바 가림막은 금고 바탕색으로 — 다크 테마에서도 밝은 화면 · 밝은 theme-color 와 맞아 시계 글자가 보이게 (2026-12-15 검수) */
body:has(.vault-app) { padding-top: 0; }
body:has(.vault-app)::before { background: #F4F6F8; }
`;
