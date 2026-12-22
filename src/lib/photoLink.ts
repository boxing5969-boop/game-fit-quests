/**
 * 📩 출입문 사진 링크 문자 — 화면 글 · 규칙 (2026-12-22 대표님 「사진찍는걸안내를안해드려서 이런경우는 안면인식 사진등록할수있는 링크와
 *    안내를 문자로 드리고 … 마이복서153프로필 사진에 등록되고 브로제이에도 등록될수있게」 → 「단추 + 자동」 · 「세 곳 모두」 · 문서 97)
 *
 *   링크 = myboxer153.com/photo?t=<열쇠> (public/photo/index.html · 로그인 없이) → 사진 한 장이 프로필 · 출입문(브로제이) · 코치 확인 사진으로.
 *   보내기 · 자격(그 지점 지도진 · 본사 · 출입문 사진 자격)은 Edge face-photo-link 와 DB face_link_issue 가 정한다.
 *   같은 회원에게 1시간 안에 다시 보내지 않는다(서버도 막는다 — BUSY).
 */

export interface FaceLinkStatus {
  can_send: boolean;
  sms_at: string | null;
  sms_status: "queued" | "sent" | "failed" | null;
  opened_at: string | null;
  uploaded_at: string | null;
}

export const PHOTO_LINK_RESEND_MS = 60 * 60_000;

const KST_MS = 9 * 3600_000;
/** 12/22 17:30 (KST) */
export function kstShort(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const d = new Date(t + KST_MS);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${hh}:${mm}`;
}

/** 서버 답(형태가 다를 수 있음) → 화면에 쓰는 모양. 볼 수 없는 회원이면 null */
export function normalizeFaceLinkStatus(raw: unknown): FaceLinkStatus | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const s = r.sms_status;
  return {
    can_send: r.can_send === true,
    sms_at: typeof r.sms_at === "string" ? r.sms_at : null,
    sms_status: s === "queued" || s === "sent" || s === "failed" ? s : null,
    opened_at: typeof r.opened_at === "string" ? r.opened_at : null,
    uploaded_at: typeof r.uploaded_at === "string" ? r.uploaded_at : null,
  };
}

/** 지난 링크 한 줄 — 「문자 보냄 12/22 17:30 · 링크 열어 봄 · 사진 올림 12/22 17:41」. 보낸 적 없으면 null */
export function photoLinkStatusText(s: FaceLinkStatus | null | undefined): string | null {
  if (!s || (!s.sms_at && !s.uploaded_at)) return null;
  const parts: string[] = [];
  if (s.sms_status === "queued") parts.push(`문자 보내는 중 ${kstShort(s.sms_at)}`);
  else if (s.sms_status === "sent") parts.push(`문자 보냄 ${kstShort(s.sms_at)}`);
  else if (s.sms_status === "failed") parts.push("문자를 못 보냈어요");
  if (s.uploaded_at) parts.push(`사진 올림 ${kstShort(s.uploaded_at)}`);
  else if (s.opened_at) parts.push("링크 열어 봄");
  else if (s.sms_status === "sent") parts.push("아직 안 열어 봄");
  return parts.join(" · ") || null;
}

/** 다시 보낼 수 있나 — 보내는 중 · 보낸 지 1시간 안이면 아니다 */
export function canResendPhotoLink(s: FaceLinkStatus | null | undefined, now: number = Date.now()): boolean {
  if (!s) return false;
  if (s.sms_status !== "queued" && s.sms_status !== "sent") return true;
  const at = s.sms_at ? Date.parse(s.sms_at) : NaN;
  return Number.isNaN(at) || now - at >= PHOTO_LINK_RESEND_MS;
}
