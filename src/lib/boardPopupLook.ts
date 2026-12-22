/**
 * 📺 TV 입장 환영 화면 — 사진 · 캐릭터 무엇을 크게 띄울지 (2026-12-06 대표님 「추천대로 진행」 · 캐릭터 업그레이드 1단계)
 *
 *   · 2026-12-22 대표님 「성인들에게는 (게임 요소) 모두빼」: 성인은 캐릭터를 띄우지 않는다 — 사진(없으면 이름 첫 글자).
 *     카드 표시를 '캐릭터'로 고른 성인은 사진을 보이고 싶지 않다는 뜻이므로 사진도 띄우지 않는다.
 *   · 아이 회원(미성년 · 보호자 연결 — board_kids): 사진을 쓰지 않는다. 캐릭터가 있으면 캐릭터, 없으면 기본 복서
 *   · 사진은 시범 지점 TV(boardPhotos)에서만 — 그 밖 지점은 예전처럼 사진 없이
 * 소리는 넣지 않는다(1단계).
 */

export type CardPref = "auto" | "photo" | "character";

export interface PopupLookInput {
  /** 이 TV 가 사진을 쓰는 지점인가 */
  boardPhotos: boolean;
  avatarUrl: string | null;
  hasCharacter: boolean;
  /** 회원이 고른 카드 표시 (useDisplayMode · member_card_display) */
  pref: CardPref | null | undefined;
  /** 아이 회원 */
  kid: boolean;
}

export interface PopupLook {
  /** 크게 띄울 사진 (없으면 캐릭터 · 기본 복서 순서) */
  avatar: string | null;
  /** 캐릭터 옆 작은 사진 */
  smallPhoto: string | null;
}

export function popupLook(i: PopupLookInput): PopupLook {
  const photo = i.boardPhotos && !i.kid ? i.avatarUrl || null : null;
  const pref: CardPref = i.pref === "photo" || i.pref === "character" ? i.pref : "auto";
  // 성인이 '캐릭터만'을 골랐으면 사진을 내보이지 않는다 · 아이는 photo 가 이미 null
  if (i.hasCharacter && pref === "character") return { avatar: null, smallPhoto: null };
  return { avatar: photo, smallPhoto: null };
}
