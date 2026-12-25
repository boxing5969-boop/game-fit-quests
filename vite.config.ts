import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import fs from "fs";
import { spaRules } from "./scripts/spa-rules";
import { realTechFeed } from "./scripts/real-tech-feed";
import { componentTagger } from "lovable-tagger";
import { ViteImageOptimizer } from "vite-plugin-image-optimizer";

/**
 * 앱 파일을 HTML 에서 바로 받기 시작하게 한다 (2026-12-22 · 문서 96) — index 를 받고 실행한 뒤에야 App 을 찾던 한 번의 왕복을 없앤다.
 * TV 는 창 크기에 따라 앱을 아예 안 받기도 해서(src/lib/tvShell.ts) 뺀다.
 */
const preloadApp = (): Plugin => ({
  name: "mb153-preload-app",
  apply: "build",
  enforce: "post",
  transformIndexHtml: {
    order: "post",
    handler(html, ctx) {
      const chunks = Object.values(ctx.bundle ?? {}).filter((c) => c.type === "chunk");
      const byFile = new Map(chunks.map((c) => [c.fileName, c]));
      const app = chunks.find((c) => Object.keys(c.modules).some((m) => m.endsWith("/src/App.tsx")));
      if (!app) throw new Error("mb153-preload-app: App 묶음을 못 찾음");
      const files = new Set<string>();
      const walk = (f: string) => {
        if (files.has(f) || !byFile.has(f)) return;
        files.add(f);
        byFile.get(f)!.imports.forEach(walk);
      };
      walk(app.fileName);
      const list = JSON.stringify([...files].filter((f) => !html.includes(f)).map((f) => `/${f}`));
      const code = `if(!/^\\/tv(\\/|$)/.test(location.pathname))${list}.forEach(function(h){var l=document.createElement("link");l.rel="modulepreload";l.crossOrigin="";l.href=h;document.head.appendChild(l)})`;
      // (12/23 시험) 앱 CSS 를 media=print 로 늦게 받게 했더니 브라우저가 CSS 를 맨 뒤로 미뤄 앱이 1.9초에야 그려졌다 → 되돌림 · 문서 96
      return [{ tag: "script", children: code, injectTo: "head-prepend" as const }];
    },
  },
});

/**
 * 없는 화면 파일은 404 (2026-12-24 · 문서 96) — 404.html 이 있으면 Cloudflare Pages 가 모르는 주소에 index.html(200) 대신 404 를 준다.
 * · _redirects 끝에 App.tsx 의 화면 주소를 하나씩 붙여 앱 화면은 지금처럼 200 으로 연다.
 * · 404.html 은 index.html 사본 — 목록에 빠진 주소로 들어와도 앱은 그대로 뜬다.
 */
const assetNotFound = (): Plugin => {
  let out = "dist";
  return {
    name: "mb153-asset-404",
    apply: "build",
    enforce: "post",
    configResolved(c) {
      out = path.resolve(c.root, c.build.outDir);
    },
    closeBundle() {
      const rules = spaRules(fs.readFileSync(path.resolve(__dirname, "src/App.tsx"), "utf8"));
      fs.copyFileSync(path.join(out, "index.html"), path.join(out, "404.html"));
      fs.appendFileSync(path.join(out, "_redirects"), `\n${rules.join("\n")}\n`);
    },
  };
};

/** 새 기술 영상 알림이 읽는 목록 /real-tech.json — src/data/realTech.ts 그대로 (2026-12-25 · 문서 104) */
const realTechJson = (): Plugin => ({
  name: "mb153-real-tech-json",
  apply: "build",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "real-tech.json", source: JSON.stringify(realTechFeed()) });
  },
});

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    // 앱 JSX 를 src/lib/emoji3d/jsx-runtime 으로 컴파일 — 글자 속 이모지를 153 입체 아이콘으로 바꾼다 (2026-10-16 대표님)
    react({ jsxImportSource: "@/lib/emoji3d" }),
    mode === "development" && componentTagger(),
    preloadApp(),
    assetNotFound(),
    realTechJson(),
    // Re-compress PNG/JPG/SVG at build time. Format is preserved so
    // existing imports keep working; browsers just download smaller
    // bytes. Character sprites typically shrink 40–60%.
    ViteImageOptimizer({
      png: { quality: 80, compressionLevel: 9 },
      jpeg: { quality: 80 },
      jpg: { quality: 80 },
      webp: { quality: 80 },
      svg: {
        multipass: true,
        plugins: [
          { name: "preset-default", params: { overrides: { removeViewBox: false } } } as any,
        ],
      },
      // Skip tiny files — not worth the CPU
      includePublic: false,
      logStats: true,
    }),
  ].filter(Boolean),
  resolve: {
    alias: [
      // 토스트 문구 이모지 → 입체 아이콘: "sonner" 를 감싼 파일로, 감싼 파일은 진짜 sonner 를 "sonner-original" 로 읽는다
      { find: /^sonner$/, replacement: path.resolve(__dirname, "./src/lib/emoji3d/sonner.ts") },
      { find: /^sonner-original$/, replacement: path.resolve(__dirname, "./node_modules/sonner/dist/index.mjs") },
      { find: "@", replacement: path.resolve(__dirname, "./src") },
    ],
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
  },
  build: {
    // Only split packages that are truly standalone from the React
    // runtime graph. Splitting React / Radix / hook-form / query
    // across chunks breaks Radix at runtime because @radix-ui code
    // executes before React resolves in its own chunk (observed
    // symptom: "Cannot read properties of undefined (reading
    // 'forwardRef')"). Everything React-adjacent stays in Vite's
    // default vendor chunk and ships together.
    rollupOptions: {
      output: {
        // 이름 앞 'v2-' (2026-12-23 밤 · 문서 96): 12:12~22:10 사이 1년 보관으로 HTML 이 갇힌 폰을 풀려고 화면 파일 이름을 모두 한 번 바꿨다. 빼지 않는다.
        entryFileNames: "assets/v2-[name]-[hash].js",
        chunkFileNames: "assets/v2-[name]-[hash].js",
        // 작은 파일 합치기(experimentalMinChunkSize)는 시험해 보고 뺐다 (2026-12-23 · 문서 96): 홈 파일은 160 → 86개로 줄지만
        // 작은 조각이 앱 첫 묶음으로 들어가 처음 받는 양이 370 → 424KB(gz)로 늘었다. 파일 수보다 처음 받는 양이 중요하고,
        // 두 번째부터는 서비스워커 보관함에서 파일 하나에 몇 ms 라 개수 이득이 거의 없다.
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("@supabase") || id.includes("@lovable.dev")) return "supabase";
          // qr · charts 는 따로 이름 붙이지 않는다 (2026-12-22): 이름을 붙이면 Rollup 이 react · react-dom 까지 그 묶음에 넣어서
          // 첫 화면이 차트 · QR 파일을 통째로 기다렸다. 그냥 두면 그 화면을 열 때만 받는 파일로 알아서 나뉜다.
        },
      },
    },
    // 64-Q: dynamic-only chunk(qr/charts) 는 modulepreload 에서 제외 →
    //   회원이 QR 체크인 / 관리자 차트 진입 전엔 다운로드 안 함.
    //   supabase / 일반 lazy route chunk 는 preload 유지 (실제 곧 필요).
    modulePreload: {
      resolveDependencies(_filename, deps) {
        return deps.filter(
          (d) => !d.includes("/qr-") && !d.includes("/charts-"),
        );
      },
    },
    // Vendor bundle will be larger without aggressive splitting, but
    // correctness > caching.
    chunkSizeWarningLimit: 1200,
  },
}));
