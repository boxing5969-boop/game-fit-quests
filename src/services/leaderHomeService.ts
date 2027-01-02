/**
 * 🧭 지도자 홈 — 서버 함수 감싸기 (DB 20261126122904_leader_home.sql · Edge Function leader-kpi)
 *   leader_home · leader_contact_save · leader_contact_undo · leader_photo_saved · leader_photo_remove
 *   · 회원관리 사진: member_photo_paths · member_photo_info · 데스크 사진 → 출입문 broj_photo_submit_for (2026-12-10)
 *   코치용 사진 = 비공개 저장소 coach-photos/<회원>/face.jpg (그 지점 지도진 · 본사만 — 1시간짜리 서명 주소로 본다)
 *   재등록률이 없거나 오래됐으면 leader-kpi 를 한 번 불러 다시 계산한다(서버가 30분 안 계산은 건너뜀).
 *   함수가 아직 없거나(적용 전 · 옛 DB 미리보기) 막히면 꺼진 것으로 본다 — 홈은 지금 그대로.
 *   캐시 키는 "153leader" 로 시작(기록을 남기면 코치 매일 미션 "daily" 도 새로 받는다). 글 · 계산은 src/lib/leaderHome.ts.
 */
import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { compressImage } from "@/lib/imageCompression";
import { translateError } from "@/lib/errorMessages";
import { isNoServerThing } from "@/lib/noServerThing";
import { BROJ_PHOTO_MAX, BROJ_PHOTO_QUALITY } from "@/lib/brojPhoto";
import { submitBrojPhotoFor } from "@/services/brojPhotoService";
import {
  COACH_PHOTO_CONSENT_VERSION,
  COACH_PHOTO_SELF_VERSION,
  LEADER_OFF,
  normalizeLeaderHome,
  type ContactKind,
  type LeaderHomeData,
  type LeaderTopic,
  type RxKey,
} from "@/lib/leaderHome";

export const LEADER_KEY = ["153leader"] as const;
const BUCKET = "coach-photos";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (name: string, args?: Record<string, unknown>) => (supabase as any).rpc(name, args);

/** 지도자 홈 한 번에 — 켠 지점 지도진 · 본사만(그 밖은 꺼짐) */
export function useLeaderHome(branch: string | null, enabled = true) {
  const { user } = useAuth();
  return useQuery<LeaderHomeData>({
    queryKey: [...LEADER_KEY, "home", branch ?? "mine", user?.id ?? "anon"],
    enabled: enabled && !!user?.id,
    staleTime: 30_000,
    refetchInterval: 120_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await rpc("leader_home", { p_branch: branch ?? null });
      if (isNoServerThing(error)) return LEADER_OFF;
      if (error) throw error;
      return normalizeLeaderHome(data);
    },
  });
}

/** 재등록률이 없거나 오래됐으면 한 번만 다시 계산을 부탁한다 */
export function useLeaderKpiRefresh(data: LeaderHomeData | undefined) {
  const qc = useQueryClient();
  const asked = useRef<string | null>(null);
  const need = !!data?.on && !!data.branch && (!data.kpi || data.kpi.stale);
  const branch = data?.branch ?? null;
  useEffect(() => {
    if (!need || !branch || asked.current === branch) return;
    asked.current = branch;
    void supabase.functions
      .invoke("leader-kpi", { body: { branch } })
      .then(({ error }) => {
        if (!error) void qc.invalidateQueries({ queryKey: [...LEADER_KEY, "home"] });
      })
      .catch(() => undefined);
  }, [need, branch, qc]);
}

/** 「이야기함 · 안내 보냄 · 처방함」 */
export function useLeaderContact() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { member: string; kind: ContactKind; topic: LeaderTopic; rx?: RxKey | null; note?: string | null }) => {
      const { data, error } = await rpc("leader_contact_save", {
        p_member: v.member,
        p_kind: v.kind,
        p_topic: v.topic,
        p_rx: v.kind === "rx" ? v.rx ?? "other" : null,
        p_note: v.note ?? null,
      });
      if (error) throw new Error(translateError(error, "기록을 남기지 못했어요"));
      return data as { ok: boolean; id: string };
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [...LEADER_KEY, "home"] });
      void qc.invalidateQueries({ queryKey: [...LEADER_KEY, "daily"] });
    },
  });
}

