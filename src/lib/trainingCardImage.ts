/**
 * 🖼 운동 끝 인증 카드 — 「트레이닝 N일차」 인스타 스토리 크기(1080×1920) PNG (2026-12-06 대표님 「추천대로 진행」 · 캐릭터 1단계)
 *   흰 바탕 + 위쪽 검은 띠(153 흰 로고 · 날짜 · 지점) · 트레이닝 N일차 · 내 캐릭터 · 리그 · 레벨 · 오늘 운동 시간 · 연속 주 · 153 서명.
 *   무엇을 그릴지 = trainingCardModel(순수 · 시험), 그리기 · 저장 = renderTrainingCard (이달 운동 카드 monthCardImage 와 같은 도구).
 *   이미지는 기기에서 만들고 서버로 보내지 않는다. 휴대폰은 공유 창(인스타 스토리 · 사진 저장), 컴퓨터는 내려받기.
 */
import logoUrl from "@/assets/branding/153-logo-white.png";
import { CARD_SIGN } from "@/lib/calendarTogether";
import { GROWTH_COLOR, asGrowthLeague, streakFlame } from "@/lib/characterGrowth";
import { CARD_H, CARD_W, loadFonts, loadImage, roundRect } from "@/lib/monthCardImage";
import { formatRank } from "@/lib/rankLabels";

/** "1시간 15분" — services/workoutTimeService formatMinutes 와 같은 셈 (서비스는 DB 연결을 부르므로 여기 따로) */
const formatMinutes = (total: number): string => {
  const m = Math.max(0, Math.round(total));
  if (m < 60) return `${m}분`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest === 0 ? `${h}시간` : `${h}시간 ${rest}분`;
};

export interface TrainingCardInput {
  /** 153 수업 일차 (get_lesson_today day_no) */
  dayNo: number | null | undefined;
  name: string | null | undefined;
  league: string | null | undefined;
  /** 리그 안 레벨 1~10 */
  level: number | null | undefined;
  /** 오늘 운동 분 */
  minutes: number | null | undefined;
  weekStreak: number | null | undefined;
  characterUrl: string | null | undefined;
  branch: string | null | undefined;
  /** 그리는 날 (한국 날짜로 적는다) */
  now?: Date;
}

export interface TrainingCardModel {
  headline: string;
  big: string;
  rankText: string;
  chips: string[];
  nameLine: string | null;
  characterUrl: string | null;
  league: ReturnType<typeof asGrowthLeague>;
  dateText: string;
  branchShort: string | null;
  sign: string;
  fileName: string;
  /** 화면 읽어 주기 */
  alt: string;
}

export function trainingCardModel(i: TrainingCardInput): TrainingCardModel {
  const day = typeof i.dayNo === "number" && i.dayNo > 0 ? Math.floor(i.dayNo) : null;
  const league = asGrowthLeague(i.league);
  const level = Math.max(1, Math.min(10, Math.floor(Number(i.level) || 1)));
  const k = new Date((i.now ?? new Date()).getTime() + 9 * 3600_000);
  const dateText = `${k.getUTCFullYear()}.${String(k.getUTCMonth() + 1).padStart(2, "0")}.${String(k.getUTCDate()).padStart(2, "0")}`;
  const chips: string[] = [];
  if (typeof i.minutes === "number" && i.minutes > 0) chips.push(`오늘 ${formatMinutes(i.minutes)}`);
  const flame = streakFlame(i.weekStreak);
  if (flame.on) chips.push(`🔥 ${flame.text}`);
  const name = (i.name ?? "").trim() || null;
  const branchShort = (i.branch ?? "").replace(/^153복싱짐\s*/, "").trim() || null;
  const big = day ? `${day}일차` : "오늘도 완료";
  return {
    headline: "트레이닝",
    big,
    rankText: formatRank(league, level),
    chips,
    nameLine: name ? `${name}님의 153 트레이닝` : null,
    characterUrl: i.characterUrl || null,
    league,
    dateText,
    branchShort,
    sign: CARD_SIGN,
    fileName: `153-training-${day ?? "today"}-${dateText.replace(/\./g, "")}.png`,
    alt: `트레이닝 ${big} 인증 카드${chips.length ? ` · ${chips.join(" · ")}` : ""}`,
  };
}

