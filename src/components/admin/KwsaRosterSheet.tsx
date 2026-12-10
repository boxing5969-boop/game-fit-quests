/**
 * 🤝 진흥회 신청자 창 — 정원 · 신청자 넣기(카톡 명단 한 번에 · 한 명씩) · 한 사람씩 진행 (2026-12-08 대표님 「운영리포트에 … 링크 보내는 메뉴
 *    … 총 20명 까지」 · 「mou 패키지 … 브로제이에 자동으로 입력 … 같이 앱에」 · 12/09 「이렇게 한번에 넣을수있는 기능 만들어줘」 · docs/features/80)
 */
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ClipboardPaste, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import { useKwsaAction, useKwsaRoster, type KwsaAction } from "@/services/kwsaRosterService";
import { useCoachPhotoUrls } from "@/services/leaderHomeService";
import KwsaRosterRow from "./KwsaRosterRow";
import KwsaRosterBulk from "./KwsaRosterBulk";
import { BROJ_RUN_TIMES } from "@/lib/brojEntry";
import {
  cleanName, defaultStart, fmtPhone, isMobile, koDate, normPhone, programEnd, type KwsaGender, type KwsaResult,
} from "../../../supabase/functions/_shared/kwsaLink.ts";

const field = "w-full rounded-xl border border-input bg-background px-3 py-2.5 text-body text-foreground outline-none focus:border-primary";

const AddForm = ({ today, starts, ends, busy, onAdd }: {
  today: string; starts: string; ends: string; busy: boolean;
  onAdd: (a: Extract<KwsaAction, { action: "add" }>) => Promise<boolean>;
}) => {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [start, setStart] = useState(defaultStart(today));
  const [note, setNote] = useState("");
  const [gender, setGender] = useState<KwsaGender | null>(null);
  const [birth, setBirth] = useState("");
  const [auto, setAuto] = useState(true);
  const okName = !!cleanName(name);
  const okPhone = isMobile(normPhone(phone));
  const okStart = !!start && start >= starts && start <= ends;
  const okBirth = !birth || (birth >= "1920-01-01" && birth <= today);
  const ready = okName && okPhone && okStart && !!gender && okBirth;

  const submit = async () => {
    if (!ready || !gender || busy) return;
    const done = await onAdd({
      action: "add", name: cleanName(name)!, phone: normPhone(phone), gender, birth_date: birth || undefined,
      start_date: start, note: note.trim() || undefined, auto_send: auto,
    });
    if (done) { setName(""); setPhone(""); setNote(""); setGender(null); setBirth(""); }
  };

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-secondary/40 p-4">
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-label font-bold text-foreground">이름
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} autoComplete="off" placeholder="홍길동" className={`${field} mt-1`} />
        </label>
        <label className="block text-label font-bold text-foreground">휴대폰
          <input value={fmtPhone(phone)} onChange={(e) => setPhone(normPhone(e.target.value))} inputMode="tel" autoComplete="off" placeholder="010-0000-0000" className={`${field} mt-1 tabular-nums`} />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="text-label font-bold text-foreground">성별
          <div className="mt-1 grid grid-cols-2 gap-1" role="radiogroup" aria-label="성별">
            {(["남성", "여성"] as const).map((g) => (
              <button key={g} type="button" role="radio" aria-checked={gender === g} onClick={() => setGender(g)}
                className={`rounded-xl border py-2.5 text-body font-bold ${gender === g ? "border-primary bg-primary/10 text-primary" : "border-input bg-background text-foreground"}`}>
                {g}
              </button>
            ))}
          </div>
        </div>
        <label className="block text-label font-bold text-foreground">생년월일(선택)
          <input type="date" value={birth} min="1920-01-01" max={today} onChange={(e) => setBirth(e.target.value)} className={`${field} mt-1`} />
        </label>
      </div>
      <label className="block text-label font-bold text-foreground">시작일
        <input type="date" value={start} min={starts} max={ends} onChange={(e) => setStart(e.target.value)} className={`${field} mt-1`} />
        {okStart && <span className="mt-1 block font-normal text-muted-foreground">운동 기간 {koDate(start)} ~ {koDate(programEnd(start))}</span>}
      </label>
      <label className="block text-label font-bold text-foreground">메모(선택)
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="예: 진흥회 12/8 명단" className={`${field} mt-1`} />
      </label>
      <label className="flex items-start gap-2 text-label text-foreground">
        <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[hsl(var(--primary))]" />
        <span>브로제이 등록이 앱에 연결되면 가입 링크 문자 자동으로 보내기</span>
      </label>
      <button
        type="button"
        onClick={submit}
        disabled={!ready || busy}
        className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary py-3 text-body font-bold text-primary-foreground active:scale-[0.98] disabled:opacity-40"
      >
        {busy && <Loader2 className="h-4 w-4 animate-spin" />} 명단에 넣기
      </button>
    </div>
  );
};

