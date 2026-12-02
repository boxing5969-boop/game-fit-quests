/**
 * 얼굴 출석 키오스크 키 — 전체관리자 「키오스크 키」 칸의 글 · 모양 (2026-11-30 대표님
 * 「이키도 마이복서153에서 관리자인 나만 발급할수있도록 설정해줘 간편하게 확인할수있게」)
 *
 * 서버: supabase/functions/face-kiosk-admin — super_admin 만 · 키는 153OS internal_config(값은 누를 때만 받는다).
 * 화면: src/components/admin/FaceKioskKeysPanel.tsx · 키오스크 화면은 넣은 키를 normalizeKioskKey 로 다듬는다.
 */
import { FunctionsFetchError, FunctionsHttpError } from "@supabase/supabase-js";

export const KIOSK_SITE = "https://myboxer153.com";
/** 키를 보인 뒤 저절로 가리는 시간 */
export const KEY_SHOW_MS = 60_000;

export type KioskKeyBranch = {
  branch_id: string;
  name: string;
  /** 앱 지점 코드 — 키오스크 주소 /face-kiosk/<코드> */
  code: string | null;
  has_key: boolean;
  key_updated_at: string | null;
};

export const kioskUrl = (code: string): string => `${KIOSK_SITE}/face-kiosk/${code}`;
/** 화면에 보일 주소 — https:// 를 뺀 것 */
export const kioskUrlLabel = (code: string): string => kioskUrl(code).replace(/^https?:\/\//, "");
/** '153복싱짐 선릉역점' → '선릉역점' */
export const branchShort = (name: string): string => name.replace(/^153복싱짐\s*/, "").trim() || name;
/** 키오스크에 넣을 때 — 띄어쓰기 · 줄바꿈을 모두 뺀다(키는 16진수라 빈칸이 없다) */
export const normalizeKioskKey = (v: string): string => v.replace(/\s+/g, "");
/** 읽고 따라 치기 쉽게 4자씩 띄운다 — 복사는 띄우지 않은 원래 키로 */
export const groupKey = (key: string): string => normalizeKioskKey(key).match(/.{1,4}/g)?.join(" ") ?? "";

/** '11월 30일 18:31에 만든 키' (한국 시각) */
export function keyMadeLabel(iso: string | null): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return "";
  const k = new Date(t + 9 * 3600_000);
  const hh = String(k.getUTCHours()).padStart(2, "0");
  const mm = String(k.getUTCMinutes()).padStart(2, "0");
  return `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일 ${hh}:${mm}에 만든 키`;
}

/** 서버 list 답 → 줄(모양이 틀린 줄은 버린다) */
export function parseKeyBranches(raw: unknown): KioskKeyBranch[] {
  const list = (raw as { branches?: unknown } | null)?.branches;
  if (!Array.isArray(list)) return [];
  return list.flatMap((r): KioskKeyBranch[] => {
    const o = r as Record<string, unknown>;
    if (typeof o?.branch_id !== "string" || typeof o?.name !== "string") return [];
    return [{
      branch_id: o.branch_id,
      name: o.name,
      code: typeof o.code === "string" && o.code ? o.code : null,
      has_key: o.has_key === true,
      key_updated_at: typeof o.key_updated_at === "string" ? o.key_updated_at : null,
    }];
  });
}

const ERROR_TEXT: Record<string, string> = {
  forbidden: "대표님(전체관리자) 계정에서만 볼 수 있어요",
  not_authenticated: "다시 로그인해 주세요",
  NO_KEY: "아직 키가 없어요. [발급]을 눌러 주세요",
  bad_branch: "지점을 다시 골라 주세요",
  no_branch: "153OS 에 없는 지점이에요",
  os_query_failed: "153OS 에 연결하지 못했어요. 잠시 뒤 다시 눌러 주세요",
  os_write_failed: "새 키를 저장하지 못했어요. 지금 키는 그대로예요",
  os_not_configured: "153OS 연결 설정이 없어요",
};
export const kioskKeyErrorText = (code: string): string =>
  (Object.prototype.hasOwnProperty.call(ERROR_TEXT, code) ? ERROR_TEXT[code] : undefined) ?? "처리하지 못했어요. 잠시 뒤 다시 눌러 주세요";

/** invoke 오류 → 화면 말. 함수는 막을 때 4xx 와 {error: 코드} 를 준다(supabase-js 는 본문을 error.context 에 둔다) */
export async function kioskKeyInvokeError(error: unknown): Promise<string> {
  if (error instanceof FunctionsFetchError) return "인터넷 연결을 확인하고 다시 눌러 주세요";
  if (error instanceof FunctionsHttpError) {
    const res = error.context instanceof Response ? error.context : null;
    const j = res ? ((await res.json().catch(() => null)) as { error?: unknown } | null) : null;
    if (j && typeof j.error === "string") return kioskKeyErrorText(j.error);
    if (res?.status === 401) return kioskKeyErrorText("not_authenticated");
  }
  return kioskKeyErrorText("");
}
