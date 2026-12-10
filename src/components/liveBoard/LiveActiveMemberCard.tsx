/**
 * 153 — 라이브보드 활동 중 회원 카드 (체육관 모니터용).
 *
 * v3: 프로복서 라이센스 카드 디자인 (BoxerLicenseCard wrapper).
 *
 * 동일한 외부 props 유지 (member, elapsedMinutes, size, showForceExit, onForceExit, isFresh).
 * 내부 렌더링은 BoxerLicenseCard 로 통일 — 홈 hero 와 디자인 언어 일치.
 *
 * 사이즈 매핑:
 *   · spotlight  → BoxerLicenseCard size="spotlight"
 *   · medium     → BoxerLicenseCard size="spotlight" (조금 작게 padding 조정)
 *   · compact    → BoxerLicenseCard size="compact"
 */

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { X } from "lucide-react";

import CharacterSprite from "@/components/CharacterSprite";
import BoxerLicenseCard, { type LicenseSize } from "@/components/license/BoxerLicenseCard";
import { useTvLite } from "@/lib/tvLite";
import type { CardDecoStyle } from "@/lib/cardDeco";

export interface LiveActiveMember {
  id: string;
  user_id: string;
  name: string;
  league: string;
  level: number;
  startedAt: number;
  avatar_url?: string | null;
  /** 회원이 설정한 캐릭터 preset (member_character_assignments → character_presets.parts_json) */
  partsJson?: { style?: string; customization?: Record<string, unknown> } | null;
  /** PT 회원 — 이름 옆 파란 배지 (앱 라이선스 카드와 같다). TV 는 get_live_board_pt_members 로 받는다 (2026-10-14) */
  pt?: boolean;
  /** 🎂 오늘 생일 — 오로라·황금 버튼·HAPPY BIRTHDAY. TV 는 get_live_board_birthdays 로 받는다 (2026-10-16) */
  birthday?: boolean;
  /** 앱에서 받은 생일 축하 수 — 카드에 🎉 N */
  birthdayCongrats?: number;
  /** 153 레코드 '최초' 기록 이름들 — 금빛 카드 + 기록 이름 (2026-10-19) */
  records?: string[];
  /** 🎨 회원이 꾸민 카드(테두리 · 바탕 · 스티커 · 칭호) — TV 는 board_card_deco 로 받는다 (2026-11-21) */
  deco?: CardDecoStyle | null;
  /** 🥊 153 대표선수 띠 글(D-day) — TV 는 board_team153 로 받는다 (2026-12-10 · 문서 86) */
  team153?: string | null;
}

export type LiveCardSize = "spotlight" | "medium" | "compact";

export interface LiveActiveMemberCardProps {
  member: LiveActiveMember;
  /** "분" 단위 운동 시간 — LiveBoardPage 가 currentTime 으로 계산 */
  elapsedMinutes: number;
  /** 카드 사이즈 — 인원수에 따라 자동 결정 */
  size?: LiveCardSize;
  /** super_admin/branch_manager 만 보임 */
  showForceExit?: boolean;
  onForceExit?: () => void;
  /** "방금 입실" 글로우 강조 (5분 이내) */
  isFresh?: boolean;
  /** 작은 카드여도 퇴장 버튼 허용 — 자동 크기 그리드가 카드를 크게 키웠을 때 (2026-10-16) */
  exitOnCompact?: boolean;
}

