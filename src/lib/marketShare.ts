/**
 * 🛍 153 마켓 공유 · 상품 홍보 카드 (2026-12-07 대표님 「153마켓 다른 사람에게 공유가능하게해줘 상품마다 홍보를통해 전국민에게판매하자」)
 *
 *   · 링크 공유: 카톡 · 문자 공유 창(없으면 링크 복사). 링크 = /m/<상품 번호 앞 8자>?inv=<공유한 회원 코드>
 *     — 카톡 · 문자 미리보기는 public/m/index.html(153마켓 그림 · 글), 누르면 /market 의 그 상품으로.
 *   · 홍보 카드: 상품 사진 · 이름 · 일반가 · 근거 있는 「최저가보다 저렴」 · 링크 글자를 1080×1350(인스타 4:5) 흰 바탕 그림으로.
 *     휴대폰은 공유 창(인스타 스토리 · 카톡 · 사진 저장), 그 밖은 내려받기.
 *   공유할 때마다 market_share_log 로 셈 — 운영진 주문함 「비회원」 칸의 상품마다 공유 숫자.
 */
import { copyText } from "@/lib/appInvite";
import { categoryMeta, compareEvidence, compareOf, won, type MarketProduct } from "@/lib/market153";
import { MARKET_SHARE_ORIGIN, marketShareText, marketShareUrl, type MarketPublicHome } from "@/lib/marketGuest";
import { loadFonts, loadImage, roundRect, wrapLines } from "@/lib/monthCardImage";

export type MarketShareResult = "shared" | "copied" | "downloaded" | "canceled" | "failed";

const isPhone = (): boolean =>
  typeof navigator !== "undefined" &&
  (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)));

/** 링크 공유 — 공유 창이 없으면 글 + 링크를 복사한다 */
export async function shareMarketLink(
  product: MarketProduct | null,
  home: Pick<MarketPublicHome, "today" | "staleDays"> | null,
  inviteCode: string | null,
): Promise<MarketShareResult> {
  const url = marketShareUrl(product?.id ?? null, inviteCode);
  const text = marketShareText(product, home);
  try {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      await navigator.share({ title: "153마켓", text, url });
      return "shared";
    }
  } catch (e) {
    if ((e as Error)?.name === "AbortError") return "canceled";
    /* 공유 창이 막힌 기기 — 복사로 */
  }
  return (await copyText(`${text}\n${url}`)) ? "copied" : "failed";
}

export const copyMarketLink = (product: MarketProduct | null, inviteCode: string | null): Promise<boolean> =>
  copyText(marketShareUrl(product?.id ?? null, inviteCode));

// ── 홍보 카드 그림 ───────────────────────────────────────

export const PROMO_W = 1080;
export const PROMO_H = 1350;
const INK = "#191F28";
const SUB = "#6B7684";
const LINE = "#E5E8EB";
const MINT = "#29C39C";
const SOFT = "#F2F4F6";
const FONT = '"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';
const font = (w: number, px: number) => `${w} ${px}px ${FONT}`;

