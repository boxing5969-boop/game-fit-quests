/**
 * 마이복서153 — 프로복서 라이센스 카드.
 *
 * 홈 캐릭터 hero + 라이브보드 spotlight/compact 모두 동일 디자인 언어.
 *
 * 디자인:
 *   · 검은 base + 골드 트림 (마스터는 골드 풀 그라디언트)
 *   · 좌측: 캐릭터/사진 (정사각 photo frame, 153 워터마크)
 *   · 우측: 닉네임 + 지점 + 리그/레벨 + 라이센스 번호 + 연속일
 *   · 하단: XP 막대 + "MY BOXER 153 · OFFICIAL"
 *   · 헤더 줄: "153 BOXER LICENSE" + Lic.#XXXXXX (2026-09-29 대표님: PRO BOXER → 153 BOXER)
 *   · 하트(2026-09-29): 아래 줄 오른쪽 — 받은 하트 수. 닉네임 좋아요와 같은 하트(한 사람에게 하나).
 *   · onCardClick 이 오면 카드 전체가 버튼 — 내 카드는 누르면 닉네임 바꾸기.
 *   · onPhotoClick 이 오면 사진이 따로 버튼 (2026-10-14) — 내 카드는 누르면 프로필 사진 올리기·바꾸기.
 *     photoBadge 가 오면 사진 위에 금색 알약 (처음 올리면 받는 챔피언 머니).
 *   · 💎 PT 프리미엄 (2026-11-14 대표님 「PT 회원님들은 프리미엄 서비스 — 복서카드도 프리미엄 카드로」):
 *     pt 회원 카드는 플래티넘(백금) 카드 — 밝은 금속 결 바탕 · 가는 물결 무늬 · 샴페인 골드 '153 PREMIUM' ·
 *     승급 막대는 153 민트 한 줄. 휴대폰은 빛이 천천히 스치고 TV(isLive)는 멈춘 그림.
 *     카드에 쓰는 글은 '153 PREMIUM' · 'PERSONAL TRAINING' 뿐(혜택 문구는 쓰지 않는다 — 9/29 원칙).
 *     리그 · 레벨 · 사진 테두리는 그대로. 생일 · 153 레코드 연출이 뜨는 날은 그 연출이 먼저. 카드 키는 그대로.
 *
 * Size:
 *   · hero      — 홈 메인 (큰 사이즈, 모든 정보)
 *   · spotlight — 라이브보드 스포트라이트 (중간, 핵심 정보)
 *   · compact   — 라이브보드 컴팩트 그리드 (작음, 사진+레벨만)
 */

import MedalMark from "@/components/MedalMark";
import { motion } from "framer-motion";
import { CalendarCheck, Camera, Crown, Heart, PenLine } from "lucide-react";
import type { ReactNode } from "react";
import { STAFF_CHAMPION_LEVEL } from "@/lib/staffDisplay";
import LeagueBadge from "@/components/badges/LeagueBadge";
import NameBadge from "@/components/badges/NameBadge";
import { toGlobalLevel } from "@/lib/rankLabels";
import birthdayCake from "@/assets/birthday/cake.webp";
import fxAurora from "@/assets/effects/fx_aurora.png";
import { resolveDeco, stickerSrc, type CardDecoStyle } from "@/lib/cardDeco";
import { REP_BAND, REP_INK } from "@/lib/team153Band";

const RANK_LABELS: Record<string, string> = {
  white: "WHITE",
  blue: "BLUE",
  red: "RED",
  black: "BLACK",
};

const RANK_LABELS_KR: Record<string, string> = {
  white: "화이트",
  blue: "블루",
  red: "레드",
  black: "블랙",
};

/** 리그별 카드 색상 (border + accent) */
const RANK_BORDER: Record<string, string> = {
  white: "from-gray-300/60 via-gray-100/30 to-gray-300/60",
  blue: "from-blue-400/70 via-blue-300/40 to-blue-400/70",
  red: "from-red-500/70 via-red-300/40 to-red-500/70",
  black: "from-yellow-400 via-yellow-200 to-yellow-400", // 마스터 = 골드
};

const RANK_BG: Record<string, string> = {
  white: "from-gray-900 via-gray-800 to-gray-900",
  blue: "from-gray-900 via-blue-950/40 to-gray-900",
  red: "from-gray-900 via-red-950/40 to-gray-900",
  black: "from-gray-900 via-yellow-950/30 to-gray-900",
};

const RANK_ACCENT_TEXT: Record<string, string> = {
  white: "text-gray-300",
  blue: "text-blue-300",
  red: "text-red-300",
  black: "text-yellow-300",
};

/** 리그별 사진 frame aurora — conic-gradient 회전 빛줄기 (등급↑ = 화려↑) */
const AURORA_RING: Record<string, string> = {
  white:
    "conic-gradient(from 0deg, hsla(0, 0%, 100%, 0.85), hsla(0, 0%, 90%, 0.4), hsla(0, 0%, 100%, 0.85), hsla(0, 0%, 95%, 0.6), hsla(0, 0%, 100%, 0.85))",
  blue:
    "conic-gradient(from 0deg, hsla(215, 100%, 70%, 0.95), hsla(195, 100%, 80%, 0.7), hsla(215, 100%, 50%, 0.95), hsla(195, 100%, 75%, 0.85), hsla(215, 100%, 70%, 0.95))",
  red:
    "conic-gradient(from 0deg, hsla(0, 84%, 70%, 0.95), hsla(20, 100%, 75%, 0.85), hsla(42, 90%, 70%, 0.9), hsla(0, 84%, 50%, 0.95), hsla(20, 100%, 65%, 0.85), hsla(0, 84%, 70%, 0.95))",
  black:
    // 무지개 + 골드 — 가장 화려
    "conic-gradient(from 0deg, hsla(42, 95%, 65%, 1), hsla(280, 80%, 65%, 0.95), hsla(195, 100%, 70%, 0.95), hsla(140, 80%, 60%, 0.95), hsla(20, 100%, 65%, 1), hsla(330, 85%, 65%, 0.95), hsla(42, 95%, 65%, 1))",
};

/** 앱 안 카드(hero) — 번지는 무지개 대신 리그 색 한 줄 테두리 · 옅은 그림자 (2026-12-24 대표님 「ai 티나지 않도록」 · TV 카드는 그대로) */
const CALM_RING: Record<string, string> = { white: "#C9D0DA", blue: "#2F8CFF", red: "#EF4444", black: "#D9A93A" };
const CALM_GLOW = "0 6px 20px rgba(16, 24, 40, 0.18)";

/** 리그별 회전 속도 (초) — 등급 올라갈수록 빠르게 */
const AURORA_SPEED: Record<string, number> = {
  white: 16,
  blue: 12,
  red: 9,
  black: 6,
};

