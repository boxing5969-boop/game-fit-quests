/**
 * 😀 수강권 화면 「얼굴 출석」 카드 (2026-12-01) — 등록 안 됨: [사진 한 장으로 등록] · 등록됨: 날짜 + [다시 등록] [등록 해제]
 *   얼굴 키오스크가 있는 지점 회원 · 153OS 가 암호화 판일 때만 보인다(lib/faceEnroll showFaceCard).
 *   결제하고 돌아오면(highlight) 「다음 방문부터 얼굴로 출석」을 앞에 둔다.
 */
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ScanFace } from "lucide-react";
import { toast } from "sonner";
import { enrolledDayText, showFaceCard } from "@/lib/faceEnroll";
import { FACE_KEY, revokeFace, useFaceEnrollStatus } from "@/services/faceEnrollService";
import FaceEnrollSheet from "@/components/face/FaceEnrollSheet";
import { cn } from "@/lib/utils";

// highlightTitle — 결제 없이 가입한 진흥회 회원(?kwsa=1)은 「결제 완료」 대신 이 글 (2026-12-07)
const FaceEnrollCard = ({ highlight = false, highlightTitle }: { highlight?: boolean; highlightTitle?: string }) => {
  const qc = useQueryClient();
  const { data: s } = useFaceEnrollStatus();
  const [open, setOpen] = useState(false);
  const [askOff, setAskOff] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!s || !showFaceCard(s)) return null;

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
      <div className={cn("rounded-2xl border bg-card p-4", highlight && !s.enrolled ? "border-primary/50 bg-primary/5" : "border-border")}>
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
                  : "키오스크 앞에 서면 얼굴만으로 출석돼요. 사진은 저장하지 않아요."}
            </p>
          </div>
        </div>

        {!s.minor && !s.enrolled && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="mt-3 w-full rounded-xl bg-primary py-3 text-body font-black text-primary-foreground transition-all active:scale-[0.99]"
          >
            사진 한 장으로 등록하기
          </button>
        )}

        {!s.minor && s.enrolled && !askOff && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setOpen(true)} className="rounded-xl border border-border bg-background py-2.5 text-label font-bold text-foreground active:scale-[0.99]">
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
      {open && <FaceEnrollSheet branchName={s.branch_name} onClose={() => setOpen(false)} />}
    </>
  );
};

export default FaceEnrollCard;
