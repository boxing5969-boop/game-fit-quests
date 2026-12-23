/**
 * 🎬 영상으로 배우기 — 153 콘텐츠 카드를 칸(칩)으로 골라 보는 선반 (2026-11-13 대표님 「추천대로 진행」)
 *
 *   · 회원(audience="member"): 훈련 탭 세 칸 중 ③ — 맨 위 붕대 감기 한 줄 → 칸 칩 → 카드 2열
 *       내 레벨까지의 카드가 먼저, 위 레벨은 「레벨 n부터」(잠그지 않음 · 결정 7번) · 워밍업 칸 맨 앞에 레벨 미션 워밍업 영상
 *       튜토리얼 2일차 2단계 표시(missions-tab-control)가 칩 줄에 붙는다 — 이름을 바꾸면 tutorialCampSteps 도 같이
 *   · 코치진(audience="staff"): 전략 회의 영상 칸 맨 위 「153 콘텐츠 카드」 — 코치 칸 · 검색 · 분 표시 · 카드 시트 맨 아래 단추
 *   · 카드를 누르면 TrainingDrillSheet(카드 시트) — 같은 칸의 「다음 동작 →」
 *   · 처음엔 6장만, 「더 보기」로 칸 전체 (첫 화면 길이 — 설계 문서 「휴대폰 약 두 화면」)
 *
 *   2026-11-14 대표님 「추천대로진행하자」 — 정리 편집 1단계 (lib/shelfLayout · services/shelfLayoutService)
 *   · 대표님 정리(전 지점 한 벌)를 따른다: 칸 순서 · 이름 · 칸마다 순서 · 회원에게 숨김(코치진은 맨 뒤 흐리게) ·
 *     맨 앞 고정(「추천」) · 합치기(남는 카드 시트에 「같은 동작」) · 묶음(폴더 — 누르면 그 줄 아래에 펼침)
 *   · 회원: 내 리그 위 카드는 칸마다 「다음 리그에서 배울 동작 n개」로 접힌다(결정 3번 · 대표님이 끌 수 있음)
 *   · 대표님 · 운영진(회원 화면에서만): 「편집」 또는 카드 길게 누르기 → 아이폰처럼 흔들림 · 끌어서 순서 ·
 *     다른 카드 위에 잠깐 = 합치기 · 묶기 · − = 회원에게 숨기기 · 카드 누르기 = 칸 옮기기 · 고정 … (shelfEdit/)
 *   · 보이지 않는 이용 기록: 영상으로 배우기를 본 날 · 칸 칩 · 묶음 · 레벨 미션 영상 열기(카드는 카드 시트가 남긴다)
 *
 *   2026-11-14 대표님 「다음 2단계진행」 — 내 수업 (training/myClass · lib/myClass · services/myClassService)
 *   · 담기: 타일 오른쪽 아래 + · 카드 시트 「내 수업에 담기」 · 길게 누르기(대표님 편집 계정은 길게 누르기 = 편집 그대로)
 *   · 칩 맨 앞 「내 수업」(담은 게 있을 때만 — 코치진은 회원님이 보여 준 수업이 있어도) → 카드 칸 대신 내 수업 목록
 *   · 주소 ?shelf=mine(&class=<id>) — 알림에서 들어오면 그 수업 편집 창(회원) · 보기 창(코치진)
 *
 *   2026-11-15 대표님 「3단계시작」 — 반응 · 의견 (training/react · lib/cardReact · services/cardReactService)
 *   · 카드 시트 아래 반응 칸(♥ · 쉬워요/어려워요 · 코치님께 의견 · 영상 찍어 주세요)은 TrainingDrillSheet 가 그린다
 *   · 회원: 머리 「찾기」 → 찾기 칸 · 결과가 0이면 「영상 찍어 주세요」 + 찾았는데 없는 동작 기록(보이지 않게)
 *   · 코치진: 찾기 칸 아래 「회원님 의견 n · 답 기다려요 m」 → 창 · 알림 ?opinion=<id> / 코치님 답 알림 ?card=<id> → 그 카드 시트
 *
 *   2026-11-15 대표님 「다음 4단계진행」 — 데이터 (lib/cardData · services/cardDataService · shelfEdit/ShelfDataSheet)
 *   · 대표님 · 운영진: 머리 📊 단추 · 편집 막대 「데이터」 · 월요일 요약 알림 ?data=1 → 데이터 창(줄 세우기 · 다음 촬영 목록)
 *     「카드에 숫자 붙이기」를 켜면 타일마다 본 회원 · 담기 · ♥ · 어려워요 한 줄(이 기기에 기억) · 편집 카드 창에 숫자 전부
 *   · 회원 · 코치진: 담은 회원이 5명을 넘는 카드에 「많이 담은」(숫자 없이 · 결정 5번)
 */
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { BarChart3, BookOpen, Check, ChevronDown, ChevronRight, ChevronUp, Clapperboard, MessageCircle, Minus, Plus, Search, Wand2, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { toGlobalLevel } from "@/lib/rankLabels";
import { cn } from "@/lib/utils";
import {
  MEMBER_SHELVES,
  SHELF_INFO,
  STAFF_SHELVES,
  cardLevel,
  cardMinutes,
  cardShelf,
  hasCardVideo,
  hasMemberVideo,
  videoWip,
  isMemberVisible,
  levelTag,
  normalizeShelf,
  searchCards,
  type Shelf,
  type TrainingCard,
} from "@/lib/trainingCards";
import {
  EMPTY_LAYOUT,
  addToFolder,
  arrangeShelves,
  cardKey,
  countHiddenTiles,
  findOverlaps,
  flattenLeaves,
  folderKey,
  isFolderKey,
  isLeafKey,
  leafName,
  mergedFrom,
  missionKey,
  removeFromFolder,
  setFoldUpper,
  setFolderItems,
  setHidden,
  setShelfItems,
  type ShelfFolderTile,
  type ShelfLeaf,
  type ShelfMission,
  type ShelfTile,
  type TileKey,
} from "@/lib/shelfLayout";
import { useCardPosters, useTrainingCards } from "@/services/trainingCardService";
import { logCardEvent, useCardBrief, useShelfLayout } from "@/services/shelfLayoutService";
import { realTechBook } from "@/lib/realTech";
import { REAL_TECH } from "@/data/realTech";
import { useCardPopular, useCardStats } from "@/services/cardDataService";
import { DEFAULT_DATA_DAYS, periodLabel, statParts, type FilmTarget } from "@/lib/cardData";
import ShelfDataSheet from "@/components/training/shelfEdit/ShelfDataSheet";
import TrainingDrillSheet from "@/components/TrainingDrillSheet";
import { DRAG_ROOT, useMenuDrag, type MenuDrop } from "@/components/home/menuEdit/useMenuDrag";
import { FadeTag, FolderThumb, Thumb } from "@/components/training/ShelfTiles";
import { useShelfEditor } from "@/components/training/shelfEdit/useShelfEditor";
import { ShelfEditBar, ShelfEditSheets, type EditSheet } from "@/components/training/shelfEdit/ShelfEditUi";
import MyClassPanel from "@/components/training/myClass/MyClassPanel";
import AutoClassSheet from "@/components/training/myClass/AutoClassSheet";
import type { AutoCandidate } from "@/lib/autoClass";
import MyClassLayer from "@/components/training/myClass/MyClassLayer";
import { primeAudio, useMyClassFlow } from "@/components/training/myClass/useMyClassFlow";
import { missionTitle, toPlanBlocks, type ClassItem } from "@/lib/myClass";
import { buzz } from "@/features/myboxer-visualization/mindAudio";
import type { ProgramBlock } from "@/services/strategyService";
import { askKey, cleanQuery } from "@/lib/cardReact";
import { titleMatches } from "@/lib/learnMissions";
import { primeLearnAudio } from "@/lib/learnAudio";
import { logSearchMiss, useCardOpinions, useCardReactActions } from "@/services/cardReactService";
import OpinionsSheet from "@/components/training/react/OpinionsSheet";
import { useVideoFixes } from "@/services/videoFixService";
import { fixCounts } from "@/lib/videoFix";
import { sceneCardFor } from "@/lib/learnScene";
import VideoFixListSheet from "@/components/training/videoFix/VideoFixListSheet";

export interface ShelfWarmup {
  id: string;
  title: string;
  poster: string | null;
  /** 레벨 미션 영상(2026-11-16) — 리그를 이은 레벨 · 칸. 없으면 워밍업 영상(워밍업 칸 맨 앞) */
  level?: number;
  shelf?: Shelf;
  /** 153 영상(153플레이의 153복싱짐 영상 · 153 PB 종목 시범 — lib/learnExtras) — 보기만 · 같은 레벨이면 카드 뒤 */
  extra?: boolean;
  /** 153 영상 타일 아래 한 줄 — 「153 레슨」 · 「153 PB 종목」 … */
  badge?: string;
  /** 인스타 릴스 — 첫 장면 그림이 없다 → 153 동작 장면 + 제목 썸네일 */
  reel?: boolean;
  /** 썸네일 장면을 고를 글 — 제목 + 꼬리표 */
  scene?: string;
}

interface TrainingShelfProps {
  audience?: "member" | "staff";
  /** 워밍업 칸 맨 앞 — 레벨 미션의 워밍업 영상(읽기만) */
  warmups?: ShelfWarmup[];
  onOpenWarmup?: (id: string) => void;
  /** 카드 시트 맨 아래 단추 (코치진) — close = 카드 시트 닫기 */
  sheetFooter?: (card: TrainingCard, close: () => void) => ReactNode;
  /** 코치진 — 회원님이 보여 준 수업을 볼 지점 (전략 회의의 지점) */
  branch?: string | null;
  /** 코치진 — 내 수업 편집 창 「이 수업으로 수업안 만들기」 → 전략 회의 「내 수업 짜기」 */
  onClassToPlan?: (plan: { title: string; blocks: ProgramBlock[] }) => void;
}

const FIRST_COUNT = 6;
const COLS = 2;
const shelfKey = (aud: string) => `153learn:shelf:${aud}`;
const MINE = "mine";
const readMine = (aud: string): boolean => {
  try {
    return window.localStorage.getItem(shelfKey(aud)) === MINE;
  } catch {
    return false;
  }
};
const FOLDER_PREFIX = "fold:";
const DATA_NUMS_KEY = "153learn:datanums";
const LAYOUT_SPRING = { type: "spring", stiffness: 520, damping: 40, mass: 0.7 } as const;

const readShelf = (aud: string, allowed: readonly Shelf[]): Shelf => {
  try {
    const v = normalizeShelf(window.localStorage.getItem(shelfKey(aud)), allowed);
    if (v) return v;
  } catch {
    /* 무시 */
  }
  // 처음 온 사람은 워밍업부터(칩 맨 앞은 실전 기술 — 2026-12-24)
  return allowed.includes("warmup") ? "warmup" : allowed[0];
};

/** 끌기 미리보기 순서대로 다시 늘어놓기 (미리보기에 없는 칸은 뒤에) */
function arrange<T extends { key: string }>(list: readonly T[], order: readonly string[] | null): T[] {
  if (!order) return [...list];
  const by = new Map(list.map((e) => [e.key, e]));
  const out: T[] = [];
  for (const k of order) {
    const e = by.get(k);
    if (e) {
      out.push(e);
      by.delete(k);
    }
  }
  return [...out, ...by.values()];
}

interface OpenCard {
  card: TrainingCard;
  list: TrainingCard[];
}

/** 미션 타일의 칸 이름 · 색 — 레벨 미션 영상은 그 칸(스텝 · 기본기 …), 워밍업 영상은 '워밍업' (2026-11-16) */
const missionInfo = (m: ShelfMission): { label: string; color: string } =>
  m.level && m.shelf ? { label: SHELF_INFO[m.shelf].label, color: SHELF_INFO[m.shelf].color } : { label: "워밍업", color: SHELF_INFO.warmup.color };


const TrainingShelf = ({ audience = "member", warmups = [], onOpenWarmup, sheetFooter, branch, onClassToPlan }: TrainingShelfProps) => {
  const staff = audience === "staff";
  const navigate = useNavigate();
  const { progress, role, user } = useAuth();
  const myLevel = progress ? toGlobalLevel(progress.current_rank, progress.current_level) : 1;
  const cardsQ = useTrainingCards();
  const layoutQ = useShelfLayout();
  const editor = useShelfEditor(layoutQ.data);
  const clientAdmin = role === "admin" || role === "super_admin";
  const st = layoutQ.data;
  const canEdit = !staff && clientAdmin && !!st && (st.available ? st.canEdit : st.demo);
  const editing = canEdit && editor.editing;
  const layout = editor.draft ?? st?.layout ?? EMPTY_LAYOUT;
  const allowed = staff ? STAFF_SHELVES : MEMBER_SHELVES;
  const [params, setParams] = useSearchParams();
  const [shelf, setShelfState] = useState<Shelf>(() => {
    return normalizeShelf(params.get("shelf"), allowed) ?? readShelf(audience, allowed);
  });
  const [mine, setMineState] = useState<boolean>(() => params.get("shelf") === MINE || readMine(audience));
  const [expanded, setExpanded] = useState(false);
  const [upperOpen, setUpperOpen] = useState(false);
  const [openFolder, setOpenFolder] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  // 회원 찾기 (2026-11-15 3단계) — 머리 「찾기」를 누르면 찾기 칸이 열린다(코치진은 늘)
  const [memberSearch, setMemberSearch] = useState(false);
  const [askedQueries, setAskedQueries] = useState<ReadonlySet<string>>(() => new Set());
  const [opinionsOpen, setOpinionsOpen] = useState(false);
  const [opinionFocus, setOpinionFocus] = useState<string | null>(null);
  const [open, setOpen] = useState<OpenCard | null>(null);
  const [sheet, setSheet] = useState<EditSheet>(null);
  // 🎬 영상 고치기 (2026-11-17 · 대표님 · 운영진) — 머리 단추 → 새 영상 확인 · 고쳐 달라고 한 것 · 다 고친 것
  const fixQ = useVideoFixes(canEdit);
  const fixData = fixQ.data?.available && fixQ.data.data?.canEdit ? fixQ.data.data : null;
  const fixN = fixCounts(fixData);
  const [fixListOpen, setFixListOpen] = useState(false);
  // 4단계 데이터 창 (대표님 · 운영진) — 기간 · 지점 · 카드에 숫자 붙이기(이 기기에 기억)
  const [dataOpen, setDataOpen] = useState(false);
  const [dataDays, setDataDays] = useState<number>(DEFAULT_DATA_DAYS);
  const [dataBranch, setDataBranch] = useState<string | null>(null);
  const [tileNumbers, setTileNumbersState] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(DATA_NUMS_KEY) === "1";
    } catch {
      return false;
    }
  });
  const setTileNumbers = (v: boolean) => {
    setTileNumbersState(v);
    try {
      window.localStorage.setItem(DATA_NUMS_KEY, v ? "1" : "0");
    } catch {
      /* 무시 */
    }
  };
  const [dataWanted, setDataWanted] = useState(() => !staff && params.get("data") === "1");
  // 5단계 자동 짜기 — 「수업 짜기」 · 내 수업 칸 「자동으로 짜기」 · 훈련 탭 「자율 운동」에서 ?auto=1
  const [autoOpen, setAutoOpen] = useState(false);
  const [autoWanted, setAutoWanted] = useState(() => !staff && params.get("auto") === "1");
  const sectionRef = useRef<HTMLElement | null>(null);

  const setShelf = (s: Shelf, byTap = false) => {
    setShelfState(s);
    setMineState(false);
    setExpanded(false);
    setUpperOpen(false);
    setOpenFolder(null);
    try {
      window.localStorage.setItem(shelfKey(audience), s);
    } catch {
      /* 무시 */
    }
    if (byTap && !staff && !editing && user) logCardEvent(`s:${s}`, "open", { daily: true });
  };
  const openMine = () => {
    setMineState(true);
    setOpenFolder(null);
    try {
      window.localStorage.setItem(shelfKey(audience), MINE);
    } catch {
      /* 무시 */
    }
    if (!staff && user) logCardEvent(`s:${MINE}`, "open", { daily: true });
  };

  // 기능 검색 · 옛 훈련 라이브러리 주소 → /missions?learn=1 (&shelf=step) 이면 이 칸으로 내려온다.
  // 주소를 지우면 이 효과가 다시 돌므로 내려가기는 따로 기억해 둔다(예전엔 지우는 순간 내려가기 예약까지 취소됐다).
  const learnParam = params.get("learn");
  const [scrollWanted, setScrollWanted] = useState(() => !staff && learnParam === "1");
  useEffect(() => {
    if (staff || learnParam !== "1") return;
    const fromUrl = normalizeShelf(params.get("shelf"), allowed);
    if (fromUrl) setShelf(fromUrl);
    else if (params.get("shelf") === MINE) setMineState(true);
    setScrollWanted(true);
    const next = new URLSearchParams(params);
    next.delete("learn");
    next.delete("shelf");
    next.delete("data");
    next.delete("auto");
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [learnParam, params, setParams, staff]);
  // 월요일 요약 알림 ?data=1 — 데이터 창(관리자 화면일 때만 · 역할을 늦게 읽어도 열리게 기억해 둔다)
  const dataParam = params.get("data");
  useEffect(() => {
    if (staff || dataParam !== "1") return;
    setDataWanted(true);
    if (learnParam === "1") return; // learn 을 지울 때 같이 지운다
    const next = new URLSearchParams(params);
    next.delete("data");
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staff, dataParam]);
  const autoParam = params.get("auto");
  useEffect(() => {
    if (staff || autoParam !== "1") return;
    setAutoWanted(true);
    if (learnParam === "1") return;
    const next = new URLSearchParams(params);
    next.delete("auto");
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staff, autoParam]);
  // 위 칸(오늘 할 것 · 내 레벨)이 늦게 그려지며 밀어내도 이 칸에 닿도록, 카드를 읽은 뒤 몇 번 더 맞춘다
  useEffect(() => {
    if (!scrollWanted || cardsQ.isLoading) return;
    const go = () => sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    const timers = [200, 900, 1700].map((ms) => window.setTimeout(go, ms));
    const done = window.setTimeout(() => setScrollWanted(false), 1800);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.clearTimeout(done);
    };
  }, [scrollWanted, cardsQ.isLoading]);

  const visible = useMemo(
    () => (cardsQ.data ?? []).filter((c) => (staff ? c.is_active !== false : isMemberVisible(c))),
    [cardsQ.data, staff],
  );
  const missions: ShelfMission[] = useMemo(
    () =>
      onOpenWarmup
        ? warmups.map((w) => ({
            id: w.id,
            title: w.title,
            poster: w.poster,
            level: w.level,
            shelf: w.shelf,
            extra: w.extra,
            badge: w.badge,
            reel: w.reel,
            scene: w.scene,
          }))
        : [],
    [warmups, onOpenWarmup],
  );
  // 내 수업에 담는 건 미션 · 카드만 — 153 영상은 서버의 미션 표에 없다
  const classMissions = useMemo(() => missions.filter((m) => !m.extra), [missions]);
  const arranged = useMemo(
    () => arrangeShelves(visible, missions, layout, { audience, myLevel, editing }),
    [visible, missions, layout, audience, myLevel, editing],
  );
  const shelfIds = arranged.map((s) => s.id);
  const current: Shelf = shelfIds.includes(shelf) ? shelf : shelfIds[0] ?? allowed[0];
  const cur = arranged.find((s) => s.id === current) ?? null;
  const posterOf = useCardPosters(visible);
  // 🖼 릴스 썸네일 (2026-11-17) — 그 영상이 다루는 동작의 153 카드 첫 장면(회원에게 보이고 첫 장면이 있는 카드) + 제목
  const sceneCards = useMemo(() => visible.filter((c) => !!c.poster_path && isMemberVisible(c)), [visible]);
  // 실전 기술 칸 맨 위 — 「복싱 실전 기술 모음집」 PDF (2026-12-24 대표님 「PDF랑 같이 보일수있도록」)
  const book = current === "real" ? realTechBook(REAL_TECH) : null;
  const scenePoster = (m: ShelfMission): string | null => {
    if (!m.extra || !m.reel) return m.poster;
    const c = sceneCardFor(m.scene || m.title, m.id, sceneCards);
    return c ? posterOf(c) : null;
  };

  // ── 내 수업 (2단계) ──
  const flow = useMyClassFlow({
    audience,
    userId: user?.id ?? null,
    cards: cardsQ.data ?? [],
    missions: classMissions,
    branch,
    paused: editing,
  });
  const mineChip = flow.available && !editing && (flow.classes.length > 0 || (staff && flow.shared.length > 0));
  // ── 5단계 자동 짜기 — 회원님께 보이는 동작만(숨김 · 합친 카드 · 다음 리그 · 153 영상 · 준비 · 코치 칸 빼고 · 코치진은 숨긴 카드까지) ──
  const autoPool = useMemo<AutoCandidate[]>(() => {
    const out: AutoCandidate[] = [];
    const seen = new Set<string>();
    for (const sh of arranged) {
      if (sh.id === "prep" || sh.id === "coach") continue;
      for (const t of sh.tiles) {
        for (const x of t.kind === "folder" ? t.tiles : [t]) {
          if (seen.has(x.key) || x.mergedInto || (!staff && x.hidden)) continue;
          seen.add(x.key);
          if (x.kind === "card") {
            out.push({ key: x.key, name: x.card.name, shelf: cardShelf(x.card).id, level: cardLevel(x.card), video: staff ? hasCardVideo(x.card) : hasMemberVideo(x.card) });
          } else if (!x.mission.extra) {
            out.push({ key: x.key, name: missionTitle(x.mission.title), shelf: x.mission.shelf ?? "warmup", level: x.mission.level ?? 1, video: true });
          }
        }
      }
    }
    return out;
  }, [arranged, staff]);
  useEffect(() => {
    if (!autoWanted || !flow.ready) return;
    setAutoWanted(false);
    if (flow.available) setAutoOpen(true);
  }, [autoWanted, flow.ready, flow.available]);
  const saveAuto = async (name: string, items: ClassItem[]) => {
    const id = await flow.createFrom(name, items);
    if (!id) return;
    setAutoOpen(false);
    setMineState(true);
  };
  const showMine = mine && mineChip;
  // 알림에서 ?shelf=mine&class=<id> — 내 수업이면 편집 창, 코치진이 보는 회원 수업이면 보기 창
  const classParam = params.get("class");
  useEffect(() => {
    if (!classParam || !flow.ready) return;
    if (flow.available) {
      if (flow.classes.some((c) => c.id === classParam)) flow.openEditor(classParam);
      else if (staff && flow.shared.some((c) => c.id === classParam)) flow.openShared(classParam);
      setMineState(true);
    }
    const next = new URLSearchParams(params);
    next.delete("class");
    next.delete("learn");
    if (next.get("shelf") === MINE) next.delete("shelf");
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classParam, flow.ready, flow.available]);

  // 길게 누르기 = 담기 (대표님 편집 계정은 길게 누르기가 편집이라 + 단추 · 카드 시트로)
  const holdOn = flow.available && !canEdit;
  const holdRef = useRef<{ timer: number | null; x: number; y: number; fired: boolean }>({ timer: null, x: 0, y: 0, fired: false });
  const holdEnd = () => {
    const h = holdRef.current;
    if (h.timer) window.clearTimeout(h.timer);
    h.timer = null;
  };
  const holdStart = (ev: React.PointerEvent, leaf: ShelfLeaf) => {
    const h = holdRef.current;
    holdEnd();
    if (leaf.kind === "mission" && leaf.mission.extra) return;
    h.fired = false;
    h.x = ev.clientX;
    h.y = ev.clientY;
    h.timer = window.setTimeout(() => {
      h.timer = null;
      h.fired = true;
      buzz(15);
      void flow.save(leaf);
    }, 450);
  };
  const holdMove = (ev: React.PointerEvent) => {
    const h = holdRef.current;
    if (h.timer && (Math.abs(ev.clientX - h.x) > 10 || Math.abs(ev.clientY - h.y) > 10)) holdEnd();
  };
  const holdConsume = () => {
    const h = holdRef.current;
    if (!h.fired) return false;
    h.fired = false;
    return true;
  };

  // 코치님 「이 수업으로 수업안 만들기」 — 내 수업 항목 → 수업안 블록
  const cardById = useMemo(() => new Map((cardsQ.data ?? []).map((c) => [c.id, c])), [cardsQ.data]);
  const toPlan = onClassToPlan
    ? (c: { name: string; items: ClassItem[] }) => {
        const blocks = toPlanBlocks(c.items, {
          card: (id) => cardById.get(id),
          mission: (id) => {
            const r = flow.resolve(missionKey(id));
            return r?.kind === "mission" ? { id, title: r.mission.title } : undefined;
          },
        });
        if (!blocks.length) {
          toast.error("수업안에 넣을 카드가 없어요");
          return;
        }
        flow.closeEditor();
        onClassToPlan({ title: c.name, blocks });
      }
    : undefined;

  // 모든 잎 (key → 잎) — 「같은 동작」 · 편집 창 · 끄는 그림
  const leafByKey = useMemo(() => {
    const m = new Map<TileKey, ShelfLeaf>();
    for (const s of arranged) for (const t of [...s.tiles, ...s.upper]) for (const x of t.kind === "folder" ? t.tiles : [t]) m.set(x.key, x);
    return m;
  }, [arranged]);

  const overlaps = useMemo(() => (editing ? findOverlaps(arranged, layout) : []), [editing, arranged, layout]);
  const hiddenCount = useMemo(() => (editing ? countHiddenTiles(arranged) : 0), [editing, arranged]);
  const allKeys = useMemo(() => [...leafByKey.keys(), ...arranged.flatMap((s) => s.tiles.filter((t) => t.kind === "folder").map((t) => t.key))], [leafByKey, arranged]);
  const briefQ = useCardBrief(editing, allKeys);
  const brief = briefQ.data ?? null;

  // ── 4단계 데이터 (대표님 · 운영진) · 「많이 담은 동작」(모두) ──
  useEffect(() => {
    if (!dataWanted || !canEdit) return;
    setDataOpen(true);
    setDataWanted(false);
  }, [dataWanted, canEdit]);
  const statsQ = useCardStats(canEdit && (dataOpen || tileNumbers || editing), dataDays, dataBranch, allKeys);
  const stats = statsQ.data ?? null;
  const showNumbers = canEdit && tileNumbers && !!stats;
  const statsLabel = `${periodLabel(dataDays)}${dataBranch ? ` · ${dataBranch.replace(/^153복싱짐\s*/, "")}` : ""}`;
  const popularQ = useCardPopular(!!user && !editing, allKeys);
  const popular = popularQ.data;
  // 다음 촬영 목록 — 회원에게 보이는 카드(숨긴 카드 포함 · 촬영 뒤 다시 꺼내는 카드라서)
  const filmTargets = useMemo(() => {
    const m = new Map<string, FilmTarget>();
    for (const c of visible) m.set(cardKey(c.id), { key: cardKey(c.id), name: c.name, hasVideo: hasMemberVideo(c) });
    return m;
  }, [visible]);
  const matchQuery = useMemo(
    () => (q: string): FilmTarget | null => {
      const hit = searchCards(visible, q)[0];
      return hit ? filmTargets.get(cardKey(hit.id)) ?? null : null;
    },
    [visible, filmTargets],
  );
  const itemName = (key: string) => {
    const leaf = leafByKey.get(key);
    if (leaf) return leafName(leaf);
    if (key.startsWith("c:")) return (cardsQ.data ?? []).find((c) => c.id === key.slice(2))?.name ?? "카드";
    return missions.find((x) => x.id === key.slice(2))?.title.replace(/\[[^\]]*\]/g, "").trim() || "미션 영상";
  };

  const searching = (staff || (memberSearch && !editing)) && query.trim().length > 0;
  // 회원 찾기는 회원에게 보이는 카드만(숨김 · 합친 카드 빼고 — 접힌 위 리그 · 묶음 안 카드는 포함)
  const searchPool = useMemo(
    () =>
      staff
        ? visible
        : [...leafByKey.values()]
            .filter((x): x is Extract<ShelfLeaf, { kind: "card" }> => x.kind === "card" && !x.hidden && !x.mergedInto)
            .map((x) => x.card),
    [staff, visible, leafByKey],
  );
  const searchList = useMemo(() => (searching ? searchCards(searchPool, query) : []), [searching, searchPool, query]);
  // 레벨 미션 · 워밍업 영상도 찾기에 (2026-11-16) — 숨김 · 합친 것 빼고, 카드 결과 앞에
  const missionHits = useMemo(
    () =>
      searching
        ? [...leafByKey.values()].filter(
            (x): x is Extract<ShelfLeaf, { kind: "mission" }> =>
              x.kind === "mission" && !x.hidden && !x.mergedInto && titleMatches(x.mission.title, query),
          )
        : [],
    [searching, leafByKey, query],
  );
  const hiddenSet = useMemo(() => new Set(layout.hidden ?? []), [layout.hidden]);

  // 찾았는데 없는 동작 — 회원 찾기 결과가 0이면 잠깐 기다렸다 한 번(보이지 않게 · 같은 검색어는 이 창에서 한 번)
  const missKey = !staff && searching && searchList.length === 0 && missionHits.length === 0 && !cardsQ.isLoading ? askKey(query) : null;
  useEffect(() => {
    if (!missKey || !user) return;
    const q = query;
    const t = window.setTimeout(() => logSearchMiss(q), 1500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missKey, user]);
  const reactActions = useCardReactActions();
  const askFilmForQuery = async () => {
    const k = askKey(query);
    if (!k) return;
    try {
      await reactActions.askFilm({ query: cleanQuery(query) });
      setAskedQueries((s) => new Set(s).add(k));
      toast.success("요청했어요", { description: "많이 요청한 동작부터 찍어요" });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const closeMemberSearch = () => {
    setMemberSearch(false);
    setQuery("");
  };

  // 코치진 — 회원님 의견 목록(지난 60일 · 그 지점) · 알림 ?opinion=<id> 이면 창을 열고 그 의견으로
  const opinionsQ = useCardOpinions(branch, staff && !!user);
  const opinionState = opinionsQ.data?.available ? opinionsQ.data : null;
  const opinionParam = params.get("opinion");
  useEffect(() => {
    if (!staff || !opinionParam || opinionsQ.isLoading) return;
    setOpinionFocus(opinionParam);
    setOpinionsOpen(true);
    const next = new URLSearchParams(params);
    next.delete("opinion");
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staff, opinionParam, opinionsQ.isLoading]);

  // 알림 ?card=<id> (코치님 답) — 그 카드 시트를 연다
  const cardParam = params.get("card");
  useEffect(() => {
    if (!cardParam || cardsQ.isLoading) return;
    const c = (cardsQ.data ?? []).find((x) => x.id === cardParam);
    if (c && (staff ? c.is_active !== false : isMemberVisible(c))) setOpen({ card: c, list: [c] });
    const next = new URLSearchParams(params);
    next.delete("card");
    next.delete("learn");
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardParam, cardsQ.isLoading]);

  // 「영상으로 배우기」를 본 날 — 하루 한 번 (회원 화면 · 보이게 된 때)
  useEffect(() => {
    if (staff || editing || !user || !sectionRef.current || typeof IntersectionObserver === "undefined") return;
    const el = sectionRef.current;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          logCardEvent("shelf", "shelf", { daily: true });
          io.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [staff, editing, user, cardsQ.isLoading]);

  // ── 끌기 (대표님 편집) ──
  const tiles = cur?.tiles ?? [];
  const folderTile = (id: string | null) => (id ? (tiles.find((t) => t.kind === "folder" && t.id === id) as ShelfFolderTile | undefined) ?? null : null);
  const openFolderTile = folderTile(openFolder);
  const nameOf = (k: TileKey) => {
    const leaf = leafByKey.get(k);
    if (leaf) return leafName(leaf);
    const f = tiles.find((t) => t.key === k);
    return f?.kind === "folder" ? f.name : "카드";
  };

  const onDrop = (d: MenuDrop) => {
    if (!cur) return;
    if (d.kind === "reorder") {
      if (d.container === DRAG_ROOT) editor.apply(setShelfItems(layout, cur.id, d.order), `순서 · ${cur.label}`);
      else if (d.container.startsWith(FOLDER_PREFIX)) editor.apply(setFolderItems(layout, d.container.slice(FOLDER_PREFIX.length), d.order), "묶음 안 순서");
      return;
    }
    if (d.kind === "toRoot") {
      editor.apply(removeFromFolder(layout, cur.id, tiles.map((t) => t.key), d.id, d.beforeId), `묶음에서 빼기 · ${nameOf(d.id)}`);
      return;
    }
    // 다른 카드 위에 놓기 — 묶음이면 넣기, 카드면 합치기 · 묶기 고르기
    if (isFolderKey(d.target)) {
      const next = addToFolder(layout, cur.id, tiles.map((t) => t.key), d.target.slice(2), d.id);
      if (next === layout) {
        toast.error("이 묶음에는 더 넣을 수 없어요");
        return;
      }
      editor.apply(next, `묶음에 넣기 · ${nameOf(d.id)}`);
      toast.success(`‘${nameOf(d.id)}’을(를) ‘${nameOf(d.target)}’ 묶음에 넣었어요`);
      return;
    }
    setSheet({ kind: "merge", dragged: d.id, target: d.target });
  };

  const drag = useMenuDrag({
    editing,
    onLongPress: () => {
      if (canEdit) editor.start();
    },
    onStart: (_id, container) => {
      if (container === DRAG_ROOT) setOpenFolder(null);
    },
    orderOf: (container) => {
      if (container === DRAG_ROOT) return tiles.map((t) => t.key);
      const f = folderTile(container.startsWith(FOLDER_PREFIX) ? container.slice(FOLDER_PREFIX.length) : null);
      return f ? f.tiles.map((t) => t.key) : [];
    },
    canMerge: (dragId, targetId) => isLeafKey(dragId) && dragId !== targetId && (isLeafKey(targetId) || isFolderKey(targetId)),
    onDrop,
  });

  const hide = (key: TileKey, on: boolean) => {
    const prev = layout;
    editor.apply(setHidden(layout, key, on), `${on ? "숨김" : "다시 보임"} · ${nameOf(key)}`);
    if (on)
      toast(`‘${nameOf(key)}’ — 회원님께 숨겼어요`, {
        description: "코치님 화면엔 흐리게 남아요",
        duration: 5000,
        action: { label: "되돌리기", onClick: () => editor.apply(prev, `다시 보임 · ${nameOf(key)}`) },
      });
  };

  // 카드 시트 · 레벨 미션 열기
  const cardsIn = (list: readonly ShelfTile[]) =>
    flattenLeaves(list)
      .filter((x): x is Extract<ShelfLeaf, { kind: "card" }> => x.kind === "card" && !x.hidden && !x.mergedInto)
      .map((x) => x.card);
  const extraIds = useMemo(() => new Set(missions.filter((m) => m.extra).map((m) => m.id)), [missions]);
  const openMission = (id: string) => {
    // 153 영상은 이용 기록을 남기지 않는다 — 서버가 미션 표에서 찾는 기록이라
    if (user && !staff && !extraIds.has(id)) logCardEvent(missionKey(id), "open");
    onOpenWarmup?.(id);
  };
  const openLeaf = (leaf: ShelfLeaf, list: TrainingCard[]) => {
    if (leaf.kind === "mission") openMission(leaf.mission.id);
    else {
      primeLearnAudio(); // 누른 순간 소리를 깨워 둔다 — 카드 시트가 소리 켠 영상 · 설명 듣기를 자동으로 (2026-11-16)
      setOpen({ card: leaf.card, list: list.some((c) => c.id === leaf.card.id) ? list : [leaf.card] });
    }
  };
  const openKey = (key: TileKey) => {
    const leaf = leafByKey.get(key);
    if (leaf) openLeaf(leaf, cardsIn(tiles));
  };

  const related = useMemo(() => {
    if (!open) return [];
    // 합친 카드는 회원 화면 타일에 없다 — 보이는 카드 · 미션 전부에서 찾는다
    const find = (k: TileKey): ShelfLeaf | null => {
      const hit = leafByKey.get(k);
      if (hit) return hit;
      const base = { key: k, hidden: false, pinned: false, mergedInto: null };
      if (k.startsWith("c:")) {
        const c = visible.find((x) => x.id === k.slice(2));
        return c ? { ...base, kind: "card", card: c } : null;
      }
      const m = missions.find((x) => x.id === k.slice(2));
      return m ? { ...base, kind: "mission", mission: m } : null;
    };
    return mergedFrom(layout, cardKey(open.card.id))
      .map(find)
      .filter((x): x is ShelfLeaf => !!x)
      .map((x) => ({
        key: x.key,
        label: leafName(x),
        onOpen: () => {
          if (x.kind === "mission") {
            setOpen(null);
            openMission(x.mission.id);
          } else setOpen({ card: x.card, list: [x.card] });
        },
      }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, layout, leafByKey, visible, missions]);

  const onTileClick = (t: ShelfTile, list: TrainingCard[]) => {
    if (drag.consumeClick()) return;
    if (holdConsume()) return;
    if (t.kind === "folder") {
      const next = openFolder === t.id ? null : t.id;
      setOpenFolder(next);
      if (next && !editing && !staff && user) logCardEvent(folderKey(t.id), "open", { daily: true });
      return;
    }
    if (editing) {
      setSheet({ kind: "item", key: t.key });
      return;
    }
    openLeaf(t, list);
  };

  // 카드도 워밍업 영상도 없으면(옛 DB · 표 없음) 회원 화면에서는 칸째 숨긴다
  if (!cardsQ.isLoading && visible.length === 0 && missions.length === 0 && !staff) return null;

  // ── 타일 하나 ──
  const tileLabel = (t: ShelfTile): { sub: string; strong: boolean } => {
    if (t.kind === "folder") return { sub: `카드 ${t.tiles.length}장`, strong: false };
    if (t.kind === "mission") {
      const lv = t.mission.level;
      if (t.mission.extra) {
        const badge = t.mission.badge || "153 영상";
        if (staff || editing) return { sub: lv ? `${badge} · 레벨 ${lv}` : badge, strong: false };
        return { sub: lv && lv > Math.max(1, myLevel) ? `${badge} · 레벨 ${lv}부터` : badge, strong: false };
      }
      if (!lv) return { sub: "워밍업 영상", strong: false };
      if (staff || editing) return { sub: `레벨 ${lv} · 레벨 미션 영상`, strong: false };
      const upcoming = lv > Math.max(1, myLevel);
      return { sub: upcoming ? `레벨 ${lv}부터` : `레벨 ${lv}`, strong: !upcoming };
    }
    const c = t.card;
    const info = cardShelf(c);
    if (editing) {
      if (t.mergedInto) return { sub: `합침 · ${nameOf(t.mergedInto)}`, strong: false };
      return { sub: `${c.level_min ? `레벨 ${c.level_min} · ` : ""}${cardMinutes(c)}분`, strong: false };
    }
    if (staff) {
      const base = `${searching ? `${info.label} · ` : ""}${cardMinutes(c)}분${c.level_min ? ` · 레벨 ${c.level_min}` : ""}`;
      if (t.mergedInto) return { sub: `합친 카드 · ${base}`, strong: false };
      if (t.hidden) return { sub: `회원에게 숨김 · ${base}`, strong: false };
      return { sub: base, strong: false };
    }
    const tag = levelTag(c, myLevel);
    return { sub: tag?.text ?? info.label, strong: !!tag && !tag.upcoming };
  };

  const renderTile = (t: ShelfTile, container: string, idx: number, list: TrainingCard[]) => {
    const dragging = drag.view.dragId === t.key;
    const merge = drag.view.mergeTarget === t.key;
    const faded = (editing || staff) && (t.hidden || !!t.mergedInto);
    const count = editing && !showNumbers ? brief?.items.get(t.key)?.users ?? null : null;
    const nums = showNumbers && t.kind !== "folder" ? statParts(stats?.items.get(t.key)) : [];
    const isPopular = !editing && t.kind !== "folder" && !!popular?.has(t.key);
    const isOpenFolder = t.kind === "folder" && openFolder === t.id;
    const { sub, strong } = tileLabel(t);
    const title = t.kind === "folder" ? t.name : leafName(t);
    let thumb: ReactNode;
    if (t.kind === "folder") {
      thumb = (
        <FolderThumb
          pinned={t.pinned}
          count={count}
          items={t.tiles.map((x) => ({
            src: x.kind === "card" ? posterOf(x.card) : x.mission.poster,
            color: x.kind === "card" ? cardShelf(x.card).color : missionInfo(x.mission).color,
            label: leafName(x),
          }))}
        />
      );
    } else if (t.kind === "mission") {
      thumb = (
        <Thumb
          src={scenePoster(t.mission)}
          color={missionInfo(t.mission).color}
          label={missionInfo(t.mission).label}
          caption={t.mission.extra && t.mission.reel ? t.mission.title : undefined}
          video
          pinned={t.pinned}
          count={count}
          editing={editing}
          popular={isPopular}
        >
          {editing && t.hidden && <FadeTag text="회원님께 숨김" />}
        </Thumb>
      );
    } else {
      const info = cardShelf(t.card);
      thumb = (
        <Thumb
          src={posterOf(t.card)}
          color={info.color}
          label={info.label}
          video={staff || editing ? hasCardVideo(t.card) : hasMemberVideo(t.card)}
          wip={!(staff || editing) && videoWip(t.card)}
          pinned={t.pinned}
          count={count}
          editing={editing}
          popular={isPopular}
        >
          {editing && (t.hidden || t.mergedInto) && <FadeTag text={t.mergedInto ? "합침" : "회원님께 숨김"} />}
        </Thumb>
      );
    }
    return (
      <motion.div
        key={`${container}:${t.key}`}
        ref={canEdit ? drag.registerSlot(t.key, container) : undefined}
        layout={editing ? "position" : false}
        transition={LAYOUT_SPRING}
        className={cn("relative min-w-0", dragging && "opacity-0")}
      >
        <button
          type="button"
          onPointerDown={
            canEdit ? (ev) => drag.onPointerDown(ev, t.key, container) : holdOn && t.kind !== "folder" ? (ev) => holdStart(ev, t) : undefined
          }
          onPointerMove={holdOn ? holdMove : undefined}
          onPointerUp={holdOn ? holdEnd : undefined}
          onPointerCancel={holdOn ? holdEnd : undefined}
          onPointerLeave={holdOn ? holdEnd : undefined}
          onClick={() => onTileClick(t, list)}
          onContextMenu={canEdit || holdOn ? (ev) => ev.preventDefault() : undefined}
          aria-expanded={t.kind === "folder" ? isOpenFolder : undefined}
          aria-label={editing ? `${title} — 끌어서 옮기기, 누르면 고치기` : undefined}
          className={cn(
            "block w-full select-none overflow-hidden rounded-2xl border bg-card text-left shadow-elev-1 transition-all [-webkit-touch-callout:none]",
            !editing && "active:scale-[0.98]",
            isOpenFolder ? "border-primary ring-2 ring-primary/40" : "border-border",
            merge && "scale-[1.04] ring-2 ring-primary ring-offset-2 ring-offset-background",
            faded && "opacity-50",
          )}
        >
          <span
            className={cn("block", editing && !dragging && "animate-menu-jiggle motion-reduce:animate-none")}
            style={editing && idx % 2 === 1 ? { animationDelay: "-0.14s" } : undefined}
          >
            <span data-slot-icon className={cn("block", editing && "touch-none")}>
              {thumb}
            </span>
            <span className="block p-3">
              <span className="line-clamp-2 block text-body font-bold leading-snug text-foreground">{title}</span>
              <span className={cn("mt-0.5 block truncate text-label", strong ? "font-bold text-primary" : "text-muted-foreground")}>{sub}</span>
              {nums.length > 0 && <span className="mt-1 block text-label font-bold text-foreground">{nums.join(" · ")}</span>}
            </span>
          </span>
        </button>
        {flow.available && !editing && t.kind !== "folder" && !(t.kind === "mission" && t.mission.extra) && (
          <div className="pointer-events-none absolute inset-x-0 top-0 aspect-square">
            <button
              type="button"
              data-no-drag
              onClick={(ev) => {
                ev.stopPropagation();
                void flow.save(t);
              }}
              aria-label={flow.savedKeys.has(t.key) ? `${title} — 내 수업에 담겨 있어요 · 다른 수업에도 담기` : `${title} 내 수업에 담기`}
              className={cn(
                "pointer-events-auto absolute bottom-2 right-2 flex h-9 w-9 items-center justify-center rounded-full shadow-elev-1 transition-transform active:scale-90",
                flow.savedKeys.has(t.key) ? "bg-primary text-primary-foreground" : "bg-white/95 text-foreground",
              )}
            >
              {flow.savedKeys.has(t.key) ? <Check className="h-4 w-4" strokeWidth={3} aria-hidden /> : <Plus className="h-4 w-4" strokeWidth={3} aria-hidden />}
            </button>
          </div>
        )}
        {editing && !dragging && (
          <button
            type="button"
            data-no-drag
            onClick={() => hide(t.key, !t.hidden)}
            aria-label={t.hidden ? `${title} 다시 보이기` : `${title} 회원님께 숨기기`}
            className={cn(
              "absolute -left-1.5 -top-1.5 z-[1] flex h-7 w-7 items-center justify-center rounded-full shadow-elev-1 transition-transform active:scale-90",
              t.hidden ? "bg-primary text-primary-foreground" : "bg-foreground/85 text-background",
            )}
          >
            {t.hidden ? <Plus className="h-4 w-4" strokeWidth={3} aria-hidden /> : <Minus className="h-4 w-4" strokeWidth={3} aria-hidden />}
          </button>
        )}
      </motion.div>
    );
  };

  // ── 펼친 묶음 (그 줄 바로 아래) ──
  const folderPanel = (f: ShelfFolderTile) => {
    const container = `${FOLDER_PREFIX}${f.id}`;
    const inner = arrange(f.tiles, drag.view.container === container ? drag.view.order : null);
    const list = cardsIn(f.tiles);
    return (
      <motion.div
        key={`panel-${f.id}`}
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
        className="col-span-2 rounded-2xl bg-secondary/70 ring-1 ring-border/60"
      >
        <div ref={editing ? drag.setPanel : undefined} className="p-2.5">
          <div className="mb-2 flex items-center justify-between gap-2 px-1">
            <p className="min-w-0 truncate text-label font-bold text-muted-foreground">
              {f.name} · {f.tiles.length}장
            </p>
            {editing ? (
              <button type="button" onClick={() => setSheet({ kind: "item", key: f.key })} className="shrink-0 text-label font-bold text-primary">
                이름 · 정리
              </button>
            ) : (
              <button type="button" onClick={() => setOpenFolder(null)} aria-label="묶음 닫기" className="shrink-0 text-muted-foreground">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2.5">{inner.map((x, i) => renderTile(x, container, i, list))}</div>
          {editing && <p className="mt-2 px-1 text-label text-muted-foreground">이 상자 밖으로 끌어 놓으면 묶음에서 빠져요</p>}
        </div>
      </motion.div>
    );
  };

  /** 타일들을 2열로 — 펼친 묶음은 그 줄 바로 아래 */
  const grid = (list: readonly ShelfTile[], container: string, cardList: TrainingCard[]) => {
    const rows: ShelfTile[][] = [];
    for (let i = 0; i < list.length; i += COLS) rows.push(list.slice(i, i + COLS) as ShelfTile[]);
    return (
      <div className="grid grid-cols-2 gap-2.5">
        {rows.map((row, r) => (
          <Fragment key={`row-${r}`}>
            {row.map((t, i) => renderTile(t, container, r * COLS + i, cardList))}
            {openFolderTile && row.some((t) => t.key === openFolderTile.key) && folderPanel(openFolderTile)}
          </Fragment>
        ))}
      </div>
    );
  };

  // ── 보이는 목록 ──
  const rootTiles = arrange(tiles, drag.view.container === DRAG_ROOT ? drag.view.order : null);
  const cut = expanded || searching || editing ? Infinity : FIRST_COUNT;
  const shownTiles = rootTiles.slice(0, cut);
  const more = rootTiles.length - shownTiles.length;
  const upper = cur?.upper ?? [];
  const mainCards = cardsIn([...tiles, ...(upperOpen ? upper : [])]);
  const dragTile = drag.view.dragId
    ? tiles.find((t) => t.key === drag.view.dragId) ?? (openFolderTile?.tiles.find((t) => t.key === drag.view.dragId) as ShelfTile | undefined) ?? null
    : null;

  return (
    <section ref={sectionRef} aria-label={staff ? "153 콘텐츠 카드" : "영상으로 배우기"} className="scroll-mt-20 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-heading font-black text-foreground">{staff ? "153 콘텐츠 카드" : editing ? "영상으로 배우기 · 정리" : "영상으로 배우기"}</h2>
        {staff && visible.length > 0 && <span className="text-label font-bold text-muted-foreground">{visible.length}장</span>}
        {!staff && !editing && (
          <button
            type="button"
            onClick={() => (memberSearch ? closeMemberSearch() : setMemberSearch(true))}
            aria-pressed={memberSearch}
            aria-label={memberSearch ? "찾기 닫기" : "동작 찾기"}
            className={cn(
              "ml-auto flex h-9 shrink-0 items-center gap-1 rounded-full border px-3.5 text-label font-bold active:scale-95",
              memberSearch ? "border-transparent bg-foreground text-background" : "border-border bg-card text-foreground",
            )}
          >
            <Search className="h-4 w-4" aria-hidden /> 찾기
          </button>
        )}
        {!staff && !editing && !canEdit && flow.available && (
          <button
            type="button"
            onClick={() => setAutoOpen(true)}
            aria-label="내 수업 자동으로 짜기"
            className="flex h-9 shrink-0 items-center gap-1 rounded-full border border-border bg-card px-3.5 text-label font-bold text-foreground active:scale-95"
          >
            <Wand2 className="h-4 w-4" aria-hidden /> 수업 짜기
          </button>
        )}
        {canEdit && !editing && fixData && (
          <button
            type="button"
            onClick={() => setFixListOpen(true)}
            aria-label={`영상 고치기${fixN.review ? ` · 새 영상 ${fixN.review}` : ""}${fixN.open ? ` · 고치는 중 ${fixN.open}` : ""}`}
            className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground active:scale-95"
          >
            <Clapperboard className="h-4 w-4" strokeWidth={2.4} aria-hidden />
            {fixN.review + fixN.open > 0 && (
              <span
                className={cn(
                  "absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-micro font-black",
                  fixN.review ? "bg-primary text-primary-foreground" : "bg-foreground text-background",
                )}
              >
                {fixN.review || fixN.open}
              </span>
            )}
          </button>
        )}
        {canEdit && !editing && (
          <button
            type="button"
            onClick={() => setDataOpen(true)}
            aria-label="영상으로 배우기 데이터 보기"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground active:scale-95"
          >
            <BarChart3 className="h-4 w-4" strokeWidth={2.4} aria-hidden />
          </button>
        )}
        {canEdit && !editing && (
          <button
            type="button"
            onClick={editor.start}
            className="flex h-9 shrink-0 items-center rounded-full border border-border bg-card px-3.5 text-label font-bold text-foreground active:scale-95"
          >
            편집
          </button>
        )}
        {editing && (
          <button
            type="button"
            onClick={() => {
              setOpenFolder(null);
              void editor.finish();
            }}
            className="flex h-9 shrink-0 items-center rounded-full bg-foreground px-4 text-label font-bold text-background active:scale-95"
          >
            완료
          </button>
        )}
      </div>

      {editing && (
        <ShelfEditBar
          status={editor.status}
          demo={!!st?.demo}
          canUndo={editor.canUndo}
          onUndo={editor.undo}
          onRetry={() => void editor.retry()}
          onOpen={(kind) => setSheet({ kind } as EditSheet)}
          hiddenCount={hiddenCount}
          overlapCount={overlaps.length}
          foldUpper={layout.foldUpper !== false}
          onToggleFold={() => {
            const on = layout.foldUpper !== false;
            editor.apply(setFoldUpper(layout, !on), on ? "위 리그 펼치기" : "위 리그 접기");
          }}
          brief={brief}
          onOpenData={() => setDataOpen(true)}
        />
      )}

      {/* 붕대 감기 — 수업 전 준비는 칩이 아니라 맨 위 한 줄 */}
      {!staff && !editing && (
        <button
          type="button"
          onClick={() => navigate("/handwrap")}
          className="flex h-14 w-full items-center justify-between rounded-2xl border border-border bg-card px-5 text-left transition-all active:scale-[0.99]"
        >
          <span className="text-body font-bold text-foreground">🩹 붕대 감기 배우기</span>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>
      )}

      {(staff || (memberSearch && !editing)) && (
        <label className="flex h-12 items-center gap-2 rounded-2xl border border-border bg-card px-4">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={staff ? "동작 이름 · 준비물로 찾기" : "동작 이름으로 찾기 (예: 훅 · 스텝)"}
            aria-label={staff ? "카드 찾기" : "동작 찾기"}
            autoFocus={!staff}
            enterKeyHint="search"
            className="min-w-0 flex-1 bg-transparent text-body text-foreground outline-none placeholder:text-muted-foreground"
          />
          {(query || !staff) && (
            <button
              type="button"
              onClick={() => (staff ? setQuery("") : closeMemberSearch())}
              aria-label={staff ? "찾기 지우기" : "찾기 닫기"}
              className="text-muted-foreground active:scale-90"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </label>
      )}

      {/* 코치진 — 회원님 의견 (지난 60일 · 답 기다리는 것 수) */}
      {staff && !searching && opinionState && opinionState.list.opinions.length > 0 && (
        <button
          type="button"
          onClick={() => {
            setOpinionFocus(null);
            setOpinionsOpen(true);
          }}
          className="flex h-14 w-full items-center justify-between gap-2 rounded-2xl border border-border bg-card px-5 text-left transition-all active:scale-[0.99]"
        >
          <span className="flex min-w-0 items-center gap-2 text-body font-bold text-foreground">
            <MessageCircle className="h-5 w-5 shrink-0 text-primary" aria-hidden />
            <span className="truncate">회원님 의견 {opinionState.list.opinions.length}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            {opinionState.list.waiting > 0 && (
              <span className="rounded-full bg-primary px-2.5 py-1 text-micro font-bold text-primary-foreground">답 기다려요 {opinionState.list.waiting}</span>
            )}
            <ChevronRight className="h-5 w-5 text-muted-foreground" aria-hidden />
          </span>
        </button>
      )}

      {/* 칸 칩 — 회원 튜토리얼 2일차 2단계가 이 줄을 가리킨다 */}
      {!searching && arranged.length > 0 && (
        <div
          data-tour={staff ? undefined : "missions-tab-control"}
          role="tablist"
          aria-label="칸 고르기"
          className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {mineChip && (
            <button
              type="button"
              role="tab"
              aria-selected={showMine}
              onClick={openMine}
              className={cn(
                "shrink-0 rounded-full border px-3.5 py-2 text-label font-bold transition-all active:scale-95",
                showMine ? "border-transparent bg-foreground text-background" : "border-foreground/30 bg-card text-foreground",
              )}
            >
              내 수업
              {flow.classes.some((c) => c.newNotes > 0) && <span aria-label="새 한마디" className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-primary align-middle" />}
            </button>
          )}
          {arranged.map((s) => {
            const on = !showMine && s.id === current;
            return (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setShelf(s.id, true)}
                className={cn(
                  "shrink-0 rounded-full border px-3.5 py-2 text-label font-bold transition-all active:scale-95",
                  on ? "border-transparent text-white" : "border-border bg-card text-foreground",
                )}
                style={on ? { backgroundColor: s.color } : undefined}
              >
                {s.label}
                {editing && <span className={cn("ml-1", on ? "text-white/80" : "text-muted-foreground")}>{s.tiles.length}</span>}
              </button>
            );
          })}
        </div>
      )}

      {book && !searching && !showMine && !editing && (
        <a
          href={book.video_url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 text-left transition-all active:scale-[0.99]"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-foreground text-background">
            <BookOpen className="h-5 w-5" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-body font-black text-foreground">{book.title}</span>
            <span className="mt-0.5 block break-keep text-label text-muted-foreground">{book.practice_title}</span>
          </span>
          <span className="shrink-0 rounded-full bg-secondary px-3 py-1.5 text-label font-bold text-foreground">PDF 보기</span>
        </a>
      )}

      {cardsQ.isLoading || layoutQ.isLoading ? (
        <div className="grid grid-cols-2 gap-2.5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="aspect-[4/5] animate-pulse rounded-2xl bg-secondary" />
          ))}
        </div>
      ) : showMine && !searching ? (
        <MyClassPanel
          flow={flow}
          posterOf={posterOf}
          onAuto={() => setAutoOpen(true)}
          onStart={(id) => {
            const c = flow.classes.find((x) => x.id === id);
            if (!c) return;
            primeAudio();
            flow.openPlayer({ id: c.id, name: c.name, items: c.items, mine: true });
          }}
        />
      ) : searching ? (
        searchList.length === 0 && missionHits.length === 0 ? (
          staff ? (
            <p className="rounded-2xl bg-secondary px-4 py-6 text-center text-body text-muted-foreground">찾는 카드가 없어요</p>
          ) : (
            // 찾았는데 없는 동작 — 「영상 찍어 주세요」 (요청이 많은 동작부터 찍는다)
            <div className="rounded-2xl bg-secondary px-4 py-6 text-center">
              <p className="break-words text-body font-bold text-foreground">‘{cleanQuery(query)}’ 영상이 아직 없어요</p>
              <p className="mt-1 text-label text-muted-foreground">요청이 많은 동작부터 찍어요</p>
              {askKey(query) &&
                (askedQueries.has(askKey(query) ?? "") ? (
                  <p className="mt-3 flex items-center justify-center gap-1.5 text-body font-bold text-primary">
                    <Check className="h-4 w-4" strokeWidth={3} aria-hidden /> 요청했어요
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => void askFilmForQuery()}
                    className="mt-3 h-12 rounded-2xl bg-foreground px-5 text-body font-bold text-background transition-all active:scale-[0.98]"
                  >
                    영상 찍어 주세요
                  </button>
                ))}
            </div>
          )
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {missionHits.map((x, i) => renderTile(x, "search", i, searchList))}
            {searchList.map((c, i) => {
              const k = cardKey(c.id);
              const leaf: ShelfLeaf = leafByKey.get(k) ?? { kind: "card", key: k, card: c, hidden: hiddenSet.has(k), pinned: false, mergedInto: null };
              return renderTile(leaf, "search", i, searchList);
            })}
          </div>
        )
      ) : rootTiles.length === 0 && upper.length === 0 ? (
        <p className="rounded-2xl bg-secondary px-4 py-6 text-center text-body text-muted-foreground">
          {editing ? "이 칸은 비어 있어요 — 카드를 눌러 「칸 옮기기」로 넣어요" : "아직 카드가 없어요"}
        </p>
      ) : (
        grid(shownTiles, DRAG_ROOT, mainCards)
      )}

      {!searching && !showMine && more > 0 && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="flex h-12 w-full items-center justify-center gap-1 rounded-2xl bg-secondary text-body font-bold text-foreground active:scale-[0.99]"
        >
          {cur?.label} 더 보기 · {more}장 <ChevronDown className="h-4 w-4" />
        </button>
      )}

      {/* 위 리그 — 칸마다 한 줄로 접힘 (결정 3번) */}
      {!searching && !editing && !showMine && upper.length > 0 && (
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => setUpperOpen((v) => !v)}
            aria-expanded={upperOpen}
            className="flex h-12 w-full items-center justify-between rounded-2xl border border-dashed border-border px-4 text-left active:scale-[0.99]"
          >
            <span className="text-body font-bold text-muted-foreground">
              {current === "lesson" ? `다음 리그 153 레슨 ${upper.length}개` : `다음 리그에서 배울 동작 ${upper.length}개`}
            </span>
            {upperOpen ? <ChevronUp className="h-5 w-5 text-muted-foreground" /> : <ChevronRight className="h-5 w-5 text-muted-foreground" />}
          </button>
          {upperOpen && grid(upper, "upper", mainCards)}
        </div>
      )}

      <TrainingDrillSheet
        exercise={open?.card ?? null}
        list={open?.list}
        listIsShelf
        related={related}
        onChange={(c) => setOpen((o) => (o ? { ...o, card: c } : { card: c, list: [c] }))}
        onClose={() => setOpen(null)}
        footer={sheetFooter ? (c) => sheetFooter(c, () => setOpen(null)) : undefined}
        onSaveToClass={
          flow.available
            ? (c) => void flow.save(leafByKey.get(cardKey(c.id)) ?? { kind: "card", key: cardKey(c.id), card: c, hidden: false, pinned: false, mergedInto: null })
            : undefined
        }
        savedToClass={(c) => flow.savedKeys.has(cardKey(c.id))}
      />

      <MyClassLayer flow={flow} posterOf={posterOf} sections={arranged} onToPlan={toPlan} />

      {staff && (
        <OpinionsSheet
          open={opinionsOpen}
          list={opinionState?.list ?? null}
          demo={!!opinionState?.demo}
          focusId={opinionFocus}
          onClose={() => setOpinionsOpen(false)}
          onOpenCard={(item) => {
            const c = item.startsWith("c:") ? (cardsQ.data ?? []).find((x) => x.id === item.slice(2)) : undefined;
            if (!c) return;
            setOpinionsOpen(false);
            setOpen({ card: c, list: [c] });
          }}
        />
      )}

      {canEdit && (
        <ShelfEditSheets
          sheet={editing ? sheet : null}
          onClose={() => setSheet(null)}
          layout={layout}
          arranged={editing ? arranged : []}
          overlaps={overlaps}
          brief={brief}
          stats={stats}
          statsLabel={statsLabel}
          apply={editor.apply}
          restore={editor.restore}
          version={st?.version ?? 0}
          onOpenCard={openKey}
        />
      )}

      {flow.available && (
        <AutoClassSheet
          open={autoOpen}
          onClose={() => setAutoOpen(false)}
          pool={autoPool}
          myLevel={myLevel}
          classCount={flow.classes.length}
          busy={flow.busy}
          onSave={saveAuto}
        />
      )}

      {canEdit && fixData && (
        <VideoFixListSheet
          open={fixListOpen}
          data={fixData}
          onClose={() => setFixListOpen(false)}
          onOpenCard={(cardId) => {
            const c = (cardsQ.data ?? []).find((x) => x.id === cardId);
            if (!c) return;
            primeLearnAudio();
            setOpen({ card: c, list: [c] });
          }}
        />
      )}

      {canEdit && (
        <ShelfDataSheet
          open={dataOpen}
          onClose={() => setDataOpen(false)}
          days={dataDays}
          onDays={setDataDays}
          branch={dataBranch}
          onBranch={setDataBranch}
          stats={stats}
          loading={statsQ.isLoading}
          error={statsQ.error ? (statsQ.error as Error).message : null}
          nameOf={itemName}
          targets={filmTargets}
          matchQuery={matchQuery}
          tileNumbers={tileNumbers}
          onTileNumbers={setTileNumbers}
          onOpenItem={(key) => {
            setDataOpen(false);
            if (key.startsWith("m:")) {
              openMission(key.slice(2));
              return;
            }
            const c = (cardsQ.data ?? []).find((x) => x.id === key.slice(2));
            if (!c) return;
            primeLearnAudio(); // 누른 순간 소리를 깨워 둔다 — 카드 시트가 소리 켠 영상 · 설명 듣기를 자동으로
            setOpen({ card: c, list: [c] });
          }}
          onOpenOpinions={() => {
            setDataOpen(false);
            navigate("/office?tab=strategy&s=video");
          }}
        />
      )}

      {dragTile &&
        drag.view.size &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={drag.ghostRef}
            aria-hidden
            className="pointer-events-none fixed left-0 top-0 z-[200] will-change-transform"
            style={{ width: drag.view.size.w }}
          >
            <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-elev-3">
              {dragTile.kind === "folder" ? (
                <FolderThumb
                  items={dragTile.tiles.map((x) => ({
                    src: x.kind === "card" ? posterOf(x.card) : x.mission.poster,
                    color: x.kind === "card" ? cardShelf(x.card).color : "#FF8A3D",
                    label: leafName(x),
                  }))}
                />
              ) : dragTile.kind === "mission" ? (
                <Thumb src={dragTile.mission.poster} color={missionInfo(dragTile.mission).color} label={missionInfo(dragTile.mission).label} video />
              ) : (
                <Thumb src={posterOf(dragTile.card)} color={cardShelf(dragTile.card).color} label={cardShelf(dragTile.card).label} />
              )}
            </div>
          </div>,
          document.body,
        )}
    </section>
  );
};

export default TrainingShelf;
