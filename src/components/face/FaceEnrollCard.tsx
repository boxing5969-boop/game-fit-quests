/**
 * 😀 수강권 화면 「얼굴 출석」 카드 (2026-12-01) — 등록 안 됨: [사진 한 장으로 등록] · 등록됨: 날짜 + [다시 등록] [등록 해제]
 *   얼굴 키오스크가 있는 지점 회원 · 153OS 가 암호화 판일 때만 보인다(lib/faceEnroll showFaceCard).
 *   결제하고 돌아오면(highlight) 「다음 방문부터 얼굴로 출석」을 앞에 둔다.
 *   선릉역점 회원은 출입문(브로제이) 사진 줄이 더 붙는다 — 아직 · 받음(등록 중) · 등록 끝 · 삭제 요청 (진흥회 2026-12-07 · 선릉 전체 12-08 · 문서 80 · 82).
 *   지도자 홈을 켠 지점 회원은 코치 확인 사진 줄 — 있음(빼기) · 없음(남기기) (2026-12-10 · 문서 66).
 *   둘 다 쓰는 회원(선릉)은 두 줄 대신 「회원 확인 사진」 한 줄 — 사진 · 출입문 상태 · 「회원 확인 사진 남기기」 (2026-12-10 대표님 「사진저장 해서 브로제이에 올려야되」).
 */
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, DoorOpen, ScanFace, UserRound } from "lucide-react";
import { toast } from "sonner";
import { enrolledDayText, showFaceCard } from "@/lib/faceEnroll";
import { FACE_KEY, revokeFace, useFaceEnrollStatus } from "@/services/faceEnrollService";
import FaceEnrollSheet from "@/components/face/FaceEnrollSheet";
import { BROJ_STATE_TEXT, brojState } from "@/lib/brojPhoto";
import { BROJ_KEY, cancelBrojPhoto, useBrojPhotoStatus } from "@/services/brojPhotoService";
import { LEADER_KEY, removeMyCoachPhoto, useMyCoachPhoto } from "@/services/leaderHomeService";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";

