import { surge, Q } from "./engine.mjs";
const [n = 700, sec = 60] = process.argv.slice(2).map(Number).filter((x) => x >= 0);
const old = process.argv.includes("old");
const tap = Number(process.argv.find((x) => x.startsWith("tap="))?.slice(4) ?? 0.3); // 켠 뒤 5초 안에 랭킹을 누르는 사람 비율
const ticket = Number(process.argv.find((x) => x.startsWith("ticket="))?.slice(7) ?? 24); // 번호표 간격(ms) — 서버 _app_batch_ticket 과 같게 (문서 85)
const runs = [7, 8, 9].map((seed) => surge(n, sec * 1000, { seed, ticket }, { old, tap }));
const main = runs.flatMap((r) => r.main);
const f = (ms) => `${(ms / 1000).toFixed(1)}초`;
console.log(`${old ? "예전 앱(하나씩) " : ""}${n}명 · ${sec}초에 걸쳐 → ${old ? "" : `급한 것(내 정보 · 운동 시작) 중간 ${f(Q(runs.flatMap((r) => r.now), 0.5))} 느린 10% ${f(Q(runs.flatMap((r) => r.now), 0.9))} · 누른 화면 중간 ${f(Q(runs.flatMap((r) => r.tap), 0.5))} 느린 10% ${f(Q(runs.flatMap((r) => r.tap), 0.9))} · `}첫 화면 내용이 다 차기까지 중간 ${f(Q(main, 0.5))} · 느린 10% ${f(Q(main, 0.9))} · 실패 ${runs.reduce((a, r) => a + r.fail, 0)}/${runs.reduce((a, r) => a + r.req, 0)}`);
