/**
 * 🖼 확언 잠금화면 배경 — 휴대폰 화면 비율(1080×2340) PNG (2026-12-05 대표님 「예씨처럼」 · 예씨의 '사진 배경 · 잠금화면에 확언')
 *   웹 앱은 잠금화면을 직접 바꿀 수 없어서, 확언을 넣은 배경 이미지를 만들어 휴대폰에 저장 → 배경화면(잠금화면)으로 쓰게 한다.
 *   글은 화면 가운데보다 조금 아래(위쪽은 잠금화면 시계 자리). 내 사진은 기기 안에서만 쓰고 서버로 보내지 않는다.
 *   누를 때만 받는 조각(AffirmWallpaperSheet) — 그리기 도구는 이번 달 운동 카드(monthCardImage)와 같은 것을 쓴다.
 *   2026-12-06 동물 테마 6종 — 파스텔 바탕 + 글 아래에 직접 그린 동물(lib/affirmAnimals · 같은 SVG 를 캔버스에).
 */
import logoUrl from "@/assets/branding/153-logo-white.png";
import { wrapLines } from "@/lib/monthCardImage";
import { AFFIRM_THEMES, type AffirmTheme } from "@/lib/affirm153";
import { ANIMAL_H, ANIMAL_W, animalDataUrl, type AnimalKind } from "@/lib/affirmAnimals";

export const WP_W = 1080;
export const WP_H = 2340;

/** 배경 = 잠금화면처럼 보기와 같은 테마(lib/affirm153 AFFIRM_THEMES) + 내 사진 */
export type WallpaperBg = AffirmTheme | "photo";
export const WALLPAPER_BGS: readonly { key: AffirmTheme; label: string; swatch: string; animal?: AnimalKind }[] = AFFIRM_THEMES.map((t) => ({
  key: t.key,
  label: t.label,
  swatch: t.css,
  animal: t.animal,
}));
const STOPS: Record<AffirmTheme, [number, string][]> = {
  night: [[0, "#070b1a"], [0.55, "#111a38"], [1, "#1e2a55"]],
  dawn: [[0, "#f97316"], [0.5, "#db2777"], [1, "#4c1d95"]],
  mint: [[0, "#29C39C"], [1, "#0f4c5c"]],
  lavender: [[0, "#ede9fe"], [0.55, "#c4b5fd"], [1, "#a78bfa"]],
  sky: [[0, "#e0f2fe"], [0.55, "#bae6fd"], [1, "#7dd3fc"]],
  white: [[0, "#ffffff"], [1, "#eef1f4"]],
  puppy: [[0, "#FFEFE2"], [1, "#FFD9C2"]],
  kitty: [[0, "#FDEBF3"], [1, "#F9CFE3"]],
  bunny: [[0, "#E3FBEA"], [1, "#BFF2D0"]],
  bear: [[0, "#FFF6D9"], [1, "#FCE3A6"]],
  panda: [[0, "#F0FAE0"], [1, "#D4F0B0"]],
  chick: [[0, "#E6F5FE"], [1, "#BFE6FB"]],
};

const FONT = '"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';
const font = (weight: number, px: number) => `${weight} ${px}px ${FONT}`;

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function loadFonts(text: string): Promise<void> {
  if (typeof document === "undefined" || !document.fonts?.load) return;
  const tasks = [800, 600].map((w) => document.fonts.load(`${w} 40px "Pretendard Variable"`, text).catch(() => []));
  await Promise.race([Promise.all(tasks), new Promise((r) => setTimeout(r, 2500))]);
}