/** 라이브 카드 photo 우선순위: avatar_url(사진) > 회원 설정 캐릭터(CharacterSprite) > 이니셜 */
const PhotoSlot = ({
  member,
  size,
}: {
  member: LiveActiveMember;
  size: LicenseSize;
}) => {
  // 사진을 못 불러오면(지워진 파일 등) 깨진 그림 대신 캐릭터·이니셜로 (2026-10-14)
  // 한 번 실패해도(TV 와이파이 끊김 등) 30초 뒤 다시 시도한다 — 예전엔 20분 새로고침까지 이니셜로 남았다 (2026-10-15)
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!failedUrl) return;
    const t = window.setTimeout(() => setFailedUrl(null), 30_000);
    return () => window.clearTimeout(t);
  }, [failedUrl]);
  const rankKey = (member.league ?? "white").toLowerCase();
  const spriteSize: "xs" | "sm" | "md" = size === "compact" ? "xs" : size === "spotlight" ? "md" : "sm";

  // 1순위 — 본인이 업로드한 사진
  if (member.avatar_url && member.avatar_url !== failedUrl) {
    const url = member.avatar_url;
    return (
      <img
        src={url}
        alt={member.name}
        className="h-full w-full object-cover"
        onError={() => setFailedUrl(url)}
      />
    );
  }

  // 2순위 — 캐릭터 스튜디오에서 설정한 캐릭터
  if (member.partsJson) {
    return (
      <CharacterSprite
        partsJson={member.partsJson}
        size={spriteSize}
        league={rankKey as "white" | "blue" | "red" | "black"}
        level={member.level}
        animate={false}
      />
    );
  }

  // 3순위 — 이니셜 fallback (리그 색 그라디언트)
  const fallbackBg =
    rankKey === "blue"
      ? "linear-gradient(135deg, hsl(215, 100%, 35%) 0%, hsl(215, 100%, 18%) 100%)"
      : rankKey === "red"
        ? "linear-gradient(135deg, hsl(0, 84%, 35%) 0%, hsl(0, 84%, 18%) 100%)"
        : rankKey === "black"
          ? "linear-gradient(135deg, hsl(42, 60%, 22%) 0%, hsl(0, 0%, 8%) 100%)"
          : "linear-gradient(135deg, hsl(220, 14%, 35%) 0%, hsl(220, 14%, 22%) 100%)";

  return (
    <div
      className="flex h-full w-full items-center justify-center font-black text-white"
      style={{ background: fallbackBg, fontSize: size === "compact" ? "1rem" : size === "spotlight" ? "2.5rem" : "1.5rem" }}
    >
      {member.name.charAt(0)}
    </div>
  );
};

const LiveActiveMemberCard = ({
  member,
  elapsedMinutes,
  size = "spotlight",
  showForceExit,
  onForceExit,
  isFresh,
  exitOnCompact,
}: LiveActiveMemberCardProps) => {
  // medium → spotlight 로 매핑 (라이센스 카드의 size 와 일치)
  const licenseSize: LicenseSize = size === "compact" ? "compact" : "spotlight";
  // 📺 가볍게면 움직이는 칸(layout 은 다시 그릴 때마다 모든 카드 자리를 잰다) 대신 그냥 칸 (2026-11-21)
  const lite = useTvLite();
  const Wrap = lite ? "div" : motion.div;
  const motionProps = lite
    ? {}
    : {
        layout: true,
        initial: { opacity: 0, scale: 0.92, y: 16 },
        animate: { opacity: 1, scale: 1, y: 0 },
        exit: { opacity: 0, scale: 0.85, y: -8 },
        transition: { type: "spring" as const, damping: 18, stiffness: 220 },
      };

  return (
    <Wrap {...motionProps} className="relative group">
      {/* Force exit 버튼 — 라이센스 카드 위 hover 시 노출 */}
      {showForceExit && onForceExit && (size !== "compact" || exitOnCompact) && (
        <button
          onClick={onForceExit}
          className="absolute right-2 top-2 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-red-600/40 text-red-100 opacity-0 transition-opacity hover:bg-red-600/70 group-hover:opacity-100"
          title={`${member.name} 퇴장`}
          aria-label="퇴장"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}

      <BoxerLicenseCard
        size={licenseSize}
        photo={<PhotoSlot member={member} size={licenseSize} />}
        name={member.name}
        league={member.league}
        level={member.level}
        userId={member.user_id}
        isLive
        pt={member.pt === true}
        birthday={member.birthday === true}
        birthdayCongrats={member.birthdayCongrats ?? 0}
        record={member.records?.length ? member.records.join(" · ") : null}
        isFresh={isFresh}
        elapsedMinutes={elapsedMinutes}
        deco={member.deco ?? null}
        rep={member.team153 ?? null}
      />
    </Wrap>
  );
};

export default LiveActiveMemberCard;
