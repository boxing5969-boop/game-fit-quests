// 레벨업까지 — 훈련 탭 첫 화면(오늘의 코스 아래)과 레벨 자세히 보기 '심사' 탭이 같이 쓴다.
// (2026-10-28 리디자인) 주인공 = '몇 번 더' 한 줄 · 막대 하나 · 숫자 한 줄 · 세는 규칙은 ? 안에.
//
// 얼굴 인식 출석이 리그 요건(화이트3·블루5·레드8·블랙20회)만큼 쌓이면 (판정은 서버 get_level_cycle_progress.meets):
//   · 화이트·블루 1~9레벨 → 자동 승급. 회원이 누를 버튼이 없다.
//   · 레드·블랙          → 승급 심사함에 자동 신청 (출석만으로는 절대 안 올라간다)
//   · 10레벨             → 코치 승인함에 자동 신청 (승급은 코치의 approve_level_review 만 가능)
//   · 블랙               → 레벨마다 최소 45일 연한까지 채워야 한다
//   · 화이트 레벨 10(타이틀매치 신청 흐름, 2026-10-14) → 출석 막대 대신 '타이틀미션 · 심사 신청' — 회원이 파트너와 연습한 뒤
//     타이틀매치 화면에서 지점장님께 심사를 신청하고, 지점장님이 영상으로 심사한다 (도전 3번).
// '다른 날'은 출석(하루 한 번만 센다)과 같은 숫자라 따로 쓰지 않는다. 서버 reqMinutes 는 늘 0 이라 훈련 분도 없다.
//
// 홈 첫 화면 「다음 레벨까지」 (2026-11-16 대표님 「홈화면에 회원님들에게 다음 레벨로 가려면 얼마나 출석하면 될지?
// 또 어떤 미션을 달성하면 되는지 알려주자」) — 같은 카드에 `missions` 를 켜서 쓴다:
//   · 주인공 줄은 그대로('2번 더 오면 돼요') · 막대와 숫자 줄은 끈다(`bar={false}` — 바로 위 내 카드에 승급 막대가 있다)
//   · 그 아래 「미션」 칸 — 레벨 1~9 = 이번 레벨 미션 영상(누르면 바로 재생 → 따라했어요) · 레벨 10 = 타이틀미션 두 줄 + 타이틀매치 동작
//   · 타이틀매치 신청 흐름이면 지금 단계(신청 전 · 신청함 · 도전 중 · 다시 신청하는 날)로 말하고, 신청 단추는 신청할 수 있을 때만
//   · 맨 아래 한 줄 = 연습 화면(/missions?open=practice) 또는 타이틀매치 화면. 무엇을 보일지는 lib/nextLevelGuide.ts
//
// 홈 「레벨 퀘스트」 (2026-11-18 대표님 「현재 목표와 레벨 또 다음 레벨까지 몇번 출석하면되는지 직관적으로 … 1일차 수업 2일차 수업
// 3일차 수업 반복은 천재를 만든다는 말로 응원해주며 레벨업 하는재미를 느낄수있도록」) — 같은 홈 카드(missions)를 다시 짰다:
//   · 이번 목표 → 주인공 줄 「2번 더 오면 레벨 5」 (숫자 민트) — 판정 숫자는 서버 그대로
//   · 수업 도장 길 — [지금 레벨 방패] → 153 수업 일차 칸(10일차 ✓ · 11일차 다음 수업 …) → [다음 레벨 금색] (LevelQuestRail)
//     레벨 10(화이트 · 블루)은 도장 대신 리그 길(레벨 1~9 지나옴 → 타이틀매치)
//   · 「반복은 천재를 만든다」 + 그날 한 줄 · 레벨업 보상 칩(XP · 챔피언 머니 · 마일리지) (LevelQuestParts)
//   · 오늘 레벨이 오른 날은 「레벨 5 달성!」 + 작은 꽃가루 한 번 · 오늘 온 날은 오늘 칸에 도장 찍히는 움직임 한 번(이 기기)
//   · 내 카드의 얇은 승급 막대와 같은 숫자라 첫 화면에서는 막대를 끄고(HomePage) 이 카드에 「레벨 지도 ›」를 둔다
//   계산 · 말은 lib/levelQuest.ts (시험 levelQuest.test.ts)
//
// v2 (같은 날 15:22 대표님 「심리적으로 채우고싶은 느낌이 나고 게임처럼 레벨업 하고싶은 욕구가 강해질수있는 디자인으로」):
//   · 맨 위 리그 막대 — 「화이트 리그 ▰▰▰◧▱▱▱▱▱ 🏆 ›」 이미 쌓은 레벨부터(부여된 진전) · 누르면 레벨 지도
//   · 주인공 — 1번 남으면 「1번만 더 오면 레벨 5!」 (목표 기울기)
//   · 수업 도장 게이지 — 굵은 홈에 민트가 차오르고, 빈칸은 움푹 · 마지막 칸 금색 「레벨업」 · 선물이 들썩 (LevelQuestRail)
//   · 보상 상자 — 「레벨 5 달성 보상」 XP · 챔피언 머니 · 마일리지 + 다음에 배울 기술 · 레벨업한 날 「받았어요」
//   · 「반복은 천재를 만든다」 + 오늘의 퀘스트 — 오면 바로 받는 것(도장 +1 · 챔피언 머니 +100 · 마일리지), 오면 「받았어요」
//   실제로 받는 값만 · 못 한 날은 말하지 않는다 (153 감정 설계)
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, CircleHelp, Trophy } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { useLevelVideos, useWatchedVideos, youtubeThumb, parseVideoTitle } from "@/hooks/useLevelVideos";
import { attemptsLeft, isTitleFlowFor, memberPhase, reviewerLabel, titleMatchLink } from "@/lib/titleMatchChallenge";
import { useTitleMatchState } from "@/hooks/useTitleMatchChallenge";
import { useLevelupRules } from "@/hooks/useLevelupRules";
import { authorityLabel } from "@/lib/levelAuthority";
import { toGlobalLevel } from "@/lib/rankLabels";
import { RANK_LABELS } from "@/data/sharedConstants";
import { missionGuide, titleFlowHero } from "@/lib/nextLevelGuide";
import type { LevelCardDemo } from "@/lib/nextLevelGuideSample";
import LevelMissionSection from "@/components/levelUp/LevelMissionSection";
import { QuestLeagueRoad, QuestStampRail } from "@/components/levelUp/LevelQuestRail";
import { QuestDailyBand, QuestLeagueStrip, QuestRewardBox, useLevelUpBurst, useOncePerDevice } from "@/components/levelUp/LevelQuestParts";
import {
  cheerMood,
  dailyQuest,
  kstDay,
  lastStampLabel,
  leagueBars,
  leagueRoad,
  levelFill,
  leveledUpToday,
  questCheerLine,
  questHero,
  questNear,
  questReward,
  questSkill,
  questStamps,
  usesStamps,
  type QuestHero,
} from "@/lib/levelQuest";
import { useMyWorkoutToday } from "@/hooks/useWorkoutTime";
import { useMileageRules } from "@/hooks/useMileage";
import { openLevelGuide } from "@/lib/levelGuide";

