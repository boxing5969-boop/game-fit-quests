/**
 * 🐶 확언 배경 — 귀여운 동물 6종 (2026-12-06 대표님 「예씨의 모든 기능이 다 들어가야 돼」 · 예씨의 '귀여운 동물 그림' 자리)
 *   직접 그린 그림(원·타원·선만 쓴 SVG) — 예씨나 다른 곳의 그림은 쓰지 않는다.
 *   잠금화면처럼 보기(AffirmFullscreen)는 <img src=dataUrl>, 잠금화면 배경 이미지(lib/affirmWallpaper)는 같은 그림을 캔버스에 그린다.
 *   모양: 아래쪽에서 얼굴과 두 앞발을 내밀고 있는 모습(가로 240 × 세로 210).
 */
export type AnimalKind = "puppy" | "kitty" | "bunny" | "bear" | "panda" | "chick";

export const ANIMAL_W = 240;
export const ANIMAL_H = 210;

const INK = "#2B2B2B";
const BLUSH = '<ellipse cx="78" cy="140" rx="13" ry="8" fill="#FF9EB1" opacity="0.65"/><ellipse cx="162" cy="140" rx="13" ry="8" fill="#FF9EB1" opacity="0.65"/>';

/** 눈 두 개(반짝임 점 포함) */
const eyes = (y = 118, gap = 30) =>
  [120 - gap, 120 + gap]
    .map((x) => `<ellipse cx="${x}" cy="${y}" rx="8.5" ry="10.5" fill="${INK}"/><circle cx="${x - 2.8}" cy="${y - 3.8}" r="3.2" fill="#fff"/>`)
    .join("");

/** 앞발 두 개 */
const paws = (fill: string, line: string) =>
  [84, 156]
    .map(
      (x) =>
        `<ellipse cx="${x}" cy="192" rx="27" ry="17" fill="${fill}" stroke="${line}" stroke-width="2"/>` +
        `<path d="M${x - 8} 186 v9 M${x + 8} 186 v9" stroke="${line}" stroke-width="2.6" stroke-linecap="round"/>`,
    )
    .join("");