/** 카드 외곽 글로우 (등급별 강도 차등) */
const CARD_GLOW: Record<string, string> = {
  white:
    "0 4px 20px rgba(255,255,255,0.1), 0 0 0 1px rgba(255,255,255,0.08)",
  blue:
    "0 6px 28px hsla(215, 100%, 65%, 0.35), 0 0 0 1.5px hsla(215, 100%, 60%, 0.4)",
  red:
    "0 8px 36px hsla(0, 84%, 60%, 0.4), 0 0 0 1.5px hsla(20, 100%, 60%, 0.45), 0 0 80px hsla(20, 100%, 55%, 0.15)",
  black:
    "0 10px 50px hsla(42, 95%, 60%, 0.55), 0 0 0 2px hsla(42, 95%, 60%, 0.6), 0 0 120px hsla(280, 70%, 55%, 0.25)",
};

/** 🎂 생일 회원 (라이브보드, 2026-10-16 대표님: "오로라 표시와 황금버튼, 생일축하 표시") */
const BIRTHDAY_RING =
  "conic-gradient(from 0deg, #34f5c5, #22d3ee, #a78bfa, #f472b6, #fbbf24, #34f5c5)";
const BIRTHDAY_GLOW =
  "0 0 0 2px hsla(165, 90%, 60%, 0.55), 0 8px 30px hsla(165, 90%, 50%, 0.35), 0 0 64px hsla(270, 85%, 65%, 0.4)";
/** 153 레코드(최초 기록) 보유자 — 금빛 광채 */
const RECORD_GLOW =
  "0 0 0 2px hsla(45, 100%, 62%, 0.85), 0 0 26px hsla(42, 100%, 55%, 0.55), 0 0 72px hsla(38, 100%, 55%, 0.4)";
/** 153 레코드 머리 띠 — 금빛 리본 */
const RECORD_BAND = "linear-gradient(90deg, #fff1b8 0%, #f6c453 28%, #e0a326 62%, #f6c453 85%, #fff1b8 100%)";

/** 💎 PT 프리미엄 — 플래티넘 카드 (2026-11-14) */
const PREMIUM_FACE = "linear-gradient(135deg, #f7f8fa 0%, #dde2e8 30%, #f5f7f9 52%, #ccd3db 78%, #e9edf1 100%)";
/** 고급 카드의 가는 물결 무늬(기요셰) — 밝은 선 + 아주 옅은 어두운 선 */
const PREMIUM_GUILLOCHE =
  "repeating-radial-gradient(circle at 0% 100%, rgba(255,255,255,0) 0 9px, rgba(255,255,255,0.42) 9px 10px), repeating-radial-gradient(circle at 100% 0%, rgba(110,122,136,0) 0 11px, rgba(110,122,136,0.055) 11px 12px)";
/** 테두리 — 백금에 샴페인 골드가 한 번 스친다 */
const PREMIUM_EDGE = "linear-gradient(135deg, #ffffff 0%, #b4bec9 20%, #c8a96a 44%, #fafbfc 60%, #98a4b1 82%, #dcc089 100%)";
const PREMIUM_GLOW = "0 12px 30px rgba(20, 24, 29, 0.22), 0 2px 6px rgba(20, 24, 29, 0.12), 0 0 0 1px rgba(20, 24, 29, 0.10)";
/** 샴페인 골드 글씨(밝은 카드 위 — 대비 5:1 넘게) */
const PREMIUM_GOLD_TEXT = "text-[#7d5f24]";

/** user_id 해시 → 6자리 라이센스 번호 */
function licenseNumber(userId?: string): string {
  if (!userId) return "------";
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = ((hash << 5) - hash + userId.charCodeAt(i)) | 0;
  }
  return Math.abs(hash).toString(16).toUpperCase().padStart(6, "0").slice(0, 6);
}

/** 발급일 formatter (created_at or "—") */
function formatIssueDate(iso?: string | null): string {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
  } catch {
    return "—";
  }
}

export type LicenseSize = "hero" | "spotlight" | "compact";