interface Cycle {
  sessions: number; days: number; minutes: number;
  /** 승급 진행도 (예: 2.25 — 출석 1회 = 1, 운동시간 보너스로 최대 1.25) */
  progress?: number;
  /** 승급 진행량 내림값 (출석 1회 = 1, 운동시간 보너스 포함) — 판정(meets)과 같은 숫자 */
  progressFloor?: number;
  /** 이번 레벨을 시작한 때 (member_progress.level_started_at) — 오늘 레벨이 올랐는지 */
  since?: string | null;
  reqSessions: number; reqDays: number; reqMinutes: number; meets: boolean;
  // 리그별 차등 요건 — 화이트3 / 블루5 / 레드8 / 블랙20회, 블랙은 레벨당 최소 45일 체류
  reqMinDays?: number; elapsedDays?: number; rank?: string;
  /** 이 리그가 출석만으로 올라가는지 (화이트·블루) — 서버 level_auto_advances */
  autoAdvances?: boolean;
  // 패스트 트랙 직행권 — 1 이상이면 타이틀매치를 통과할 때 다음 리그의 1레벨이 아니라
  // 그 리그의 타이틀매치로 바로 간다 (오래 다니신 회원 예우, 2026-09-17 대표님 결정)
  fastTrackGates?: number;
}

const RANK_ORDER = ["white", "blue", "red", "black"];

