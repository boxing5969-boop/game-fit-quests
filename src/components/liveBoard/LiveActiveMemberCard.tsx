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
import MedalMark from "@/components/MedalMark";
import BoxerLicenseCard, { type LicenseSize } from "@/components/license/BoxerLicenseCard";
import { useTvLite } from "@/lib/tvLite";
import { resolveDeco, stickerSrc, type CardDecoStyle } from "@/lib/cardDeco";
import { RANK_LABELS, toGlobalLevel } from "@/lib/rankLabels";
import birthdayCake from "@/assets/birthday/cake.webp";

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

/** tile · row = 153 ARENA 라이브보드(2026-12-21) — tile 은 400×148 카드, row 는 카드가 너무 작아질 때(25명 안팎부터) 420×60 한 줄 */
export type LiveCardSize = "spotlight" | "medium" | "compact" | "tile" | "row";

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
  arena = false,
}: {
  member: LiveActiveMember;
  size: LicenseSize;
  /** 153 ARENA 타일 — 사진 · 캐릭터가 없을 때 이니셜을 차분하게(어두운 바탕 + 리그 색 글자 · 2026-12-21) */
  arena?: boolean;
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

  // 3순위 — 이니셜 fallback
  if (arena) {
    const ink = rankKey === "blue" ? "#8DB8FF" : rankKey === "red" ? "#FF9A9D" : rankKey === "black" ? "#F5C453" : "#C9D1D6";
    return (
      <div
        className="flex h-full w-full items-center justify-center font-bold"
        style={{ background: "linear-gradient(160deg, #222a35 0%, #151a21 100%)", color: ink, fontSize: size === "compact" ? "1.3rem" : "2.5rem" }}
      >
        {member.name.charAt(0)}
      </div>
    );
  }
  // (라이선스 카드) 리그 색 그라디언트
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

/* ═══════════════════ 153 ARENA 타일 (2026-12-21 대표님 「최고성능으로 최고의 디자인」 · 문서 15) ═══════════════════
 * 라이브보드 「ON THE FLOOR」 — 모든 회원이 같은 문법 하나: 사진·캐릭터 → 이름 → 리그·레벨 → 운동한 분.
 *   · 리그 색은 왼쪽 막대로만(글자·바탕을 칠하지 않는다) · 강조색은 민트(지금 · 새 입장) · 금색(기록) 두 개뿐.
 *   · 상태 테두리: 생일(오로라) > 153 레코드(금색) > 회원이 꾸민 테두리 > 새 입장 5분(민트) > PT(은색) > 기본(가는 선).
 *   · 회원이 꾸민 카드(테두리 · 바탕 · 스티커 · 칭호)는 그대로 보인다 — 2026-11-21 「꾸민 프로필 카드는 사이니지에 뜨게」.
 *     생일 · 153 레코드는 그 모양이 먼저(라이선스 카드와 같은 규칙).
 *   · 흐르는 빛 없음(still) · 흐림 없음 — TV(LG 웹OS)가 매 순간 다시 칠하지 않게.
 *   · 기본 크기로 그리고 LiveCompactGrid 가 같은 비율로 키우고 줄인다(zoom). */
const ARENA_BAR: Record<string, string> = { white: "#C9D1D6", blue: "#3B82F6", red: "#E5484D", black: "#F5C453" };
const ARENA_FACE = "#0F1318";
const FRESH_EDGE = "linear-gradient(135deg, #3fe8c0 0%, rgba(63,232,192,0.45) 55%, rgba(63,232,192,0.2) 100%)";
const PT_EDGE = "linear-gradient(135deg, #eef1f4 0%, #8d97a3 45%, #dfe4ea 70%, #7c8693 100%)";

/** 운동한 분 — 120분을 넘으면 '120+'(퇴장을 안 찍은 기록일 수 있다 · 예전 보드와 같은 기준) */
const minutesText = (m: number) => (m > 120 ? "120+" : String(Math.max(0, m)));

interface ArenaLook {
  ringClass: string;
  ringStyle: React.CSSProperties;
  pad: number;
  face: string;
  glow?: string;
  stickerUrl: string | null;
  titleText: string | null;
  titleClass: string;
}

const arenaLook = (member: LiveActiveMember, isFresh: boolean): ArenaLook => {
  const birthday = member.birthday === true;
  const record = !!member.records?.length;
  const deco = !birthday && !record ? resolveDeco(member.deco ?? null) : null;
  const frame = deco?.frame ?? null;
  const skin = deco?.skin ?? null;
  const ringClass = birthday ? "bday-aurora-ring still" : record ? "record-gold-ring still" : "";
  const ringStyle: React.CSSProperties = birthday || record
    ? {}
    : { background: frame?.edge ?? (isFresh ? FRESH_EDGE : member.pt ? PT_EDGE : "rgba(255,255,255,0.09)") };
  const pad = birthday || record || frame || isFresh || member.pt ? 2 : 1;
  // 색 빛은 반드시 불투명한 바탕 위에 — 투명하면 뒤의 테두리 그라디언트가 카드 전체에 비친다
  const face = skin?.face
    ?? (isFresh
      ? `linear-gradient(135deg, rgba(63,232,192,0.16) 0%, rgba(63,232,192,0) 58%), ${ARENA_FACE}`
      : record
        ? `linear-gradient(135deg, rgba(245,196,83,0.15) 0%, rgba(245,196,83,0) 58%), ${ARENA_FACE}`
        : birthday
          ? `linear-gradient(135deg, rgba(52,245,197,0.13) 0%, rgba(244,114,182,0.08) 45%, rgba(15,19,24,0) 80%), ${ARENA_FACE}`
          : ARENA_FACE);
  return {
    ringClass,
    ringStyle,
    pad,
    face,
    glow: frame?.glow,
    stickerUrl: deco?.sticker ? stickerSrc(deco.sticker) : null,
    titleText: deco?.title?.text ?? null,
    titleClass: deco?.title?.textClass ?? "text-white/60",
  };
};

/** 상태 표시 — NEW · PT · ★ 기록 · 대표선수 · 🎉 축하 수 */
const ArenaFlags = ({ member, isFresh, dense = false }: { member: LiveActiveMember; isFresh: boolean; dense?: boolean }) => {
  const chip = dense ? "px-1.5 py-px text-[13px]" : "px-2 py-0.5 text-[15px]";
  return (
    <>
      {isFresh && <span className={`tv-label shrink-0 rounded-md bg-[#3fe8c0] text-[#06080b] ${chip}`}>NEW</span>}
      {member.records?.length ? <span className={`shrink-0 rounded-md bg-[#f5c453] font-black text-[#1a1405] ${chip}`}>★ 기록</span> : null}
      {member.team153 ? <span className={`shrink-0 rounded-md border border-[#3fe8c0]/60 font-black text-[#3fe8c0] ${chip}`}>대표선수</span> : null}
      {member.pt && !dense ? <span className={`tv-label shrink-0 rounded-md border border-white/35 bg-white/10 text-white/85 ${chip}`}>PT</span> : null}
      {member.birthday && (member.birthdayCongrats ?? 0) > 0 && !dense ? (
        <span className={`shrink-0 rounded-md bg-amber-400/20 font-black tabular-nums text-amber-200 ${chip}`}>🎉 {member.birthdayCongrats}</span>
      ) : null}
    </>
  );
};

/** 카드형 — 400×148 (카드 이름이 26px 아래로 작아지기 전까지 · 1920×1080 에서 24명 안팎) */
const ArenaTile = ({ member, elapsedMinutes, isFresh }: { member: LiveActiveMember; elapsedMinutes: number; isFresh: boolean }) => {
  const look = arenaLook(member, isFresh);
  const lg = (member.league ?? "white").toLowerCase();
  return (
    <div className={`relative rounded-[20px] ${look.ringClass}`} style={{ padding: look.pad, boxShadow: look.glow, ...look.ringStyle }}>
      <div
        className="relative flex items-center gap-5 overflow-hidden rounded-[18px] pl-7 pr-6"
        style={{ background: look.face, height: 148 - look.pad * 2, boxShadow: "inset 0 1px 0 rgba(255,255,255,0.05)" }}
      >
        <span aria-hidden className="absolute bottom-5 left-0 top-5 w-[5px] rounded-r" style={{ background: ARENA_BAR[lg] ?? ARENA_BAR.white }} />
        <div className="relative shrink-0">
          <div className="h-24 w-24 overflow-hidden rounded-2xl bg-[#1a2029] ring-1 ring-white/10">
            <PhotoSlot member={member} size="spotlight" arena />
          </div>
          {look.stickerUrl && (
            <img src={look.stickerUrl} alt="" draggable={false} className="pointer-events-none absolute -bottom-2 -right-2 h-10 w-10 select-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          {look.titleText && <p className={`truncate text-[17px] font-bold leading-tight ${look.titleClass}`}>{look.titleText}</p>}
          <p className="flex min-w-0 items-center gap-1.5 text-[36px] font-extrabold leading-tight tracking-[-0.02em] text-white">
            <span className="truncate">{member.name}</span>
            <MedalMark animated userId={member.user_id} className="shrink-0 text-[26px]" />
            {member.birthday && <img src={birthdayCake} alt="오늘 생일" draggable={false} className="h-9 w-9 shrink-0 select-none" />}
          </p>
          <div className="mt-1.5 flex min-w-0 items-center gap-2 whitespace-nowrap text-[20px] font-semibold text-white/60">
            <ArenaFlags member={member} isFresh={isFresh} />
            <span>{RANK_LABELS[lg] ?? lg}</span>
            <span className="tv-num text-[26px] font-bold text-white">LV.{toGlobalLevel(lg, member.level)}</span>
          </div>
        </div>
        <div className="shrink-0 text-right">
          {isFresh && elapsedMinutes < 1 ? (
            <>
              <p className="text-[38px] font-extrabold leading-none tracking-[-0.03em] text-[#3fe8c0]">방금</p>
              <p className="mt-2 text-[15px] font-semibold text-white/40">입장</p>
            </>
          ) : (
            <>
              <p className={`tv-num text-[48px] font-semibold leading-none ${isFresh ? "text-[#3fe8c0]" : "text-white/90"}`}>{minutesText(elapsedMinutes)}</p>
              <p className="mt-1 text-[15px] font-semibold text-white/40">분째</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

/** 한 줄형 — 420×60 (사람이 많을 때 · 40명까지 한 화면) */
const ArenaRow = ({ member, elapsedMinutes, isFresh }: { member: LiveActiveMember; elapsedMinutes: number; isFresh: boolean }) => {
  const look = arenaLook(member, isFresh);
  const lg = (member.league ?? "white").toLowerCase();
  const pad = Math.min(look.pad, 1.5);
  return (
    <div className={`relative rounded-[14px] ${look.ringClass}`} style={{ padding: pad, boxShadow: look.glow, ...look.ringStyle }}>
      <div className="relative flex items-center gap-3 overflow-hidden rounded-[12.5px] pl-4 pr-4" style={{ background: look.face, height: 60 - pad * 2 }}>
        <span aria-hidden className="absolute bottom-3 left-0 top-3 w-1 rounded-r" style={{ background: ARENA_BAR[lg] ?? ARENA_BAR.white }} />
        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-[#1a2029] ring-1 ring-white/10">
          <PhotoSlot member={member} size="compact" arena />
        </div>
        <p className="flex min-w-0 flex-1 items-center gap-1.5 text-[26px] font-extrabold leading-none tracking-[-0.02em] text-white">
          <span className="truncate">{member.name}</span>
          <MedalMark animated userId={member.user_id} className="shrink-0 text-[20px]" />
          {member.birthday && <img src={birthdayCake} alt="오늘 생일" draggable={false} className="h-7 w-7 shrink-0 select-none" />}
          <ArenaFlags member={member} isFresh={isFresh} dense />
        </p>
        <span className="tv-num shrink-0 text-[20px] font-bold text-white/55">LV.{toGlobalLevel(lg, member.level)}</span>
        <span className={`w-[60px] shrink-0 text-right font-bold leading-none ${isFresh ? "text-[#3fe8c0]" : "text-white"} ${isFresh && elapsedMinutes < 1 ? "text-[22px] font-extrabold" : "tv-num text-[34px]"}`}>
          {isFresh && elapsedMinutes < 1 ? "방금" : minutesText(elapsedMinutes)}
        </span>
      </div>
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
      {showForceExit && onForceExit && (size !== "compact" || exitOnCompact) && size !== "row" && (
        <button
          onClick={onForceExit}
          className="absolute right-2 top-2 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-red-600/40 text-red-100 opacity-0 transition-opacity hover:bg-red-600/70 group-hover:opacity-100"
          title={`${member.name} 퇴장`}
          aria-label="퇴장"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}

      {size === "tile" ? (
        <ArenaTile member={member} elapsedMinutes={elapsedMinutes} isFresh={!!isFresh} />
      ) : size === "row" ? (
        <ArenaRow member={member} elapsedMinutes={elapsedMinutes} isFresh={!!isFresh} />
      ) : (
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
      )}
    </Wrap>
  );
};

export default LiveActiveMemberCard;
