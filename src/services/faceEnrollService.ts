/**
 * 얼굴 출석 셀카 등록 — 서버(face-enroll) 부르기 · 훅 (2026-12-01). 화면 규칙 · 글은 lib/faceEnroll.
 *   예시 화면: `?facedemo=1`(등록 안 됨) · `?facedemo=done`(등록됨) — 서버를 안 부른다. 카메라 창은 예시에서도 실제 카메라를 쓴다.
 */
import { useQuery } from "@tanstack/react-query";
import { FunctionsFetchError, FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { FACE_CONSENT_VERSION, type FaceEnrollStatus } from "@/lib/faceEnroll";

export const FACE_KEY = ["153face"] as const;

export function faceDemo(): "none" | "todo" | "done" {
  if (typeof window === "undefined") return "none";
  const q = new URLSearchParams(window.location.search).get("facedemo");
  if (q === "1") return "todo";
  if (q === "done") return "done";
  return "none";
}

const DEMO: Record<"todo" | "done", FaceEnrollStatus> = {
  todo: { linked: true, branch_name: "153복싱짐 선릉역점", kiosk: true, ready: true, minor: false, enrolled: false, enrolled_at: null },
  done: { linked: true, branch_name: "153복싱짐 선릉역점", kiosk: true, ready: true, minor: false, enrolled: true, enrolled_at: "2026-12-01T02:10:00Z" },
};

/** 서버가 막을 때 쓴 말을 그대로 — supabase-js 는 2xx 가 아니면 본문을 error.context 에 둔다 */
async function serverMessage(error: unknown, fallback: string): Promise<{ message: string; code: string | null }> {
  if (error instanceof FunctionsFetchError) return { message: "인터넷 연결을 확인하고 다시 해 주세요.", code: null };
  if (error instanceof FunctionsHttpError) {
    const res = error.context instanceof Response ? error.context : null;
    const j = res ? ((await res.clone().json().catch(() => null)) as { error?: unknown; message?: unknown } | null) : null;
    const code = j && typeof j.error === "string" ? j.error : null;
    const message = j && typeof j.message === "string" && j.message.trim() ? j.message.trim() : null;
    if (message) return { message, code };
    if (res?.status === 401) return { message: "다시 로그인해 주세요.", code };
  }
  return { message: fallback, code: null };
}

async function call(body: Record<string, unknown>, fallback: string) {
  const { data, error } = await supabase.functions.invoke("face-enroll", { body });
  if (error) {
    const m = await serverMessage(error, fallback);
    const e = new Error(m.message) as Error & { code?: string | null };
    e.code = m.code;
    throw e;
  }
  return data as Record<string, unknown>;
}

function normalize(d: Record<string, unknown> | null | undefined): FaceEnrollStatus {
  return {
    linked: d?.linked === true,
    branch_name: typeof d?.branch_name === "string" ? d.branch_name : null,
    kiosk: d?.kiosk === true,
    ready: d?.ready === true,
    minor: d?.minor === true,
    enrolled: d?.enrolled === true,
    enrolled_at: typeof d?.enrolled_at === "string" ? d.enrolled_at : null,
  };
}

export function useFaceEnrollStatus(enabled = true) {
  const { user } = useAuth();
  const demo = faceDemo();
  return useQuery({
    queryKey: [...FACE_KEY, "status", user?.id ?? "anon", demo],
    enabled: enabled && (!!user || demo !== "none"),
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<FaceEnrollStatus> => {
      if (demo !== "none") return DEMO[demo];
      return normalize(await call({ action: "status" }, "얼굴 등록 상태를 불러오지 못했어요."));
    },
  });
}

export async function enrollFace(embeddings: number[][]): Promise<FaceEnrollStatus> {
  if (faceDemo() !== "none") return DEMO.done;
  const d = await call(
    { action: "enroll", embeddings, consent: true, consent_version: FACE_CONSENT_VERSION },
    "등록하지 못했어요. 잠시 뒤에 다시 해 주세요.",
  );
  return normalize({ linked: true, kiosk: true, ready: true, ...d });
}

export async function revokeFace(): Promise<void> {
  if (faceDemo() !== "none") return;
  await call({ action: "revoke" }, "등록 해제를 하지 못했어요. 잠시 뒤에 다시 해 주세요.");
}