// highlightTitle — 결제 없이 가입한 진흥회 회원(?kwsa=1)은 「결제 완료」 대신 이 글 (2026-12-07)
// askPhoto — 「사진 부탁」 알림을 누르고 들어옴(?photo=1 · 진흥회 명단 · 12/10): 카드로 내려 주고 코치 확인 사진 줄을 강조
const FaceEnrollCard = ({ highlight = false, highlightTitle, askPhoto = false }: { highlight?: boolean; highlightTitle?: string; askPhoto?: boolean }) => {
  const qc = useQueryClient();
  const { data: s } = useFaceEnrollStatus();
  const { data: bs } = useBrojPhotoStatus();
  const { data: cp } = useMyCoachPhoto();
  const { user } = useAuth();
  const [open, setOpen] = useState<false | "face" | "broj" | "coach" | "photo">(false);
  const [askOff, setAskOff] = useState(false);
  const [busy, setBusy] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const ready = !!s && showFaceCard(s);
  useEffect(() => {
    if (!askPhoto || !ready) return;
    const t = setTimeout(() => boxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 300);
    return () => clearTimeout(t);
  }, [askPhoto, ready]);

  if (!s || !showFaceCard(s)) return null;
  const broj = !!bs?.eligible && !s.minor;
  const bst = brojState(bs);
  const coach = !!cp?.on && !s.minor;
  // 출입문 + 코치 확인 사진을 둘 다 쓰는 회원(선릉) — 「회원 확인 사진」 한 줄 (2026-12-10)
  const unified = broj && coach;
  const photoMissing = !cp?.has || bst === "none";

  const coachRemove = async () => {
    if (!user?.id) return;
    setBusy(true);
    try {
      await removeMyCoachPhoto(user.id);
      await qc.invalidateQueries({ queryKey: LEADER_KEY });
      toast.success("코치님 확인 사진을 뺐어요.");
    } catch (e) {
      toast.error((e as Error)?.message || "사진을 빼지 못했어요.");
    } finally {
      setBusy(false);
    }
  };

  const brojCancel = async () => {
    setBusy(true);
    try {
      const st = await cancelBrojPhoto();
      await qc.invalidateQueries({ queryKey: BROJ_KEY });
      toast.success(st === "withdraw_requested" ? "출입문 사진 삭제를 요청했어요. 체육관에서 지울게요." : "보낸 출입문 사진을 지웠어요.");
    } catch (e) {
      toast.error((e as Error)?.message || "처리하지 못했어요.");
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    try {
      await revokeFace();
      await qc.invalidateQueries({ queryKey: FACE_KEY });
      toast.success("얼굴 등록을 해제했어요. 특징값은 바로 지웠어요.");
      setAskOff(false);
    } catch (e) {
      toast.error((e as Error)?.message || "등록 해제를 하지 못했어요.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div
        ref={boxRef}
        className={cn(
          "rounded-2xl border bg-card p-4",
          (highlight && (!s.enrolled || (broj && bst === "none"))) || (askPhoto && coach && (!cp?.has || (unified && bst === "none"))) ? "border-primary/50 bg-primary/5" : "border-border",
        )}
      >
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10">
            <ScanFace className="h-5 w-5 text-primary" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-body font-black text-foreground">
              {s.enrolled ? "얼굴 출석 등록됨" : highlight ? (highlightTitle ?? "결제 완료! 얼굴 출석도 등록할까요?") : "얼굴 출석 등록"}
            </p>
            <p className="mt-0.5 text-label leading-relaxed text-muted-foreground">
              {s.minor
                ? "만 14세 미만은 보호자와 함께 데스크에서 등록해요."
                : s.enrolled
                  ? `${enrolledDayText(s.enrolled_at) ?? ""} 등록 · 키오스크 앞에서 얼굴만 보여 주세요.`
                  : broj
                    ? "키오스크 출석과 출입문을 얼굴로 해요. 정면 사진 한 장이면 끝나요."
                    : coach
                      ? "키오스크 앞에 서면 얼굴만으로 출석돼요. 정면 사진 한 장이면 끝나요."
                      : "키오스크 앞에 서면 얼굴만으로 출석돼요. 사진은 저장하지 않아요."}
            </p>
          </div>
        </div>

        {!s.minor && !s.enrolled && (
          <button
            type="button"
            onClick={() => setOpen("face")}
            className="mt-3 w-full rounded-xl bg-primary py-3 text-body font-black text-primary-foreground transition-all active:scale-[0.99]"
          >
            사진 한 장으로 등록하기
          </button>
        )}

        {unified && (
          <div className={cn("mt-3 rounded-xl border bg-background px-3 py-2.5", askPhoto && photoMissing ? "border-primary ring-2 ring-primary/20" : "border-border")}>
            <p className="flex items-start gap-1.5 text-label font-bold leading-snug text-foreground">
              {cp?.has ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
              ) : (
                <UserRound className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
              )}
              {cp?.has ? "회원 확인 사진 있음 · 우리 지점 지도진만 봐요" : "회원 확인 사진 없음"}
            </p>
            <p className="mt-1 flex items-start gap-1.5 text-micro leading-relaxed text-muted-foreground">
              <DoorOpen className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {BROJ_STATE_TEXT[bst]}
            </p>
            {photoMissing && !s.enrolled && (
              <p className="mt-1 text-micro leading-relaxed text-muted-foreground">등록 창에서 「회원 확인 사진으로 저장해요」를 고르면 출입문이 얼굴로 열리고, 코치님이 얼굴을 알아봐요.</p>
            )}
            {photoMissing && s.enrolled && (
              <button
                type="button"
                onClick={() => setOpen("photo")}
                className="mt-2 w-full rounded-xl bg-primary py-2.5 text-label font-black text-primary-foreground active:scale-[0.99]"
              >
                회원 확인 사진 남기기
              </button>
            )}
            <div className="mt-1 flex flex-wrap gap-x-3">
              {cp?.has && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void coachRemove()}
                  className="text-micro font-bold text-muted-foreground underline underline-offset-2 disabled:opacity-50"
                >
                  사진 빼기
                </button>
              )}
              {(bst === "pending" || bst === "done") && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void brojCancel()}
                  className="text-micro font-bold text-muted-foreground underline underline-offset-2 disabled:opacity-50"
                >
                  {bst === "pending" ? "보낸 출입문 사진 지우기" : "출입문 사진 지우기 요청"}
                </button>
              )}
            </div>
          </div>
        )}

        {broj && !unified && (
          <div className="mt-3 rounded-xl border border-border bg-background px-3 py-2.5">
            <p className="flex items-start gap-1.5 text-label font-bold leading-snug text-foreground">
              {bst === "done" ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
              ) : (
                <DoorOpen className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
              )}
              {BROJ_STATE_TEXT[bst]}
            </p>
            {bst === "none" && !s.enrolled && (
              <p className="mt-1 text-micro leading-relaxed text-muted-foreground">등록 창에서 「출입문(브로제이)에도 같은 사진을 등록해요」를 고르면 출입문도 얼굴로 열려요.</p>
            )}
            {bst === "none" && s.enrolled && (
              <button
                type="button"
                onClick={() => setOpen("broj")}
                className="mt-2 w-full rounded-xl bg-primary py-2.5 text-label font-black text-primary-foreground active:scale-[0.99]"
              >
                출입문 사진 보내기
              </button>
            )}
            {(bst === "pending" || bst === "done") && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void brojCancel()}
                className="mt-1 text-micro font-bold text-muted-foreground underline underline-offset-2 disabled:opacity-50"
              >
                {bst === "pending" ? "보낸 사진 지우기" : "출입문 사진 지우기 요청"}
              </button>
            )}
          </div>
        )}

        {coach && !unified && (
          <div className={cn("mt-3 rounded-xl border bg-background px-3 py-2.5", askPhoto && !cp?.has ? "border-primary ring-2 ring-primary/20" : "border-border")}>
            <p className="flex items-start gap-1.5 text-label font-bold leading-snug text-foreground">
              {cp?.has ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
              ) : (
                <UserRound className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
              )}
              {cp?.has ? "코치님 확인 사진 있음 · 우리 지점 코치님만 봐요" : "코치님 확인 사진 없음"}
            </p>
            {!cp?.has && !s.enrolled && (
              <p className="mt-1 text-micro leading-relaxed text-muted-foreground">등록 창에서 「우리 지점 코치님 화면에도 이 사진을 둬요」를 고르면 코치님이 얼굴을 알아보고 이름을 불러 드려요.</p>
            )}
            {!cp?.has && s.enrolled && (
              <button
                type="button"
                onClick={() => setOpen("coach")}
                className="mt-2 w-full rounded-xl bg-primary py-2.5 text-label font-black text-primary-foreground active:scale-[0.99]"
              >
                코치님 확인 사진 남기기
              </button>
            )}
            {cp?.has && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void coachRemove()}
                className="mt-1 text-micro font-bold text-muted-foreground underline underline-offset-2 disabled:opacity-50"
              >
                사진 빼기
              </button>
            )}
          </div>
        )}

        {!s.minor && s.enrolled && !askOff && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setOpen("face")} className="rounded-xl border border-border bg-background py-2.5 text-label font-bold text-foreground active:scale-[0.99]">
              다시 등록
            </button>
            <button type="button" onClick={() => setAskOff(true)} className="rounded-xl border border-border bg-background py-2.5 text-label font-bold text-muted-foreground active:scale-[0.99]">
              등록 해제
            </button>
          </div>
        )}

        {s.enrolled && askOff && (
          <div className="mt-3 space-y-2 rounded-xl bg-muted/50 p-3">
            <p className="text-label leading-relaxed text-foreground">등록을 해제할까요? 얼굴 특징값을 바로 지우고, 출석은 QR · 번호로 해요.</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => setAskOff(false)} className="rounded-xl border border-border bg-background py-2.5 text-label font-bold text-muted-foreground">
                그대로 두기
              </button>
              <button type="button" disabled={busy} onClick={() => void turnOff()} className="rounded-xl bg-foreground py-2.5 text-label font-bold text-background disabled:opacity-50">
                {busy ? "해제하는 중" : "해제하기"}
              </button>
            </div>
          </div>
        )}
      </div>
      {open && (
        <FaceEnrollSheet
          branchName={s.branch_name}
          broj={broj}
          brojFocus={open === "broj"}
          coachPhoto={coach}
          coachFocus={open === "coach"}
          photoFocus={open === "photo"}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
};

export default FaceEnrollCard;