/** 사진을 칸에 꽉 차게(넘치는 쪽은 잘라서) */
function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, w: number, h: number) {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * s;
  const dh = img.naturalHeight * s;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

function paintBg(ctx: CanvasRenderingContext2D, bg: AffirmTheme) {
  const g = ctx.createLinearGradient(0, 0, 0, WP_H);
  for (const [at, color] of STOPS[bg]) g.addColorStop(at, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, WP_W, WP_H);
  if (bg === "night") {
    // 가운데 금빛 번짐 — 153마인드셋 화면과 같은 느낌
    const r = ctx.createRadialGradient(WP_W / 2, WP_H * 0.56, 0, WP_W / 2, WP_H * 0.56, 620);
    r.addColorStop(0, "rgba(253,184,92,0.28)");
    r.addColorStop(1, "rgba(253,184,92,0)");
    ctx.fillStyle = r;
    ctx.fillRect(0, 0, WP_W, WP_H);
  }
}

export interface WallpaperInput {
  text: string;
  label?: string;
  bg: WallpaperBg;
  photo?: Blob | null;
}

/** 확언 배경 PNG */
export async function renderAffirmWallpaper(input: WallpaperInput): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = WP_W;
  canvas.height = WP_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("이 기기에서는 이미지를 만들 수 없어요");
  const label = input.label ?? "오늘의 확언";
  await loadFonts(`${input.text} ${label} MY BOXER 153`);

  let light = input.bg !== "photo" && !!AFFIRM_THEMES.find((t) => t.key === input.bg)?.light;
  let usedPhoto = false;
  if (input.bg === "photo" && input.photo) {
    const url = URL.createObjectURL(input.photo);
    try {
      const img = await loadImage(url);
      if (img) {
        drawCover(ctx, img, WP_W, WP_H);
        // 글이 읽히게 위아래로 어둡게
        const sh = ctx.createLinearGradient(0, 0, 0, WP_H);
        sh.addColorStop(0, "rgba(0,0,0,0.25)");
        sh.addColorStop(0.45, "rgba(0,0,0,0.45)");
        sh.addColorStop(0.75, "rgba(0,0,0,0.55)");
        sh.addColorStop(1, "rgba(0,0,0,0.35)");
        ctx.fillStyle = sh;
        ctx.fillRect(0, 0, WP_W, WP_H);
        usedPhoto = true;
        light = false;
      }
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  if (!usedPhoto) paintBg(ctx, input.bg === "photo" ? "night" : input.bg);

  const ink = light ? "#191F28" : "#FFFFFF";
  const sub = light ? "#6B7684" : "rgba(255,255,255,0.72)";
  const accent = light ? "#29C39C" : "#FCD34D";

  // 글 — 가운데보다 조금 아래(위쪽 40% 는 시계 · 위젯 자리)
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const maxW = WP_W - 2 * 120;
  let size = 84;
  let lines: string[] = [];
  for (; size >= 56; size -= 4) {
    ctx.font = font(800, size);
    lines = wrapLines((s) => ctx.measureText(s).width, input.text, maxW, 5);
    if (lines.length <= 4) break;
  }
  const lh = Math.round(size * 1.42);
  const blockH = lines.length * lh;
  const centerY = WP_H * 0.57;
  let y = centerY - blockH / 2 + size;

  ctx.font = font(600, 38);
  ctx.fillStyle = accent;
  ctx.fillText(label, WP_W / 2, y - size - 70);

  ctx.font = font(800, size);
  ctx.fillStyle = ink;
  if (!light) {
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 18;
  }
  for (const line of lines) {
    ctx.fillText(line, WP_W / 2, y);
    y += lh;
  }
  ctx.shadowBlur = 0;
  ctx.shadowColor = "transparent";

  // 동물 테마 — 글 아래 가운데에 동물(아래 153 표시와 겹치지 않게 크기를 줄인다)
  const animal = input.bg !== "photo" ? AFFIRM_THEMES.find((t) => t.key === input.bg)?.animal : undefined;
  if (animal) {
    const img = await loadImage(animalDataUrl(animal));
    if (img) {
      const top = y - lh + 90;
      const room = WP_H - 260 - top;
      const w = Math.min(440, (room * ANIMAL_W) / ANIMAL_H);
      if (w > 160) ctx.drawImage(img, (WP_W - w) / 2, top, w, (w * ANIMAL_H) / ANIMAL_W);
    }
  }

  // 아래 — 153 표시
  const markY = WP_H - 200;
  if (!light) {
    const logo = await loadImage(logoUrl);
    if (logo) {
      const h = 64;
      const w = (logo.naturalWidth / logo.naturalHeight) * h;
      ctx.globalAlpha = 0.85;
      ctx.drawImage(logo, (WP_W - w) / 2, markY - h, w, h);
      ctx.globalAlpha = 1;
    }
  }
  ctx.font = font(600, 30);
  ctx.fillStyle = sub;
  ctx.fillText("MY BOXER 153", WP_W / 2, markY + 52);

  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("이미지를 만들지 못했어요"))), "image/png"),
  );
}
