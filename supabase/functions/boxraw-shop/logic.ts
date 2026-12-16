// 153 × 복스로우(BOXRAW) 코치 지원 — 복스로우 한국 사이트(kr.boxraw.com) 읽기 (순수 함수 · 시험 src/lib/boxrawShop.test.ts)
//   상품 페이지 HTML 안 __NEXT_DATA__ 의 props.initialState.product.product.offers 한 장에
//   그 상품의 모든 색상(주소 /product/<코드>) × 사이즈 · 재고(quantity) · 판매가(price.value) · 정가(price.original_value) · 사진(media)이 들어 있다.
//   사진 = https://mon.kr.boxraw.com/catalog/product/<uuid>.485x730.webp (페이지가 쓰는 주소 꼴)
//   값은 사이즈마다 다를 수 있다(12/16 투네로 트랙 재킷: XS~2XL 185,000 · 3XL 169,000) → 사이즈마다 p · bp 를 두고,
//   색상 줄의 값(price · base_price)은 살 수 있는 사이즈에서 가장 많은 값(같으면 낮은 값)으로 카드에만 쓴다.
// deno-lint-ignore-file no-explicit-any

export const SITE = "https://kr.boxraw.com";
export const IMG_BASE = "https://mon.kr.boxraw.com/catalog/product/";
export const CODE_RE = /^[0-9a-z]{3,12}v[0-9a-z]{1,8}$/;
const IMG_RE = /^[0-9a-f-]{20,60}$/;

export type SizeRow = { s: string; q: number; ok: boolean; p: number; bp: number };
export type ProductRow = {
  code: string;
  base: string;
  name: string;
  color: string;
  gender: string;
  category: string;
  section: string;
  price: number;
  base_price: number;
  image: string | null;
  sizes: SizeRow[];
};

/** 1ea59v86e → 1ea59 (상품 코드는 16진수라 v 가 없다) */
export function baseOf(code: string): string {
  const i = code.indexOf("v");
  return i > 0 ? code.slice(0, i) : code;
}

/** 사이트맵 → 색상별 상품 주소 코드(겹침 없이 · 나온 순서대로) */
export function sitemapCodes(xml: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const m of String(xml || "").matchAll(/<loc>\s*https?:\/\/kr\.boxraw\.com\/product\/([0-9a-z]+)\s*<\/loc>/g)) {
    const c = m[1];
    if (CODE_RE.test(c) && !seen.has(c)) {
      seen.add(c);
      out.push(c);
    }
  }
  return out;
}

/** 카탈로그 한 쪽(/catalog/<섹션>?page=N) → 그 쪽에 나온 순서대로 색상 코드(겹침 없이) · 섹션 전체 수(catalogItemsMeta.count).
 *  첫 화면 기본 정렬 = 인기순(12/17 대표님 「비슷한 종류 인기많은 제품중에 골라줘」 · 대체 후보 순서에 쓴다) · 한 쪽 24개.
 *  __NEXT_DATA__ props.initialState.catalog.catalogItems[].offers[0].url 을 읽는다 · 빈 쪽은 codes [] · 모양이 다르면 null */
export function catalogCodes(html: string): { codes: string[]; total: number | null } | null {
  const m = String(html || "").match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  let d: any;
  try {
    d = JSON.parse(m[1]);
  } catch {
    return null;
  }
  const items = d?.props?.initialState?.catalog?.catalogItems;
  if (!Array.isArray(items)) return null;
  const out: string[] = [];
  for (const it of items) {
    const offers = Array.isArray(it?.offers) ? it.offers : [];
    const code = String(offers[0]?.url ?? "").replace(/^\/product\//, "").replace(/[?#].*$/, "");
    if (CODE_RE.test(code) && !out.includes(code)) out.push(code);
  }
  const t = Number(d?.props?.initialState?.catalog?.catalogItemsMeta?.count);
  return { codes: out, total: Number.isInteger(t) && t >= 0 ? t : null };
}

/** 섹션 코드 — 주소에 그대로 넣으니 글자를 좁힌다 */
export const SECTION_RE = /^[a-z0-9][a-z0-9-]{1,60}$/;

/** 153OS 회원 번호 찾기 — 숫자만 · 하이픈 두 모양(01012345678 → 010-1234-5678) */
export function phoneForms(digits: string): string[] {
  const d = String(digits || "").replace(/\D/g, "");
  if (!/^01[0-9]{8,9}$/.test(d)) return [];
  const mid = d.length === 11 ? d.slice(3, 7) : d.slice(3, 6);
  return [d, `${d.slice(0, 3)}-${mid}-${d.slice(-4)}`];
}

/** 상품(base)마다 주소 하나 — 한 색상 페이지에 그 상품의 모든 색상이 들어 있어 상품마다 한 번만 받으면 된다 */
export function firstCodeByBase(codes: string[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const c of codes) {
    const b = baseOf(c);
    if (!m.has(b)) m.set(b, c);
  }
  return m;
}

const num = (v: any): number => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};

