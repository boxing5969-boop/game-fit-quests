// 🥊 오늘의 코스 — 훈련 탭 첫 화면.
// 오삼 코치가 오늘 할 일을 1·2·3 순서로 알려준다. 완료한 건 체크, 지금 할 건 강조.
// 회원이 원하면 "코스 접기"로 숨길 수 있다(기기에 기억).
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Check, Trophy, ChevronRight, ChevronDown, CheckCircle2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useLevelVideos, useWatchedVideos, parseVideoTitle } from "@/hooks/useLevelVideos";
import { OverlayMedia, type OverlayVariant } from "@/components/common/VideoOverlay";
import { useBackClose } from "@/hooks/useBackClose";
import { overlayVariants } from "@/lib/missionVideos";
import { hasPracticedToday } from "@/lib/levelPractice";
import LevelUpRequestCard from "@/components/LevelUpRequestCard";
import { isTitleFlowFor, titleMatchLink } from "@/lib/titleMatchChallenge";
import { useNavigate } from "react-router-dom";
import { useKidsMode } from "@/hooks/useKidsMode";
import { toGlobalLevel } from "@/lib/rankLabels";

interface Cycle {
  sessions: number; days: number; minutes: number;
  /** 승급 진행량 내림값 (출석 1회 = 1, 운동시간 보너스 포함) — 판정(meets)과 같은 숫자 */
  progressFloor?: number;
  reqSessions: number; reqDays: number; reqMinutes: number; meets: boolean;
  // 리그별 차등 요건 — 화이트3 / 블루5 / 레드8 / 블랙20회, 블랙은 레벨당 최소 45일 체류
  reqMinDays?: number; elapsedDays?: number; rank?: string;
}

interface Props {
  league: string;
  levelNumber: number;
  levelTitle: string;
  /** 3번 '내 레벨 연습하기' — 이번 레벨 동작 + 레벨 10 타이틀매치 영상 화면(MyLevelPractice)을 연다 */
  onOpenPractice: () => void;
  onOpenDetail: () => void;
  onOpenVideos: () => void;
  /** 오늘의 코스 카드 바로 아래에 끼우는 칸 — 훈련 탭은 '오늘 수업(일차별 매뉴얼)' 카드를 넣는다 */
  extra?: ReactNode;
  /** '레벨업까지' 카드 바로 위 — 훈련 탭 세 칸의 「내 레벨」 제목 (2026-11-13) */
  levelHeading?: ReactNode;
  /** 「레벨 n 훈련 자세히 보기」와 한 카드로 묶는 줄들 (2026-12-24) */
  levelLinks?: ReactNode;
}

const COURSE_KEY = "153_course_collapsed";

// 홈 화면과 같은 QR 스캐너를 재사용한다(새로 만들지 않는다).
// QR 체크인은 폐지 — 출석은 입구 얼굴 인식으로 자동 기록된다 (2026-09-02).

// KST 자정 (기기 타임존과 무관) — 해외폰에서도 '오늘' 판정이 체육관 기준과 일치해야 한다.
const kstDayStartIso = () => {
  const kstMs = Date.now() + 9 * 3600 * 1000;
  return new Date(Math.floor(kstMs / 86400000) * 86400000 - 9 * 3600 * 1000).toISOString();
};

const safeGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const safeSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* 프라이빗 모드 등 */ } };

