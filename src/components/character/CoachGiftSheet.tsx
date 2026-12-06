/**
 * 🎁 코치 칭찬 선물 창 (2026-12-06 대표님 「추천대로 진행」 · 캐릭터 업그레이드 1단계)
 *   지도자 홈 「칭찬 선물」 → 오늘 이 지점에 온 회원 고르기 → 칭호 6개 가운데 하나 + 칭찬 한마디(선택) → 보내기.
 *   코치님 1명 하루 5번 · 회원 1명은 하루 1번 · 판정은 서버(coach_gift_send) · 화면 글은 lib/coachGift.
 *   ?demo=leader 면 예시 회원으로(보내기 없음).
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ChevronLeft, Gift } from "lucide-react";

import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { COACH_GIFT_TITLES, TITLE_LABELS } from "@/data/characterCustomizationData";
import {
  COACH_GIFT_NOTE_MAX,
  cleanGiftNote,
  coachGiftErrorText,
  giftableKeys,
  memberGiftState,
  type CoachGiftMember,
} from "@/lib/coachGift";
import { cn } from "@/lib/utils";
import { useCoachGiftToday, useSendCoachGift } from "@/services/coachGiftService";

export interface CoachGiftSheetProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** 관리자가 고른 지점 (코치 · 지점장은 비워 두면 자기 지점) */
  branch: string | null;
  demo?: boolean;
}

const Face = ({ m }: { m: CoachGiftMember }) =>
  m.avatarUrl ? (
    <img src={m.avatarUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" loading="lazy" />
  ) : (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary text-body font-black text-foreground">
      {m.name.slice(0, 1)}
    </span>
  );

const CoachGiftSheet = ({ open, onOpenChange, branch, demo = false }: CoachGiftSheetProps) => {
  const q = useCoachGiftToday(branch, open, demo);
  const send = useSendCoachGift();
  const [member, setMember] = useState<CoachGiftMember | null>(null);
  const [itemKey, setItemKey] = useState<string | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open) {
      setMember(null);
      setItemKey(null);
      setNote("");
    }
  }, [open]);

  const data = q.data;
  const left = data?.ok ? data.left : 0;
  const canKeys = member ? new Set(giftableKeys(member)) : new Set<string>();

  const onSend = async () => {
    if (!member || !itemKey || send.isPending) return;
    try {
      const r = await send.mutateAsync({ memberId: member.userId, itemKey, note: cleanGiftNote(note), branch, demo });
      if (!r.ok) {
        toast.error(coachGiftErrorText(r.error));
        return;
      }
      const label = COACH_GIFT_TITLES.find((o) => o.key === itemKey)?.label ?? r.label ?? "칭호";
      toast.success(demo ? "예시 화면이에요 · 실제로 보내지 않았어요" : `${member.name}님께 「${label}」 선물을 보냈어요`);
      setMember(null);
      setItemKey(null);
      setNote("");
    } catch (e) {
      toast.error((e as Error).message || coachGiftErrorText(null));
    }
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[92vh]">
        <DrawerHeader className="pb-2 text-left">
          <DrawerTitle className="flex items-center gap-2 text-heading">
            {member && (
              <button
                type="button"
                onClick={() => setMember(null)}
                className="-ml-1 flex h-8 w-8 items-center justify-center rounded-full hover:bg-muted"
                aria-label="회원 고르기로 돌아가기"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden />
              </button>
            )}
            {member ? `${member.name}님께 칭찬 선물` : "칭찬 선물"}
          </DrawerTitle>
          <DrawerDescription className="text-label">
            {data?.ok
              ? `오늘 남은 선물 ${left}/${data.limit} · 회원님은 하루 한 번 받아요`
              : "수업 중 잘한 회원님에게 칭호를 선물해요"}
          </DrawerDescription>
        </DrawerHeader>

        <div className="space-y-3 overflow-y-auto px-4 pb-[calc(env(safe-area-inset-bottom,0px)+16px)]">
          {q.isLoading ? (
            <p className="rounded-xl bg-muted/60 px-4 py-6 text-center text-body font-bold text-muted-foreground">불러오는 중…</p>
          ) : q.isError || !data ? (
            <p className="rounded-xl bg-muted/60 px-4 py-6 text-center text-body font-bold text-foreground">
              칭찬 선물을 아직 열 수 없어요 · 잠시 뒤 다시 해 주세요
            </p>
          ) : !data.ok ? (
            <p className="rounded-xl bg-muted/60 px-4 py-6 text-center text-body font-bold text-foreground">{coachGiftErrorText(data.error)}</p>
          ) : !member ? (
            data.members.length === 0 ? (
              <p className="rounded-xl bg-muted/60 px-4 py-6 text-center text-body font-bold text-foreground">
                오늘 이 지점에 온 회원님이 아직 없어요
              </p>
            ) : (
              <ul className="space-y-2" aria-label="오늘 온 회원">
                {data.members.map((m) => {
                  const st = memberGiftState(m);
                  return (
                    <li key={m.userId}>
                      <button
                        type="button"
                        disabled={!st.can || left <= 0}
                        onClick={() => setMember(m)}
                        className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-3 py-2.5 text-left transition-transform active:scale-[0.99] disabled:opacity-55"
                      >
                        <Face m={m} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-body font-bold text-foreground">{m.name}</span>
                          <span className="block truncate text-label text-muted-foreground">
                            {left <= 0 && st.can ? "오늘 선물을 다 썼어요" : st.text}
                          </span>
                        </span>
                        {st.can && left > 0 && <Gift className="h-5 w-5 shrink-0 text-primary" aria-hidden />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )
          ) : (
            <>
              <p className="text-label font-bold text-foreground">칭호 고르기</p>
              <div className="grid grid-cols-2 gap-2">
                {COACH_GIFT_TITLES.map((o) => {
                  const can = canKeys.has(o.key);
                  const picked = itemKey === o.key;
                  const t = TITLE_LABELS[o.key];
                  return (
                    <button
                      key={o.key}
                      type="button"
                      disabled={!can}
                      onClick={() => setItemKey(o.key)}
                      aria-pressed={picked}
                      className={cn(
                        "rounded-2xl border-2 px-3 py-2.5 text-left transition-transform active:scale-[0.98] disabled:opacity-45",
                        picked ? "border-primary bg-primary/5" : "border-border bg-card",
                      )}
                    >
                      <span className={cn("block text-body font-black", t?.color)}>{t?.text ?? o.label}</span>
                      <span className="mt-0.5 block text-micro text-muted-foreground">{can ? o.description : "이미 받은 칭호"}</span>
                    </button>
                  );
                })}
              </div>
              <label className="block">
                <span className="text-label font-bold text-foreground">칭찬 한마디 (선택)</span>
                <input
                  type="text"
                  value={note}
                  maxLength={COACH_GIFT_NOTE_MAX}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="예: 오늘 잽이 정말 좋았어요"
                  className="mt-1 h-12 w-full rounded-xl border border-border bg-background px-3 text-body text-foreground"
                />
              </label>
              <button
                type="button"
                onClick={() => void onSend()}
                disabled={!itemKey || send.isPending || left <= 0}
                className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-body font-black text-primary-foreground transition-transform active:scale-[0.98] disabled:opacity-50"
              >
                <Gift className="h-5 w-5" aria-hidden />
                {send.isPending ? "보내는 중" : "선물 보내기"}
              </button>
              <p className="text-center text-label text-muted-foreground">회원님 앱에 알림이 가고, 꾸미기에서 바로 달 수 있어요</p>
            </>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
};

export default CoachGiftSheet;
