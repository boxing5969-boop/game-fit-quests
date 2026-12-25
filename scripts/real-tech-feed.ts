// 새 기술 영상 알림이 읽는 목록 (2026-12-25 · 문서 104) — 배포할 때 /real-tech.json 으로 나간다.
//   DB 크론 tech_alert_tick 이 이 파일을 읽어 처음 보는 id 만 회원에게 알린다 → 앱에 진짜로 올라간 영상만 알린다.
import { REAL_TECH } from "../src/data/realTech";

export const realTechFeed = () =>
  REAL_TECH.filter((r) => r.kind === "video" && !!r.video_url)
    .sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at) || b.slug.localeCompare(a.slug))
    .map((r) => ({ id: r.id, title: r.title }));