export const KwsaRosterSheet = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  useModalDismiss(open, onClose, { back: true });
  const { data, isLoading, error, refetch } = useKwsaRoster(open);
  const act = useKwsaAction();
  const [mode, setMode] = useState<"many" | "one" | null>(null);
  useEffect(() => { if (open) void refetch(); }, [open, refetch]);

  const runMany = async (a: Extract<KwsaAction, { action: "add_many" }>): Promise<KwsaResult | null> => {
    try {
      const res = await act.mutateAsync(a);
      if (res?.ok) toast.success(res.message ?? "넣었어요");
      else toast.error(res?.message ?? "다시 시도해 주세요");
      return res ?? null;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "다시 시도해 주세요");
      return null;
    }
  };
  const run = async (a: KwsaAction): Promise<boolean> => {
    try {
      const res = await act.mutateAsync(a);
      if (res?.ok) toast.success(res.message ?? "저장했어요");
      else toast.error(res?.message ?? "다시 시도해 주세요");
      return !!res?.ok;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "다시 시도해 주세요");
      return false;
    }
  };

  const c = data?.campaign;
  const rows = data?.rows ?? [];
  const full = !!c && c.count >= c.max;
  const joined = rows.filter((r) => r.joined).length;
  const mou = rows.filter((r) => r.mou.some((m) => m.status === "paid")).length;
  // 코치 확인 사진 — 한 번에 서명 주소(1시간 · 저장소 규칙 can_access_coach_photo: 대표님 · 관리자 · 선릉 지도진) (12/10)
  const { data: photoUrls } = useCoachPhotoUrls(rows.map((r) => r.photo?.path ?? "").filter(Boolean));
  const photos = rows.filter((r) => r.photo?.path).length;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}
          className="fixed inset-0 z-[120] flex items-end justify-center bg-black/40 backdrop-blur-sm dark:bg-black/70 sm:items-center sm:p-4"
        >
          <motion.div
            initial={{ y: "100%", opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: "100%", opacity: 0 }}
            transition={{ type: "spring", damping: 28, stiffness: 280 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog" aria-modal="true" aria-label="진흥회 신청자"
            className="flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-3xl bg-card shadow-elev-3 sm:rounded-3xl"
          >
            <div className="flex items-start justify-between px-5 pt-5">
              <div className="min-w-0">
                <h2 className="text-body font-bold text-foreground">생활건강체육진흥회 신청자</h2>
                <p className="mt-0.5 text-label text-muted-foreground">
                  {c ? `선릉역점 · ${c.count} / ${c.max}명 · 가입 ${joined} · 사진 ${photos} · 용품 ${mou}` : "불러오는 중"}
                </p>
              </div>
              <button type="button" onClick={onClose} aria-label="닫기"
                className="ml-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground active:scale-95">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-5 pb-6 pt-4">
              {isLoading && <p className="flex items-center gap-2 text-label text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> 명단 읽는 중</p>}
              {error && <p className="text-label text-destructive">{error instanceof Error ? error.message : "명단을 읽지 못했어요"}</p>}
              {c && (
                <>
                  <p className="text-label text-muted-foreground">
                    넣으면 MOU 용품 할인 명단에 바로 들어가요. 브로제이 3개월 등록(계좌이체)은 매일 {BROJ_RUN_TIMES}에 로봇이 하고,
                    다음 날 아침(밤 0:05 동기화 뒤) 가입 링크 문자가 자동으로 가요. 용품 결제도 매일 {BROJ_RUN_TIMES}에 브로제이로 들어가요.
                  </p>
                  {!c.active ? (
                    <p className="rounded-xl bg-secondary px-3 py-2 text-label text-muted-foreground">진흥회 행사가 끝났어요 · 명단은 볼 수만 있어요</p>
                  ) : full ? (
                    <p className="rounded-xl bg-secondary px-3 py-2 text-label font-bold text-foreground">{c.max}명이 다 찼어요</p>
                  ) : mode ? (
                    <div className="space-y-2">
                      {mode === "many" ? (
                        <KwsaRosterBulk today={c.today} starts={c.starts} ends={c.ends} left={c.max - c.count} busy={act.isPending}
                          onAddMany={runMany} onDone={() => setMode(null)} />
                      ) : (
                        <AddForm today={c.today} starts={c.starts} ends={c.ends} busy={act.isPending} onAdd={async (a) => {
                          const ok = await run(a);
                          if (ok) setMode(null);
                          return ok;
                        }} />
                      )}
                      <button type="button" onClick={() => setMode(null)} className="w-full py-1.5 text-label font-bold text-muted-foreground">취소</button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <button type="button" onClick={() => setMode("many")}
                        className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-primary py-3 text-body font-bold text-primary-foreground active:scale-[0.99]">
                        <ClipboardPaste className="h-5 w-5" /> 카톡 명단 한 번에 넣기 <span className="text-label font-normal opacity-80">({c.max - c.count}자리 남음)</span>
                      </button>
                      <button type="button" onClick={() => setMode("one")}
                        className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-primary/50 py-2.5 text-label font-bold text-primary active:scale-[0.99]">
                        <Plus className="h-4 w-4" /> 한 명씩 넣기
                      </button>
                    </div>
                  )}
                  <ul className="space-y-2">
                    {rows.map((r) => (
                      <KwsaRosterRow
                        key={r.phone} row={r} busy={act.isPending} onAction={(a) => void run(a)}
                        photoUrl={r.photo?.path ? (photoUrls?.[r.photo.path] ?? null) : null}
                      />
                    ))}
                  </ul>
                  {rows.length === 0 && <p className="text-label text-muted-foreground">아직 신청자가 없어요</p>}
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default KwsaRosterSheet;
