/**
 * 🏆 승리 포즈 (2026-12-06 대표님 「다음단계도가자」 · 캐릭터 업그레이드 2단계)
 *   레벨업 · 타이틀매치 통과 때 내 캐릭터가 뛰어올라 승리 포즈 — 화면 전체(밝은 바탕 · 금빛 빛줄기 · 꽃가루).
 *   「동료에게 자랑하기」 = 1080×1920 이미지(인증 카드 도구 trainingCardImage · lib/victoryPose)를 공유 창 · 저장으로.
 *   이미지는 기기에서 만들고 서버로 보내지 않는다. 뒤로가기 = 닫기 · 뒤 화면 스크롤 잠금.
 */
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { Share2, X } from "lucide-react";

import CharacterSprite from "@/components/CharacterSprite";
import { useAuth } from "@/contexts/AuthContext";
import { PREBUILT_CHARACTERS, getCharacterImage } from "@/data/characterPresets";
import type { CharacterCustomization } from "@/data/characterCustomizationData";
import { useMemberCharacterAssignment } from "@/hooks/useCharacterData";
import { useBackClose } from "@/hooks/useBackClose";
import { stableHash } from "@/lib/characterGrowth";
import { canShareImage, shareOrSaveImage } from "@/lib/monthCardImage";
import { RANK_LABELS } from "@/lib/rankLabels";
import { lockBodyScroll } from "@/lib/scrollLock";
import { renderTrainingCard } from "@/lib/trainingCardImage";
import { victoryCardModel, victoryHeadline, type VictoryMoment } from "@/lib/victoryPose";

export interface VictoryPoseSheetProps {
  moment: VictoryMoment | null;
  onClose: () => void;
}

const CONFETTI = ["🎉", "✨", "🥊", "⭐", "🎊", "✨", "🏆", "⭐", "🎉", "✨", "🥊", "🎊"];