/** 잘못 누른 기록 되돌리기 — 내가 남긴 것 · 24시간 안 */
export function useLeaderUndo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await rpc("leader_contact_undo", { p_id: id });
      if (error) throw new Error(translateError(error, "되돌리지 못했어요"));
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [...LEADER_KEY, "home"] });
      void qc.invalidateQueries({ queryKey: [...LEADER_KEY, "daily"] });
    },
  });
}

/** 코치용 사진 서명 주소(1시간) — 화면에 보이는 회원 것만 한 번에 */
export function useCoachPhotoUrls(paths: readonly string[]) {
  const sorted = [...new Set(paths.filter(Boolean))].sort();
  return useQuery<Record<string, string>>({
    queryKey: [...LEADER_KEY, "photos", sorted.join("|")],
    enabled: sorted.length > 0,
    staleTime: 50 * 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(sorted, 3600);
      if (error || !data) return {};
      const out: Record<string, string> = {};
      for (const d of data) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
      return out;
    },
  });
}

/**
 * 회원이 코치 휴대폰에서 동의한 뒤 찍은 사진 올리기 — 가장 긴 변 512px JPEG 로 줄여서
 *   2026-12-10 (판 coach-photo-v2): 같은 사진을 720px 로 출입문(브로제이) 대기열에도 — 출입문 자격 회원(선릉)만 · 실패해도 사진은 남은 것
 *   돌려주는 값 door = sent(보냄) · skipped(자격 없음) · 글(보내지 못한 이유)
 */
export function useSaveCoachPhoto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { member: string; file: File }): Promise<{ door: "sent" | "skipped" | string }> => {
      if (!v.file.type.startsWith("image/")) throw new Error("사진 파일만 올릴 수 있어요");
      const blob = await compressImage(v.file, 512, 0.75);
      const path = `${v.member}/face.jpg`;
      const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, blob, { upsert: true, contentType: "image/jpeg" });
      if (upErr) throw new Error(translateError(upErr, "사진을 올리지 못했어요"));
      const { error } = await rpc("leader_photo_saved", { p_member: v.member, p_consent_version: COACH_PHOTO_CONSENT_VERSION });
      if (error) throw new Error(translateError(error, "사진을 저장하지 못했어요"));
      try {
        const door = await compressImage(v.file, BROJ_PHOTO_MAX, BROJ_PHOTO_QUALITY);
        return { door: await submitBrojPhotoFor(v.member, door, COACH_PHOTO_CONSENT_VERSION) };
      } catch (e) {
        return { door: (e as Error)?.message || "출입문 사진을 보내지 못했어요." };
      }
    },
    // MEMBER_PHOTO_KEY(회원관리 사진)도 LEADER_KEY 로 시작해 같이 새로 받는다
    onSuccess: () => void qc.invalidateQueries({ queryKey: LEADER_KEY }),
  });
}

// ─── 회원관리에서 얼굴 보기 (2026-12-10 대표님 「마이복서153에서도 앞으로 사진 확인하게 해줘 얼굴을 알면 회원관리할때 더편할것같아」) ───
export const MEMBER_PHOTO_KEY = [...LEADER_KEY, "member-photo"] as const;

/** 회원들의 회원 확인 사진 경로 — 볼 수 있는 회원만(그 지점 지도진 · 본사) · 한 번에 300명까지 */
export function useMemberPhotoPaths(ids: readonly string[]) {
  const sorted = [...new Set(ids.filter(Boolean))].sort().slice(0, 300);
  return useQuery<Record<string, string>>({
    queryKey: [...MEMBER_PHOTO_KEY, "paths", sorted.join("|")],
    enabled: sorted.length > 0,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await rpc("member_photo_paths", { p_members: sorted });
      if (error || !Array.isArray(data)) return {};
      const out: Record<string, string> = {};
      for (const r of data as { user_id?: string; path?: string }[]) if (r.user_id && r.path) out[r.user_id] = r.path;
      return out;
    },
  });
}

