/**
 * 👦 키즈 모드 — 지금 이 회원에게 키즈 화면을 보여 줄지 (src/lib/kids153.ts · 문서 89).
 * 홈 · 전체 메뉴 · 설정이 같은 답을 쓰도록 한 곳에서. 서버를 부르지 않는다(생년월일은 로그인 때 받은 profile).
 */
import { useCallback, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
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
  saveKidsPref,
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
}

export function useKidsMode(): KidsMode {
  const { user, profile, role } = useAuth();
  const { search } = useLocation();
  const uid = user?.id ?? null;
  const [force, setForce] = useState<KidsPref | null>(() => captureKidsForce(search));
  const [pref, setPrefState] = useState<KidsPref | null>(() => readKidsPref(uid));

  useEffect(() => setForce(captureKidsForce(search)), [search]);
  useEffect(() => setPrefState(readKidsPref(uid)), [uid]);
  // 같은 창의 다른 화면(설정에서 끄면 홈 · 메뉴도 바로)
  useEffect(() => {
    const sync = () => {
      setPrefState(readKidsPref(uid));
      setForce(captureKidsForce(""));
    };
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, [uid]);

  const age = kidsAgeOf((profile as { birth_date?: string | null } | null)?.birth_date ?? null);
  const staff = isStaffProfile(profile) || isManagerRole(role);
  const guardianOnly = isGuardianOnlyProfile(profile);
  const input = { age, staff, guardianOnly, pref, force };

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

  return { on: kidsModeOn(input), age, eligible: kidsEligible(input), forced: force, pref, setPref, stopForce };
}