/** 상품 페이지 HTML → 색상별 줄. 상품이 아니면(404 · 모양이 바뀜) null */
export function parseProductPage(html: string): ProductRow[] | null {
  const m = String(html || "").match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  let d: any;
  try {
    d = JSON.parse(m[1]);
  } catch {
    return null;
  }
  const p = d?.props?.initialState?.product?.product;
  if (!p || !Array.isArray(p.offers) || p.offers.length === 0) return null;
  const bc = Array.isArray(p.breadcrumbs) ? p.breadcrumbs : [];
  const gender = String(bc[0]?.name ?? "").trim();
  const category = String(bc.length ? bc[bc.length - 1]?.name ?? "" : "").trim();
  const name = String(p.name ?? "").replace(/\s+/g, " ").trim();
  if (!name) return null;

  const rows = new Map<string, ProductRow>();
  const order = new Map<string, Map<string, number>>();
  for (const o of p.offers) {
    const code = String(o?.url ?? "").replace(/^\/product\//, "").replace(/[?#].*$/, "");
    if (!CODE_RE.test(code)) continue;
    const size = String(o?.size?.name ?? "").trim();
    if (!size) continue;
    const saleN = num(o?.price?.value);
    const origN = num(o?.price?.original_value ?? o?.price?.value);
    const sale = Number.isFinite(saleN) ? saleN : 0;
    const orig = Number.isFinite(origN) ? Math.max(origN, sale) : sale;
    let row = rows.get(code);
    if (!row) {
      const media = Array.isArray(o?.media) ? o.media : [];
      const img = media.find((x: any) => /^image\//.test(String(x?.mediatype ?? "")) && IMG_RE.test(String(x?.name ?? "")));
      row = {
        code,
        base: baseOf(code),
        name,
        color: String(o?.color?.name ?? "").trim(),
        gender,
        category,
        section: String(p.section_code ?? "").trim(),
        price: 0,
        base_price: 0,
        image: img ? String(img.name) : null,
        sizes: [],
      };
      rows.set(code, row);
      order.set(code, new Map());
    }
    const q = Number.isFinite(num(o?.quantity)) ? num(o?.quantity) : 0;
    if (!row.sizes.some((x) => x.s === size)) {
      row.sizes.push({ s: size, q, ok: !!o?.available && q > 0, p: sale, bp: orig });
      order.get(code)!.set(size, Number(o?.size?.sort ?? 0) || 0);
    }
  }
  if (rows.size === 0) return null;
  return [...rows.values()].map((r) => {
    const ord = order.get(r.code)!;
    const sizes = [...r.sizes].sort((a, b) => (ord.get(a.s) ?? 0) - (ord.get(b.s) ?? 0));
    const rep = representative(sizes);
    return { ...r, price: rep.p, base_price: rep.bp, sizes };
  });
}

/** 색상 줄의 대표 값 — 살 수 있는 사이즈에서 가장 많은 판매가(같으면 낮은 값) · 그 값의 정가. 다 품절이면 모든 사이즈에서. */
export function representative(sizes: SizeRow[]): { p: number; bp: number } {
  const pool = sizes.some((x) => x.ok) ? sizes.filter((x) => x.ok) : sizes;
  if (!pool.length) return { p: 0, bp: 0 };
  const count = new Map<number, number>();
  for (const x of pool) count.set(x.p, (count.get(x.p) ?? 0) + 1);
  let best = pool[0].p;
  for (const [v, c] of count) {
    const bc = count.get(best) ?? 0;
    if (c > bc || (c === bc && v < best)) best = v;
  }
  const bp = Math.max(best, ...pool.filter((x) => x.p === best).map((x) => x.bp));
  return { p: best, bp };
}

/** 코치 페이지로 내보내는 사이즈 — 품절 · 얼마 안 남음(2개 이하) · 남은 수량 q(살 수 있는 사이즈만 · 12/16 23:31 대표님 「수량이 얼마나남았는지 숫자로」).
 *  값이 색상 줄과 다른 사이즈만 p · bp 를 붙인다 */
export function publicSizes(sizes: SizeRow[] | unknown, price?: number, basePrice?: number): { s: string; ok: boolean; low: boolean; q?: number; p?: number; bp?: number }[] {
  return (Array.isArray(sizes) ? sizes : []).map((x: any) => {
    const o: { s: string; ok: boolean; low: boolean; q?: number; p?: number; bp?: number } = {
      s: String(x?.s ?? ""),
      ok: !!x?.ok,
      low: !!x?.ok && Number(x?.q ?? 99) <= 2,
    };
    const q = Number(x?.q);
    if (o.ok && Number.isInteger(q) && q >= 0 && q < 1_000_000) o.q = q;
    const sp = Number(x?.p);
    const sbp = Number(x?.bp);
    if (Number.isFinite(sp) && price !== undefined && sp !== price) o.p = sp;
    if (Number.isFinite(sbp) && basePrice !== undefined && sbp !== basePrice) o.bp = sbp;
    return o;
  });
}

/** 코치 차액 이체 사진(data URL) → 파일 — jpeg · png · webp · 4MB 까지 · 파일 머리까지 맞아야 한다(12/16 23:57) */
export const PAY_MAX_BYTES = 4 * 1024 * 1024;
export function imageBytes(dataUrl: string): { type: string; ext: string; bytes: Uint8Array } | null {
  const m = String(dataUrl || "").match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  let bin: string;
  try {
    bin = atob(m[2]);
  } catch {
    return null;
  }
  if (bin.length < 100 || bin.length > PAY_MAX_BYTES) return null;
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  // 겉모양이 아니라 파일 머리로 한 번 더 — jpeg FF D8 · png 89 50 4E 47 · webp RIFF....WEBP
  const jpg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const png = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const webp = bin.slice(0, 4) === "RIFF" && bin.slice(8, 12) === "WEBP";
  if (m[1] === "image/jpeg" && jpg) return { type: m[1], ext: "jpg", bytes };
  if (m[1] === "image/png" && png) return { type: m[1], ext: "png", bytes };
  if (m[1] === "image/webp" && webp) return { type: m[1], ext: "webp", bytes };
  return null;
}
