/**
 * App.tsx 의 화면 주소 → Cloudflare Pages _redirects 줄 (2026-12-24 · 문서 96)
 * 값이 들어가는 주소(/inquiries/:id)는 앞부분에 * 를 붙인다. 정해진 주소를 먼저, * 주소를 뒤에(Cloudflare 규칙).
 */
export function spaRules(appSource: string): string[] {
  const paths = [...appSource.matchAll(/\bpath="(\/[^"]*)"/g)].map((m) => m[1]).filter((p) => p !== "/");
  if (paths.length < 50) throw new Error(`mb153-asset-404: 화면 주소를 ${paths.length}개만 찾음 — App.tsx 모양이 바뀌었는지 확인`);
  const fixed = new Set<string>();
  const wild = new Set<string>();
  for (const p of paths) {
    const i = p.indexOf("/:");
    if (i < 0) fixed.add(p);
    else wild.add(`${p.slice(0, i)}/*`);
  }
  if (wild.size > 60) throw new Error("mb153-asset-404: * 주소가 너무 많음(Cloudflare 한도 100)");
  return [...[...fixed].sort(), ...[...wild].sort()].map((p) => `${p}   /   200`);
}