interface Props {
  /** 성인 화면 — 게임 재화 · 퀘스트 말을 뺀다 (홈에서 키즈가 아닐 때 · 2026-12-22) */
  plain?: boolean;
  /** 타이틀매치 신청 단추 — 훈련 탭 첫 화면은 오늘의 코스에 같은 단추가 있어 끈다 */
  titleButton?: boolean;
  /** 다음 레벨에서 배울 동작 미리보기 칸 (심사 탭) */
  preview?: boolean;
  /** 막대 · 숫자 줄 — 홈 첫 화면은 바로 위 내 카드에 같은 막대(승급 진행도)가 있어 끈다 (같은 숫자는 한 화면에 한 번) */
  bar?: boolean;
  /** 「미션」 칸 + 맨 아래 연습 화면 가기 — 홈 첫 화면 「다음 레벨까지」 (2026-11-16) */
  missions?: boolean;
  /** 미션 영상이 아직 없는 레벨에서 대신 보일 목표 — 레벨 데이터(allLevelsData)를 이미 읽는 화면이 넘긴다 */
  levelGoal?: { title?: string | null; goal?: string | null } | null;
  /**
   * 예시(홈 ?lvdemo= — 운영진 미리 보기): 내 진행 상황 대신 지어낸 값으로 그린다. 출석 · 심사 단계는 서버를 부르지 않고,
   * 미션 영상 목록만 그 레벨의 실제 미션을 읽는다 (lib/nextLevelGuideSample.ts)
   */
  demo?: LevelCardDemo | null;
  /**
   * 레벨 이름 찾기 — 보상 상자 맨 아래 「새 기술 · 안정적인 원투」 (홈 레벨 퀘스트 v2). 레벨 데이터(allLevelsData)를 이미 읽는
   * 화면(홈)이 넘긴다 — 이 카드를 쓰는 다른 화면에 큰 레벨 데이터를 끌어오지 않게. 없으면 그 줄 없이
   */
  levelTitle?: ((league: string, level: number) => string | null | undefined) | null;
}

const HERO_TONE = { reward: "text-reward", pending: "text-status-pending", plain: "text-foreground" } as const;