export interface BoxerLicenseCardProps {
  size?: LicenseSize;
  /** 좌측에 들어갈 캐릭터/사진 컴포넌트 (CharacterSprite, Avatar 등) */
  photo: ReactNode;
  /** 회원 닉네임 */
  name: string;
  /** 지점명 */
  branch?: string | null;
  /** 리그 (white/blue/red/black) */
  league: string;
  /** 레벨 */
  level: number;
  /** user_id (라이센스 번호 산출용) */
  userId?: string;
  /** 가입일/발급일 ISO 문자열 (profile.created_at 등) */
  issueDate?: string | null;
  /** 출석 체크한 날 수 — member_progress.streak_days 는 누적이다(연속 아님, 2026-10-29) */
  streakDays?: number;
  /** XP (현재) */
  totalXp?: number;
  /** XP (다음 승급까지) */
  xpToNext?: number;
  /** 승급 진행도 (출석 횟수 + 운동시간 보너스). 있으면 XP 막대 대신 이 막대를 그린다 (2026-09-22) */
  promotion?: {
    /** 예: 2.25 */
    current: number;
    /** 필요 횟수, 예: 3 */
    target: number;
    /** 막대 아래 한 줄 — 가득 차면 무슨 일이 생기는지 */
    hint?: string;
  };
  /** 마스터 (블랙 Lv.10 + 보스 4클리어) */
  isMaster?: boolean;
  /** 마스터 트랙 타이틀 (예: "그랜드 챔피언") — 있으면 isMaster 일 때 "MASTER" 대신 표시 */
  masterTitle?: string;
  /** 운동중 LIVE 인디케이터 (라이브보드용) */
  isLive?: boolean;
  /** "방금 입실" 강조 (라이브보드 fresh) */
  isFresh?: boolean;
  /** 운동 시간 (분, 라이브보드용) */
  elapsedMinutes?: number;
  /** 지도진 카드 (2026-09-22): 리그·레벨·승급 막대 대신 직함("지점장님")을 보인다. name 에는 이름+직함을 넘긴다. */
  staff?: { title: string } | null;
  /** PT(퍼스널 트레이닝) 회원 — 플래티넘 프리미엄 카드 (2026-11-14 대표님 「복서카드도 프리미엄 카드로」).
   *  경험치 2배는 서버(DB 트리거)가 조용히 준다 — 카드에 "경험치 2배" · 마일리지 같은 혜택 글은 쓰지 않는다
   *  (2026-09-29 대표님: 일반 회원님들이 차별로 느낄 수 있다). 지도진 · 생일 · 153 레코드 카드에는 적용하지 않는다. */
  pt?: boolean;
  /** 받은 하트 수 (2026-09-29) — 있으면 아래 줄 오른쪽에 하트 알약. 없으면 예전처럼 "· OFFICIAL ·" */
  likes?: number;
  /** 내가 이 카드에 하트를 보냈는가 — 알약이 금색으로 꽉 찬다 */
  liked?: boolean;
  /** 하트 알약을 눌렀을 때 (내 카드: 추천 복서 목록 열기 · 다른 회원 카드: 하트 보내기/취소) */
  onLikeClick?: () => void;
  /** 하트 처리 중 — 알약을 잠근다 (연타로 보내기→취소 방지) */
  likeBusy?: boolean;
  /** 카드 전체를 눌렀을 때 (내 카드: 닉네임 바꾸기). 오면 이름 옆에 연필 표시가 붙는다 */
  onCardClick?: () => void;
  /** 승급 진행도 막대를 눌렀을 때 (2026-10-10 — 하단 랭크업 탭 대체: 누르면 랭크업 로드맵).
   *  카드 전체 클릭(onCardClick)과 겹치면 막대 클릭이 우선한다 (stopPropagation). */
  onPromotionClick?: () => void;
  /** 사진을 눌렀을 때 (2026-10-14 대표님 — 내 카드: 프로필 사진 올리기·바꾸기). 오면 사진 모서리에 카메라 표시.
   *  카드 전체 클릭(onCardClick)과 겹치면 사진 클릭이 우선한다 (stopPropagation). */
  onPhotoClick?: () => void;
  /** 사진 올리는 중 — 사진 위에 도는 표시, 다시 누르기 잠금 */
  photoBusy?: boolean;
  /** 사진 위 금색 알약 (2026-10-14 — 처음 올리면 받는 챔피언 머니, 예: "+5,000"). onPhotoClick 이 있을 때만 보인다 */
  photoBadge?: string;
  /** 🎂 오늘 생일 (라이브보드, 2026-10-16) — 오로라 테두리·광채, 이름 옆 황금 버튼, 머리줄 HAPPY BIRTHDAY,
   *  사진 모서리 케이크, (spotlight 이상) 아래 줄 "생일 축하해 주세요". 카드 높이는 그대로 (자동 크기 그리드가 잰다) */
  birthday?: boolean;
  /** 오늘 받은 생일 축하 수 (앱 '축하하기', 2026-10-16) — 머리줄 🎉 N · 아래 줄 '축하 N개' */
  birthdayCongrats?: number;
  /** 생일 아래 줄 문구를 바꾼다 (내 카드: "생일 축하해요! 받은 축하 N개") */
  birthdayLine?: string;
  /** 153 레코드 '최초' 기록 이름 (라이브보드, 2026-10-19) — 금빛 테두리·광채, 머리줄 153 RECORD, (spotlight 이상) 아래 줄 기록 이름.
   *  생일이 먼저다(생일이면 생일 모양). 카드 높이는 그대로 */
  record?: string | null;
  /** 🎨 회원이 꾸민 카드 — 테두리 · 바탕 · 스티커 · 칭호 (2026-11-21 · src/lib/cardDeco.ts). 생일 · 153 레코드 · 지도진 카드는 그 모양이 먼저.
   *  PT 프리미엄 카드는 백금 면 · 테두리는 그대로 두고 스티커 · 칭호만. 모두 멈춘 그림 · 카드 높이 그대로 */
  deco?: CardDecoStyle | null;
  /** 🥊 153 대표선수(대회 출전 · 입금 확인 — 2026-12-10 · 문서 86) — 머리줄이 민트 · 금빛 띠 「✦ 153 대표선수」, 오른쪽에 이 글(D-day).
   *  생일 · 153 레코드가 먼저. 꾸민 카드의 테두리 · 바탕 · 스티커는 그대로 두고 머리줄 칭호 자리만 띠로. 카드 높이 그대로 */
  rep?: string | null;
}

