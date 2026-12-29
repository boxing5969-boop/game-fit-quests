/**
 * 판매급 심사 기준(커리큘럼) — 코치진만 보는 참고 카드. 자료가 커서(gz 20KB) 훈련 화면에서 따로 받는다 (2026-12-29 · 문서 96).
 *   화면은 WhiteLeagueTab 에 있던 그대로 옮겼다.
 */
import { useState } from "react";
import { ChevronDown, Info } from "lucide-react";
import { getCurriculumReview } from "@/data/curriculumReviewCriteria";

const CurriculumReviewCard = ({ globalLevel }: { globalLevel: number }) => {
  const [showCurriculumReview, setShowCurriculumReview] = useState(false);
  const curriculumReview = getCurriculumReview(globalLevel);
  if (!curriculumReview) return null;
  return (
  <div className="rounded-2xl border border-border bg-card p-4 shadow-elev-1">
    <button
      onClick={() => setShowCurriculumReview(v => !v)}
      className="flex w-full items-center justify-between"
    >
      <div className="flex items-center gap-2">
        <Info className="h-4 w-4 text-primary" />
        <span className="text-body font-bold text-foreground">판매급 심사 기준(커리큘럼)</span>
      </div>
      <ChevronDown
        className={`h-4 w-4 text-muted-foreground transition-transform ${showCurriculumReview ? "rotate-180" : ""}`}
      />
    </button>
    {showCurriculumReview && (
      <div className="mt-3 space-y-3">
        {curriculumReview.mission && (
          <p className="text-label leading-relaxed text-muted-foreground">{curriculumReview.mission}</p>
        )}
        {curriculumReview.quantitative.length > 0 && (
          <div>
            <p className="mb-1 text-micro font-bold text-primary">정량 기준</p>
            <div className="space-y-0.5">
              {curriculumReview.quantitative.map((q, i) => (
                <p key={i} className="text-micro text-foreground">· {q}</p>
              ))}
            </div>
          </div>
        )}
        {curriculumReview.qualitative.length > 0 && (
          <div>
            <p className="mb-1 text-micro font-bold text-primary">정성 루브릭</p>
            <div className="space-y-0.5">
              {curriculumReview.qualitative.map((q, i) => (
                <p key={i} className="text-micro text-foreground">· {q}</p>
              ))}
            </div>
          </div>
        )}
        {curriculumReview.instantFail.length > 0 && (
          <div>
            <p className="mb-1 text-micro font-bold text-destructive">즉시실패 조건</p>
            <div className="space-y-0.5">
              {curriculumReview.instantFail.map((q, i) => (
                <p key={i} className="text-micro text-foreground">· {q}</p>
              ))}
            </div>
          </div>
        )}
      </div>
    )}
  </div>
  );
};

export default CurriculumReviewCard;