const C = {
  ink: "#191F28",
  muted: "#6B7684",
  line: "#E5E8EB",
  mint: "#29C39C",
  band: "#191F28",
  bandSub: "#B0B8C1",
  white: "#FFFFFF",
  chip: "#F2F4F6",
};
const FONT = '"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';
const font = (weight: number, px: number) => `${weight} ${px}px ${FONT}`;
const PAD = 72;

/** 카드 한 장 그리기 → PNG */
export async function renderTrainingCard(m: TrainingCardModel): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("이 기기에서는 카드를 만들 수 없어요");
  const [logo, character] = await Promise.all([
    loadImage(logoUrl),
    m.characterUrl ? loadImage(m.characterUrl) : Promise.resolve(null),
    loadFonts([m.headline, m.big, m.rankText, ...m.chips, m.nameLine ?? "", m.sign, m.dateText, m.branchShort ?? "", "오늘도 완료 주 연속 시간 분"]),
  ]);
  const color = GROWTH_COLOR[m.league];

  // 바탕
  ctx.fillStyle = C.white;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.textBaseline = "alphabetic";

  // ① 위쪽 띠 — 153 로고 · 날짜 · 지점
  ctx.fillStyle = C.band;
  ctx.fillRect(0, 0, CARD_W, 300);
  if (logo) {
    const w = 250;
    ctx.drawImage(logo, PAD, 64, w, (w * logo.height) / logo.width);
  } else {
    ctx.fillStyle = C.white;
    ctx.font = font(800, 72);
    ctx.fillText("153", PAD, 150);
  }
  ctx.textAlign = "right";
  ctx.fillStyle = C.white;
  ctx.font = font(700, 44);
  ctx.fillText(m.dateText, CARD_W - PAD, 128);
  if (m.branchShort) {
    ctx.fillStyle = C.bandSub;
    ctx.font = font(600, 36);
    ctx.fillText(m.branchShort, CARD_W - PAD, 188);
  }
  ctx.textAlign = "left";

  // ② 트레이닝 N일차
  ctx.textAlign = "center";
  ctx.fillStyle = C.mint;
  ctx.font = font(800, 56);
  ctx.fillText(m.headline, CARD_W / 2, 420);
  ctx.fillStyle = C.ink;
  ctx.font = font(800, m.big.length > 5 ? 150 : 190);
  ctx.fillText(m.big, CARD_W / 2, 610);

  // ③ 캐릭터 — 리그 색 동그라미 위
  const cx = CARD_W / 2;
  const cy = 990;
  const grad = ctx.createRadialGradient(cx, cy, 40, cx, cy, 340);
  grad.addColorStop(0, color.glow);
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, 340, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = color.ring;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.ellipse(cx, 1300, 230, 34, 0, 0, Math.PI * 2);
  ctx.stroke();
  if (character) {
    const box = 620;
    const scale = Math.min(box / character.width, box / character.height);
    const w = character.width * scale;
    const h = character.height * scale;
    ctx.drawImage(character, cx - w / 2, 1300 - h + 10, w, h);
  }

  // ④ 리그 · 레벨
  ctx.fillStyle = color.text;
  ctx.font = font(800, 50);
  ctx.fillText(m.rankText, CARD_W / 2, 1430);

  // ⑤ 오늘 운동 · 연속 주
  if (m.chips.length) {
    ctx.font = font(700, 42);
    const gap = 24;
    const widths = m.chips.map((t) => ctx.measureText(t).width + 72);
    const total = widths.reduce((a, b) => a + b, 0) + gap * (m.chips.length - 1);
    let x = (CARD_W - total) / 2;
    m.chips.forEach((t, idx) => {
      ctx.fillStyle = C.chip;
      roundRect(ctx, x, 1490, widths[idx], 92, 46);
      ctx.fill();
      ctx.fillStyle = C.ink;
      ctx.fillText(t, x + widths[idx] / 2, 1552);
      x += widths[idx] + gap;
    });
  }

  // ⑥ 이름
  if (m.nameLine) {
    ctx.fillStyle = C.muted;
    ctx.font = font(700, 42);
    ctx.fillText(m.nameLine, CARD_W / 2, 1696);
  }

  // ⑦ 153 서명
  ctx.fillStyle = C.line;
  ctx.fillRect(PAD, 1780, CARD_W - PAD * 2, 2);
  ctx.fillStyle = C.muted;
  ctx.font = font(700, 36);
  ctx.fillText(m.sign, CARD_W / 2, 1856);
  ctx.textAlign = "left";

  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("카드를 만들지 못했어요"))), "image/png"),
  );
}
