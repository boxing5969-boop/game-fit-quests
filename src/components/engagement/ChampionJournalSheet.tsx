/**
 * 153 QUEST — 챔피언 일기 작성 바텀시트 (MVP).
 *
 * 보호 원칙:
 *   · 공식 1~40 levels/missions/member_progress 일절 미수정
 *   · 보상 amount 는 RPC 반환값(quest_xp_granted/gems_granted)만 사용
 *   · grant_gems 직접 호출 0건 — submit_champion_journal_entry 내부에서만 처리
 *   · ChatAssistant / 새 AI 챗박스 미사용
 */

import { useShowGems } from "@/hooks/useShowGems";
import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle2, ChevronDown, AlertTriangle, X, ImagePlus, Users, Lock, Handshake, type LucideIcon } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import {
  JOURNAL_VISIBILITIES,
  VISIBILITY_HINT,
  VISIBILITY_LABEL,
  VISIBILITY_STAFF_NOTE,
  setJournalEntryOptions,
  setJournalEntryPhotos,
  uploadCommunityPhoto,
  type JournalVisibility,
} from "@/services/communityFeedService";
import { toast } from "sonner";

import {
  useRecentChampionJournalEntries,
  useSubmitChampionJournalEntry,
} from "@/hooks/useChampionJournal";
import {
  useSubmitBoxingCondition,
  useTodayBoxingCondition,
} from "@/hooks/useBoxingCondition";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import type {
  BoxingConditionType,
  JournalEntryResult,
} from "@/services/boxingEngagementService";
import {
  CONDITION_OPTIONS,
  PAIN_AREA_OPTIONS,
  getConditionOption,
} from "@/data/boxingConditionMessages";

import ChampionJournalCard from "./ChampionJournalCard";
import ChampionJournalPromptList, {
  CHAMPION_JOURNAL_PROMPTS,
} from "./ChampionJournalPromptList";

interface Props {
  open: boolean;
  onClose: () => void;
  /** 처음 고를 공개 범위 — 운동 달력에서 열면 '나만 보기'(2026-11-12 대표님 「추천대로」 · 2-1단계). 없으면 전체 공개 */
  defaultVisibility?: JournalVisibility;
  /** 공개 범위 기억 칸 — 운동 달력은 'cal'(커뮤니티 글쓰기와 따로 기억) */
  rememberKey?: string;
  /** (캘린더 3-5) 사진 몇 장까지 — 운동 달력 다이어리는 3장(첫 장 = 피드 사진 · 모두 = set_journal_entry_photos). 없으면 한 장 */
  maxPhotos?: number;
}

function conditionToMoodLabel(c: BoxingConditionType | null): string | null {
  const o = getConditionOption(c);
  if (!o) return null;
  return `${o.emoji} ${o.shortLabel}`;
}

const MIN_LEN = 5;
const MAX_LEN = 500;

function todayKstSeed(): number {
  const now = new Date();
  const kstMs = now.getTime() + 9 * 60 * 60 * 1000;
  const d = new Date(kstMs);
  return Number(`${d.getUTCFullYear()}${d.getUTCMonth()}${d.getUTCDate()}`);
}

function pickPromptOfDay(): string {
  const seed = todayKstSeed();
  return CHAMPION_JOURNAL_PROMPTS[seed % CHAMPION_JOURNAL_PROMPTS.length];
}

function tidyContent(s: string): string {
  // 과도한 줄바꿈/공백 정리.
  return s.replace(/\n{3,}/g, "\n\n").trim();
}

// 공개 범위 3가지 (2026-10-18 대표님: "개인 공개 전체공개 친구만 공개할수있는 기능")
const VIS_ICON: Record<JournalVisibility, LucideIcon> = { branch: Users, partners: Handshake, private: Lock };