const LevelUpRequestCard = ({
  titleButton = true,
  preview = false,
  bar = true,
  missions = false,
  levelGoal = null,
  demo = null,
  levelTitle = null,
  plain = false,
}: Props) => {
  const { user, progress, profile } = useAuth();
  const navigate = useNavigate();
  const [ruleOpen, setRuleOpen] = useState(false);

  const league = demo?.league ?? progress?.current_rank ?? "white";
  const level = demo?.level ?? progress?.current_level ?? 1;
  // 타이틀매치 신청 흐름(회원 신청 · 지점장 영상 심사)이 열린 회원인가 — 시범 지점 화이트 (예시는 지어낸 값)
  const titleFlowOpen = demo ? demo.titleFlow : isTitleFlowFor(league, profile?.branch_name);

  // 훈련 탭 첫 화면 '오늘의 코스'와 같은 캐시 (같은 키)
  const { data: cycleData } = useQuery({
    queryKey: ["level-cycle", user?.id],
    enabled: !!user?.id && !demo,
    staleTime: 30_000,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.rpc as any)("get_level_cycle_progress", {});
      if (error) throw error;
      return data as Cycle;
    },
  });

  // 지금 레벨 심사 상태 — 10레벨 자동 신청(pending)·보완 요청 표시용 (오늘의 코스와 같은 키)
  const { data: reviewData } = useQuery({
    queryKey: ["my-level-status", user?.id, league, level],
    enabled: !!user?.id && !demo,
    staleTime: 30_000,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("level_status").select("status")
        .eq("user_id", user!.id).eq("rank_name", league).eq("level_number", level)
        .maybeSingle();
      if (error) throw error; // 못 읽은 것을 「신청 전」으로 기억하지 않게
      return (data?.status as string) ?? null;
    },
  });

  // 다음 레벨에서 배울 동작 미리보기 — 커리큘럼 영상(missions)이 있으면 2개까지
  const nextLevel = Math.min(10, level + 1);
  // 미리보기를 안 그리는 곳(훈련 탭 첫 화면)에서는 레벨 0 = 읽지 않음
  const { data: nextVideos = [] } = useLevelVideos(league, preview ? nextLevel : 0);
  // 10레벨 승인 주체 — DB 규칙(get_levelup_rules)이 정본 (화이트·블루 = 지점장·관장님, 2026-10-14)
  const { data: levelupRules } = useLevelupRules();

  // 「미션」 칸(홈) — 이번 레벨 미션 영상 · '따라했어요' 표시 · 타이틀매치 신청 단계. 칸을 안 그리는 곳에서는 읽지 않는다(레벨 0 · enabled false)
  const { data: missionVideos = [], isSuccess: missionsReady } = useLevelVideos(league, missions ? level : 0);
  const { watched, toggle: toggleWatched } = useWatchedVideos();
  const { data: titleData, isLoading: titleDataLoading } = useTitleMatchState(
    null,
    missions && !demo && level >= 10 && titleFlowOpen,
  );

  // 예시면 서버 값 대신 지어낸 값
  const cycle: Cycle | undefined = demo ? demo.cycle : cycleData;
  const reviewStatus = demo ? demo.reviewStatus : reviewData;
  const titleState = demo ? demo.titleState : titleData;
  const titleStateLoading = demo ? false : titleDataLoading;

  // 홈 레벨 퀘스트 — 오늘 왔나(홈 '내 운동'과 같은 캐시) · 마일리지 설정(보상 칩). 홈이 아닌 곳에서는 읽지 않는다
  const { data: workoutToday } = useMyWorkoutToday(missions && !demo);
  const { data: mileageRules } = useMileageRules(missions);
  const attendedToday = demo ? !!demo.attendedToday : !!workoutToday?.checked_in;
  const today = kstDay(Date.now());
  const globalLevel = toGlobalLevel(league, level);
  const upToday =
    missions &&
    !!cycle &&
    (demo
      ? !!demo.leveledUpToday
      : leveledUpToday({ since: cycle.since ?? null, today, globalLevel, sessions: cycle.sessions, attendedToday }));
  // 오늘 칸 도장 움직임 · 레벨업 꽃가루 — 이 기기에서 한 번 (예시는 열 때마다 보여 준다)
  const onceStamp = useOncePerDevice(
    missions && !demo && user?.id && attendedToday && !upToday ? `153lvq:stamp:${user.id}:${today}` : null,
  );
  const onceBurst = useOncePerDevice(missions && !demo && user?.id && upToday ? `153lvq:up:${user.id}:${globalLevel}` : null);
  const railRef = useRef<HTMLDivElement>(null);
  // 성인 화면은 꽃가루 없이 (2026-12-22 대표님 「성인들에게는 모두빼」)
  useLevelUpBurst(!plain && (demo ? upToday : onceBurst), railRef);

  if (!cycle) return null;

  const isBoss = level >= 10;
  const isPending = reviewStatus === "pending";
  const isRevision = reviewStatus === "revision_requested";
  // 화이트 타이틀매치 = 회원 신청 · 지점장 영상 심사 — 시범 지점(선릉역점)부터, 다른 지점은 예전처럼 코치님 승인 (2026-10-14)
  const isTitleFlow = isBoss && titleFlowOpen;
  // 레드·블랙은 출석을 채워도 코치 승인이 있어야 올라간다
  const approvalOnly = cycle.autoAdvances === false || cycle.rank === "red" || cycle.rank === "black";
  // 출석을 채우면 '심사'가 열린다 (자동 승급이 아니다)
  const needsReview = approvalOnly || isBoss;
  const gates = cycle.fastTrackGates ?? 0;
  const isFastTrack = gates > 0 && isBoss;

  const req = Math.max(1, cycle.reqSessions);
  const cur = cycle.progressFloor ?? cycle.sessions;
  const visitsLeft = Math.max(0, req - cur);
  const minDays = cycle.reqMinDays ?? 0;
  const elapsed = cycle.elapsedDays ?? 0;
  const daysLeft = Math.max(0, minDays - elapsed);

  const nextRank = RANK_ORDER[RANK_ORDER.indexOf(league) + 1];
  const nextLabel = isBoss
    ? nextRank
      ? `${RANK_LABELS[nextRank]} 리그까지`
      : "마스터 로드까지"
    : `레벨 ${toGlobalLevel(league, level) + 1}까지`;

  // 홈 「미션」 칸이 켜진 타이틀매치 신청 흐름 — 지금 단계(신청 전 · 신청함 · 도전 중 · 다시 신청하는 날)로 말한다.
  // 서버 답이 오기 전에는 단계를 모르는 것으로(늘 맞는 말 '타이틀매치만 남았어요' · 신청 단추는 답이 온 뒤)
  const flow =
    missions && isTitleFlow
      ? titleFlowHero(titleStateLoading ? null : memberPhase(titleState), {
          attemptsLeft: attemptsLeft(titleState),
          retryAt: titleState?.retryAt ?? null,
          reviewer: reviewerLabel(titleState?.authority ?? "manager"),
        })
      : null;

  const baseHero = isTitleFlow
    ? "타이틀매치만 남았어요"
    : isPending
      ? "승인을 기다려요"
      : isRevision
        ? "보완 요청이 왔어요"
        : cycle.meets
          ? needsReview
            ? "승급 심사가 열렸어요"
            : "다음 출석 때 올라가요"
          : visitsLeft > 0
            ? needsReview
              ? `${visitsLeft}번 더 오면 심사가 열려요`
              : `${visitsLeft}번 더 오면 돼요`
            : daysLeft > 0
              ? `${daysLeft}일 더 지나면 돼요`
              : "거의 다 왔어요";
  const baseTone = cycle.meets || isTitleFlow ? "text-reward" : isPending || isRevision ? "text-status-pending" : "text-foreground";
  const hero = flow?.hero ?? baseHero;
  const heroTone = flow ? HERO_TONE[flow.tone] : baseTone;

  // 막대 하나 — 출석과 연한 중 덜 찬 쪽
  const pct = (c: number, r: number) => Math.min(100, Math.round((c / Math.max(1, r)) * 100));
  const barPct = Math.min(pct(cur, req), minDays > 0 ? pct(elapsed, minDays) : 100);
  const barDone = cycle.meets || barPct >= 100;
  const numbers = `출석 ${cur}/${req}회${minDays > 0 ? ` · 연한 ${elapsed}/${minDays}일` : ""}`;

  const nextName = nextRank ? `${RANK_LABELS[nextRank]} 리그` : "마스터 로드";
  const who = authorityLabel(levelupRules, league, 10);
  // 홈(미션 칸)의 회색 한 줄 — 신청 흐름이면 지금 단계의 다음 한 걸음, 그 밖의 레벨 10은 누가 보고 승인하는지 (자세한 규칙은 ? 안에).
  // 보완 요청이면 할 일 한 줄이 이미 있어 넣지 않는다 (회색 줄은 카드에 하나)
  const homeNote =
    flow?.note ?? (missions && isBoss && !isTitleFlow && !isRevision ? `${who}이 보고 승인하면 ${nextName}` : null);
  // 화이트·블루 10레벨은 도착하자마자 심사에 올라간다 (auto_advance_from_attendance) — 레드·블랙은 출석을 채워야
  const rule = isTitleFlow
    ? "레벨 10은 타이틀매치 — 파트너와 타이틀미션을 연습하고 지점장님께 심사를 신청해요. 지점장님이 영상으로 봐요 (도전 3번)"
    : isBoss
      ? approvalOnly
        ? `레벨 10은 트레이닝 ${req}일을 채우면 승급 심사에 올라가요${minDays > 0 ? ` (최소 ${minDays}일)` : ""}. ${who}이 승인하면 ${nextName}로 가요`
        : `레벨 10은 승급 심사예요. ${who}이 직접 보고 승인하면 ${nextName}로 가요`
      : approvalOnly
        ? `${RANK_LABELS[league] ?? ""} 리그부터는 트레이닝 ${req}일을 채우면 승급 심사가 열리고, ${authorityLabel(levelupRules, league, level)}이 직접 보고 승급해요${
            minDays > 0 ? ` · 레벨마다 최소 ${minDays}일` : ""
          }`
        : // 2026-11-27 대표님 — 「출석하면 레벨업」이 아니라 트레이닝한 날이 1일차 · 2일차로 쌓여 레벨업 (앱에서 누를 건 없다)
          `체육관에서 트레이닝한 날이 1일차, 2일차로 쌓여요. 앱에서 누를 건 없고, 트레이닝 ${req}일을 채우면 자동으로 다음 레벨로 올라가요`;
  const fastTrackRule = isFastTrack
    ? `패스트 트랙 — 타이틀매치를 통과하면 ${nextName}의 1레벨이 아니라 그 리그의 타이틀매치로 바로 가요. 심사 항목은 똑같이 보여 드려야 해요`
    : null;

  // ? 를 누르면 — 규칙 한두 줄 + 레벨업 안내(새 튜토리얼 5장) 다시 보기 (2026-11-27)
  const rulePanel = ruleOpen ? (
    <div className="mt-3 space-y-1.5 rounded-xl bg-muted/50 px-3 py-2.5 text-label text-foreground">
      <p>{rule}</p>
      {fastTrackRule && <p>{fastTrackRule}</p>}
      <button
        type="button"
        onClick={() => openLevelGuide("rule")}
        className="-mx-1 flex items-center gap-0.5 rounded-lg px-1 py-1 font-bold text-primary active:bg-muted"
      >
        레벨업 안내 다시 보기 <ChevronRight className="h-4 w-4" aria-hidden />
      </button>
    </div>
  ) : null;

  const previews = preview && !isBoss ? nextVideos.filter((v) => !!youtubeThumb(v.videoUrl)).slice(0, 2) : [];

  // 홈 「미션」 칸 — 영상 목록을 다 읽은 뒤에만 고른다(읽는 동안 목표 글이 잠깐 보였다 영상으로 바뀌지 않게 · 못 읽으면 칸 없이)
  const guide =
    missions && missionsReady
      ? missionGuide({ league, level, videos: missionVideos, watched, fallback: levelGoal, titleFlow: isTitleFlow })
      : null;
  // 「따라했어요」는 표시만 — 이미 표시된 것을 풀지 않는다
  const markDone = (id: string) => {
    if (!watched[id]) toggleWatched(id);
  };

  // 타이틀미션 · 심사 신청 단추 — 미션 칸이 켜져 있으면 지금 신청할 수 있는 회원에게만(신청함 · 도전 중 · 잠금은 아래 한 줄로)
  const titleButtonEl =
    isTitleFlow && titleButton && (!flow || flow.canRequest) ? (
      <button
        type="button"
        onClick={() => navigate(titleMatchLink(league))}
        className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-body font-bold text-primary-foreground active:scale-[0.98]"
      >
        <Trophy className="h-4 w-4" /> 타이틀미션 · 심사 신청
      </button>
    ) : null;

  // ─── 홈 레벨 퀘스트 (missions) — 리그 막대 · 이번 목표 · 수업 도장 게이지 · 보상 상자 · 오늘의 퀘스트 (lib/levelQuest.ts) ───
  const showStamps = usesStamps(league, level);
  const stamps = missions && showStamps
    ? questStamps({ league, level, req, progress: cycle.progress, progressFloor: cur, attendedToday, leveledUpToday: upToday })
    : [];
  const filledStamps = stamps.filter((s) => s.state === "done" || s.state === "today").length;
  const stampedToday = stamps.some((s) => s.state === "today");
  const goalLabel = isBoss ? nextName : `레벨 ${globalLevel + 1}`;
  // 오늘 올라온 곳 — 리그 첫 레벨이면 리그 이름(타이틀매치 통과), 아니면 레벨
  const reachedLabel = level === 1 && globalLevel > 1 ? `${RANK_LABELS[league] ?? ""} 리그` : `레벨 ${globalLevel}`;
  const newLeagueDay = upToday && level === 1 && globalLevel > 1;
  const questHeroData: QuestHero = upToday
    ? questHero({ nextLabel: goalLabel, reachedLabel, visitsLeft, daysLeft, meets: cycle.meets, needsReview, pending: isPending, revision: isRevision, leveledUpToday: true })
    : flow
      ? { text: flow.hero, lead: null, rest: flow.hero, tone: flow.tone }
      : !showStamps
        ? { text: baseHero, lead: null, rest: baseHero, tone: cycle.meets || isTitleFlow ? "reward" : isPending || isRevision ? "pending" : "plain" }
        : questHero({ nextLabel: goalLabel, reachedLabel, visitsLeft, daysLeft, meets: cycle.meets, needsReview, pending: isPending, revision: isRevision, leveledUpToday: false });
  // 응원 한 줄 — 레벨 10(도장 없음)은 지금 단계의 다음 한 걸음 · 누가 보고 승인하는지, 그 밖은 그날 상태 (회색 줄은 카드에 하나)
  const cheerLine = !showStamps
    ? upToday
      ? "이제 타이틀매치만 남았어요"
      : flow?.note ?? (isRevision ? "더 연습하고 출석하면 다시 심사에 올라가요" : isTitleFlow ? "아홉 레벨을 모두 지나왔어요" : `${who}이 보고 승인하면 ${nextName}`)
    : questCheerLine(
        cheerMood({ globalLevel, filled: filledStamps, attendedToday, leveledUpToday: upToday, meets: cycle.meets, needsReview, pending: isPending, revision: isRevision, visitsLeft, daysLeft }),
        { today, reviewer: authorityLabel(levelupRules, league, level), minDays },
      );
  // 보상 상자 — 레벨업한 날은 오늘 받은 보상(리그가 바뀐 날은 다음 레벨 보상), 그 밖은 다음 목표 보상
  const reward =
    upToday && !newLeagueDay
      ? questReward({ plain, boss: false, approval: approvalOnly, nextLeague: nextName, mileage: mileageRules ?? null, goal: reachedLabel, received: true })
      : questReward({ plain, boss: isBoss, approval: approvalOnly, nextLeague: nextName, mileage: mileageRules ?? null, goal: goalLabel });
  const skill = questSkill({ league, level, leveledUpToday: upToday, title: levelTitle });
  // 리그 막대 — 지나온 레벨 가득 · 지금 레벨은 이번 레벨 진행만큼 (레벨 10 리그 길에서는 같은 그림이라 막대 없이)
  const bars = missions && showStamps ? leagueBars(level, upToday ? 0 : levelFill({ progress: cycle.progress, progressFloor: cur, req, meets: cycle.meets })) : null;
  // 게이지 — 1번 남으면 선물이 들썩 · 다 모으면(심사 대기 · 보완 요청이 아니면) 마지막 홈까지 차고 선물이 둥실
  const near = showStamps && !upToday && questNear({ visitsLeft, meets: cycle.meets, pending: isPending, revision: isRevision });
  const ready = showStamps && cycle.meets && !upToday && !isPending && !isRevision;
  const lastLabel = lastStampLabel(needsReview);
  // 오늘의 퀘스트 — 오면 바로 받는 것 (실제로 받는 값만 · 오면 「받았어요」)
  const quest = missions
    ? dailyQuest({
        plain,
        attendedToday,
        leveledUpToday: upToday,
        stamps: showStamps,
        stampedToday,
        visitsLeft,
        meets: cycle.meets,
        needsReview,
        pending: isPending,
        mileage: mileageRules ? { enabled: mileageRules.enabled, attendance: mileageRules.attendance } : null,
      })
    : null;
  // 오늘 온 날 · 레벨업한 날 움직임 — 이 기기에서 한 번 (예시는 열 때마다)
  const celebrateToday = demo ? attendedToday && !upToday : onceStamp;
  const celebrateUp = demo ? upToday : onceBurst;

  const questBody = (
    <>
      <div className="flex items-center justify-between gap-1">
        {/* 리그 막대 — 내 카드 승급 막대(누르면 레벨 지도)를 첫 화면에서 끈 대신, 같은 곳으로 */}
        <QuestLeagueStrip league={league} bars={bars} onOpen={() => navigate("/rank-up")} />
        <button
          type="button"
          onClick={() => setRuleOpen((v) => !v)}
          aria-expanded={ruleOpen}
          aria-label="레벨업 규칙 보기"
          className="-my-2 -mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground active:bg-muted"
        >
          <CircleHelp className="h-5 w-5" />
        </button>
      </div>
      <p className={`mt-1.5 break-keep text-title leading-tight ${HERO_TONE[questHeroData.tone]}`}>
        {questHeroData.lead ? (
          <>
            <span className="text-primary">{questHeroData.lead}</span>
            {questHeroData.rest}
          </>
        ) : (
          questHeroData.text
        )}
        {/* 레벨업한 날 — 153 축하 입체 아이콘 */}
        {upToday && <span className="ml-1">🎉</span>}
      </p>

      {isFastTrack && <p className="mt-2 text-label font-bold text-reward">⚡ 패스트 트랙 · 직행권 {gates}장</p>}

      {rulePanel}

      <div ref={railRef}>
        {showStamps ? (
          <QuestStampRail
            league={league}
            startLabel={`레벨 ${globalLevel}`}
            stamps={stamps}
            goalKind={isBoss ? "league" : "level"}
            goalLabel={goalLabel}
            lastTag={lastLabel}
            near={near}
            ready={ready}
            invite={!attendedToday}
            celebrate={celebrateToday}
          />
        ) : (
          <QuestLeagueRoad road={leagueRoad(league)} />
        )}
      </div>

      <QuestRewardBox reward={reward} skill={skill} celebrate={celebrateUp} />
      <div className="mt-3">
        <QuestDailyBand line={cheerLine} quest={quest} celebrate={celebrateToday} />
      </div>

      {guide && <LevelMissionSection guide={guide} videos={missionVideos} onDone={markDone} />}
      {titleButtonEl}
    </>
  );

  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <p className="text-label font-bold text-muted-foreground">{nextLabel}</p>
        <button
          type="button"
          onClick={() => setRuleOpen((v) => !v)}
          aria-expanded={ruleOpen}
          aria-label="레벨업 규칙 보기"
          className="-m-2 flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground active:bg-muted"
        >
          <CircleHelp className="h-5 w-5" />
        </button>
      </div>
      <p className={`break-keep text-title leading-tight ${heroTone}`}>{hero}</p>

      {isTitleFlow ? (
        // 미션 칸이 켜져 있으면 단추는 미션 아래로 (타이틀미션 → 동작 → 신청 순서)
        !missions && titleButtonEl
      ) : bar ? (
        <>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full rounded-full transition-all ${barDone ? "bg-status-complete" : "bg-primary"}`}
              style={{ width: `${barPct}%` }}
            />
          </div>
          {/* 회색 줄은 하나 — 보완 요청이면 숫자 대신 할 일 */}
          <p className="mt-2 text-label text-muted-foreground">
            {isRevision ? "더 연습하고 출석하면 다시 심사에 올라가요" : numbers}
          </p>
        </>
      ) : isRevision ? (
        // 막대를 끈 곳(홈)에서도 보완 요청의 할 일 한 줄은 남긴다
        <p className="mt-2 text-label text-muted-foreground">더 연습하고 출석하면 다시 심사에 올라가요</p>
      ) : null}

      {homeNote && <p className="mt-2 break-keep text-label text-muted-foreground">{homeNote}</p>}

      {isFastTrack && (
        <p className="mt-3 text-label font-bold text-reward">⚡ 패스트 트랙 · 직행권 {gates}장</p>
      )}

      {rulePanel}

      {guide && <LevelMissionSection guide={guide} videos={missionVideos} onDone={markDone} />}
      {missions && titleButtonEl}
    </>
  );

  return (
    <>
      {missions ? (
        <section aria-label="다음 레벨까지" className="overflow-hidden rounded-2xl border border-border bg-card shadow-elev-1">
          <div className="p-5">{questBody}</div>
          {/* 맨 아래 한 줄 — 신청 단추가 있을 때는 같은 곳으로 가는 줄을 또 두지 않는다 */}
          {guide && !titleButtonEl && (
            <button
              type="button"
              onClick={() => navigate(guide.link.to)}
              className="flex h-14 w-full items-center justify-between border-t border-border px-5 text-left text-body font-bold text-foreground active:bg-muted/30"
            >
              {guide.link.label} <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
            </button>
          )}
        </section>
      ) : (
        <div className="rounded-2xl border border-border bg-card p-5 shadow-elev-1">{body}</div>
      )}

      {/* 다음 레벨에서 배울 동작 — 영상이 있을 때만 (없으면 칸을 그리지 않는다) */}
      {previews.length > 0 && (
        <div className="rounded-2xl border border-border bg-card p-5 shadow-elev-1">
          <p className="text-heading text-foreground">레벨 {toGlobalLevel(league, nextLevel)}에서 배울 동작</p>
          <div className="mt-3 flex gap-2">
            {previews.map((v) => (
              <a
                key={v.id}
                href={v.videoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-w-0 flex-1 overflow-hidden rounded-xl border border-border active:scale-[0.98]"
              >
                <div className="bg-black" style={{ aspectRatio: "16/9" }}>
                  <img src={youtubeThumb(v.videoUrl) ?? ""} alt="" loading="lazy" className="h-full w-full object-cover" />
                </div>
                <p className="truncate px-2 py-1.5 text-label font-bold text-foreground">
                  {parseVideoTitle(v.title).name}
                </p>
              </a>
            ))}
          </div>
        </div>
      )}
    </>
  );
};

export default LevelUpRequestCard;
