/**
 * 🖼 운동 끝 인증 카드 시트 (2026-12-06 대표님 「추천대로 진행」 · 캐릭터 업그레이드 1단계)
 *   운동 종료 카드 「인증 카드」 → 「트레이닝 N일차」 + 내 캐릭터 + 리그 · 레벨 + 오늘 운동 시간 + 연속 주를
 *   인스타 스토리 크기 이미지로 — 회원이 하는 153 홍보. 그리기 · 저장 = lib/trainingCardImage (이달 운동 카드와 같은 도구).
 *   이미지는 기기에서 만들고 서버로 보내지 않는다.
 */
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Share2 } from "lucide-react";

import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { useAuth } from "@/contexts/AuthContext";
import { PREBUILT_CHARACTERS, getCharacterImage } from "@/data/characterPresets";
import { useAttendanceHistory } from "@/hooks/useAttendanceHistory";
import { useMemberCharacterAssignment } from "@/hooks/useCharacterData";
import { useKidsMode } from "@/hooks/useKidsMode";
import { useLessonToday } from "@/hooks/useLessonDays";
import { stableHash } from "@/lib/characterGrowth";
import { isIosApp } from "@/lib/iosApp";
import { canShareImage, shareOrSaveImage } from "@/lib/monthCardImage";
import { renderTrainingCard, trainingCardModel } from "@/lib/trainingCardImage";

export interface TrainingCardSheetProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** 오늘 운동 분 */
  minutes: number | null;
}

const TrainingCardSheet = ({ open, onOpenChange, minutes }: TrainingCardSheetProps) => {
  // 캐릭터는 아이 화면에만 — 성인은 내 사진 · 운동 시간 (2026-12-22 대표님)
  const plain = !useKidsMode().on;
  const { user, profile, progress } = useAuth();
  const lessonQ = useLessonToday(open);
  const historyQ = useAttendanceHistory(null, open);
  const { data: assignment, isLoading: loadingCharacter } = useMemberCharacterAssignment(undefined, open && !plain);
  const waiting = open && (lessonQ.isLoading || historyQ.isLoading || (!plain && loadingCharacter));

  const style = (assignment?.character_presets as { parts_json?: { style?: string } } | null | undefined)?.parts_json?.style;
  // 캐릭터를 아직 안 고른 회원 — 무료 복서 가운데 하나(회원마다 같은 복서)
  const characterUrl = useMemo(() => {
    if (style) return getCharacterImage(style);
    const free = PREBUILT_CHARACTERS.filter((c) => c.price === 0);
    return free.length ? free[stableHash(user?.id ?? "guest") % free.length].image : null;
  }, [style, user?.id]);

  const p = profile as { nickname?: string | null; name?: string | null; branch_name?: string | null; avatar_url?: string | null } | null;
  const model = useMemo(
    () =>
      trainingCardModel({
        dayNo: lessonQ.data?.dayNo ?? null,
        name: p?.nickname || p?.name || null,
        league: progress?.current_rank ?? "white",
        level: progress?.current_level ?? 1,
        minutes,
        weekStreak: historyQ.data?.weekStreak ?? 0,
        characterUrl,
        plain,
        photoUrl: p?.avatar_url ?? null,
        branch: p?.branch_name ?? null,
      }),
    [lessonQ.data?.dayNo, p?.nickname, p?.name, p?.branch_name, progress?.current_rank, progress?.current_level, minutes, historyQ.data?.weekStreak, characterUrl, plain, p?.avatar_url],
  );

  const [img, setImg] = useState<{ url: string; blob: Blob } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || waiting) return;
    let alive = true;
    let url: string | null = null;
    setImg(null);
    setError(null);
    renderTrainingCard(model)
      .then((blob) => {
        if (!alive) return;
        url = URL.createObjectURL(blob);
        setImg({ url, blob });
      })
      .catch((e) => alive && setError((e as Error).message || "카드를 만들지 못했어요"));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [open, model, waiting]);

  const shareable = !!img && canShareImage(img.blob, model.fileName);
  // 아이폰 앱 안 화면은 공유 창이 없을 수 있다 — 그때는 길게 눌러 저장
  const longPressOnly = !shareable && isIosApp();
  const onSave = async () => {
    if (!img) return;
    setBusy(true);
    try {
      const r = await shareOrSaveImage(img.blob, model.fileName, `트레이닝 ${model.big} · 153`);
      if (r === "downloaded") toast.success("카드 이미지를 저장했어요");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[94vh]">
        <DrawerHeader className="pb-2 text-left">
          <DrawerTitle className="text-heading">오늘의 인증 카드</DrawerTitle>
          <DrawerDescription className="text-label">
            {plain ? "오늘 운동과" : "내 캐릭터와"} 트레이닝 일차가 들어간 이미지예요 · 스토리에 올려 보세요
          </DrawerDescription>
        </DrawerHeader>
        <div className="space-y-4 overflow-y-auto px-4 pb-[calc(env(safe-area-inset-bottom,0px)+16px)]">
          {img ? (
            <img
              src={img.url}
              alt={model.alt}
              className="mx-auto aspect-[9/16] max-h-[58vh] w-auto rounded-2xl border border-border shadow-elev-1"
            />
          ) : (
            <div className="mx-auto flex aspect-[9/16] max-h-[58vh] w-[min(100%,20rem)] items-center justify-center rounded-2xl border border-border bg-muted/60">
              <span className="text-label font-bold text-muted-foreground">{error ?? "카드를 만드는 중…"}</span>
            </div>
          )}
          {img && !longPressOnly && (
            <button
              type="button"
              onClick={() => void onSave()}
              disabled={busy}
              className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-body font-black text-primary-foreground transition-transform active:scale-[0.98] disabled:opacity-50"
            >
              <Share2 className="h-5 w-5" aria-hidden />
              {shareable ? "저장 · 공유하기" : "이미지 저장"}
            </button>
          )}
          {img && (
            <p className="text-center text-label text-muted-foreground">
              {longPressOnly
                ? "이미지를 길게 누르면 사진에 저장돼요"
                : shareable
                  ? "공유 창에서 인스타그램 스토리 · 사진 저장을 고를 수 있어요"
                  : "이미지 파일로 내려받아요"}
            </p>
          )}
          {!plain && !style && img && (
            <p className="text-center text-micro text-muted-foreground">캐릭터 스튜디오에서 복서를 고르면 내 캐릭터로 바뀌어요</p>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
};

export default TrainingCardSheet;
