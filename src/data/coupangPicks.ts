/**
 * 🛒 153 마켓 「쿠팡 추천」 칸 정본 (2026-12-24 대표님 「쿠팡 파트너스 … 153마켓에서 회원님들이 필요할만한 … 물품들을 … 넣어놓자」 → 「추천대로」)
 *
 * 규칙
 *   · 153 마켓 도매 상품(이익을 남기지 않음)과 섞지 않는다 — 여기 상품은 사면 153 이 수수료를 받는 광고다.
 *     광고 표시(COUPANG_COPY.ad)는 칸 맨 위에 늘 보인다(접기 · 더보기 안에 넣지 않는다).
 *   · 「최저가」라고 쓰지 않는다. 가격은 확인한 날과 같이 보여 주고 PRICE_DAYS 가 지나면 숨긴다(쿠팡 가격은 수시로 바뀐다).
 *   · 마일리지 · 할인 · 선물을 붙이지 않는다. 메신저 · 문자로 이 링크를 눌러 달라고 보내지 않는다(쿠팡 파트너스 운영정책).
 *   · 링크를 거는 주소는 파트너스에 등록된 곳이어야 한다(운영 = myboxer153.com).
 *   · 같은 모델이 153 마켓에 있으면 넣지 않는다(글러브는 153 마켓 것이 더 싸다 · 12/24 확인). 사진은 쓰지 않는다.
 */
export interface CoupangPick {
  id: string;
  kind: string;
  /** 쿠팡 상품 이름을 줄인 것 */
  name: string;
  /** 어디에 쓰나 */
  use: string;
  price: number;
  url: string;
}

export const COUPANG_CHECKED_ON = "2026-12-24";
export const COUPANG_PRICE_DAYS = 7;

export const COUPANG_PICKS: readonly CoupangPick[] = [
  { id: "winny-wrap", kind: "핸드랩", name: "위니 복싱 핸드랩 블루 2개", use: "글러브 안에 감는 붕대", price: 3960, url: "https://link.coupang.com/a/jJuR1Wl7Ei" },
  { id: "reason-mitt", kind: "미트", name: "리즌박스 펀치 미트 블랙 2개", use: "집에서 둘이 주고받을 때", price: 13100, url: "https://link.coupang.com/a/jJuV3zhFIr" },
  { id: "lecaf-mouth", kind: "마우스피스", name: "르까프 마우스피스 + 보관케이스", use: "스파링 때 치아 보호", price: 6300, url: "https://link.coupang.com/a/jJuTPzaFpY" },
  { id: "everlast-mouth", kind: "마우스피스", name: "에버라스트 엘리트 마우스가드", use: "스파링 때 치아 보호", price: 9600, url: "https://link.coupang.com/a/jJuUzAmGCy" },
  { id: "loopfit-rope", kind: "줄넘기", name: "루프핏 와이어 줄넘기", use: "줄 길이를 내 키에 맞게", price: 8830, url: "https://link.coupang.com/a/jJuVjviL4S" },
  { id: "howlf-deo", kind: "글러브 관리", name: "하울프 글러브 탈취제 무향 150g", use: "운동 끝난 글러브 냄새", price: 10500, url: "https://link.coupang.com/a/jJuY8qdOge" },
  { id: "comet-roller", kind: "회복", name: "코멧 EPP 컴포트 폼롤러 블랙", use: "운동 뒤 종아리와 등 풀기", price: 7340, url: "https://link.coupang.com/a/jJuXtFwzca" },
  { id: "homeplanet-gun", kind: "회복", name: "홈플래닛 미니 무선 마사지건", use: "운동 뒤 뭉친 곳 풀기", price: 11890, url: "https://link.coupang.com/a/jJuYn17rbM" },
];

export const COUPANG_COPY = {
  ad: "광고 · 구매하면 153이 수수료를 받아요",
  title: "쿠팡에서 바로 사는 용품",
  line: "부담 없이 바꿔 쓰는 소모품과 회복 용품이에요",
  note: "주문, 배송, 교환과 환불은 쿠팡에서 해요. 가격과 배송비는 쿠팡에서 확인해 주세요. 153 마일리지는 쓸 수 없어요.",
} as const;

/** 확인한 지 COUPANG_PRICE_DAYS 안일 때만 가격을 보여 준다 (today = YYYY-MM-DD) */
export const coupangPriceFresh = (today: string): boolean => {
  const days = (Date.parse(today) - Date.parse(COUPANG_CHECKED_ON)) / 86_400_000;
  return days >= 0 && days <= COUPANG_PRICE_DAYS;
};
