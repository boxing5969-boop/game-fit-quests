/**
 * 🚪 출입문(브로제이) 얼굴 사진 — 글 · 규칙 한 곳 (2026-12-07 대표님 「프로필사진만 올리면 출입문이 얼굴을 인식되
 *    안면인식용 사진 보내기 단계를 넣자」 · 문서 80)
 *
 *   · 선릉역점 출입문은 브로제이가 연다 — 브로제이 고객 프로필 사진 = 출입문 얼굴 인식 사진.
 *   · 앱 얼굴 출석 등록은 사진을 남기지 않는다(특징값만). 선릉역점 회원(진흥회 12/07 → 만 18세 이상 전체 12/08 · 문서 82)이 얼굴 등록 창에서 따로 동의하면
 *     같은 순간의 정면 한 장(정사각형 JPEG)을 DB(broj_face_photos)에 잠깐 두고, 클로드가 브로제이에 올린 뒤 바로 지운다.
 *   · 서버 규칙(명단 · 동의 판 · JPEG · 크기 · 하루 10번)은 broj_photo_submit 이 다시 본다.
 */

export const BROJ_PHOTO_CONSENT_VERSION = "broj-photo-2026-12-07";

/** 동의 창 줄 — 개인정보 보호법 제23조 별도 동의(항목 · 목적 · 보관 · 거부권) */
export const BROJ_CONSENT_LINES: { label: string; text: string }[] = [
  { label: "수집 항목", text: "정면 얼굴 사진 1장" },
  { label: "쓰는 곳", text: "선릉역점 출입문 얼굴 인식. 체육관 회원 관리 프로그램(브로제이)의 회원 사진으로 등록해요." },
  { label: "보관", text: "브로제이에 등록하면 마이복서153 서버에서는 바로 지워요(늦어도 14일). 브로제이 사진을 지우고 싶으면 이 화면이나 데스크에서 말씀해 주세요." },
  { label: "거부", text: "동의하지 않아도 괜찮아요. 첫날 데스크에서 찍어도 돼요." },
];

/** 보내는 사진 — 정사각형 · 이보다 크면 줄인다(작으면 그대로) */
export const BROJ_PHOTO_MAX = 720;
export const BROJ_PHOTO_QUALITY = 0.9;
/** 얼굴 상자의 몇 배를 한 변으로 자를지 — 머리 · 어깨 위까지 들어오게 */
export const BROJ_CROP_SCALE = 2.2;

export interface FaceBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * 얼굴 상자 둘레로 정사각형 자르기 — 얼굴이 가운데(조금 아래)에 오게, 화면 밖으로 나가지 않게.
 * 한 변은 화면의 짧은 쪽을 넘지 않는다.
 */
export function squareCrop(box: FaceBox, vw: number, vh: number, scale = BROJ_CROP_SCALE): { sx: number; sy: number; size: number } {
  const short = Math.max(1, Math.min(vw, vh));
  const side = Math.max(1, Math.min(short, Math.max(box.width, box.height) * scale));
  const cx = box.x + box.width / 2;
  // 얼굴 상자는 이마 아래에서 시작한다 — 머리카락까지 들어오게 가운데를 조금 위로
  const cy = box.y + box.height / 2 - box.height * 0.1;
  const sx = Math.max(0, Math.min(vw - side, cx - side / 2));
  const sy = Math.max(0, Math.min(vh - side, cy - side / 2));
  return { sx: Math.round(sx), sy: Math.round(sy), size: Math.round(side) };
}

/** 내보낼 크기 — 자른 한 변이 BROJ_PHOTO_MAX 보다 크면 줄이고, 작으면 키우지 않는다 */
export function outputSize(cropSide: number): number {
  return Math.max(1, Math.round(Math.min(cropSide, BROJ_PHOTO_MAX)));
}

export interface BrojPhotoStatus {
  eligible: boolean;
  sent_at: string | null;
  pending: boolean;
  uploaded_at: string | null;
  withdraw_requested: boolean;
}

export type BrojState = "none" | "pending" | "done" | "withdraw";

export function brojState(s: BrojPhotoStatus | null | undefined): BrojState {
  if (!s) return "none";
  if (s.withdraw_requested) return "withdraw";
  if (s.pending) return "pending";
  if (s.uploaded_at) return "done";
  return "none";
}

export const BROJ_STATE_TEXT: Record<BrojState, string> = {
  none: "출입문 얼굴 사진이 아직 없어요",
  pending: "출입문 사진을 받았어요. 체육관이 출입문에 등록하고 있어요",
  done: "출입문 얼굴 등록이 끝났어요",
  withdraw: "출입문 사진 삭제를 요청했어요. 체육관에서 지울게요",
};

/** 서버 오류 코드 → 회원 글 */
export function brojSubmitError(raw: string | null | undefined): string {
  const m = String(raw ?? "");
  if (m.includes("NOT_ELIGIBLE")) return "진흥회 회원 명단에서 확인되지 않아요. 데스크에 문의해 주세요.";
  if (m.includes("TOO_MANY")) return "오늘은 더 보낼 수 없어요. 내일 다시 해 주세요.";
  if (m.includes("PHOTO_SIZE") || m.includes("PHOTO_FORMAT")) return "사진이 제대로 찍히지 않았어요. 밝은 곳에서 다시 찍어 주세요.";
  if (m.includes("CONSENT_VERSION")) return "앱을 새로 고친 뒤 다시 해 주세요.";
  if (m.includes("LOGIN_REQUIRED")) return "다시 로그인해 주세요.";
  return "출입문 사진을 보내지 못했어요. 잠시 뒤에 다시 해 주세요.";
}