const BoxerLicenseCard = ({
  size = "hero",
  photo,
  name,
  branch,
  league,
  level,
  userId,
  issueDate,
  streakDays = 0,
  totalXp,
  xpToNext,
  promotion,
  isMaster = false,
  masterTitle,
  isLive = false,
  isFresh = false,
  elapsedMinutes,
  staff = null,
  pt = false,
  likes,
  liked = false,
  onLikeClick,
  likeBusy = false,
  onCardClick,
  onPromotionClick,
  onPhotoClick,
  photoBusy = false,
  photoBadge,
  birthday: birthdayProp = false,
  birthdayCongrats = 0,
  birthdayLine,
  record: recordProp = null,
  deco: decoProp = null,
  rep: repProp = null,
}: BoxerLicenseCardProps) => {
  // 지도진 카드에는 생일 연출을 하지 않는다 (회원 카드 전용)
  const birthday = birthdayProp && !staff;
  // 153 레코드 — 회원 카드, 생일이 아닐 때만
  const record = !staff && !birthday && recordProp ? recordProp : null;
  // 153 대표선수 띠 — 회원 카드, 생일 · 153 레코드가 아닐 때만
  const rep = !staff && !birthday && !record && repProp ? repProp : null;
  const bdayFooter =
    birthdayLine ??
    (birthdayCongrats > 0
      ? `축하 ${birthdayCongrats.toLocaleString("ko-KR")}개 · 앱에서 축하해 주세요!`
      : "오늘 생일이에요 · 앱에서 축하해 주세요!");
  // 💎 PT 프리미엄 — 회원 카드, 생일 · 153 레코드가 아닐 때
  const premium = pt && !staff && !birthday && !record;
  // 🎨 꾸미기 — 회원 카드, 생일 · 153 레코드가 아닐 때. 프리미엄 카드는 면 · 테두리를 바꾸지 않는다
  const deco = !staff && !birthday && !record ? resolveDeco(decoProp) : null;
  const decoFrame = deco && !premium ? deco.frame : null;
  const decoSkin = deco && !premium ? deco.skin : null;
  const decoSticker = deco ? deco.sticker : null;
  const decoTitle = deco ? deco.title : null;
  // 밝은 카드 위 글자색(프리미엄) / 검은 카드 위 글자색(그 밖)
  const tx = premium
    ? { strong: "text-[#14181d]", sub: "text-[#4b5560]", dim: "text-[#5a6370]", line: "border-black/10", track: "bg-black/10" }
    : { strong: "text-white", sub: "text-gray-400", dim: "text-gray-500", line: "border-white/10", track: "bg-black/40" };
  // 지도진 카드는 블랙 리그 모양 (2026-10-19 대표님: "코치님은 블랙으로")
  const rankKey = staff ? "black" : (league || "white").toLowerCase();
  const lic = licenseNumber(userId);
  const issuedFmt = formatIssueDate(issueDate);
  const rankLabelKR = isMaster ? "마스터" : RANK_LABELS_KR[rankKey] ?? rankKey;
  const rankLabelEN = isMaster ? (masterTitle || "MASTER") : (RANK_LABELS[rankKey] ?? rankKey.toUpperCase());
  const accentText = premium ? "text-[#3d4651]" : isMaster ? "text-yellow-300" : RANK_ACCENT_TEXT[rankKey] ?? "text-gray-300";
  const borderGrad = isMaster ? RANK_BORDER.black : RANK_BORDER[rankKey] ?? RANK_BORDER.white;
  const bgGrad = isMaster ? RANK_BG.black : RANK_BG[rankKey] ?? RANK_BG.white;
  // 막대 — promotion(승급 진행도)이 오면 그것, 아니면 예전 XP 막대.
  // 숫자는 한 자리 내림(2.96 → 2.9): 판정이 floor 라 "가득 찼는데 왜 안 올라가요" 를 만들지 않는다.
  const bar = promotion
    ? {
        show: promotion.target > 0,
        label: "승급 진행도",
        value: `${(Math.floor(promotion.current * 10) / 10).toLocaleString()} / ${promotion.target}회`,
        ratio: promotion.target > 0 ? promotion.current / promotion.target : 0,
      }
    : {
        show: totalXp !== undefined && xpToNext !== undefined && xpToNext > 0,
        label: "XP",
        value: `${(totalXp ?? 0).toLocaleString()} / ${(xpToNext ?? 0).toLocaleString()}`,
        ratio: xpToNext ? (totalXp ?? 0) / xpToNext : 0,
      };

  // ── 사이즈별 dimensions ──
  const calm = size === "hero" && !birthday;
  const cfg = (() => {
    switch (size) {
      case "hero":
        return {
          padding: "p-4",
          headerText: "text-micro",
          photoBox: "h-28 w-28",
          nameText: "text-title",
          ptBadge: "h-5 w-5",
          metaText: "text-label",
          rankBadge: "text-body px-2.5 py-1",
          levelText: "text-heading",
          licText: "text-micro",
          xpHeight: "h-2",
          showXp: true,
          showFooter: true,
          showIssued: true,
          showStreak: true,
        };
      case "spotlight":
        return {
          padding: "p-3",
          headerText: "text-micro",
          photoBox: "h-20 w-20",
          nameText: "text-heading",
          ptBadge: "h-4 w-4",
          metaText: "text-micro",
          rankBadge: "text-micro px-2 py-0.5",
          levelText: "text-body",
          licText: "text-micro",
          xpHeight: "h-1.5",
          showXp: false,
          showFooter: true,
          showIssued: false,
          showStreak: true,
        };
      case "compact":
        return {
          padding: "p-2",
          headerText: "text-micro",
          photoBox: "h-14 w-14",
          nameText: "text-label",
          ptBadge: "h-3 w-3",
          metaText: "text-micro",
          rankBadge: "text-micro px-1 py-0",
          levelText: "text-micro",
          licText: "text-micro",
          xpHeight: "h-1",
          showXp: false,
          showFooter: false,
          showIssued: false,
          showStreak: false,
        };
    }
  })();

  // 📺 라이브보드(TV) 카드는 늘 같은 그림으로 — 도는 빛 테두리·반짝이·흐르는 금빛을 멈춘다 (2026-10-26 대표님: "라이브보드 1번이 렉이 너무 심한데").
  //    TV(LG 웹OS 내장 브라우저)는 힘이 약해, 운동 중 카드 14장이 저마다 흐린 빛 테두리를 매 순간 다시 그리며 화면이 끊겼다(카드 테두리만 멈춰도 초당 그림 16 → 43장).
  //    모양·색은 그대로, 움직임만 뺀다. 앱(폰) 카드는 예전처럼 움직인다.
  const still = isLive;

  return (
    <motion.div
      layout={!still}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      whileTap={onCardClick ? { scale: 0.985 } : undefined}
      onClick={onCardClick}
      onKeyDown={
        onCardClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onCardClick();
              }
            }
          : undefined
      }
      role={onCardClick ? "button" : undefined}
      tabIndex={onCardClick ? 0 : undefined}
      aria-label={onCardClick ? `${name} 라이센스 — 눌러서 닉네임 바꾸기` : undefined}
      className={`relative w-full overflow-hidden rounded-2xl ${cfg.padding} ${
        onCardClick ? "cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary/70" : ""
      }`}
      style={{
        background: premium ? PREMIUM_FACE : `linear-gradient(135deg, hsla(0, 0%, 6%, 0.97) 0%, hsla(0, 0%, 10%, 0.95) 100%)`,
        boxShadow: birthday
          ? BIRTHDAY_GLOW
          : record
            ? RECORD_GLOW
            : isFresh
            ? "0 8px 24px hsla(160, 80%, 50%, 0.4), 0 0 0 2px hsla(160, 80%, 50%, 0.6)"
            : premium
              ? PREMIUM_GLOW
              : decoFrame?.glow
                ? decoFrame.glow
                : size === "hero"
                ? CALM_GLOW
                : CARD_GLOW[isMaster ? "black" : rankKey] ?? CARD_GLOW.white,
      }}
    >
      {/* ── 골드 트림 (얇은 외곽 그라디언트 라인) — 생일이면 흐르는 오로라 테두리 ── */}
      <div
        className={`absolute inset-0 rounded-2xl ${birthday ? "bday-aurora-ring" : record ? "record-gold-ring" : premium || decoFrame ? "" : `bg-gradient-to-br ${borderGrad} opacity-50`} ${still ? "still" : ""}`}
        style={{ padding: birthday || record || premium ? "2px" : decoFrame ? "2.5px" : "1.5px", ...(premium ? { background: PREMIUM_EDGE } : decoFrame?.edge ? { background: decoFrame.edge } : null), WebkitMask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)", WebkitMaskComposite: "xor", maskComposite: "exclude" }}
        aria-hidden="true"
      />

      {/* ── 배경 그라디언트 — 생일이면 오로라 빛이 은은하게 ── */}
      <div
        className={`absolute inset-[2px] rounded-2xl ${premium || decoSkin ? "" : `bg-gradient-to-br ${birthday ? "from-gray-900 via-emerald-950/50 to-violet-950/50" : bgGrad}`}`}
        style={premium ? { background: `${PREMIUM_GUILLOCHE}, ${PREMIUM_FACE}` } : decoSkin?.face ? { background: decoSkin.face } : undefined}
        aria-hidden="true"
      />
      {/* 💎 프리미엄 — 빛이 천천히 스친다(TV 는 멈춘 그림) */}
      {premium && <div className={`pt-premium-sheen pointer-events-none absolute inset-[2px] rounded-2xl ${still ? "still" : ""}`} aria-hidden="true" />}

      {/* ── 마스터 hologram 효과 (블랙 + 마스터만) ── */}
      {isMaster && (
        <motion.div
          animate={
            still
              ? undefined
              : {
                  background: [
                    "linear-gradient(45deg, transparent 30%, rgba(246,196,83,0.15) 50%, transparent 70%)",
                    "linear-gradient(45deg, transparent 60%, rgba(246,196,83,0.15) 80%, transparent 100%)",
                  ],
                }
          }
          transition={still ? undefined : { duration: 3, repeat: Infinity, ease: "linear" }}
          style={still ? { background: "linear-gradient(45deg, transparent 30%, rgba(246,196,83,0.15) 50%, transparent 70%)" } : undefined}
          className="absolute inset-[2px] rounded-2xl pointer-events-none"
          aria-hidden="true"
        />
      )}

      {/* ═══ 콘텐츠 ═══ */}
      <div className="relative">
        {/* ── Header — 라이센스 타이틀 + 번호 ──
            153 레코드면 머리줄 전체가 금빛 리본 '✦ 153 RECORD · 기록 이름' (위아래 여백을 음수로 맞춰 카드 키는 그대로) */}
        {record ? (
          // 줄 높이를 원래 머리줄(글자 크기 × 1.5)로 못박는다 — ✦ 같은 기호 글꼴이 줄을 0.8px 키우던 것을 막는다
          <div className={`relative mb-2 flex items-center justify-between gap-2 ${cfg.licText}`} style={{ height: "1.5em" }}>
            {/* 띠 바탕은 글줄 밖으로 3px 넓게 */}
            <span
              aria-hidden="true"
              className="absolute -inset-x-1.5 -inset-y-[3px] rounded-md"
              style={{ background: RECORD_BAND, boxShadow: "0 0 14px hsla(42, 100%, 55%, 0.45)" }}
            />
            <span className="relative whitespace-nowrap font-black uppercase leading-none tracking-[0.18em] text-[#2a1a00]">
              ✦ 153 RECORD
            </span>
            <span className={`relative min-w-0 truncate font-black leading-none text-[#2a1a00] ${cfg.metaText}`}>{record}</span>
          </div>
        ) : rep ? (
          // 🥊 153 대표선수 — 레코드 띠와 같은 자리 · 같은 높이, 색만 민트 → 금빛
          <div className={`relative mb-2 flex items-center justify-between gap-2 ${cfg.licText}`} style={{ height: "1.5em" }}>
            <span
              aria-hidden="true"
              className="absolute -inset-x-1.5 -inset-y-[3px] rounded-md"
              style={{ background: REP_BAND, boxShadow: "0 0 12px hsla(160, 80%, 55%, 0.35)" }}
            />
            <span className="relative whitespace-nowrap font-black leading-none tracking-[0.06em]" style={{ color: REP_INK }}>
              ✦ 153 대표선수
            </span>
            <span className={`relative min-w-0 truncate font-black leading-none ${cfg.metaText}`} style={{ color: REP_INK }}>
              {rep}
            </span>
          </div>
        ) : (
        <div className="mb-2 flex items-center justify-between">
          {/* 생일 — 왼쪽은 사진 위 케이크 자리라 비우고, 오른쪽(번호 자리)에 금빛 HAPPY BIRTHDAY */}
          <div className="flex items-center gap-1.5">
            {!birthday &&
              (premium ? (
                // 💎 샴페인 골드 각인 — 일반 머리줄 글자를 보이지 않게 깔아 자리(줄바꿈 · 높이)를 똑같이 잡고 그 위에 얹는다.
                //    TV 카드가 좁아 머리줄이 두 줄이 되는 너비에서도 일반 카드와 키가 같다.
                <span className={`relative inline-block font-black uppercase tracking-[0.2em] ${cfg.headerText}`}>
                  <span className="invisible" aria-hidden="true">
                    {isMaster ? "★ MASTER LICENSE" : "153 BOXER LICENSE"}
                  </span>
                  <span className={`absolute inset-0 flex items-start gap-1 ${PREMIUM_GOLD_TEXT}`}>
                    <svg viewBox="0 0 10 10" width="0.7em" height="0.7em" aria-hidden="true" className="mt-[0.4em] shrink-0">
                      <path d="M5 0 10 5 5 10 0 5Z" fill="currentColor" />
                    </svg>
                    {decoTitle?.text ?? "153 PREMIUM"}
                  </span>
                </span>
              ) : (
                decoTitle?.text && !staff ? (
                  // 🎨 칭호 — 원래 머리줄 글을 안 보이게 깔아 자리(줄바꿈 · 높이)를 그대로 잡고 그 위에 얹는다(TV 칸 높이가 카드마다 같게)
                  <span className={`relative inline-block font-black uppercase tracking-[0.2em] ${cfg.headerText}`}>
                    <span className="invisible" aria-hidden="true">
                      {isMaster ? "★ MASTER LICENSE" : "153 BOXER LICENSE"}
                    </span>
                    <span className={`absolute inset-0 truncate whitespace-nowrap ${decoTitle.textClass ?? accentText}`}>{decoTitle.text}</span>
                  </span>
                ) : (
                <span className={`font-black uppercase tracking-[0.2em] ${cfg.headerText} ${accentText}`}>
                  {staff ? "153 COACHING STAFF" : isMaster ? "★ MASTER LICENSE" : "153 BOXER LICENSE"}
                </span>
                )
              ))}
          </div>
          {birthday ? (
            // 번호와 같은 글자 크기 — 머리줄 높이가 그대로라 카드 키가 같다. 받은 축하가 있으면 앞에 🎉 N
            <span className="flex items-center gap-1.5">
              {birthdayCongrats > 0 && (
                <span className={`font-black tabular-nums text-amber-200 ${cfg.licText}`}>
                  🎉 {birthdayCongrats.toLocaleString("ko-KR")}
                </span>
              )}
              <span className={`bday-gold-text font-black uppercase tracking-[0.2em] ${cfg.licText} ${still ? "still" : ""}`}>
                ✦ HAPPY BIRTHDAY ✦
              </span>
            </span>
          ) : (
            <span className={`font-mono font-black ${cfg.licText} ${premium ? tx.dim : "text-gray-400"} tabular-nums`}>
              #{lic}
            </span>
          )}
        </div>
        )}

        {/* ── 본문: 사진 + 정보 (가로) ── */}
        <div className="flex items-start gap-3">
          {/* 사진 frame — onPhotoClick 이 오면 사진만 따로 버튼 (카드 클릭·눌림 효과로 번지지 않게 막는다) */}
          <div
            className={`relative flex-shrink-0 ${onPhotoClick ? "cursor-pointer rounded-xl transition-transform active:scale-95" : ""}`}
            role={onPhotoClick ? "button" : undefined}
            tabIndex={onPhotoClick ? 0 : undefined}
            aria-label={
              onPhotoClick
                ? photoBadge
                  ? `프로필 사진 올리기·바꾸기 (처음 올리면 챔피언 머니 ${photoBadge})`
                  : "프로필 사진 올리기·바꾸기"
                : undefined
            }
            aria-busy={onPhotoClick ? photoBusy : undefined}
            onPointerDown={onPhotoClick ? (e) => e.stopPropagation() : undefined}
            onClick={
              onPhotoClick
                ? (e) => {
                    e.stopPropagation();
                    if (!photoBusy) onPhotoClick();
                  }
                : undefined
            }
            onKeyDown={
              onPhotoClick
                ? (e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      e.stopPropagation();
                      if (!photoBusy) onPhotoClick();
                    }
                  }
                : undefined
            }
          >
            {/* 🎂 생일 — 사진 뒤로 오로라 빛무리가 천천히 돈다 (캐릭터 효과 '오로라'와 같은 그림) */}
            {birthday && (
              <img
                src={fxAurora}
                alt=""
                aria-hidden="true"
                draggable={false}
                className={`bday-halo pointer-events-none absolute left-1/2 top-1/2 max-w-none select-none ${still ? "still" : ""}`}
                style={{ width: "185%", height: "185%", marginLeft: "-92.5%", marginTop: "-92.5%", mixBlendMode: "screen", opacity: 0.95 }}
              />
            )}

            {/* 사진 frame + 회전 aurora ring (리그별 강도) */}
            <div
              className={`${cfg.photoBox} relative flex items-center justify-center rounded-xl ${premium ? "overflow-hidden shadow-[0_2px_8px_rgba(20,24,29,0.28)]" : ""}`}
            >
              {/* 외곽 회전 aurora — 리그별 conic-gradient (등급↑ 빠르게). 생일이면 오로라 색 */}
              <motion.div
                animate={still || calm ? undefined : { rotate: 360 }}
                transition={
                  still || calm
                    ? undefined
                    : {
                        duration: birthday ? 5 : AURORA_SPEED[isMaster ? "black" : rankKey] ?? AURORA_SPEED.white,
                        repeat: Infinity,
                        ease: "linear",
                      }
                }
                className="absolute inset-0 rounded-xl"
                style={{
                  background: calm
                    ? CALM_RING[isMaster ? "black" : rankKey] ?? CALM_RING.white
                    : birthday ? BIRTHDAY_RING : AURORA_RING[isMaster ? "black" : rankKey] ?? AURORA_RING.white,
                  filter: calm ? undefined : "blur(3px)",
                }}
                aria-hidden="true"
              />

              {/* 안쪽 어두운 padding 영역 (사진 외곽 ring 효과 만들기 위해) */}
              <div className="absolute inset-[3px] rounded-[10px] bg-gradient-to-br from-gray-900 to-black" />

              {/* 펄스 글로우 (블랙/마스터 추가 화려) */}
              {!calm && (rankKey === "black" || isMaster) && (
                <motion.div
                  animate={still ? undefined : { opacity: [0.4, 0.95, 0.4] }}
                  transition={still ? undefined : { duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
                  className="absolute inset-[3px] rounded-[10px] pointer-events-none"
                  style={{
                    boxShadow: "inset 0 0 30px hsla(42, 95%, 60%, 0.5), inset 0 0 60px hsla(280, 70%, 55%, 0.3)",
                    ...(still ? { opacity: 0.7 } : null),
                  }}
                  aria-hidden="true"
                />
              )}

              {/* ★ 별 입자 (블루 이상 — 등급↑ 별 더 많음) */}
              {(rankKey === "blue" || rankKey === "red" || rankKey === "black" || isMaster) && (
                <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-xl" aria-hidden="true">
                  {[...Array(rankKey === "black" || isMaster ? 8 : rankKey === "red" ? 5 : 3)].map((_, i) => (
                    <motion.span
                      key={i}
                      className="absolute"
                      style={{
                        left: `${(i * 37) % 90 + 5}%`,
                        top: `${(i * 53) % 85 + 5}%`,
                        fontSize: "8px",
                        color: rankKey === "black" || isMaster ? "#F6C453" : rankKey === "red" ? "#FFB347" : "#A5D8FF",
                        // TV 는 반짝이지 않고 은은하게 떠 있는 별 (위 still 설명)
                        ...(still ? { opacity: i % 2 ? 0.45 : 0.8 } : null),
                      }}
                      animate={
                        still
                          ? undefined
                          : {
                              opacity: [0, 1, 0],
                              scale: [0.5, 1.3, 0.5],
                            }
                      }
                      transition={
                        still
                          ? undefined
                          : {
                              duration: 1.6 + (i % 3) * 0.4,
                              repeat: Infinity,
                              delay: i * 0.25,
                              ease: "easeInOut",
                            }
                      }
                    >
                      ✦
                    </motion.span>
                  ))}
                </div>
              )}

              {/* 사진/캐릭터 (z-index 위) */}
              <div className="relative z-10 flex items-center justify-center w-full h-full overflow-hidden rounded-[10px]">
                {photo}
              </div>

              {/* "153" 워터마크 (대각선) — hero 만 표시 */}
              {size === "hero" && (
                <span
                  className="pointer-events-none absolute z-20 -bottom-1 -right-1 font-black opacity-15"
                  style={{
                    fontSize: "48px",
                    color: "#fff",
                    transform: "rotate(-15deg)",
                  }}
                  aria-hidden="true"
                >
                  153
                </span>
              )}
            </div>

            {/* 올리는 중 — 사진 위를 어둡게 덮고 돈다 */}
            {onPhotoClick && photoBusy && (
              <div className="absolute inset-[3px] z-30 flex items-center justify-center rounded-[10px] bg-black/55" aria-hidden="true">
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-white/90 border-t-transparent" />
              </div>
            )}
            {/* 카메라 표시 — 누르면 사진을 바꿀 수 있다는 신호 (내정보 사진의 카메라 버튼과 같은 모양) */}
            {onPhotoClick && !photoBusy && (
              <span
                className="pointer-events-none absolute -bottom-1.5 -right-1.5 z-30 flex h-7 w-7 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md ring-2 ring-black/70"
                aria-hidden="true"
              >
                <Camera className="h-3.5 w-3.5" />
              </span>
            )}

            {/* 처음 올리면 받는 보상 — 금색 알약 (보상은 금색 · 브랜드 규칙) */}
            {onPhotoClick && !photoBusy && photoBadge && (
              <span
                className="pointer-events-none absolute -top-2 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-full bg-reward px-2 py-0.5 text-micro font-black text-reward-foreground shadow-md ring-2 ring-black/60"
                aria-hidden="true"
              >
                🎁 {photoBadge}
              </span>
            )}

            {/* 🎨 꾸미기 스티커 — 사진 오른쪽 위 모서리 (153 입체 아이콘 · 멈춘 그림) */}
            {decoSticker && stickerSrc(decoSticker) && (
              <img
                src={stickerSrc(decoSticker)!}
                alt=""
                aria-hidden="true"
                draggable={false}
                loading="lazy"
                className={`pointer-events-none absolute z-30 select-none object-contain ${
                  size === "hero" ? "-right-3 -top-3 h-10 w-10" : size === "spotlight" ? "-right-2.5 -top-2.5 h-8 w-8" : "-right-2 -top-2 h-6 w-6"
                }`}
                style={{ filter: "drop-shadow(0 2px 3px rgba(0,0,0,0.55))" }}
              />
            )}

            {/* 🎂 생일 케이크 — 사진 오른쪽 위 모서리에 살짝 흔들리며 */}
            {birthday && (
              <img
                src={birthdayCake}
                alt="오늘 생일"
                draggable={false}
                className="bday-bob pointer-events-none absolute -right-3 -top-3.5 z-30 w-[58%] select-none"
                style={{ filter: "drop-shadow(0 2px 6px rgba(0,0,0,0.6))" }}
              />
            )}

            {/* LIVE 인디케이터 (라이브보드 활동중) */}
            {isLive && (
              <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-emerald-500 px-2 py-0.5 text-micro font-black text-white shadow-lg whitespace-nowrap">
                ● LIVE
              </span>
            )}
            {/* NEW 인디케이터 */}
            {isFresh && !isLive && (
              <span className="absolute -top-1 left-1/2 -translate-x-1/2 rounded-full bg-emerald-500 px-2 py-0.5 text-micro font-black text-white shadow-lg whitespace-nowrap">
                ✨ NEW
              </span>
            )}
          </div>

          {/* 정보 영역 */}
          <div className="flex-1 min-w-0">
            {/* 이름은 길면 말줄임, 리그 버튼은 항상 보인다 */}
            <div className="flex min-w-0 items-center gap-1">
              <p className={`min-w-0 truncate font-black ${tx.strong} ${cfg.nameText}`}>
                {name}
              </p>
              {/* 리그 버튼 (2026-10-15 대표님) — 모든 회원, 색 = 내 리그 (화이트·블루·레드·골드). PT 전용 배지는 없앰.
                  지도진(코치님)은 '챔피언' 표기라 버튼 없음 */}
              {/* 생일이면 황금 버튼 (2026-10-16 대표님) — 리그는 아래 'WHITE · 방패 · Lv' 줄에 그대로 보인다 */}
              {!staff && (
                <NameBadge
                  league={rankKey}
                  birthday={birthday}
                  className={`${cfg.ptBadge} shrink-0 ${premium ? "drop-shadow-[0_1px_1px_rgba(20,24,29,0.5)]" : ""}`}
                  glow={!premium && (size === "hero" || birthday)}
                />
              )}
              {/* 대회 메달 — 리그 버튼 다음 자리 (2026-10-16 대표님: "이름 옆 버튼, 메달은 그 옆") */}
              <MedalMark userId={userId} className={cfg.nameText} />
              {onCardClick && <PenLine className={`ml-0.5 h-3.5 w-3.5 shrink-0 ${premium ? "text-black/35" : "text-white/40"}`} aria-hidden="true" />}
            </div>
            {branch && size !== "compact" && (
              <p className={`mt-0.5 truncate ${tx.sub} ${cfg.metaText}`}>
                {branch}
              </p>
            )}

            {/* 리그 + 레벨 라인 — 지도진은 BLACK · Lv.77 (2026-09-23 챔피언 → 2026-10-19 블랙, 대표님 지시, 화면 전용) */}
            {staff ? (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className={`rounded-md font-black uppercase tracking-wider bg-gray-900 text-yellow-400 border border-yellow-600 ${cfg.rankBadge}`}>
                  BLACK
                </span>
                <LeagueBadge league="black" className={`${cfg.ptBadge} shrink-0`} />
                <span className={`font-black text-white ${cfg.levelText}`}>Lv.{STAFF_CHAMPION_LEVEL} · {staff.title}</span>
              </div>
            ) : (
            // TV 카드는 'WHITE · 방패 · Lv.10' 을 한 줄로 — 줄이 넘어가면 카드마다 키가 달라졌다 (2026-10-15 대표님)
            <div className={`mt-1.5 flex items-center gap-1.5 ${isLive ? "flex-nowrap whitespace-nowrap" : "flex-wrap"}`}>
              <span
                className={`shrink-0 rounded-md font-black uppercase tracking-wider ${cfg.rankBadge} ${
                  isMaster
                    ? "bg-yellow-500 text-gray-900"
                    : rankKey === "blue"
                      ? "bg-blue-500 text-white"
                      : rankKey === "red"
                        ? "bg-red-500 text-white"
                        : rankKey === "black"
                          ? "bg-gray-900 text-yellow-400 border border-yellow-600"
                          : premium
                            ? "bg-white text-gray-900 ring-1 ring-inset ring-gray-400/70"
                            : "bg-gray-300 text-gray-900"
                }`}
              >
                {isMaster && <Crown className="inline h-3 w-3 -mt-0.5 mr-0.5" />}
                {rankLabelEN}
              </span>
              {/* 리그 방패 — 'WHITE / 방패 / Lv.10' 줄 (2026-10-15 대표님) */}
              <LeagueBadge league={rankKey} className={`${cfg.ptBadge} shrink-0 ${premium ? "drop-shadow-[0_1px_1px_rgba(20,24,29,0.5)]" : ""}`} />
              <span className={`font-black ${tx.strong} ${cfg.levelText}`}>
                {/* 누적 레벨 표시 — 마스터 트랙의 전체 레벨(>10)은 그대로, 블랙 10 은 40 */}
                Lv.{toGlobalLevel(rankKey, level)}
              </span>
            </div>
            )}

            {/* 메타 정보 (출석일 / 운동시간) — 지도진은 출석일을 세지 않는다 */}
            {!staff && (cfg.showStreak || elapsedMinutes !== undefined) && size !== "compact" && (
              <div className={`mt-2 flex flex-wrap items-center gap-2 ${cfg.metaText}`}>
                {streakDays > 0 && cfg.showStreak && (
                  <span className={`inline-flex items-center gap-1 ${premium ? "text-orange-700" : "text-orange-300"}`}>
                    <CalendarCheck className="h-3 w-3" />
                    <span className="number-font tabular-nums font-black">
                      출석 {streakDays}일
                    </span>
                  </span>
                )}
                {elapsedMinutes !== undefined && (
                  <span className={`inline-flex items-center gap-1 ${premium ? "text-emerald-700" : "text-emerald-300"}`}>
                    <span className="number-font tabular-nums font-black">
                      {elapsedMinutes}분 운동중
                    </span>
                  </span>
                )}
              </div>
            )}

            {/* 발급일 (hero 만) */}
            {cfg.showIssued && (
              <p className={`mt-1.5 ${cfg.licText} font-mono ${tx.dim}`}>
                ISSUED {issuedFmt}
              </p>
            )}
          </div>
        </div>

        {/* ── 승급 진행도 막대 (hero 만) ── promotion 이 오면 그것, 아니면 예전 XP 막대. 지도진은 없음.
             onPromotionClick 이 오면 막대 영역이 버튼 — 누르면 랭크업 로드맵 (하단 탭 대체, 2026-10-10) */}
        {!staff && cfg.showXp && (bar.show) && (
          <div
            className={`mt-3 ${onPromotionClick ? `-m-1.5 cursor-pointer rounded-lg p-1.5 transition-colors ${premium ? "hover:bg-black/5 active:bg-black/10" : "hover:bg-white/5 active:bg-white/10"}` : ""}`}
            role={onPromotionClick ? "button" : undefined}
            tabIndex={onPromotionClick ? 0 : undefined}
            aria-label={onPromotionClick ? "승급 진행도 — 눌러서 랭크업 로드맵 보기" : undefined}
            onClick={
              onPromotionClick
                ? (e) => {
                    e.stopPropagation();
                    onPromotionClick();
                  }
                : undefined
            }
            onKeyDown={
              onPromotionClick
                ? (e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      e.stopPropagation();
                      onPromotionClick();
                    }
                  }
                : undefined
            }
          >
            <div className={`flex items-center justify-between text-micro ${accentText} mb-1`}>
              <span className="font-black uppercase tracking-wider">
                {bar.label}
                {onPromotionClick && <span className="ml-1.5 font-bold normal-case opacity-80">랭크업 →</span>}
              </span>
              <span className="font-mono font-black tabular-nums">{bar.value}</span>
            </div>
            <div className={`overflow-hidden rounded-full ${tx.track} ${cfg.xpHeight}`}>
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${Math.min(100, bar.ratio * 100)}%` }}
                transition={{ duration: 1, ease: "easeOut" }}
                className={`h-full ${
                  premium
                    ? "bg-primary" // 💎 153 민트 한 줄
                    : isMaster
                    ? "bg-gradient-to-r from-yellow-400 to-orange-400"
                    : rankKey === "blue"
                      ? "bg-gradient-to-r from-blue-400 to-cyan-300"
                      : rankKey === "red"
                        ? "bg-gradient-to-r from-red-400 to-orange-400"
                        : rankKey === "black"
                          ? "bg-gradient-to-r from-yellow-400 to-yellow-500"
                          : "bg-gradient-to-r from-gray-200 to-gray-400"
                }`}
              />
            </div>
            {promotion?.hint && (
              <div className={`mt-1 flex items-center justify-between gap-2 text-micro ${accentText} opacity-80`}>
                <span className="min-w-0 flex-1 truncate">{promotion.hint}</span>
                {totalXp !== undefined && (
                  <span className="shrink-0 font-mono tabular-nums">XP {totalXp.toLocaleString()}</span>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── Footer — 153 OFFICIAL 마크 ── */}
        {cfg.showFooter && (
          <div className={`mt-3 flex items-center justify-between border-t ${tx.line} pt-2`}>
            {birthday ? (
              // 생일 — 다른 회원님들께 축하를 부탁하는 한 줄 (같은 높이: 이모지 text-body 한 칸)
              <div className="flex min-w-0 items-center gap-1">
                <span className="text-body">🎉</span>
                <span className={`truncate font-black text-amber-200 ${cfg.metaText}`}>{bdayFooter}</span>
              </div>
            ) : (
              <div className="flex items-center gap-1">
                <span className="text-body">🥊</span>
                {premium ? (
                  // 💎 일반 발 줄 글자('MY BOXER 153')를 보이지 않게 깔아 자리를 똑같이 잡고 그 위에 얹는다(카드 키 그대로)
                  <span className={`relative font-black uppercase tracking-[0.2em] ${cfg.headerText}`}>
                    <span className="invisible" aria-hidden="true">
                      MY BOXER 153
                    </span>
                    <span className={`absolute left-0 top-0 whitespace-nowrap tracking-[0.08em] ${PREMIUM_GOLD_TEXT}`}>PERSONAL TRAINING</span>
                  </span>
                ) : (
                  <span className={`font-black uppercase tracking-[0.2em] ${cfg.headerText} ${accentText}`}>MY BOXER 153</span>
                )}
              </div>
            )}
            {likes !== undefined ? (
              // 하트 알약 — 카드 누르기(닉네임 바꾸기)와 겹치지 않게 이벤트를 여기서 멈춘다
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onLikeClick?.();
                }}
                onKeyDown={(e) => e.stopPropagation()}
                disabled={!onLikeClick || likeBusy}
                aria-pressed={onLikeClick ? liked : undefined}
                aria-label={liked ? `하트 ${likes}개 · 내가 하트를 보냈어요` : `받은 하트 ${likes}개`}
                className={`-my-1.5 inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 transition-transform active:scale-95 disabled:cursor-default ${
                  liked ? "bg-[#F5C542] text-[#1A1206]" : premium ? "bg-black/5 text-[#14181d] ring-1 ring-inset ring-black/10" : "bg-white/10 text-white ring-1 ring-inset ring-white/15"
                }`}
              >
                <Heart
                  className={`h-3.5 w-3.5 ${liked ? "fill-current" : premium ? "fill-[#c8962a]/30 text-[#a8791c]" : "fill-[#F5C542]/25 text-[#F5C542]"} ${likeBusy ? "animate-pulse" : ""}`}
                  aria-hidden="true"
                />
                <span className="text-label font-black tabular-nums">{likes.toLocaleString("ko-KR")}</span>
              </button>
            ) : birthday ? null : (
              // 생일이면 축하 문구가 길어 이 자리를 비워 준다
              // 프리미엄은 발 줄 글자가 길어 이 자리를 비운다(자리는 그대로 — 카드 키가 같게)
              <span className={`font-mono ${cfg.licText} ${tx.dim} uppercase ${premium ? "invisible" : ""}`}>
                · OFFICIAL ·
              </span>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
};

export default BoxerLicenseCard;