const smile = (y = 138) => `<path d="M108 ${y} q6 7 12 0 q6 7 12 0" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;

const BODY: Record<AnimalKind, string> = {
  // 강아지 — 크림색 얼굴 · 늘어진 갈색 귀 · 한쪽 눈 얼룩
  puppy:
    `<ellipse cx="52" cy="104" rx="25" ry="46" fill="#C98B5E" transform="rotate(18 52 104)"/>` +
    `<ellipse cx="188" cy="104" rx="25" ry="46" fill="#C98B5E" transform="rotate(-18 188 104)"/>` +
    `<ellipse cx="120" cy="122" rx="74" ry="70" fill="#FFF4E6"/>` +
    `<ellipse cx="150" cy="112" rx="22" ry="20" fill="#F1D2B0"/>` +
    eyes() +
    BLUSH +
    `<path d="M110 127 q10 -6 20 0 q-2 9 -10 11 q-8 -2 -10 -11z" fill="#3A2A22"/>` +
    `<path d="M120 138 v5" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>` +
    smile(143) +
    `<path d="M116 148 q4 9 8 0z" fill="#FF8FA3"/>` +
    paws("#FFF4E6", "#E3C9AE"),
  // 고양이 — 연회색 얼굴 · 세모 귀 · 수염 · 이마 줄무늬
  kitty:
    `<path d="M50 84 L62 26 L106 58 Z" fill="#D8D2CC"/><path d="M60 74 L66 40 L94 60 Z" fill="#FFB6C6"/>` +
    `<path d="M190 84 L178 26 L134 58 Z" fill="#D8D2CC"/><path d="M180 74 L174 40 L146 60 Z" fill="#FFB6C6"/>` +
    `<ellipse cx="120" cy="122" rx="76" ry="68" fill="#E7E2DC"/>` +
    `<path d="M108 62 q4 10 0 18 M120 58 v20 M132 62 q-4 10 0 18" stroke="#C8C0B8" stroke-width="4" stroke-linecap="round" fill="none"/>` +
    eyes() +
    BLUSH +
    `<path d="M114 128 h12 l-6 7z" fill="#FF8FA3"/>` +
    smile(137) +
    `<path d="M60 128 h-26 M62 138 h-24 M180 128 h26 M178 138 h24" stroke="#9A918A" stroke-width="2.2" stroke-linecap="round"/>` +
    paws("#E7E2DC", "#C8C0B8"),
  // 토끼 — 흰 얼굴 · 긴 귀(분홍 속) · 분홍 코
  bunny:
    `<ellipse cx="92" cy="50" rx="18" ry="48" fill="#FFFFFF" transform="rotate(-8 92 50)"/>` +
    `<ellipse cx="92" cy="54" rx="8" ry="34" fill="#FFC2D1" transform="rotate(-8 92 54)"/>` +
    `<ellipse cx="148" cy="50" rx="18" ry="48" fill="#FFFFFF" transform="rotate(8 148 50)"/>` +
    `<ellipse cx="148" cy="54" rx="8" ry="34" fill="#FFC2D1" transform="rotate(8 148 54)"/>` +
    `<ellipse cx="120" cy="130" rx="72" ry="64" fill="#FFFFFF"/>` +
    eyes(124) +
    `<ellipse cx="78" cy="146" rx="13" ry="8" fill="#FF9EB1" opacity="0.65"/><ellipse cx="162" cy="146" rx="13" ry="8" fill="#FF9EB1" opacity="0.65"/>` +
    `<ellipse cx="120" cy="136" rx="7" ry="5" fill="#FF8FA3"/>` +
    smile(144) +
    paws("#FFFFFF", "#F0D6DE"),
  // 곰돌이 — 갈색 얼굴 · 둥근 귀 · 밝은 주둥이
  bear:
    `<circle cx="60" cy="58" r="27" fill="#B5835A"/><circle cx="60" cy="58" r="14" fill="#E8C6A0"/>` +
    `<circle cx="180" cy="58" r="27" fill="#B5835A"/><circle cx="180" cy="58" r="14" fill="#E8C6A0"/>` +
    `<ellipse cx="120" cy="122" rx="76" ry="70" fill="#B5835A"/>` +
    `<ellipse cx="120" cy="140" rx="34" ry="25" fill="#F0D9BF"/>` +
    eyes(112, 32) +
    `<ellipse cx="76" cy="136" rx="12" ry="7" fill="#FF9EB1" opacity="0.55"/><ellipse cx="164" cy="136" rx="12" ry="7" fill="#FF9EB1" opacity="0.55"/>` +
    `<ellipse cx="120" cy="131" rx="11" ry="8" fill="#3A2A22"/>` +
    `<path d="M120 139 v5" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>` +
    smile(146) +
    paws("#B5835A", "#8E6342"),
  // 판다 — 흰 얼굴 · 검은 귀 · 검은 눈 무늬
  panda:
    `<circle cx="60" cy="56" r="25" fill="${INK}"/><circle cx="180" cy="56" r="25" fill="${INK}"/>` +
    `<ellipse cx="120" cy="122" rx="78" ry="70" fill="#FFFFFF"/>` +
    `<ellipse cx="88" cy="116" rx="19" ry="24" fill="${INK}" transform="rotate(28 88 116)"/>` +
    `<ellipse cx="152" cy="116" rx="19" ry="24" fill="${INK}" transform="rotate(-28 152 116)"/>` +
    `<circle cx="90" cy="114" r="6.5" fill="#fff"/><circle cx="91" cy="115" r="3.6" fill="${INK}"/>` +
    `<circle cx="150" cy="114" r="6.5" fill="#fff"/><circle cx="149" cy="115" r="3.6" fill="${INK}"/>` +
    BLUSH +
    `<ellipse cx="120" cy="132" rx="9" ry="6" fill="${INK}"/>` +
    smile(141) +
    paws(INK, "#555"),
  // 병아리 — 노란 둥근 얼굴 · 머리 깃털 · 주황 부리 · 작은 날개
  chick:
    `<path d="M112 52 q-6 -18 6 -24 M122 50 q2 -20 14 -20 M118 52 q-14 -10 -22 -2" stroke="#F5B800" stroke-width="5" stroke-linecap="round" fill="none"/>` +
    `<ellipse cx="120" cy="124" rx="78" ry="74" fill="#FFD84D"/>` +
    eyes(116, 28) +
    BLUSH +
    `<path d="M108 132 L120 124 L132 132 L120 142 Z" fill="#FF9F40"/>` +
    `<path d="M108 132 L132 132" stroke="#E07F1F" stroke-width="2" stroke-linecap="round"/>` +
    `<ellipse cx="78" cy="192" rx="28" ry="16" fill="#F5C518" transform="rotate(-12 78 192)"/>` +
    `<ellipse cx="162" cy="192" rx="28" ry="16" fill="#F5C518" transform="rotate(12 162 192)"/>`,
};

/** 동물 그림 SVG 글 */
export function animalSvg(kind: AnimalKind): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ANIMAL_W} ${ANIMAL_H}" width="${ANIMAL_W}" height="${ANIMAL_H}">${BODY[kind]}</svg>`;
}

/** <img src> · 캔버스에 쓰는 주소 */
export function animalDataUrl(kind: AnimalKind): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(animalSvg(kind))}`;
}

export const ANIMAL_KINDS: readonly AnimalKind[] = ["puppy", "kitty", "bunny", "bear", "panda", "chick"];
