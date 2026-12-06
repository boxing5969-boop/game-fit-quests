/**
 * 🏆 승리 포즈 — 레벨업 · 타이틀매치 통과 세리머니의 순수 계산 (2026-12-06 대표님 「다음단계도가자」 · 캐릭터 업그레이드 2단계)
 *   · 언제: 홈에 들어왔을 때 지난번 본 레벨(계정마다 이 기기에 기억)보다 레벨이 올라 있으면 한 번.
 *     처음 보는 계정은 지금 레벨을 기준으로만 적고 띄우지 않는다(기존 회원이 옛 레벨업으로 도배되지 않게 — 승급 편지와 같은 방식).
 *   · 무엇을: 내 캐릭터 승리 포즈 + 「동료에게 자랑하기」 이미지(인증 카드와 같은 1080×1920 도구 — trainingCardImage).
 *   레벨 = 전체 레벨 1~40 (toGlobalLevel). 리그가 바뀌었으면 「○○ 리그 승급」.
 */
import { RANK_LABELS, toGlobalLevel } from "@/lib/rankLabels";
import { trainingCardModel, type TrainingCardModel } from "@/lib/trainingCardImage";

export const victoryKey = (uid: string) => `153_victory_lv_v1:${uid}`;

export interface VictoryBaseline {
  league: string;
  /** 전체 레벨 1 ~ 40 */
  level: number;
}

export type VictoryKind = "level" | "league";

export interface VictoryMoment {
  kind: VictoryKind;
  league: string;
  /** 리그 안 레벨 1 ~ 10 */
  levelInLeague: number;
  /** 전체 레벨 */
  level: number;
}

const LEAGUES = ["white", "blue", "red", "black"];

export function baselineOf(league: string | null | undefined, levelInLeague: number | null | undefined): VictoryBaseline {
  const lg = LEAGUES.includes(String(league)) ? String(league) : "white";
  return { league: lg, level: toGlobalLevel(lg, Math.max(1, Math.min(10, Math.floor(Number(levelInLeague) || 1)))) };
}

export function parseBaseline(raw: string | null | undefined): VictoryBaseline | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Partial<VictoryBaseline>;
    if (typeof o.league === "string" && typeof o.level === "number" && o.level >= 1) return { league: o.league, level: Math.floor(o.level) };
  } catch {
    /* 옛 값 */
  }
  return null;
}

/** 지난번 기준과 지금 — 올랐으면 그 순간, 아니면 null */
export function decideVictory(prev: VictoryBaseline | null, now: VictoryBaseline, levelInLeague: number): VictoryMoment | null {
  if (!prev) return null;
  if (now.level <= prev.level) return null;
  return {
    kind: now.league !== prev.league ? "league" : "level",
    league: now.league,
    levelInLeague: Math.max(1, Math.min(10, Math.floor(levelInLeague || 1))),
    level: now.level,
  };
}

export function victoryHeadline(m: Pick<VictoryMoment, "kind" | "league">): string {
  return m.kind === "league" ? `${RANK_LABELS[m.league] ?? m.league} 리그 승급!` : "LEVEL UP!";
}

export interface VictoryCardInput {
  moment: VictoryMoment;
  name: string | null | undefined;
  characterUrl: string | null | undefined;
  branch: string | null | undefined;
  now?: Date;
}

/** 자랑 이미지 — 인증 카드 그리기 도구에 넣을 모양 */
export function victoryCardModel(i: VictoryCardInput): TrainingCardModel {
  const base = trainingCardModel({
    dayNo: null,
    name: i.name,
    league: i.moment.league,
    level: i.moment.levelInLeague,
    minutes: null,
    weekStreak: null,
    characterUrl: i.characterUrl,
    branch: i.branch,
    now: i.now,
  });
  const league = i.moment.kind === "league";
  const name = (i.name ?? "").trim();
  const big = `레벨 ${i.moment.level}`;
  return {
    ...base,
    headline: league ? `${RANK_LABELS[i.moment.league] ?? i.moment.league} 리그 승급` : "LEVEL UP",
    big,
    chips: [league ? "타이틀매치 통과 🏆" : "승리 포즈 🏆"],
    nameLine: name ? `${name}님의 153 승리 포즈` : null,
    fileName: `153-victory-${i.moment.level}-${base.dateText.replace(/\./g, "")}.png`,
    alt: `${league ? "리그 승급" : "레벨업"} ${big} 승리 포즈 카드`,
  };
}