/** 상품 홍보 카드 — 흰 바탕 · 사진 · 이름 · 일반가 · 근거 있는 비교 · 링크 글자 */
export async function renderPromoCard(
  p: MarketProduct,
  home: Pick<MarketPublicHome, "today" | "staleDays">,
  inviteCode: string | null,
): Promise<Blob> {
  const compare = compareOf(p, home.today, home.staleDays);
  const priceText = won(p.price);
  const linkText = marketShareUrl(p.id, inviteCode).replace(/^https?:\/\//, "").replace(/\?.*$/, "");
  await loadFonts([p.brand ?? "", p.name, priceText, "153마켓 복싱용품 최저가보다 저렴 확인 배송비 포함 택배 카톡 결제", linkText]);

  const canvas = document.createElement("canvas");
  canvas.width = PROMO_W;
  canvas.height = PROMO_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, PROMO_W, PROMO_H);
  const PAD = 72;

  // 머리 — 153마켓 · 고른 곳
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = MINT;
  ctx.beginPath();
  ctx.arc(PAD + 14, 96, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.font = font(800, 44);
  ctx.fillText("153마켓", PAD + 40, 112);
  ctx.fillStyle = SUB;
  ctx.font = font(600, 30);
  const tag = "153복싱짐이 고른 복싱용품";
  ctx.fillText(tag, PROMO_W - PAD - ctx.measureText(tag).width, 110);

  // 사진 칸
  const box = { x: PAD, y: 160, w: PROMO_W - PAD * 2, h: 640 };
  ctx.fillStyle = SOFT;
  roundRect(ctx, box.x, box.y, box.w, box.h, 40);
  ctx.fill();
  const img = p.image ? await loadImage(p.image) : null;
  if (img) {
    const s = Math.min((box.w - 80) / img.width, (box.h - 80) / img.height);
    const w = img.width * s;
    const h = img.height * s;
    ctx.save();
    roundRect(ctx, box.x, box.y, box.w, box.h, 40);
    ctx.clip();
    ctx.drawImage(img, box.x + (box.w - w) / 2, box.y + (box.h - h) / 2, w, h);
    ctx.restore();
  } else {
    ctx.fillStyle = SUB;
    ctx.font = font(800, 72);
    const label = categoryMeta(p.category).label;
    ctx.fillText(label, box.x + (box.w - ctx.measureText(label).width) / 2, box.y + box.h / 2 + 24);
  }
  if (p.soldOut) {
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    roundRect(ctx, box.x, box.y, box.w, box.h, 40);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.font = font(800, 64);
    ctx.fillText("품절", box.x + (box.w - ctx.measureText("품절").width) / 2, box.y + box.h / 2 + 22);
  }

  // 이름 · 가격 · 비교
  let y = box.y + box.h + 72;
  if (p.brand) {
    ctx.fillStyle = SUB;
    ctx.font = font(700, 34);
    ctx.fillText(p.brand, PAD, y);
    y += 56;
  }
  ctx.fillStyle = INK;
  ctx.font = font(800, 54);
  for (const line of wrapLines((s) => ctx.measureText(s).width, p.name, PROMO_W - PAD * 2, 2)) {
    ctx.fillText(line, PAD, y);
    y += 68;
  }
  y += 24;
  ctx.font = font(800, 96);
  ctx.fillText(priceText, PAD, y);
  if (compare && compare.percent > 0) {
    const px = PAD + ctx.measureText(priceText).width + 24;
    ctx.fillStyle = MINT;
    ctx.font = font(800, 48);
    ctx.fillText(`${compare.percent}% 저렴`, px, y);
  }
  y += 56;
  if (compare) {
    ctx.fillStyle = MINT;
    ctx.font = font(700, 34);
    ctx.fillText(`${compare.kind === "lowest" ? "인터넷 최저가" : "공식몰"}보다 ${won(compare.saving)} 저렴`, PAD, y);
    y += 44;
    ctx.fillStyle = SUB;
    ctx.font = font(600, 26);
    ctx.fillText(compareEvidence(compare), PAD, y);
  }

  // 발 — 링크 글자 · 받는 방법
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PAD, PROMO_H - 132);
  ctx.lineTo(PROMO_W - PAD, PROMO_H - 132);
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.font = font(700, 34);
  ctx.fillText(linkText, PAD, PROMO_H - 70);
  ctx.fillStyle = SUB;
  ctx.font = font(600, 28);
  const how = "택배 · 카톡 결제";
  ctx.fillText(how, PROMO_W - PAD - ctx.measureText(how).width, PROMO_H - 72);

  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), "image/png"),
  );
}

/** 홍보 카드 — 휴대폰은 공유 창(사진 + 글 + 링크), 그 밖은 내려받기 */
export async function sharePromoCard(
  p: MarketProduct,
  home: Pick<MarketPublicHome, "today" | "staleDays">,
  inviteCode: string | null,
): Promise<MarketShareResult> {
  let blob: Blob;
  try {
    blob = await renderPromoCard(p, home, inviteCode);
  } catch {
    return "failed";
  }
  const fileName = `153market-${p.id.slice(0, 8)}.png`;
  const file = new File([blob], fileName, { type: "image/png" });
  const url = marketShareUrl(p.id, inviteCode);
  if (isPhone() && typeof navigator.share === "function" && typeof navigator.canShare === "function") {
    try {
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: "153마켓", text: `${marketShareText(p, home)}\n${url}` });
        return "shared";
      }
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return "canceled";
    }
  }
  try {
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 30_000);
    return "downloaded";
  } catch {
    return "failed";
  }
}

/** 공유 링크로 들어왔는지 — /market?p=<8자>&inv=<코드> (public/m/index.html 이 넘겨 준다) */
export function readShareParams(search: string): { view: string | null; ref: string | null } {
  const q = new URLSearchParams(search);
  const p = (q.get("p") ?? "").toLowerCase();
  const inv = q.get("inv") ?? "";
  return {
    view: /^[0-9a-f]{8}[0-9a-f-]{0,28}$/.test(p) ? p : null,
    ref: /^[A-Za-z0-9]{6,12}$/.test(inv) ? inv.toUpperCase() : null,
  };
}

export { MARKET_SHARE_ORIGIN };