const CoachTodayCard = ({ league, levelNumber, levelTitle, onOpenPractice, onOpenDetail, onOpenVideos, extra, levelHeading, levelLinks }: Props) => {
  const { user, profile } = useAuth();
  const kids = useKidsMode().on;
  const [playing, setPlaying] = useState<{ id: string; url: string; title: string; variants: OverlayVariant[] } | null>(null);
  // 휴대폰 뒤로가기 = 영상 닫기 (2026-11-17 — 예전엔 훈련 탭을 떠나 홈으로 나갔다)
  useBackClose(!!playing, () => setPlaying(null));
  const [collapsed, setCollapsed] = useState(() => safeGet(COURSE_KEY) === "1");
  const { data: videos = [], isFetched: videosFetched } = useLevelVideos(league, levelNumber);
  const { watched, toggle, countFor } = useWatchedVideos();

  const toggleCollapsed = () => {
    safeSet(COURSE_KEY, collapsed ? "0" : "1");
    setCollapsed((v) => !v);
  };

  const { data: cycle } = useQuery({
    queryKey: ["level-cycle", user?.id],
    enabled: !!user?.id,
    staleTime: 30_000,
    queryFn: async (): Promise<Cycle> => {
      const { data, error } = await (supabase.rpc as any)("get_level_cycle_progress", {});
      if (error) throw error;
      return data as Cycle;
    },
  });

  const { data: checkedInToday, isFetched: checkinFetched } = useQuery({
    queryKey: ["today-checkin", user?.id],
    enabled: !!user?.id,
    staleTime: 60_000,
    refetchOnMount: "always", // 홈에서 QR 찍고 넘어와도 즉시 최신 (탭 재진입 시 항상 재조회)
    queryFn: async () => {
      // 출석은 수단을 가리지 않는다 — 얼굴 인식(broj)이 정식 출석이다 (2026-09-02 개편).
      const { data } = await supabase
        .from("attendance_logs").select("id")
        .eq("user_id", user!.id).eq("is_duplicate", false)
        .gte("checked_in_at", kstDayStartIso()).limit(1);
      return (data?.length ?? 0) > 0;
    },
  });

  // 브로제이(얼굴인식) 출입 — 문을 통과하면 QR 없이도 "도착"으로 인정해 표시한다.
  // XP 는 여기서 주지 않는다. QR 을 찍어야 받는다(checkedInToday).
  const { data: arrivedAt } = useQuery({
    queryKey: ["today-arrival", user?.id],
    enabled: !!user?.id,
    staleTime: 60_000,
    refetchOnMount: "always", // 홈에서 QR 찍고 넘어와도 즉시 최신 (탭 재진입 시 항상 재조회)
    queryFn: async (): Promise<string | null> => {
      const { data } = await supabase
        .from("attendance_logs").select("checked_in_at")
        .eq("user_id", user!.id).eq("method", "broj")
        .gte("checked_in_at", kstDayStartIso())
        .order("checked_in_at", { ascending: true }).limit(1);
      return data?.[0]?.checked_in_at ?? null;
    },
  });

  // 3번 '내 레벨 연습하기' 완료 — 연습 화면의 "오늘 연습 완료"가 기기에 남긴 KST 날짜로 판정한다.
  // (예전 3번 '50분 수업하기'는 홈 '오늘 도전' 완료 기록을 봤는데 최근 30일 1건뿐이라 사실상 끝나지 않았다.)
  // 매 렌더 읽는다 — 연습 화면에서 돌아오면 카드가 새로 떠서 바로 반영되고, 자정이 지나면 다음 렌더에 풀린다.
  const practicedToday = hasPracticedToday(user?.id);

  const { data: reviewStatus } = useQuery({
    queryKey: ["my-level-status", user?.id, league, levelNumber],
    enabled: !!user?.id,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("level_status").select("status")
        .eq("user_id", user!.id).eq("rank_name", league).eq("level_number", levelNumber)
        .maybeSingle();
      if (error) throw error; // 못 읽은 것을 「신청 전」으로 기억하지 않게
      return (data?.status as string) ?? null;
    },
  });

  const doneCount = countFor(videos.map((v) => v.id));
  const nextVideo = useMemo(() => videos.find((v) => !watched[v.id]) ?? null, [videos, watched]);
  // 영상이 없는 레벨(블루·레드·블랙 다수)은 2번 스텝을 완료로 간주 — 교착 방지.
  // videosFetched 전에는 미완료로 두어 로딩 플래시를 막는다.
  const videoDone = videosFetched && (videos.length === 0 || doneCount >= videos.length);
  const isPending = reviewStatus === "pending";
  const canLevelUp = !!cycle?.meets;
  // 화이트 타이틀매치(레벨 10) — 자동 '심사 대기'가 아니라 회원이 파트너와 연습한 뒤 지점장님께 신청한다 (2026-10-14)
  // 신청 흐름은 시범 지점(선릉역점)부터 — 다른 지점은 어제처럼 '승인 대기' (2026-10-14)
  const isTitleFlow = levelNumber >= 10 && isTitleFlowFor(league, profile?.branch_name);
  const navigate = useNavigate();

  // 브로제이 도착 시각 (오후 7:12 형태)
  const arrivalLabel = arrivedAt
    ? new Date(arrivedAt).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" })
    : null;

  // ── 오늘의 코스 3단계 ──
  const steps = [
    {
      n: 1,
      title: "체육관 도착",
      desc: checkedInToday
        ? (arrivalLabel ? `${arrivalLabel} 입장 · 출석 완료` : "출석 완료")
        : "입구 얼굴 인식으로 자동 출석돼요",
      done: !!checkedInToday,
      action: null as null | (() => void),
      actionLabel: "",
    },
    {
      n: 2,
      title: videos.length > 0 ? `오늘의 영상 보기 (${doneCount}/${videos.length})` : "오늘의 영상 보기",
      desc: nextVideo
        ? parseVideoTitle(nextVideo.title).name
        : videos.length === 0
          ? "이 레벨은 영상 없이 진행해요"
          : "이번 레벨 영상을 모두 봤어요",
      done: videoDone,
      action: () =>
        nextVideo
          ? setPlaying({ id: nextVideo.id, url: nextVideo.videoUrl, title: nextVideo.title, variants: overlayVariants(nextVideo.variants) })
          : onOpenVideos(),
      actionLabel: "영상 보기",
    },
    {
      n: 3,
      title: "내 레벨 연습하기",
      // 한 줄(말줄임)에 들어가게 짧게 — 360px 폰 기준 15자 안팎
      desc: practicedToday
        ? "오늘 연습 완료!"
        : levelNumber >= 10
          ? "타이틀매치 동작 완성하기"
          : "목표: 레벨 10 타이틀매치",
      done: practicedToday,
      action: onOpenPractice,
      actionLabel: "연습하러 가기",
    },
  ];
  const currentStep = steps.find((s) => !s.done) ?? null;
  const doneSteps = steps.filter((s) => s.done).length;

  // 상황별 오삼 코치 표정 + 한마디 (듀오링고식 말풍선)
  const coach = isTitleFlow
    ? { face: "osami_determined", line: "타이틀매치! 파트너와 연습하고 심사 신청해요" }
    : isPending
    ? { face: "osami_shy", line: "심사 신청 완료! 조금만 기다려요" }
    : canLevelUp
      ? { face: "osami_victory", line: "출석 다 채웠어요! 곧 자동 처리돼요" }
      : !currentStep
        ? { face: "osami_happy", line: "오늘 코스 완료! 잘하셨어요" }
        : currentStep.n === 1
          ? { face: "osami_smile", line: "체육관에 오면 1번은 자동으로 끝나요" }
          : doneSteps === steps.length - 1
            ? { face: "osami_determined", line: `${currentStep.n}번만 하면 오늘 끝이에요` }
            : { face: "osami_determined", line: `잘하고 있어요! 다음은 ${currentStep.n}번이에요` };

  // ── 캐릭터 모션 ──
  // 등장(emote-enter 0.7s) → 끝나면 상시 대기(emote-idle 무한). 표정이 바뀌면 다시 등장.
  // 오늘 코스를 방금 다 끝냈으면 축하 펀치를 한 번 친다.
  const coachFace = coach.face;
  const [entered, setEntered] = useState(false);
  const prevDone = useRef(doneSteps);
  const [cheer, setCheer] = useState(false);

  useEffect(() => {
    setEntered(false);
    const t = setTimeout(() => setEntered(true), 700);
    return () => clearTimeout(t);
  }, [coachFace]);

  const queriesReady = checkinFetched && videosFetched;
  useEffect(() => {
    // 콜드 로드(이미 완료한 날 재접속)에서는 축하 펀치를 치지 않는다 —
    // 쿼리가 다 도착하기 전 doneSteps 0→3 점프는 '방금 완료'가 아니다.
    if (!queriesReady) {
      prevDone.current = doneSteps;
      return;
    }
    if (doneSteps > prevDone.current && doneSteps === steps.length) {
      setCheer(true);
      const t = setTimeout(() => setCheer(false), 700);
      prevDone.current = doneSteps;
      return () => clearTimeout(t);
    }
    prevDone.current = doneSteps;
    setCheer(false);
  }, [doneSteps, steps.length, queriesReady]);

  // 바깥 span = 등장 → 주기적 점프(또는 축하 펀치). 안쪽 img = 상시 둥실.
  const coachMotion = cheer
    ? "animate-emote-punch"
    : entered
      ? "animate-coach-hop"
      : "animate-emote-enter";

  return (
    <div className="space-y-3">
      {/* ── 오늘의 코스 — 카드 하나 · 줄 셋 (2026-12-24 훈련 화면 정리 · 문서 102). 오삼 캐릭터는 키즈 화면에만 ── */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-elev-1">
        <button
          onClick={toggleCollapsed}
          aria-label={collapsed ? "오늘의 코스 펼치기" : "오늘의 코스 접기"}
          aria-expanded={!collapsed}
          className="flex w-full items-center gap-3 px-5 py-4 text-left"
        >
          {kids && (
            <span key={coachFace} className={`shrink-0 ${coachMotion}`}>
              <img
                src={`/assets/mascot/${coachFace}_s.webp`}
                alt=""
                aria-hidden="true"
                className={`object-contain ${entered && !cheer ? "animate-coach-float" : ""} ${collapsed ? "h-10 w-10" : "h-14 w-14"}`}
                onError={(e) => { e.currentTarget.style.display = "none"; }}
              />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block text-label text-muted-foreground">오늘의 코스 {doneSteps}/{steps.length}</span>
            <span className="mt-0.5 block text-heading text-foreground">{coach.line}</span>
          </span>
          <ChevronDown className={`h-5 w-5 shrink-0 text-muted-foreground transition-transform ${collapsed ? "" : "rotate-180"}`} />
        </button>

        {!collapsed && (
          <ol className="divide-y divide-border border-t border-border">
            {steps.map((s) => {
              const isCurrent = currentStep?.n === s.n; // 심사 대기·레벨업 가능 중에도 일일 코스 버튼은 유지
              // 지금 단계가 아니어도 영상·연습은 언제든 열 수 있게 — 줄 전체가 단추 (큰 버튼은 지금 단계만)
              const body = (
                <>
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-label font-bold ${
                      s.done ? "bg-primary/15 text-primary" : isCurrent ? "bg-foreground text-background" : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {s.done ? <Check className="h-4 w-4" strokeWidth={3} aria-label="완료" /> : s.n}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`flex items-center gap-1.5 text-body font-bold ${s.done ? "text-muted-foreground" : "text-foreground"}`}>
                      {s.title}
                      {/* 얼굴인식으로 이미 들어온 상태 */}
                      {s.n === 1 && !!arrivalLabel && !s.done && (
                        <span className="rounded-full bg-muted px-1.5 py-0.5 text-micro font-bold text-foreground">도착 확인</span>
                      )}
                    </span>
                    {/* 설명은 지금 할 단계에만 (2026-10-28 리디자인) */}
                    {isCurrent && <span className="mt-0.5 block truncate text-label text-muted-foreground">{s.desc}</span>}
                  </span>
                </>
              );
              return (
                <li key={s.n}>
                  {s.action && !isCurrent ? (
                    <button type="button" onClick={s.action} className="flex min-h-[56px] w-full items-center gap-3 px-5 py-3 text-left active:bg-muted/50">
                      {body}
                      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
                    </button>
                  ) : (
                    <div className="flex min-h-[56px] items-center gap-3 px-5 py-3">{body}</div>
                  )}
                  {/* 지금 할 단계만 큰 버튼 — 할 일이 앱 밖에 있는 단계(1번 자동 출석)는 단추 없이 */}
                  {isCurrent && s.action && (
                    <div className="px-5 pb-4">
                      <button
                        type="button"
                        onClick={s.action}
                        className="h-12 w-full rounded-xl bg-primary text-body font-bold text-primary-foreground transition-all active:scale-[0.98]"
                      >
                        {s.actionLabel}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}

            {/* 화이트 타이틀매치 — 타이틀미션 화면에서 신청. 승인 대기 · 레벨업 직전은 아래 '레벨업까지' 카드가 말한다 (같은 말 두 번 X) */}
            {isTitleFlow && (
              <li>
                <button
                  type="button"
                  onClick={() => navigate(titleMatchLink(league))}
                  className="flex min-h-[56px] w-full items-center gap-3 px-5 py-3 text-left active:bg-muted/50"
                >
                  <Trophy className="h-7 w-7 shrink-0 p-1 text-reward" aria-hidden />
                  <span className="min-w-0 flex-1 text-body font-bold text-foreground">타이틀미션 · 심사 신청</span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
                </button>
              </li>
            )}
          </ol>
        )}
      </div>

      {extra}

      {levelHeading}

      {/* ── 레벨업까지 — 주인공은 '몇 번 더' 한 줄 (2026-10-28 리디자인). 레벨 자세히 보기 '심사' 탭과 같은 카드 ──
          타이틀매치 단추는 위 오늘의 코스에 있어 여기서는 끈다 */}
      <LevelUpRequestCard titleButton={false} />

      {/* ── 상세보기 — 한 줄 ── */}
      <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-elev-1">
        <button type="button" onClick={onOpenDetail} className="flex h-14 w-full items-center justify-between px-5 text-left active:bg-muted/50">
          <span className="text-body font-bold text-foreground">레벨 {toGlobalLevel(league, levelNumber)} 훈련 자세히 보기</span>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
        </button>
        {levelLinks}
      </div>

      {/* 영상 재생 모달 — body 로 portal: 상세 화면(animate-slide-up 루트) 안에서도 화면 기준으로 뜨게 */}
      {playing && createPortal(
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/85 p-4" onClick={() => setPlaying(null)}>
          <div className="w-full max-w-3xl" onClick={(e) => e.stopPropagation()}>
            {/* 실사 | 애니메이션 — 버전이 둘 이상이면 영상 아래에서 바꿔 본다 */}
            <OverlayMedia key={playing.id} url={playing.url} title={playing.title} variants={playing.variants} />
            <button
              type="button"
              onClick={() => { toggle(playing.id); setPlaying(null); }}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-primary py-3.5 text-body font-bold text-primary-foreground active:scale-[0.98]"
            >
              <CheckCircle2 className="h-4 w-4" /> 따라했어요
            </button>
          </div>
        </div>,
        document.body,
      )}

      {/* QR 체크인 — 홈 화면과 같은 스캐너·같은 qr-checkin 경로를 그대로 쓴다.
          XP 지급·중복 판정은 전부 Edge Function 이 하고, 여기서는 결과만 반영한다. */}
    </div>
  );
};

export default CoachTodayCard;
