import { describe, expect, it } from "vitest";
import {
  baseOf,
  catalogCodes,
  firstCodeByBase,
  phoneForms,
  parseProductPage,
  publicSizes,
  imageBytes,
  representative,
  sitemapCodes,
} from "../../supabase/functions/boxraw-shop/logic";

// 복스로우 상품 페이지 __NEXT_DATA__ 모양(2026-12-16 kr.boxraw.com/product/1ea59v86e 에서 본 그대로 줄임)
const offer = (url: string, color: string, size: string, sort: number, q: number, value: number, orig: number, img = "690c335d-2206-4834-a2a2-23bef433ab7b") => ({
  id: Math.random(),
  url,
  color: { id: 1, name: color },
  size: { id: 2, name: size, sort },
  quantity: q,
  available: q > 0,
  price: { type: "BASE", currency: "KRW", original_value: orig, value, discount_value: orig - value, discount_percent: 10 },
  media: [{ name: img, mediatype: "image/jpeg" }],
});
const page = (product: unknown) =>
  `<html><head></head><body><div id="__next"></div><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
    props: { initialState: { product: { product } } },
  })}</script></body></html>`;

const SPARRING = {
  name: "스파링 클럽  롱슬리브 티셔츠",
  section_code: "longsleeve",
  breadcrumbs: [{ name: "Men" }, { name: "의류" }, { name: "롱슬리브 티셔츠" }],
  offers: [
    offer("/product/1ea59v86e", "워시드 블랙", "S", 1, 13, 94500, 105000),
    offer("/product/1ea59v86e", "워시드 블랙", "XS", 0, 2, 94500, 105000),
    offer("/product/1ea59v86e", "워시드 블랙", "M", 2, 0, 94500, 105000),
    offer("/product/1ea59v89e", "워시드 토푸", "S", 1, 62, 63000, 105000, "690c3361-d8b9-48b4-8585-f4c3fc5cbe1d"),
  ],
};