const VictoryPoseSheet = ({ moment, onClose }: VictoryPoseSheetProps) => {
  const open = !!moment;
  const { user, profile } = useAuth();
  const { data: assignment } = useMemberCharacterAssignment();
  const parts = (assignment?.character_presets as { parts_json?: { style?: string; customization?: CharacterCustomization } } | null | undefined)?.parts_json;
  const style = parts?.style;
  // 캐릭터를 아직 안 고른 회원 — 무료 복서 가운데 하나(회원마다 같은 복서 · 인증 카드와 같은 규칙)
  const fallbackStyle = useMemo(() => {
    const free = PREBUILT_CHARACTERS.filter((c) => c.price === 0);
    return free.length ? free[stableHash(user?.id ?? "guest") % free.length].style : "male_01";
  }, [user?.id]);
  const showStyle = style || fallbackStyle;
  const [busy, setBusy] = useState(false);

  useBackClose(open, onClose);
  useEffect(() => (open ? lockBodyScroll() : undefined), [open]);

  if (!moment || typeof document === "undefined") return null;

  const p = profile as { nickname?: string | null; name?: string | null; branch_name?: string | null } | null;
  const leagueKo = RANK_LABELS[moment.league] ?? moment.league;

  const onShare = async () => {
    setBusy(true);
    try {
      const model = victoryCardModel({
        moment,
        name: p?.nickname || p?.name || null,
        characterUrl: getCharacterImage(showStyle),
        branch: p?.branch_name ?? null,
      });
      const blob = await renderTrainingCard(model);
      const r = await shareOrSaveImage(blob, model.fileName, `${model.headline} · 153`);
      if (r === "downloaded") toast.success(canShareImage(blob, model.fileName) ? "이미지를 저장했어요" : "이미지를 내려받았어요");
    } catch (e) {
      toast.error((e as Error)?.message || "이미지를 만들지 못했어요");
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="승리 포즈"
      className="fixed inset-0 z-[90] flex flex-col items-center justify-center overflow-hidden bg-white/95 px-6 backdrop-blur-sm"
      onClick={onClose}
    >
      {/* 금빛 빛줄기 */}
      <motion.div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-[40%] h-[140vmax] w-[140vmax] rounded-full opacity-70"
        style={{
          x: "-50%",
          y: "-50%",
          background:
            "repeating-conic-gradient(from 0deg, rgba(251,191,36,0.32) 0deg 8deg, rgba(255,255,255,0) 8deg 22deg)",
        }}
        animate={{ rotate: 360 }}
        transition={{ duration: 40, repeat: Infinity, ease: "linear" }}
      />
      {/* 꽃가루 */}
      {CONFETTI.map((e, i) => (
        <motion.span
          key={i}
          aria-hidden
          className="pointer-events-none absolute top-0 text-title"
          style={{ left: `${6 + ((i * 83) % 88)}%` }}
          initial={{ y: -60, opacity: 0, rotate: 0 }}
          animate={{ y: "105vh", opacity: [0, 1, 1, 0], rotate: (i % 2 ? 1 : -1) * 220 }}
          transition={{ duration: 3.2 + (i % 4) * 0.5, delay: 0.3 + (i % 6) * 0.25, repeat: Infinity, repeatDelay: 1.2 }}
        >
          {e}
        </motion.span>
      ))}

      <button
        type="button"
        onClick={onClose}
        aria-label="닫기"
        className="absolute right-4 top-[calc(env(safe-area-inset-top,0px)+12px)] flex h-10 w-10 items-center justify-center rounded-full bg-card text-muted-foreground shadow-elev-1"
      >
        <X className="h-5 w-5" />
      </button>

      <div className="relative flex w-full max-w-sm flex-col items-center" onClick={(e) => e.stopPropagation()}>
        {/* 승리 포즈 — 웅크렸다 뛰어올라 두 주먹 · 내려와 통통 */}
        <div className="relative flex h-60 w-60 items-end justify-center">
          <span aria-hidden className="absolute bottom-2 h-6 w-36 rounded-[50%] bg-amber-300/40 blur-md" />
          <motion.div
            initial={{ y: 0, scaleY: 1, rotate: 0 }}
            animate={{
              y: [0, 8, -46, -46, 0, -10, 0],
              scaleY: [1, 0.9, 1.06, 1.06, 0.94, 1.02, 1],
              rotate: [0, 0, -6, 6, 0, 0, 0],
            }}
            transition={{ duration: 1.8, times: [0, 0.14, 0.38, 0.55, 0.72, 0.86, 1], ease: "easeOut" }}
          >
            <motion.div animate={{ y: [0, -6, 0] }} transition={{ delay: 1.9, duration: 1.6, repeat: Infinity, ease: "easeInOut" }}>
              <CharacterSprite
                style={showStyle}
                customization={style ? parts?.customization : undefined}
                league={(["white", "blue", "red", "black"].includes(moment.league) ? moment.league : "white") as "white" | "blue" | "red" | "black"}
                level={moment.levelInLeague}
                size="lg"
                animate={false}
                className="!h-48 !w-48"
              />
            </motion.div>
          </motion.div>
          {/* 정점에서 양쪽 주먹 번쩍 */}
          {[-1, 1].map((d) => (
            <motion.span
              key={d}
              aria-hidden
              className="absolute top-6 text-display"
              style={{ left: d < 0 ? "2%" : undefined, right: d > 0 ? "2%" : undefined }}
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: [0, 1.25, 1], opacity: [0, 1, 1] }}
              transition={{ delay: 0.7, duration: 0.45 }}
            >
              {d < 0 ? "🥊" : "💥"}
            </motion.span>
          ))}
        </div>

        <motion.p
          initial={{ opacity: 0, y: 16, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ delay: 0.9, type: "spring", damping: 14 }}
          className="mt-2 text-center text-display font-black tracking-tight text-foreground"
        >
          {victoryHeadline(moment)}
        </motion.p>
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.2 }}
          className="mt-1 text-center text-body font-bold text-muted-foreground"
        >
          {moment.kind === "league" ? `타이틀매치를 넘었어요 · 레벨 ${moment.level}` : `레벨 ${moment.level} · ${leagueKo} 리그 레벨 ${moment.levelInLeague}`}
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1.6 }}
          className="mt-7 w-full space-y-2"
        >
          <button
            type="button"
            onClick={() => void onShare()}
            disabled={busy}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-body font-black text-primary-foreground shadow-elev-1 transition-transform active:scale-[0.98] disabled:opacity-60"
          >
            <Share2 className="h-5 w-5" aria-hidden />
            {busy ? "이미지 만드는 중…" : "동료에게 자랑하기"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-12 w-full rounded-2xl border border-border bg-card text-body font-bold text-foreground transition-transform active:scale-[0.98]"
          >
            계속하기
          </button>
          {!style && <p className="text-center text-micro text-muted-foreground">캐릭터 스튜디오에서 복서를 고르면 내 캐릭터로 바뀌어요</p>}
        </motion.div>
      </div>
    </div>,
    document.body,
  );
};

export default VictoryPoseSheet;
