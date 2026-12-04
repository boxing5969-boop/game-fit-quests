/** 🧭 다른 사람의 마음 지도 — 지도 요령으로(서버 mind_plus_view 가 볼 수 있는지 다시 본다) */
import { useMindPlusView } from "@/services/mindPlusService";
import MindPlusResult from "./MindPlusResult";

export default function MindPlusView({ userId }: { userId: string | null | undefined }) {
  const q = useMindPlusView(userId);
  if (!q.data) return null;
  return (
    <div className="mt-3">
      <p className="mb-2 text-label font-bold text-muted-foreground">마음 지도 (성향 검사 2부)</p>
      <MindPlusResult scores={q.data.scores} />
    </div>
  );
}