// 마지막으로 고른 공개 범위를 기억한다 — 나만 보기로 쓰는 회원이 매번 바꾸지 않게 (이 기기에서만, 못 읽으면 전체 공개)
const visKey = (uid: string, slot?: string) => (slot ? `journal-visibility:${slot}:${uid}` : `journal-visibility:${uid}`);
function readLastVisibility(uid?: string, slot?: string, fallback: JournalVisibility = "branch"): JournalVisibility {
  if (!uid) return fallback;
  try {
    const v = localStorage.getItem(visKey(uid, slot));
    return v === "partners" || v === "private" || v === "branch" ? v : fallback;
  } catch {
    return fallback;
  }
}
function saveLastVisibility(uid: string | undefined, v: JournalVisibility, slot?: string) {
  if (!uid) return;
  try {
    localStorage.setItem(visKey(uid, slot), v);
  } catch {
    /* 저장 못 해도 글쓰기는 그대로 */
  }
}

const ChampionJournalSheet = ({ open, onClose, defaultVisibility = "branch", rememberKey, maxPhotos = 1 }: Props) => {
  const showGems = useShowGems();
  const submit = useSubmitChampionJournalEntry();
  const submitCondition = useSubmitBoxingCondition();
  // open=false 일 때는 SELECT 가 발사되지 않도록 enabled gate.
  const { data: recent, isLoading: recentLoading } =
    useRecentChampionJournalEntries(3, open);
  const { data: todayCondition } = useTodayBoxingCondition();
  useModalDismiss(open, onClose);

  const [prompt, setPrompt] = useState<string>("");
  const [promptsOpen, setPromptsOpen] = useState(false);
  const [content, setContent] = useState("");
  const [condition, setCondition] = useState<BoxingConditionType | null>(null);
  const [painArea, setPainArea] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<JournalEntryResult | null>(null);
  // 153 커뮤니티 개편 (2026-10-15) — 공개 범위(전체 공개 · 친구만 · 나만 보기, 지난번 고른 것) + 사진 한 장
  const { user } = useAuth();
  const qc = useQueryClient();
  const [visibility, setVisibility] = useState<JournalVisibility>("branch");
  // (캘린더 3-5) 사진 여러 장 — 운동 달력 다이어리는 3장까지, 그 밖은 예전처럼 한 장
  const photoMax = Math.max(1, Math.min(3, maxPhotos));
  const [photos, setPhotos] = useState<File[]>([]);
  const photoPreviews = useMemo(() => photos.map((f) => URL.createObjectURL(f)), [photos]);
  useEffect(() => () => photoPreviews.forEach((u) => URL.revokeObjectURL(u)), [photoPreviews]);
  const addPhotos = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const picked = Array.from(files);
    setPhotos((prev) => (photoMax === 1 ? picked.slice(0, 1) : [...prev, ...picked].slice(0, photoMax)));
  };

  useEffect(() => {
    if (!open) return;
    setPrompt(pickPromptOfDay());
    setContent("");
    setCondition(null);
    setPainArea([]);
    setResult(null);
    setPending(false);
    setVisibility(readLastVisibility(user?.id, rememberKey, defaultVisibility));
    setPhotos([]);
  }, [open, user?.id, rememberKey, defaultVisibility]);
  // 오늘 이미 적은 컨디션이 있으면 고르기 전에만 미리 채운다(중복 저장은 submit 시 skip) — 위와 따로 둔다:
  // 함께 두었더니 글을 올리며 저장한 컨디션이 돌아오는 순간 결과 화면이 비워졌다 (2026-12-31 검수 · 저녁 6시 뒤 그날 첫 글마다)
  useEffect(() => {
    const type = open && todayCondition?.condition_type;
    if (!type) return;
    setCondition((c) => c ?? type);
    setPainArea((p) => (p.length ? p : (todayCondition.pain_area ?? [])));
  }, [open, todayCondition?.condition_type, todayCondition?.pain_area]);

  const showPainArea = condition === "pain";
  const alreadyHasTodayCondition = !!todayCondition?.has_today;

  const togglePainArea = (value: string) => {
    setPainArea((prev) =>
      prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value],
    );
  };

  const trimmedLen = useMemo(() => tidyContent(content).length, [content]);
  const tooShort = trimmedLen < MIN_LEN;
  const tooLong = trimmedLen > MAX_LEN;
  // 컨디션 선택을 STEP 1 필수 조건으로 게이팅 — 통합 시트에서 컨디션 누락 방지.
  const canSubmit =
    !!prompt && !!condition && !tooShort && !tooLong && !pending;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setPending(true);
    try {
      // 일기와 컨디션을 함께 저장. 일기는 필수 결과(result) 라 await 필수.
      // 컨디션은 오늘 첫 기록일 때만 새로 저장 (중복 방지).
      // 사진은 글보다 먼저 올린다 — 실패하면 글도 안 올라가게 (사진 없는 글이 올라가 버리는 일 방지)
      const photoUrls: string[] = [];
      if (user) for (const f of photos) photoUrls.push(await uploadCommunityPhoto(user.id, f));
      const photoUrl = photoUrls[0] ?? null;
      // 공개 범위는 글과 함께 저장된다 (전체 공개로 먼저 올라갔다 바뀌는 일 없음 — 2026-10-18)
      const data = await submit.mutateAsync({
        prompt,
        content: tidyContent(content),
        mood: conditionToMoodLabel(condition),
        visibility,
      });
      saveLastVisibility(user?.id, visibility, rememberKey);
      if (photoUrl) {
        try {
          await setJournalEntryOptions(data.entry_id, visibility, photoUrl);
          // (캘린더 3-5) 두 장 넘으면 모두 — 서버 함수가 없는 DB 면 첫 장만 남는다
          if (photoUrls.length > 1) {
            try {
              await setJournalEntryPhotos(data.entry_id, photoUrls);
            } catch {
              toast("첫 사진만 붙었어요 · 글은 올라갔어요");
            }
          }
        } catch {
          toast.error("사진을 붙이지 못했어요. 글은 올라갔어요.");
        }
      }
      qc.invalidateQueries({ queryKey: ["community-feed"] });
      // 운동 달력 '한 줄' 체크 · 그날 카드 (services/calendarCheckService CAL2_KEY)
      qc.invalidateQueries({ queryKey: ["153cal2"] });
      if (condition && !alreadyHasTodayCondition) {
        try {
          await submitCondition.mutateAsync({
            conditionType: condition,
            painArea: showPainArea ? painArea : [],
            note: null,
          });
        } catch {
          // 컨디션 저장 실패는 일기 보상에 영향 없음 — 조용히 무시.
        }
      }
      setResult(data);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "일기 저장 중 문제가 발생했습니다. 잠시 후 다시 시도해주세요.";
      toast.error(msg);
    } finally {
      setPending(false);
    }
  };

  const renderHeader = () => (
    // 제목 한 줄 + 닫기 (2026-10-28 리디자인 — 꾸밈 머리말 · 설명 줄 뺌. 누가 볼지는 아래 '누가 볼 수 있나요?')
    <div className="flex items-center justify-between border-b border-border px-5 py-4">
      <h2 className="text-heading text-foreground">오늘 운동 한 줄</h2>
      <button
        onClick={onClose}
        className="ml-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground active:scale-95"
        aria-label="닫기"
      >
        <X className="h-5 w-5" />
      </button>
    </div>
  );

  const renderResult = () => {
    if (!result) return null;
    const isReward = result.first_of_day;
    return (
      <div className="space-y-3">
        <div
          className={`rounded-card border p-3.5 ${
            isReward
              ? "border-emerald-400/40 bg-emerald-400/10"
              : "border-amber-400/40 bg-amber-400/10"
          }`}
        >
          <div className="flex items-center gap-2">
            {isReward ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-500" />
            ) : (
              <AlertTriangle className="h-5 w-5 text-amber-500" />
            )}
            <p className="text-body font-bold text-foreground">
              {isReward
                ? visibility === "branch"
                  ? "올렸어요! 지점 동료들이 153으로 응원할 거예요."
                  : visibility === "partners"
                    ? "올렸어요! 친구(복싱파트너 · 서로 응원한 동료)만 볼 수 있어요."
                    : "올렸어요! 나만 볼 수 있어요."
                : showGems ? "올렸어요! 오늘 보상은 이미 받았어요." : "올렸어요!"}
            </p>
          </div>
        </div>

        <div className="rounded-card border border-primary/15 bg-primary/5 p-3">
          <p className="text-label font-bold text-primary">
            오삼 코치
          </p>
          <p className="mt-1 text-body text-foreground">
            오늘의 한 줄은 사라지지 않습니다. 나중에 당신의 성장 증거가 됩니다.
          </p>
        </div>

        {showGems && (
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-card border border-border bg-card p-3">
            <p className="text-label font-bold text-primary">
              경험치
            </p>
            <p className="number-font mt-0.5 text-heading font-black text-foreground">
              +{result.quest_xp_granted}
            </p>
          </div>
          <div className="rounded-card border border-border bg-card p-3">
            <p className="text-label font-bold text-reward">
              챔피언 머니
            </p>
            <p className="number-font mt-0.5 text-heading font-black text-reward">
              +{result.gems_granted.toLocaleString()}
            </p>
          </div>
        </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="h-12 w-full rounded-card bg-primary text-body font-bold text-primary-foreground active:scale-[0.98]"
        >
          닫기
        </button>
      </div>
    );
  };

  const renderForm = () => (
    <div className="space-y-3">
      {/* STEP 1 — 오늘의 컨디션 (먼저 선택) */}
      <div
        className={`rounded-card border p-3 transition-all ${
          condition
            ? "border-emerald-500/30 bg-emerald-500/5"
            : "border-primary/30 bg-primary/5"
        }`}
      >
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span
              className={`flex h-5 w-5 items-center justify-center rounded-full text-micro font-black ${
                condition
                  ? "bg-emerald-500 text-white"
                  : "bg-primary text-primary-foreground"
              }`}
            >
              {condition ? "✓" : "1"}
            </span>
            <p className="text-label font-bold text-foreground">
              오늘 컨디션
            </p>
          </div>
          {alreadyHasTodayCondition && (
            <span className="text-label font-medium text-emerald-600">
              오늘 기록됨
            </span>
          )}
        </div>
        <div
          className="flex flex-wrap gap-1.5"
          data-tour="journal-condition-options"
        >
          {CONDITION_OPTIONS.map((o) => {
            const active = o.type === condition;
            return (
              <button
                key={o.type}
                type="button"
                data-tutorial-condition="true"
                onClick={() => setCondition(active ? null : o.type)}
                className={`h-9 rounded-pill border px-3 text-label transition-all active:scale-[0.98] ${
                  active
                    ? "border-primary bg-primary/10 text-foreground font-bold"
                    : "border-border bg-card text-muted-foreground"
                }`}
              >
                {o.emoji} {o.shortLabel}
              </button>
            );
          })}
        </div>

        {showPainArea && (
          <div className="mt-2.5">
            <p className="mb-1.5 text-label font-bold text-foreground">
              통증 부위{" "}
              <span className="font-normal text-muted-foreground">(선택)</span>
            </p>
            <div className="flex flex-wrap gap-1.5">
              {PAIN_AREA_OPTIONS.map((p) => {
                const active = painArea.includes(p.value);
                return (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => togglePainArea(p.value)}
                    className={`h-9 rounded-pill border px-3 text-label transition-all active:scale-[0.98] ${
                      active
                        ? "border-primary bg-primary/10 text-foreground font-bold"
                        : "border-border bg-card text-muted-foreground"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-label text-muted-foreground">
              통증이 있으면 무리하지 말고 코치님과 상의해요
            </p>
          </div>
        )}

      </div>

      {/* STEP 2 — 챔피언 일기 (컨디션 선택 후 활성) */}
      <div
        className={`space-y-3 rounded-card border p-3 transition-all ${
          condition
            ? "border-primary/30 bg-primary/5"
            : "border-border bg-muted/30 opacity-60"
        }`}
        aria-disabled={!condition}
      >
        <div className="flex items-center gap-2">
          <span
            className={`flex h-5 w-5 items-center justify-center rounded-full text-micro font-black ${
              condition
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground"
            }`}
          >
            2
          </span>
          <p className="text-label font-bold text-foreground">
            한 줄 남기기
          </p>
        </div>

        <div>
          <p className="text-body font-bold text-foreground">{prompt}</p>
          {showGems && (
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="badge-pill bg-reward/15 text-reward">
              오늘 첫 글 챔피언 머니 +50
            </span>
          </div>
          )}
        </div>

        {/* 질문 목록은 접어 둔다 — 누르면 펼치고, 고르면 다시 접힌다 (2026-10-28 리디자인 — 설명 · 목록은 접기) */}
        <div>
          <button
            type="button"
            onClick={() => setPromptsOpen((v) => !v)}
            aria-expanded={promptsOpen}
            className="flex h-9 items-center gap-1 text-label font-bold text-primary active:opacity-70"
          >
            다른 질문 고르기
            <ChevronDown className={`h-4 w-4 transition-transform ${promptsOpen ? "rotate-180" : ""}`} />
          </button>
          {promptsOpen && (
            <div className="mt-1.5">
              <ChampionJournalPromptList
                selected={prompt}
                onSelect={(p) => {
                  setPrompt(p);
                  setPromptsOpen(false);
                }}
              />
            </div>
          )}
        </div>

        <div>
          <p className="mb-1.5 flex items-center justify-between text-label font-bold text-foreground">
            한 줄
            <span
              className={`text-micro font-medium ${
                tooLong
                  ? "text-destructive"
                  : tooShort
                    ? "text-muted-foreground"
                    : "text-emerald-600"
              }`}
            >
              {trimmedLen} / {MAX_LEN}자 · 최소 {MIN_LEN}자
            </span>
          </p>
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value.slice(0, MAX_LEN + 50))}
            placeholder={
              condition
                ? "오늘 운동을 한 줄로…"
                : "위에서 컨디션을 먼저 선택해주세요."
            }
            rows={4}
            disabled={!condition}
            data-tour="journal-reflection-input"
            className="w-full resize-none rounded-card border border-border bg-card px-3 py-2 text-body text-foreground focus:border-primary focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          />
        </div>
      </div>

      {/* 사진 한 장 + 공개 범위 (153 커뮤니티 개편 2026-10-15) */}
      <div className="space-y-2 rounded-card border border-border bg-card p-3">
        <div className="flex items-center gap-2">
          {(photoMax === 1 || photos.length < photoMax) && (
            <label className="flex cursor-pointer items-center gap-1.5 rounded-pill border border-border px-3 py-1.5 text-label font-bold text-foreground active:scale-[0.98]">
              <ImagePlus className="h-4 w-4 text-primary" />
              {photoMax === 1 ? (photos.length ? "사진 바꾸기" : "사진 한 장 (선택)") : photos.length ? `사진 더하기 ${photos.length}/${photoMax}` : `사진 ${photoMax}장까지 (선택)`}
              <input
                type="file"
                accept="image/*"
                multiple={photoMax > 1}
                className="hidden"
                onChange={(e) => {
                  addPhotos(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
          )}
          {photoMax === 1 && photos.length > 0 && (
            <button type="button" onClick={() => setPhotos([])} className="h-9 px-2 text-label font-bold text-muted-foreground underline">
              빼기
            </button>
          )}
        </div>
        {photoMax === 1 && photoPreviews[0] && (
          <img src={photoPreviews[0]} alt="올릴 사진 미리보기" className="max-h-44 w-full rounded-xl object-cover" />
        )}
        {photoMax > 1 && photoPreviews.length > 0 && (
          <div className="flex gap-2">
            {photoPreviews.map((u, i) => (
              <div key={u} className="relative">
                <img src={u} alt={`올릴 사진 ${i + 1}`} className="h-24 w-24 rounded-xl object-cover" />
                <button
                  type="button"
                  onClick={() => setPhotos((prev) => prev.filter((_, j) => j !== i))}
                  aria-label={`사진 ${i + 1} 빼기`}
                  className="absolute -right-1.5 -top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-foreground text-background shadow-elev-1"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
        {/* 공개 범위 3가지 (2026-10-18) — 누가 보는지 한 줄로 바로 보여 준다 */}
        <div>
          <p className="mb-1.5 text-label font-bold text-foreground">누가 볼 수 있나요?</p>
          <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="누가 볼 수 있나요">
            {JOURNAL_VISIBILITIES.map((v) => {
              const Icon = VIS_ICON[v];
              const on = visibility === v;
              return (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setVisibility(v)}
                  className={`flex h-10 min-w-0 items-center justify-center gap-1 rounded-pill border px-1.5 text-label font-bold ${
                    on ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{VISIBILITY_LABEL[v]}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-label font-semibold text-foreground">{VISIBILITY_HINT[visibility]}</p>
        </div>
        {/* 2026-10-16: 본사가 모든 글을 본다 · 2026-10-18: 본사가 허락한 지점장·코치도 */}
        <p className="text-label text-muted-foreground">{VISIBILITY_STAFF_NOTE}</p>
      </div>

      <button
        type="button"
        data-tour="journal-submit"
        onClick={handleSubmit}
        disabled={!canSubmit}
        className={`h-12 w-full rounded-card text-body font-bold transition-all ${
          canSubmit
            ? "bg-primary text-primary-foreground active:scale-[0.98]"
            : "cursor-not-allowed bg-primary/50 text-primary-foreground opacity-60"
        }`}
      >
        {pending
          ? "저장 중…"
          : !condition
            ? "먼저 오늘의 컨디션을 선택해주세요"
            : tooShort
              ? `최소 ${MIN_LEN}자 이상 입력해주세요`
              : tooLong
                ? `최대 ${MAX_LEN}자까지 입력 가능합니다`
                : !prompt
                  ? "질문을 선택해주세요"
                  : "기록 남기기"}
      </button>

      {/* 최근 일기 3개 */}
      <div>
        <p className="mb-1.5 text-label font-bold text-foreground">
          최근 기록
        </p>
        {recentLoading ? (
          <p className="text-label text-muted-foreground">불러오는 중…</p>
        ) : (recent ?? []).length === 0 ? (
          <p className="text-label text-muted-foreground">
            첫 한 줄을 남겨 보세요
          </p>
        ) : (
          <div className="space-y-2">
            {(recent ?? []).map((e) => (
              <ChampionJournalCard key={e.id} entry={e} />
            ))}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[100] flex items-end justify-center bg-background/85 p-0 backdrop-blur-sm sm:items-center sm:p-4"
        >
          <motion.div
            initial={{ y: "100%", opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0 }}
            transition={{ type: "spring", damping: 28, stiffness: 280 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="오늘 운동 한 줄"
            data-tour="champion-journal-sheet"
            className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-border bg-card shadow-2xl sm:rounded-3xl"
          >
            {renderHeader()}
            <div className="flex-1 overflow-y-auto px-5 py-4 pb-[calc(env(safe-area-inset-bottom)+5rem)]">
              {result ? renderResult() : renderForm()}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default ChampionJournalSheet;