export interface MemberPhotoInfo {
  path: string | null;
  at: string | null;
  /** 이 화면에서 「사진 찍기」를 보일까 — 지도자 홈을 켠 지점의 회원 · 내가 그 지점 지도진(본사) */
  can_take: boolean;
  /** 출입문(브로제이) 자격 — 찍으면 출입문에도 간다 */
  door: boolean;
}

/** 회원 상세 — 사진 경로 + 찍을 수 있는지 */
export function useMemberPhotoInfo(member: string | null | undefined) {
  return useQuery<MemberPhotoInfo>({
    queryKey: [...MEMBER_PHOTO_KEY, "info", member ?? "none"],
    enabled: !!member,
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await rpc("member_photo_info", { p_member: member });
      const d = (error ? null : data) as Partial<MemberPhotoInfo> | null;
      return { path: d?.path ?? null, at: d?.at ?? null, can_take: d?.can_take === true, door: d?.door === true };
    },
  });
}

/** 사진 빼기 — 기록을 먼저 빼고 파일을 지운다(못 지운 파일은 밤 정리가 지운다) */
export function useRemoveCoachPhoto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (member: string) => {
      const { data, error } = await rpc("leader_photo_remove", { p_member: member, p_reason: "staff" });
      if (error) throw new Error(translateError(error, "사진을 빼지 못했어요"));
      const path = (data as { path?: string | null } | null)?.path;
      if (path) await supabase.storage.from(BUCKET).remove([path]);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: LEADER_KEY }),
  });
}

// ─── 회원 본인 — 얼굴 출석 등록 때 남기는 코치 확인 사진 (2026-12-10 · DB 20261210151629_member_face_photo_self.sql) ───

export interface MyCoachPhoto {
  /** 지도자 홈을 켠 지점의 회원 — 등록 창에 「코치님 화면에도」 칸을 보인다 */
  on: boolean;
  /** 지금 코치 화면에 내 사진이 있다 */
  has: boolean;
}

export const MY_COACH_PHOTO_KEY = [...LEADER_KEY, "mine-photo"] as const;

/** 내 코치 확인 사진 상태 — 함수가 없거나(적용 전) 막히면 꺼진 것 */
export function useMyCoachPhoto() {
  const { user } = useAuth();
  return useQuery<MyCoachPhoto>({
    queryKey: [...MY_COACH_PHOTO_KEY, user?.id ?? "anon"],
    enabled: !!user?.id,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await rpc("member_face_photo_status");
      if (error || !data) return { on: false, has: false };
      const d = data as { on?: boolean; has?: boolean };
      return { on: !!d.on, has: !!d.has };
    },
  });
}

/** 등록 창에서 찍은 사진을 512px 로 줄여 올리고 기록(동의 판 coach-photo-self-v1 · 한 칸 동의면 member-photo-2026-12-10) */
export async function saveMyCoachPhoto(userId: string, photo: Blob, version: string = COACH_PHOTO_SELF_VERSION): Promise<void> {
  const blob = await compressImage(new File([photo], "face.jpg", { type: photo.type || "image/jpeg" }), 512, 0.75);
  const path = `${userId}/face.jpg`;
  const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, blob, { upsert: true, contentType: "image/jpeg" });
  if (upErr) throw new Error(translateError(upErr, "코치님 확인 사진을 올리지 못했어요"));
  const { error } = await rpc("member_face_photo_saved", { p_consent_version: version });
  if (error) throw new Error(translateError(error, "코치님 확인 사진을 저장하지 못했어요"));
}

/** 내 사진 빼기 — 기록을 먼저 빼고 파일을 지운다(못 지운 파일은 밤 정리가 지운다) */
export async function removeMyCoachPhoto(userId: string): Promise<void> {
  const { data, error } = await rpc("leader_photo_remove", { p_member: userId, p_reason: "member" });
  if (error) throw new Error(translateError(error, "사진을 빼지 못했어요"));
  const path = (data as { path?: string | null } | null)?.path;
  if (path) await supabase.storage.from(BUCKET).remove([path]);
}
