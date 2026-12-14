/**
 * 👦 키즈 모드 — 지금 이 회원에게 키즈 화면을 보여 줄지 (src/lib/kids153.ts · 문서 89).
 * 홈 · 전체 메뉴 · 설정이 같은 답을 쓰도록 한 곳에서. 서버를 부르지 않는다(생년월일은 로그인 때 받은 profile).
 */
import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { isStaffProfile } from "@/lib/staffDisplay";
import { isGuardianOnlyProfile } from "@/lib/guardian";
import { isManagerRole } from "@/lib/rankLabels";
import {
  captureKidsForce,
  clearKidsForce,
  kidsAgeOf,
  kidsEligible,
  kidsModeOn,
  readKidsPref,
  readKidsPreview,
  saveKidsPref,
  saveKidsPreview,
  type KidsPref,
} from "@/lib/kids153";

const EVENT = "153kids:change";

export interface KidsMode {
  on: boolean;
  age: number | null;
  /** 만 13세 이하 회원 — 설정에 「키즈 화면」 스위치가 보인다 */
  eligible: boolean;
  /** 주소 ?kids=1 · 0 으로 이번 창만 켜고 끈 상태 */
  forced: KidsPref | null;
  pref: KidsPref | null;
  setPref: (p: KidsPref | null) => void;
  /** 이번 창 미리 보기 끝내기 */
  stopForce: () => void;
  /** 진짜 운영진(지도진 · 관리자) — 「회원으로 보기」 중에도 — 「키즈 화면으로 보기」를 켤 수 있다 */
  canPreview: boolean;
  /** 「키즈 화면으로 보기」 켜짐(이 기기 · 이 계정) */
  preview: boolean;
  /** 켜기 · 끄기 — 주소 ?kids 로 잡아 둔 이번 창 값은 늘 걷는다(?kids=0 이 남아 켜기가 안 먹지 않게 · 끄면 ?kids=1 도 끝) */
  setPreview: (on: boolean) => void;
}

export function useKidsMode(): KidsMode {
  const { user, profile, role, realRole } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { search } = location;
  const uid = user?.id ?? null;
  const [force, setForce] = useState<KidsPref | null>(() => captureKidsForce(search));
  const [pref, setPrefState] = useState<KidsPref | null>(() => readKidsPref(uid));
  const [previewRaw, setPreviewRaw] = useState<boolean>(() => readKidsPreview(uid));

  useEffect(() => {
    setForce(captureKidsForce(search));
    // ?kids=1 · 0 은 이번 창에 한 번 기억하고 주소에서 지운다 — 「끄기」 뒤에 전체 메뉴 · 뒤로가기가
    // 남은 주소를 다시 읽어 키즈 화면이 되살아나지 않게 (2026-12-15 검수)
    const sp = new URLSearchParams(search);
    if (!sp.has("kids")) return;
    sp.delete("kids");
    const rest = sp.toString();
    navigate(
      { pathname: location.pathname, search: rest ? `?${rest}` : "", hash: location.hash },
      { replace: true, state: location.state },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);
  useEffect(() => {
    setPrefState(readKidsPref(uid));
    setPreviewRaw(readKidsPreview(uid));
  }, [uid]);
  // 같은 창의 다른 화면(설정에서 끄면 홈 · 메뉴도 바로)
  useEffect(() => {
    const sync = () => {
      setPrefState(readKidsPref(uid));
      setPreviewRaw(readKidsPreview(uid));
      setForce(captureKidsForce(""));
    };
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, [uid]);

  const age = kidsAgeOf((profile as { birth_date?: string | null } | null)?.birth_date ?? null);
  const staff = isStaffProfile(profile) || isManagerRole(role);
  const guardianOnly = isGuardianOnlyProfile(profile);
  // 「회원으로 보기」 중에는 role 이 member 라 진짜 역할(realRole)로 본다
  const canPreview = !!uid && (isStaffProfile(profile) || isManagerRole(realRole));
  const preview = canPreview && previewRaw;
  const input = { age, staff, guardianOnly, pref, force, preview };

  const setPref = useCallback(
    (p: KidsPref | null) => {
      if (!uid) return;
      saveKidsPref(uid, p);
      setPrefState(p);
      window.dispatchEvent(new Event(EVENT));
    },
    [uid],
  );
  const stopForce = useCallback(() => {
    clearKidsForce();
    setForce(null);
    window.dispatchEvent(new Event(EVENT));
  }, []);
  const setPreview = useCallback(
    (on: boolean) => {
      if (!uid) return;
      saveKidsPreview(uid, on);
      setPreviewRaw(on);
      clearKidsForce();
      setForce(null);
      window.dispatchEvent(new Event(EVENT));
    },
    [uid],
  );

  return {
    on: kidsModeOn(input),
    age,
    eligible: kidsEligible(input),
    forced: force,
    pref,
    setPref,
    stopForce,
    canPreview,
    preview,
    setPreview,
  };
}