describe("복스로우 상품 페이지 읽기", () => {
  it("색상마다 한 줄 · 사이즈는 사이트 순서 · 재고 0 은 품절", () => {
    const rows = parseProductPage(page(SPARRING))!;
    expect(rows).toHaveLength(2);
    const black = rows.find((r) => r.code === "1ea59v86e")!;
    expect(black).toMatchObject({
      base: "1ea59",
      name: "스파링 클럽 롱슬리브 티셔츠",
      color: "워시드 블랙",
      gender: "Men",
      category: "롱슬리브 티셔츠",
      section: "longsleeve",
      price: 94500,
      base_price: 105000,
      image: "690c335d-2206-4834-a2a2-23bef433ab7b",
    });
    expect(black.sizes).toEqual([
      { s: "XS", q: 2, ok: true, p: 94500, bp: 105000 },
      { s: "S", q: 13, ok: true, p: 94500, bp: 105000 },
      { s: "M", q: 0, ok: false, p: 94500, bp: 105000 },
    ]);
    expect(rows.find((r) => r.code === "1ea59v89e")!.price).toBe(63000);
  });

  it("사이즈마다 값이 다르면 사이즈마다 · 카드 값은 살 수 있는 사이즈에서 가장 많은 값 (12/16 투네로 트랙 재킷)", () => {
    const rows = parseProductPage(page({
      name: "투네로 트랙 재킷",
      breadcrumbs: [{ name: "Men" }, { name: "재킷" }],
      offers: [
        offer("/product/1ea0av860", "블랙", "L", 3, 3, 185000, 185000),
        offer("/product/1ea0av860", "블랙", "XL", 4, 14, 185000, 185000),
        offer("/product/1ea0av860", "블랙", "3XL", 6, 0, 169000, 169000),
      ],
    }))!;
    expect(rows[0].price).toBe(185000);
    expect(rows[0].base_price).toBe(185000);
    expect(rows[0].sizes.map((x) => [x.s, x.p])).toEqual([["L", 185000], ["XL", 185000], ["3XL", 169000]]);
    expect(representative([])).toEqual({ p: 0, bp: 0 });
    // 다 품절이면 모든 사이즈에서 · 같은 수면 낮은 값
    expect(representative([{ s: "S", q: 0, ok: false, p: 50000, bp: 60000 }, { s: "M", q: 0, ok: false, p: 40000, bp: 60000 }])).toEqual({ p: 40000, bp: 60000 });
  });

  it("상품이 아닌 페이지 · 깨진 글은 null", () => {
    expect(parseProductPage("<html>404</html>")).toBeNull();
    expect(parseProductPage(page({ name: "x", offers: [] }))).toBeNull();
    expect(parseProductPage('<script id="__NEXT_DATA__">{oops</script>')).toBeNull();
    expect(parseProductPage(page({ ...SPARRING, offers: [offer("/product/../etc", "a", "S", 0, 1, 1, 1)] }))).toBeNull();
  });

  it("사진 이름이 uuid 꼴이 아니면 비운다 · 이상한 값은 0", () => {
    const rows = parseProductPage(page({
      ...SPARRING,
      offers: [{ ...offer("/product/1ea0av860", "블랙", "L", 0, 5, 185000, 185000), media: [{ name: "https://x/evil.js", mediatype: "image/jpeg" }], price: { value: "abc" } }],
    }))!;
    expect(rows[0].image).toBeNull();
    expect(rows[0].price).toBe(0);
  });

  it("사이트맵 → 색상 코드 · 상품마다 하나", () => {
    const xml = `<urlset><url><loc>https://kr.boxraw.com</loc></url>
      <url><loc>https://kr.boxraw.com/product/1ea59v86e</loc></url>
      <url><loc>https://kr.boxraw.com/product/1ea59v89e</loc></url>
      <url><loc>https://kr.boxraw.com/product/1ea59v86e</loc></url>
      <url><loc>https://kr.boxraw.com/catalog/men</loc></url>
      <url><loc>https://kr.boxraw.com/product/1f7c5v8a6</loc></url></urlset>`;
    const codes = sitemapCodes(xml);
    expect(codes).toEqual(["1ea59v86e", "1ea59v89e", "1f7c5v8a6"]);
    expect([...firstCodeByBase(codes).entries()]).toEqual([["1ea59", "1ea59v86e"], ["1f7c5", "1f7c5v8a6"]]);
    expect(baseOf("1f7c5v8a6")).toBe("1f7c5");
  });

  it("코치에게 품절 · 얼마 안 남음 · 남은 수량(살 수 있는 사이즈만 · 12/16 23:31)", () => {
    expect(publicSizes([{ s: "XS", q: 2, ok: true }, { s: "S", q: 13, ok: true }, { s: "M", q: 0, ok: false }])).toEqual([
      { s: "XS", ok: true, low: true, q: 2 },
      { s: "S", ok: true, low: false, q: 13 },
      { s: "M", ok: false, low: false },
    ]);
    expect(publicSizes(null)).toEqual([]);
    // 수량이 숫자가 아니면 q 없이
    expect(publicSizes([{ s: "L", ok: true }])).toEqual([{ s: "L", ok: true, low: false }]);
    // 색상 줄과 값이 다른 사이즈만 p · bp
    expect(publicSizes([{ s: "L", q: 3, ok: true, p: 185000, bp: 185000 }, { s: "3XL", q: 0, ok: false, p: 169000, bp: 169000 }], 185000, 185000)).toEqual([
      { s: "L", ok: true, low: false, q: 3 },
      { s: "3XL", ok: false, low: false, p: 169000, bp: 169000 },
    ]);
  });

  it("이체 사진 — jpeg · png 만 머리까지 맞으면 · 겉 이름만 바꾼 글자는 막는다", () => {
    const b64 = (bytes: number[]) => Buffer.from(Uint8Array.from(bytes)).toString("base64");
    const pad = (head: number[]) => head.concat(Array(200).fill(0));
    expect(imageBytes("data:image/jpeg;base64," + b64(pad([0xff, 0xd8, 0xff]))))?.toMatchObject({ type: "image/jpeg", ext: "jpg" });
    expect(imageBytes("data:image/png;base64," + b64(pad([0x89, 0x50, 0x4e, 0x47]))))?.toMatchObject({ ext: "png" });
    // 이름은 jpeg 인데 내용은 png
    expect(imageBytes("data:image/jpeg;base64," + b64(pad([0x89, 0x50, 0x4e, 0x47])))).toBeNull();
    // 너무 작음 · 모양 틀림 · 다른 종류
    expect(imageBytes("data:image/jpeg;base64," + b64([0xff, 0xd8]))).toBeNull();
    expect(imageBytes("data:image/gif;base64," + b64(pad([0x47, 0x49, 0x46])))).toBeNull();
    expect(imageBytes("hello")).toBeNull();
  });
});

describe("품절 감시 도우미 (12/17)", () => {
  const page = (items: unknown[], count: number) =>
    `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
      props: { initialState: { catalog: { catalogItems: items, catalogItemsMeta: { count, page: 1, per_page: 24 } } } },
    })}</script></html>`;
  const card = (code: string) => ({ name: "x", offers: [{ url: `/product/${code}` }, { url: `/product/${code}` }] });

  it("카탈로그 한 쪽 → 나온 순서대로 색상 코드 · 섹션 전체 수", () => {
    const got = catalogCodes(page([card("1ea59v86e"), card("1ea59v89e"), card("1ea59v86e"), card("bad"), { offers: [] }], 119));
    expect(got).toEqual({ codes: ["1ea59v86e", "1ea59v89e"], total: 119 });
  });

  it("빈 쪽은 [] · 모양이 다르면 null", () => {
    expect(catalogCodes(page([], 24))).toEqual({ codes: [], total: 24 });
    expect(catalogCodes("<html>no data</html>")).toBeNull();
    expect(catalogCodes('<script id="__NEXT_DATA__">{broken</script>')).toBeNull();
    expect(catalogCodes('<script id="__NEXT_DATA__">{"props":{}}</script>')).toBeNull();
  });

  it("153OS 회원 번호 찾기 — 숫자 · 하이픈 두 모양 · 휴대폰만", () => {
    expect(phoneForms("01012345678")).toEqual(["01012345678", "010-1234-5678"]);
    expect(phoneForms("010-123-4567")).toEqual(["0101234567", "010-123-4567"]);
    expect(phoneForms("0212345678")).toEqual([]);
    expect(phoneForms("")).toEqual([]);
  });
});
