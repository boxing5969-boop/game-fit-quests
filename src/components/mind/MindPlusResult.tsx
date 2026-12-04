/**
 * 🧭 마음 지도 결과 — 네 칸(관계 스타일 · 운동 동기 · 힘들 때 반응 · 나의 중심)
 *   self = 본인 화면(나를 설명하는 말) · 아니면 코치님 · 대표님 화면(지도 요령 · 피할 것). 문항 · 이름: _shared/mindPlus.ts
 */
import { ATTACH_INFO, ENNEA_INFO, MOTIVE_INFO, STRESS_INFO, type PlusScores } from "../../../supabase/functions/_shared/mindPlus.ts";

const Row = ({ label, value, note }: { label: string; value: string; note: string }) => (
  <li className="rounded-2xl bg-muted/50 px-4 py-3">
    <p className="text-label font-bold text-muted-foreground">{label}</p>
    <p className="mt-0.5 text-body font-black text-foreground">{value}</p>
    <p className="mt-1 text-label leading-relaxed text-foreground">{note}</p>
  </li>
);

export default function MindPlusResult({ scores, self }: { scores: PlusScores; self?: boolean }) {
  const at = ATTACH_INFO[scores.attach.type];
  const m1 = MOTIVE_INFO[scores.motiveTop[0]];
  const m2 = scores.motiveTop[1] ? MOTIVE_INFO[scores.motiveTop[1]] : null;
  const st = STRESS_INFO[scores.stressTop];
  const en = ENNEA_INFO[scores.enneaTop];
  return (
    <ul className="space-y-2">
      <Row label="관계 스타일" value={at.name} note={self ? at.self : `${at.coach} · 피할 것: ${at.avoid}`} />
      <Row label="운동 동기" value={`${m1.name}${m2 ? ` · ${m2.name}` : ""}`} note={self ? `${m1.name}${m2 ? ` · ${m2.name}` : ""}에서 운동할 힘을 얻는 편이에요` : m1.coach} />
      <Row label="힘들 때 반응" value={st.name} note={st.coach} />
      <Row label="나의 중심" value={`${en.name} · 날개 ${scores.enneaWing}번`} note={en.coach} />
      <p className="px-1 pt-1 text-micro text-muted-foreground">진단이 아니에요 — 지도 요령으로만 써요</p>
    </ul>
  );
}
