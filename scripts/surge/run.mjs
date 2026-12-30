import { surge, Q } from "./engine.mjs";
const [n = 700, sec = 60] = process.argv.slice(2).map(Number).filter((x) => x >= 0);
const old = process.argv.includes("old");
const runs = [7, 8, 9].map((seed) => surge(n, sec * 1000, { seed }, { old }));
const main = runs.flatMap((r) => r.main);
const f = (ms) => `${(ms / 1000).toFixed(1)}초`;
console.log(`${old ? "예전 앱(하나씩) " : ""}${n}명 · ${sec}초에 걸쳐 → ${old ? "" : `급한 것(내 정보 · 운동 시작) 중간 ${f(Q(runs.flatMap((r) => r.now), 0.5))} 느린 10% ${f(Q(runs.flatMap((r) => r.now), 0.9))} · `}첫 화면 내용이 다 차기까지 중간 ${f(Q(main, 0.5))} · 느린 10% ${f(Q(main, 0.9))} · 실패 ${runs.reduce((a, r) => a + r.fail, 0)}/${runs.reduce((a, r) => a + r.req, 0)}`);
