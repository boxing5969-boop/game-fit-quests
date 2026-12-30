import { createContext, useContext, useEffect, useState, useCallback, useRef, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { User, Session } from "@supabase/supabase-js";
import type { Tables, Enums } from "@/integrations/supabase/types";
import { translateAuthError } from "@/lib/errorMessages";
import { isIosApp } from "@/lib/iosApp";
import { isAppPayBranch } from "@/lib/branchPayment";
import { canViewAsMember as canViewAsMemberFor, effectiveRole, readViewAsMember, writeViewAsMember } from "@/lib/viewAsMember";
import { clearAuthSnapshot, readAuthSnapshot, saveAuthSnapshot } from "@/lib/authSnapshot";
import { dropStoredSession, hasStoredSession } from "@/lib/firstLoad";
import { takeHeld } from "@/lib/keepLogin";
import { onServerBack } from "@/lib/serverPause";
import { createUserDataGate, keepIfSame, type UserDataGate } from "@/lib/userDataGate";

type AppRole = Enums<"app_role">;

/** 같은 사람 정보(회원 · 역할 · 레벨)를 다시 받지 않는 시간 — 앱으로 돌아올 때 1분 안이면 건너뛴다 (문서 85) */
const USER_DATA_FRESH_MS = 60_000;

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: Tables<"profiles"> | null;
  /** 화면이 쓰는 역할 — 대표님이 '회원으로 보기'를 켜면 'member' (lib/viewAsMember) */
  role: AppRole | null;
  /** 진짜 역할 — '회원으로 보기' 스위치 · 띠 · 자동 편지 끄기에만 쓴다 */
  realRole: AppRole | null;
  /** 이 계정이 '회원으로 보기'를 쓸 수 있나 (전체관리자 · 관리자) */
  canViewAsMember: boolean;
  /** 지금 회원으로 보는 중인가 */
  viewAsMember: boolean;
  setViewAsMember: (on: boolean) => void;
  progress: Tables<"member_progress"> | null;
  loading: boolean;
  refreshProgress: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  signUp: (email: string, password: string, name: string, nickname: string, phoneNumber: string, branchName: string, isCoach?: boolean, birthDate?: string, captchaToken?: string) => Promise<{ error: Error | null }>;
  /** captchaToken: 사람 확인 토큰(Cloudflare Turnstile · useCaptcha · 문서 90) — 없으면 지금과 같다 */
  signIn: (email: string, password: string, captchaToken?: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  // 로그인해 둔 회원은 마지막으로 본 내 정보로 바로 그리고 뒤에서 새로 받는다 (2026-12-22 · 문서 96)
  const [snap] = useState(() => readAuthSnapshot());
  const [user, setUser] = useState<User | null>(() => (snap?.user as User | undefined) ?? null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Tables<"profiles"> | null>(() => (snap?.profile as Tables<"profiles"> | undefined) ?? null);
  const [role, setRole] = useState<AppRole | null>(() => (snap?.role as AppRole | undefined) ?? null);
  const [progress, setProgress] = useState<Tables<"member_progress"> | null>(() => (snap?.progress as Tables<"member_progress"> | undefined) ?? null);
  const [loading, setLoading] = useState(!snap);
  // 👀 회원으로 보기 (2026-10-21 대표님) — 이 기기 · 이 계정에만 저장
  const [viewAsMemberRaw, setViewAsMemberRaw] = useState(() => readViewAsMember((snap?.user as User | undefined)?.id));
  // 공용 QueryClient — 로그아웃 시 이전 사용자의 React Query 캐시를 비워
  // 공용 기기(짐 로비 등)에서 계정 간 데이터가 새는 것을 막는다.
  const queryClient = useQueryClient();
  // 로그인이 signOut() 밖에서 끝나거나(다른 탭 로그아웃 · 로그인 만료) 다른 사람으로 바뀌어도 앞사람 자료를 비운다 (2026-12-28 검수)
  const lastUidRef = useRef<string | null>((snap?.user as User | undefined)?.id ?? null);
  // 레벨 정보는 나중에 물은 답이 이긴다 — 여러 읽기를 한 번에 받으면(lib/rpcBatch) 먼저 물은 답이 늦게 오기도 해서,
  // 출석 뒤 새로 받은 XP · 연속일을 옛 답이 덮을 수 있었다 (2026-12-30 검수)
  const askedRef = useRef(0);
  const tookRef = useRef(0);
  const putProgress = useCallback((n: number, next: Tables<"member_progress">) => {
    if (n < tookRef.current) return;
    tookRef.current = n;
    setProgress((prev) => keepIfSame(prev, next));
  }, []);
  const dropPreviousUser = useCallback(
    (nextUid: string | null) => {
      const prev = lastUidRef.current;
      lastUidRef.current = nextUid;
      if (prev !== nextUid) tookRef.current = ++askedRef.current; // 앞사람 것으로 떠난 답은 모두 버린다
      if (!prev || prev === nextUid) return;
      queryClient.clear();
      setProfile(null);
      setRole(null);
      setProgress(null);
    },
    [queryClient],
  );

  const fetchUserData = useCallback(async (userId: string, isCurrent: () => boolean = () => true) => {
    const n = ++askedRef.current;
    const [profileRes, roleRes, progressRes] = await Promise.all([
      supabase.from("profiles").select("*").eq("user_id", userId).single(),
      supabase.from("user_roles").select("role").eq("user_id", userId).single(),
      supabase.from("member_progress").select("*").eq("user_id", userId).single(),
    ]);
    // 그사이 로그아웃 · 계정 바뀜 · 더 새 요청이 있으면 이 답은 버린다 (문서 85)
    if (!isCurrent()) return false;

    if (profileRes.data) {
      // 65-E: 153 다이어트 기능을 전체 회원에게 ON.
      //   DB 컬럼(diet_program_enabled)을 건드리지 않고 클라이언트에서 강제 true —
      //   Supabase 권한 이슈 회피. 모든 소비처(BottomNav / DietHubPage / MyPage 등)가
      //   profile.diet_program_enabled 를 읽으므로 여기 한 곳만 덮으면 전체 적용.
      const nextProfile = { ...profileRes.data, diet_program_enabled: true };
      setProfile((prev) => keepIfSame(prev, nextProfile));
    }
    if (roleRes.data) setRole(roleRes.data.role);
    if (progressRes.data) putProgress(n, progressRes.data);
    // 셋 다 와야 잘 받은 것 — 하나라도 못 읽었으면 조금 뒤 다시(「없음」은 답이다)
    const answered = (r: { data: unknown; error: { code?: string } | null }) => !!r.data || r.error?.code === "PGRST116";
    return !!profileRes.data && answered(roleRes) && answered(progressRes);
  }, [putProgress]);

  // 같은 사람 정보를 여러 번 받지 않게 — 앱 시작 때 두 번 · 앱으로 돌아올 때마다 · 토큰 새로 받을 때마다 받던 것 (2026-12-09 문서 85 2단계 ②)
  const gateRef = useRef<UserDataGate | null>(null);
  if (!gateRef.current) gateRef.current = createUserDataGate(fetchUserData, USER_DATA_FRESH_MS);

  const refreshProgress = useCallback(async () => {
    if (!user) return;
    const n = ++askedRef.current;
    const { data } = await supabase
      .from("member_progress")
      .select("*")
      .eq("user_id", user.id)
      .single();
    if (data) putProgress(n, data);
  }, [user, putProgress]);

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    await gateRef.current?.load(user.id, { force: true });
  }, [user]);

  useEffect(() => {
    const gate = gateRef.current!;
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        // 서버가 느려 토큰을 새로 못 받았을 뿐 이 기기 로그인은 남아 있다 — 로그인 화면으로 내보내지 않는다(다음 갱신 때 이어진다)
        if (!session && event !== "SIGNED_OUT" && snap && hasStoredSession()) return;
        if (event === "SIGNED_OUT") clearAuthSnapshot();
        if (session && takeHeld()) void queryClient.invalidateQueries(); // 새 로그인 표를 기다리느라 못 물은 것들
        setSession(session);
        const nextUser = session?.user ?? null;
        dropPreviousUser(nextUser?.id ?? null);
        setUser((prev) => keepIfSame(prev, nextUser));
        if (nextUser) {
          // 토큰만 새로 받은 때(TOKEN_REFRESHED)는 회원 정보가 그대로 — 이미 받은 사람이면 다시 받지 않는다.
          // 앱으로 돌아올 때 오는 SIGNED_IN(같은 사람)은 1분 안에 받았으면 건너뛴다. 내 계정 정보가 바뀐 때(USER_UPDATED)는 새로.
          if (!(event === "TOKEN_REFRESHED" && gate.knows(nextUser.id))) {
            const force = event === "USER_UPDATED";
            setTimeout(() => void gate.load(nextUser.id, { force }), 0);
          }
        } else {
          gate.reset();
          setProfile(null);
          setRole(null);
          setProgress(null);
        }
        setLoading(false);
      }
    );

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session && snap && hasStoredSession()) return;
      setSession(session);
      const nextUser = session?.user ?? null;
      dropPreviousUser(nextUser?.id ?? null);
      setUser((prev) => keepIfSame(prev, nextUser));
      if (nextUser) {
        void gate.load(nextUser.id);
      }
      setLoading(false);
    });

    // 서버가 멈췄다 돌아왔는데 아직 내 정보를 못 받았으면 다시
    const offBack = onServerBack(() => {
      const id = lastUidRef.current;
      if (id && !gate.knows(id)) void gate.load(id);
    });
    return () => {
      subscription.unsubscribe();
      offBack();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 새로 받은 내 정보를 다음 접속을 위해 남긴다 (승인된 회원만 · 로그아웃하면 지움)
  useEffect(() => {
    if (!user || !session || !profile || profile.user_id !== user.id) return;
    saveAuthSnapshot({ uid: user.id, profile, role, progress });
  }, [user, session, profile, role, progress]);

  // 계정이 바뀌면 그 계정의 '회원으로 보기' 상태를 읽는다 (로그아웃이면 꺼짐)
  const uid = user?.id ?? null;
  useEffect(() => {
    setViewAsMemberRaw(readViewAsMember(uid));
  }, [uid]);
  const canViewAsMember = canViewAsMemberFor(role);
  const viewAsMember = canViewAsMember && viewAsMemberRaw;
  const shownRole = effectiveRole(role, viewAsMember) as AppRole | null;
  const setViewAsMember = useCallback(
    (on: boolean) => {
      if (!uid) return;
      writeViewAsMember(uid, on);
      setViewAsMemberRaw(on);
      // 역할마다 다르게 읽는 목록(피드 개수 · 지점 범위 등)을 새로 읽는다
      void queryClient.invalidateQueries();
    },
    [uid, queryClient],
  );

  const signUp = async (email: string, password: string, name: string, nickname: string, phoneNumber: string, branchName: string, isCoach?: boolean, birthDate?: string, captchaToken?: string) => {
    // Check phone uniqueness first
    const { data: existing } = await supabase
      .from("profiles")
      .select("id")
      .eq("phone_number", phoneNumber)
      .maybeSingle();
    if (existing) {
      return { error: new Error("이미 등록된 전화번호입니다. 한 번호당 하나의 계정만 가능합니다.") };
    }

    const { error, data } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { name, nickname, phone_number: phoneNumber, branch_name: branchName, is_coach_request: isCoach || false, birth_date: birthDate || null },
        emailRedirectTo: window.location.origin,
        captchaToken,
      },
    });
    if (error) {
      // 도메인 특화 안내가 더 정확한 케이스만 명시 매핑, 그 외는
      // translateAuthError 로 일괄 한국어화 (영어 원문 노출 방지).
      if (error.message.includes("duplicate key") || error.message.includes("phone_number")) {
        return { error: new Error("이미 등록된 전화번호입니다. 한 번호당 하나의 계정만 가능합니다.") };
      }
      if (error.message.includes("Database error")) {
        return { error: new Error("가입 처리 중 오류가 발생했습니다. 전화번호나 아이디가 이미 사용 중일 수 있습니다.") };
      }
      return { error: new Error(translateAuthError(error)) };
    }

    // Always sign out after signup — all new members need manager approval before login
    if (data.user) {
      await supabase.auth.signOut();
      gateRef.current?.reset();
      setUser(null);
      setSession(null);
      setProfile(null);
      setRole(null);
      setProgress(null);
    }

    return { error: null };
  };

  const signIn = async (email: string, password: string, captchaToken?: string) => {
    const { error, data } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } });
    
    if (error) {
      return { error: new Error(translateAuthError(error)) };
    }
    if (data.user) {
      // Check if user has a pending coach request — block login
      // 승인 여부와 함께 한 번에 묻는다 — 차례로 기다리지 않게 (2026-12-22 · 문서 96)
      const [{ data: pendingReq }, { data: profileData }] = await Promise.all([
        supabase.from("coach_requests").select("status").eq("user_id", data.user.id).eq("status", "pending").maybeSingle(),
        supabase.from("profiles").select("is_approved, branch_name").eq("user_id", data.user.id).single(),
      ]);
      if (pendingReq) {
        await supabase.auth.signOut();
        return { error: new Error("관장님 가입 승인 대기 중입니다. 관리자 승인 후 로그인 가능합니다.") };
      }

      // Check if member is approved by branch manager
      // 앱 결제 지점(선릉역점)은 승인 대기 화면까지 들여보낸다 — 거기서 이어서 결제하면 바로 승인된다. 소셜 로그인은 원래 그랬다 (2026-12-31)
      if (profileData && !profileData.is_approved && !isAppPayBranch(profileData.branch_name)) {
        await supabase.auth.signOut();
        return { error: new Error("가입 승인 대기 중입니다. 관장님이 승인하면 로그인할 수 있습니다.") };
      }
    }

    return { error: null };
  };

  const signOut = async () => {
    // 아이폰 앱: 로그아웃 전에(아직 로그인 상태일 때) 이 기기 알림을 서버에서도 끈다 — 다음 사람에게 앞사람 알림이 가지 않게.
    // 웹은 브라우저 구독을 지우면 끝나지만, 애플 기기 토큰은 그대로 살아 있다 (2026-10-19)
    if (isIosApp()) {
      await import("@/lib/pushClient").then((m) => m.disablePush()).catch(() => false);
      // 확언 위젯(잠금화면 · 홈)의 열쇠도 지운다 — 다음 사람에게 앞사람 확언이 보이지 않게 (2026-12-06)
      await import("@/lib/affirmWidget").then((m) => m.clearAffirmWidget()).catch(() => undefined);
    }
    clearAuthSnapshot();
    await supabase.auth.signOut();
    if (hasStoredSession()) {
      // 새 로그인 표를 못 받는 동안의 로그아웃 — 그대로 두면 다시 켤 때 앞사람으로 들어간다 (2026-12-31 검수)
      dropStoredSession();
      void import("@/lib/pushClient").then((m) => m.forgetPushOnThisDevice()).catch(() => undefined); // SIGNED_OUT 이 오지 않는다
    }
    gateRef.current?.reset();
    setUser(null);
    setSession(null);
    setProfile(null);
    setRole(null);
    setProgress(null);
    // 이전 사용자의 캐시 전부 제거 — 재로그인 시 staleTime 안에 이전
    // 사용자 데이터가 노출되는 크로스-유저 캐시 누수 방지.
    queryClient.clear();
  };

  return (
    <AuthContext.Provider
      value={{
        user, session, profile, role: shownRole, realRole: role, canViewAsMember, viewAsMember, setViewAsMember,
        progress, loading, refreshProgress, refreshProfile, signUp, signIn, signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
