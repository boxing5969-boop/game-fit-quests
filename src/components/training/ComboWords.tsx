/** 콤보 글자 한 줄 — 앞손 초록 · 뒷손 빨강 · 피하기와 발은 검정 (콤보 구령 · 문서 110) */
import { glued, wordsOf, type MoveKey } from "@/lib/comboCall";
import { HAND_CLS } from "./comboHand";

const ComboWords = ({ moves, plain, className }: { moves: readonly MoveKey[]; plain?: boolean; className?: string }) => {
  const w = wordsOf(moves);
  return (
    <span className={className}>
      {w.map((x, i) => (
        <span key={i} className={plain ? undefined : HAND_CLS[x.hand]}>
          {i && !glued(w, i) ? " " : ""}
          {x.t}
        </span>
      ))}
    </span>
  );
};

export default ComboWords;
