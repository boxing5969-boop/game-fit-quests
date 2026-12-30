import { useState, useRef, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { isVisibleBranch } from "@/lib/branchVisibility";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import LoginErrorModal, { classifyLoginError } from "@/components/LoginErrorModal";
import { LOGIN_LOCK_MS, clearLoginFails, loginLockLeftMs, loginLockText, recordLoginFail } from "@/lib/loginGuard";
import { useCaptcha } from "@/hooks/useCaptcha";
import { Fingerprint, HeartHandshake } from "lucide-react";
import { GUARDIAN_SELF_PATH } from "@/lib/guardian";
import { canUsePasskey, signInWithPasskey } from "@/lib/passkey";
import { isCaptchaError, translateAuthError } from "@/lib/errorMessages";
import { peekPostLoginPath } from "@/lib/postLoginRedirect";
import MyBoxerWordmark from "@/components/brand/MyBoxerWordmark";
import InstallAppButton from "@/components/install/InstallAppButton";
import { isIosApp, loadIosAppNative } from "@/lib/iosApp";
import { clearLinkTicket, hasLoggedInBefore } from "@/lib/memberEntry";
import MemberLookup from "@/components/onboarding/MemberLookup";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Tab = "login" | "member" | "coach";

const useBranches = () =>
  useQuery({
    queryKey: ["branches"],
    queryFn: async () => {
      const { data, error } = await supabase.from("branches").select("*").order("name");
      if (error) throw error;
      return data;
    },
  });

// ─── Signature Pad ────
const SignaturePad = ({ onSignatureChange }: { onSignatureChange: (data: string | null) => void }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);

  const getPos = (e: React.TouchEvent | React.MouseEvent) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    if ("touches" in e) {
      return { x: e.touches[0].clientX - rect.left, y: e.touches[0].clientY - rect.top };
    }
    return { x: (e as React.MouseEvent).clientX - rect.left, y: (e as React.MouseEvent).clientY - rect.top };
  };

  const startDraw = (e: React.TouchEvent | React.MouseEvent) => {
    e.preventDefault();
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const { x, y } = getPos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
  };

  const draw = (e: React.TouchEvent | React.MouseEvent) => {
    if (!isDrawing) return;
    e.preventDefault();
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const { x, y } = getPos(e);
    ctx.lineTo(x, y);
    ctx.strokeStyle = "hsl(var(--foreground))";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.stroke();
    setHasDrawn(true);
  };

  const endDraw = () => {
    setIsDrawing(false);
    if (hasDrawn && canvasRef.current) {
      onSignatureChange(canvasRef.current.toDataURL("image/png"));
    }
  };

  const clear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
    onSignatureChange(null);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = canvas.offsetWidth * 2;
    canvas.height = canvas.offsetHeight * 2;
    const ctx = canvas.getContext("2d");
    if (ctx) ctx.scale(2, 2);
  }, []);

  return (
    <div className="space-y-2">
      <canvas
        ref={canvasRef}
        className="h-28 w-full rounded-xl border border-border bg-card touch-none cursor-crosshair"
        onMouseDown={startDraw}
        onMouseMove={draw}
        onMouseUp={endDraw}
        onMouseLeave={endDraw}
        onTouchStart={startDraw}
        onTouchMove={draw}
        onTouchEnd={endDraw}
      />
      {hasDrawn && (
        <button type="button" onClick={clear} className="text-label text-muted-foreground hover:text-foreground transition-colors">
          서명 지우기
        </button>
      )}
    </div>
  );
};

// ─── Privacy Modal ────
const PrivacyConsentModal = ({ onAccept, onClose }: { onAccept: (sig: string) => void; onClose: () => void }) => {
  const [signature, setSignature] = useState<string | null>(null);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
      <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-elev-3">
        <h2 className="mb-4 text-heading font-bold text-foreground">📋 개인정보 수집·이용 동의</h2>
        <div className="mb-4 max-h-48 overflow-y-auto rounded-xl bg-muted/50 p-4 text-body leading-relaxed text-muted-foreground">
          <p className="mb-2 font-semibold text-foreground">1. 수집 항목</p>
          <p className="mb-3">이름, 닉네임, 아이디, 전화번호, 소속 지점</p>
          <p className="mb-2 font-semibold text-foreground">2. 수집 목적</p>
          <p className="mb-3">서비스 제공, 회원 관리, 레벨/랭킹 운영, 본인 확인</p>
          <p className="mb-2 font-semibold text-foreground">3. 보유 기간</p>
          <p className="mb-3">회원 탈퇴 시까지 보유하며, 탈퇴 후 즉시 파기합니다.</p>
          <p className="mb-2 font-semibold text-foreground">4. 동의 거부 권리</p>
          <p>동의를 거부할 수 있으나, 이 경우 회원가입이 제한됩니다.</p>
        </div>

        <p className="mb-2 text-body font-medium text-foreground">아래에 서명해주세요</p>
        <SignaturePad onSignatureChange={setSignature} />

        <div className="mt-4 flex gap-3">
          <button type="button" onClick={onClose} className="flex-1 rounded-xl border border-border py-3 text-body font-medium text-muted-foreground transition-all active:scale-[0.98]">
            취소
          </button>
          <button
            type="button"
            onClick={() => signature && onAccept(signature)}
            disabled={!signature}
            className="flex-1 rounded-xl bg-primary py-3 text-body font-bold text-primary-foreground shadow-glow-soft hover:shadow-glow-primary transition-all active:scale-[0.98] disabled:opacity-50"
          >
            동의 및 서명 완료
          </button>
        </div>
      </div>
    </div>
  );
};

// ─── Main LoginPage ────
const LoginPage = () => {
  const [tab, setTab] = useState<Tab>("login");
  // 첫 사용 순서 (2026-11-22): 처음 오는 기기는 「153복싱짐에 다니고 계세요?」부터.
  //   이 기기에서 로그인한 적이 있거나 ?login=1 이면 로그인 화면부터(markLoggedIn · src/lib/memberEntry.ts).
  const [entry, setEntry] = useState<"ask" | "member" | "login">(() => {
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("login") === "1") return "login";
    return hasLoggedInBefore() ? "login" : "ask";
  });
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [name, setName] = useState("");
  const [nickname, setNickname] = useState("");
  const [phone, setPhone] = useState("");
  const [branch, setBranch] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [signatureData, setSignatureData] = useState<string | null>(null);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [forgotUsername, setForgotUsername] = useState("");
  const [forgotName, setForgotName] = useState("");
  const [forgotPhone, setForgotPhone] = useState("");
  const [forgotBirthDate, setForgotBirthDate] = useState("");
  const [forgotNewPassword, setForgotNewPassword] = useState("");
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotStep, setForgotStep] = useState<"verify" | "success">("verify");
  const [forgotError, setForgotError] = useState("");
  const [showFindId, setShowFindId] = useState(false);
  const [findName, setFindName] = useState("");
  const [findPhone, setFindPhone] = useState("");
  const [findBirth, setFindBirth] = useState("");
  const [findLoading, setFindLoading] = useState(false);
  const [findError, setFindError] = useState("");
  const [findResults, setFindResults] = useState<Array<{ type: string; username?: string; provider?: string; email?: string }> | null>(null);
  const [error, setError] = useState("");
  const [loginErrorType, setLoginErrorType] = useState<ReturnType<typeof classifyLoginError> | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  // 지문·얼굴 로그인 — 지원하는 기기·주소에서만 버튼을 띄운다.
  const [passkeyReady, setPasskeyReady] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [signUpSuccess, setSignUpSuccess] = useState(false);
  const { signIn, signUp } = useAuth();
  // 🔒 사람 확인(Cloudflare Turnstile) — 사이트 키가 있을 때만 켜진다 · 비밀번호 로그인 · 가입에 토큰 (문서 90)
  const captcha = useCaptcha();
  const navigate = useNavigate();
  const { data: allBranches } = useBranches();
  // 꺼진 지점(설정 > 지점 관리)은 고를 수 없다 — 2026-10-15 선릉역점만
  const branches = (allBranches ?? []).filter((b) => isVisibleBranch(b as { is_visible?: boolean }));

  // 이 기기·이 주소에서 지문/얼굴 로그인이 되는지 확인 후에만 버튼을 띄운다.
  useEffect(() => {
    let alive = true;
    canUsePasskey().then((ok) => { if (alive) setPasskeyReady(ok); });
    return () => { alive = false; };
  }, []);

  const isSignUp = tab === "member" || tab === "coach";

  // 카카오로 시작 — 로그인 화면 버튼 · 「기록을 찾았어요」의 「카카오로 이어받기」가 같이 쓴다.
  const startKakao = async () => {
    setIsLoading(true);
    try {
      // 아이폰 앱: 앱 속 화면 대신 안전한 로그인 창으로 (src/lib/iosAppNative.ts)
      if (isIosApp()) {
        const err = await (await loadIosAppNative()).signInWithOAuthInApp("kakao", "profile_nickname");
        if (err) { setError("카카오 로그인에 실패했습니다. " + err); toast.error("카카오 로그인에 실패했어요"); }
        return;
      }
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "kakao",
        // 비즈 앱 아님 → account_email 요청 시 KOE205. 닉네임만 요청.
        options: { redirectTo: window.location.origin, scopes: "profile_nickname" },
      });
      if (error) {
        setError("카카오 로그인에 실패했습니다. " + (error.message ?? ""));
        toast.error("카카오 로그인에 실패했어요");
      }
    } catch {
      setError("카카오 로그인에 실패했습니다.");
      toast.error("카카오 로그인에 실패했어요");
    } finally {
      setIsLoading(false);
    }
  };

  const toFakeEmail = (id: string) => `${id.toLowerCase().trim()}@153rankup.app`;

  const formatPhone = (val: string) => {
    const digits = val.replace(/\D/g, "").slice(0, 11);
    if (digits.length <= 3) return digits;
    if (digits.length <= 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
    return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
  };

  const resetForm = () => {
    setUsername(""); setPassword(""); setConfirmPassword(""); setName(""); setNickname("");
    setPhone(""); setBranch(""); setBirthDate(""); setSignatureData(null); setError(""); setSignUpSuccess(false);
    setLoginErrorType(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!isSignUp) {
      if (!username.trim()) { setError("아이디를 입력해주세요"); return; }
      // 🔒 같은 아이디로 비밀번호를 5번 틀리면 이 기기에서 5분 쉬기 (보안 5가지 ② · 문서 90 · lib/loginGuard)
      const lockLeft = loginLockLeftMs(username);
      if (lockLeft > 0) {
        setLoginErrorType(null);
        setError(loginLockText(lockLeft));
        return;
      }
      setIsLoading(true);
      try {
        // 원래 가려던 곳은 로그인 전에 잡아 둔다 — 로그인되는 순간 그 화면이 먼저 떠서 적어 둔 주소를 지우고, 여기서 홈으로 보내 버렸다 (2026-12-31)
        const next = peekPostLoginPath() ?? "/home";
        const { error } = await signIn(toFakeEmail(username), password, await captcha.take());
        if (error) {
          // 사람 확인이 안 끝났다 — 비밀번호 틀림으로 세지 않고 창도 띄우지 않는다
          if (isCaptchaError(error)) {
            setLoginErrorType(null);
            setError(`${error.message} 계속 안 되면 카카오로 로그인해 주세요.`);
            return;
          }
          // classifyLoginError 는 영어 키워드로 타입 판정 — 원문으로 분류 유지
          const errorType = classifyLoginError(error.message);
          // 아이디 · 비밀번호가 틀린 경우만 센다(네트워크 오류 · 승인 대기는 빼고)
          const fail = errorType === "invalid_credentials" ? recordLoginFail(username) : null;
          if (fail?.locked) {
            setLoginErrorType(null);
            setError(loginLockText(LOGIN_LOCK_MS));
            return;
          }
          setLoginErrorType(errorType);
          // 회원에게 노출되는 메시지는 한국어로 변환
          // 2026-11-23 보안 점검 ②: 체육관 회원 계정은 이제 「아이디·비밀번호 = 전화번호」로 들어갈 수 없다 →
          //   번호로 로그인하다 막힌 회원에게 「내 기록 찾기」를 알려 준다.
          const phoneLikeId = /^0\d{9,10}$/.test(username.trim().replace(/-/g, ""));
          const leftNote = fail && fail.left <= 2 ? ` ${fail.left}번 더 틀리면 5분 동안 로그인을 쉬어요.` : "";
          setError(
            (phoneLikeId
              ? `${translateAuthError(error)} 체육관에 다니는데 앱이 처음이시면 아래 「체육관에 다니고 계세요? 내 기록 찾기」로 이어받아 주세요.`
              : translateAuthError(error)) + leftNote,
          );
          return;
        }
        clearLoginFails(username);
        navigate(next);
      } finally { setIsLoading(false); }
      return;
    }

    // Signup validations
    if (!username.trim()) { setError("아이디를 입력해주세요"); return; }
    if (/[^a-zA-Z0-9_]/.test(username.trim())) { setError("아이디는 영문, 숫자, 밑줄(_)만 사용 가능합니다"); return; }
    if (username.trim().length < 4) { setError("아이디는 4자 이상이어야 합니다"); return; }
    if (/^0\d{9,10}$/.test(username.trim())) { setError("전화번호는 아이디로 쓸 수 없어요. 다른 아이디를 정해 주세요."); return; }
    if (password !== confirmPassword) { setError("비밀번호가 일치하지 않습니다"); return; }
    if (password.length < 6) { setError("비밀번호는 6자 이상이어야 합니다"); return; }
    const rawPhone = phone.replace(/-/g, "");
    if (rawPhone.length < 10) { setError("올바른 전화번호를 입력해주세요"); return; }
    if (!branch) { setError("소속 체육관을 선택해주세요"); return; }
    if (!signatureData) { setShowPrivacy(true); return; }

    // Proceed with signup
    setIsLoading(true);
    try {
      const { error } = await signUp(toFakeEmail(username), password, name, nickname, rawPhone, branch, tab === "coach", birthDate, await captcha.take());
      if (error) { setError(translateAuthError(error)); return; }
      setSignUpSuccess(true);
      toast.success(tab === "coach" ? "가입 완료! 관리자 승인을 기다려주세요" : "가입 완료! 관장님 승인을 기다려주세요 🥊");
    } finally { setIsLoading(false); }
  };

  const handlePrivacyAccept = (sig: string) => {
    setSignatureData(sig);
    setShowPrivacy(false);
  };

  const handleForgotPassword = async () => {
    setForgotError("");
    if (!forgotUsername.trim() || !forgotName.trim() || !forgotPhone.trim()) {
      setForgotError("아이디, 이름, 전화번호를 모두 입력해주세요");
      return;
    }
    if (forgotNewPassword.length < 6) {
      setForgotError("새 비밀번호는 6자 이상이어야 합니다");
      return;
    }
    if (forgotNewPassword !== forgotConfirmPassword) {
      setForgotError("비밀번호가 일치하지 않습니다");
      return;
    }
    setForgotLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("verify-identity-reset", {
        body: {
          username: forgotUsername.trim(),
          name: forgotName.trim(),
          phone: forgotPhone.trim(),
          birthDate: forgotBirthDate.trim() || null,
          newPassword: forgotNewPassword,
        },
      });
      if (error) throw error;
      if (data?.error) {
        setForgotError(data.error);
        return;
      }
      setForgotStep("success");
    } catch (err: any) {
      setForgotError("처리 중 오류가 발생했습니다. 다시 시도해주세요.");
    } finally {
      setForgotLoading(false);
    }
  };

  const handleFindId = async () => {
    setFindError("");
    if (!findName.trim() || !findPhone.trim()) {
      setFindError("이름과 전화번호를 입력해주세요");
      return;
    }
    setFindLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("find-username", {
        body: { name: findName.trim(), phone: findPhone.trim(), birthDate: findBirth.trim() || null },
      });
      if (error) throw error;
      if (data?.error) { setFindError(data.error); return; }
      setFindResults(data?.accounts ?? []);
    } catch (err) {
      setFindError("처리 중 오류가 발생했습니다. 다시 시도해주세요.");
    } finally {
      setFindLoading(false);
    }
  };

  const closeFindId = () => {
    setShowFindId(false);
    setFindName(""); setFindPhone(""); setFindBirth("");
    setFindError(""); setFindResults(null);
  };

  if (signUpSuccess) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center px-6">
        <div className="animate-bounce-in text-center">
          <div className="mx-auto mb-4 flex h-24 w-24 items-center justify-center rounded-3xl bg-primary/20 text-display">✅</div>
          <h1 className="mb-2 text-title text-foreground">가입이 완료되었습니다!</h1>
          <p className="mb-6 text-muted-foreground">
            {tab === "coach" ? (
              <>관리자 승인 후 로그인할 수 있습니다.<br />승인 완료 시 알림을 받으실 수 있습니다.</>
            ) : (
              <>관장님이 가입을 승인하면 로그인할 수 있습니다.<br />승인까지 잠시 기다려주세요.</>
            )}
          </p>
          {tab === "coach" && (
            <div className="mb-6 rounded-xl border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-body text-amber-700">
              관장님 권한은 관리자 승인 후 부여됩니다.
            </div>
          )}
          <button
            onClick={() => { setTab("login"); resetForm(); }}
            className="rounded-xl bg-primary px-8 py-3 text-body font-bold text-primary-foreground shadow-glow-soft hover:shadow-glow-primary transition-all active:scale-[0.98]"
          >
            로그인으로 돌아가기
          </button>
        </div>
      </div>
    );
  }

  const inputClass = "w-full rounded-xl border border-border bg-card px-4 py-3.5 text-body text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all";

  // 첫 질문 · 기록 찾기 (2026-11-22 대표님 「기존 가입된 회원인지 먼저 묻고 정보를 먼저 받을 수 있는 순서로」)
  if (entry !== "login") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center px-6 py-8">
        <div className="mb-6 animate-bounce-in text-center">
          <MyBoxerWordmark size="md" align="center" tone="light" className="mx-auto" />
        </div>
        {entry === "member" ? (
          <MemberLookup
            onBack={() => { clearLinkTicket(); setEntry("ask"); }}
            onLogin={() => { clearLinkTicket(); setEntry("login"); }}
            onKakao={startKakao}
            kakaoBusy={isLoading}
          />
        ) : (
          <div className="w-full max-w-sm animate-slide-up">
            <h1 className="text-center text-title font-bold text-foreground">153복싱짐에<br />다니고 계세요?</h1>
            <p className="mt-2 text-center text-body text-muted-foreground">다니고 계시면 레벨 · 출석 기록을 그대로 이어받아요</p>
            <button
              type="button"
              onClick={() => setEntry("member")}
              className="mt-7 w-full rounded-2xl bg-primary py-5 text-heading font-bold text-primary-foreground shadow-glow-soft transition-all active:scale-[0.98]"
            >
              네, 다니고 있어요
            </button>
            <button
              type="button"
              onClick={() => navigate("/signup")}
              className="mt-3 w-full rounded-2xl border border-border bg-card py-5 text-heading font-bold text-foreground transition-all active:scale-[0.98]"
            >
              아니요, 처음이에요
            </button>
            {/* 2026-11-30 대표님 「어머니이면 어머니 가입할수있수 하자 · 자녀 연동」 — 보호자 직접 가입(카카오 → 아이 이름 · 번호로 연결 요청) */}
            <button
              type="button"
              onClick={() => navigate(GUARDIAN_SELF_PATH)}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-border bg-card py-4 text-body font-bold text-foreground transition-all active:scale-[0.98]"
            >
              <HeartHandshake className="h-5 w-5 text-primary" aria-hidden="true" />
              자녀가 다니고 있어요 · 엄마 · 아빠
            </button>
            {/* 2026-12-12 네이버 예약으로 결제한 손님 (문서 87) — 안내 문구 링크(myboxer153.com/naver)를 못 누른 분도 여기서 */}
            <button
              type="button"
              onClick={() => navigate("/naver")}
              className="mt-3 w-full rounded-2xl border border-border bg-card py-4 text-body font-bold text-foreground transition-all active:scale-[0.98]"
            >
              네이버로 결제했어요
            </button>
            <button
              type="button"
              onClick={() => { setTab("login"); setEntry("login"); }}
              className="mt-6 w-full py-2 text-center text-body font-semibold text-primary"
            >
              이미 앱을 쓰고 있어요 · 로그인
            </button>
            <button
              type="button"
              onClick={() => { setTab("coach"); setEntry("login"); }}
              className="mt-1 w-full py-2 text-center text-label text-muted-foreground"
            >
              코치 · 관장님이세요?
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 py-8">
      {/* Logo — CSS 워드마크 (PNG 의존 0). 밝은 바탕이라 빛 번짐 없는 light (2026-10-20 대표님: QR 찍었을 때 또렷하지 않다) */}
      <div className="mb-5 animate-bounce-in text-center">
        <MyBoxerWordmark size="md" align="center" tone="light" className="mx-auto" />
        <p className="mt-3 text-label text-muted-foreground">
          153복싱짐 회원을 위한 복싱 성장 퀘스트 앱
        </p>
      </div>

      {/* PWA 설치 버튼 — Android 는 native prompt, iOS Safari 는 안내 모달 자동 노출.
          이미 설치(standalone) 됐거나 in-app webview 면 자동 숨김. */}
      <div className="mb-4 w-full max-w-sm">
        <InstallAppButton label="📱 앱으로 설치하기 (1초)" />
      </div>

      {/* Tab */}
      <div className="mb-4 flex w-full max-w-sm gap-1 rounded-xl bg-muted p-1">
        {([["login", "로그인"], ["coach", "관장님 가입"]] as [Tab, string][]).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => { setTab(key); setError(""); }}
            className={`flex-1 rounded-lg py-2.5 text-body font-medium transition-all ${
              tab === key ? "bg-card text-foreground shadow-elev-1" : "text-muted-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="w-full max-w-sm space-y-3 animate-slide-up">
        {isSignUp && (
          <>
            <div>
              <label className="mb-1 block text-body font-medium text-muted-foreground">이름</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="실명을 입력하세요" required className={inputClass} />
            </div>
            <div>
              <label className="mb-1 block text-body font-medium text-muted-foreground">닉네임</label>
              <input type="text" value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="링 위의 이름을 정하세요" required className={inputClass} />
            </div>
            <div>
              <label className="mb-1 block text-body font-medium text-muted-foreground">전화번호</label>
              <input type="tel" value={phone} onChange={(e) => setPhone(formatPhone(e.target.value))} placeholder="010-0000-0000" required className={inputClass} />
              <p className="mt-0.5 text-label text-muted-foreground">한 번호당 하나의 계정만 가능합니다</p>
            </div>
            <div>
              <label className="mb-1 block text-body font-medium text-muted-foreground">소속 체육관</label>
              {branches && branches.length > 0 ? (
                <Select value={branch} onValueChange={setBranch}>
                  <SelectTrigger className="rounded-xl">
                    <SelectValue placeholder="체육관을 선택하세요" />
                  </SelectTrigger>
                  <SelectContent>
                    {branches.map((b) => (
                      <SelectItem key={b.id} value={b.name}>{b.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <p className="rounded-xl border border-dashed border-border p-3 text-center text-body text-muted-foreground">등록된 체육관이 없습니다</p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-body font-medium text-muted-foreground">생년월일</label>
              <input type="text" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} placeholder="예: 19990315" required className={inputClass} maxLength={8} inputMode="numeric" />
              <p className="mt-0.5 text-label text-muted-foreground">비밀번호 분실 시 본인확인에 사용됩니다</p>
            </div>
          </>
        )}

        {/* 2026-10-10 대표님: "로그인은 카카오 버튼 하나를 크게" — 로그인 탭 맨 위에 큰 카카오 버튼.
            기존 회원(아이디/비밀번호)은 아래 폼 그대로. */}
        {!isSignUp && tab === "login" && (
          <>
            {/* 2026-10-14 대표님: "기존 회원님들이 처음 가입할 때 몰라서 나에게 물어본다 — 복싱짐 회원님은 카카오로 로그인하기 안내"
                카카오 첫 로그인 → '회원 등록 확인' 창에서 이름 · 전화번호 · 생년월일로 기록을 찾으면 기존 계정(레벨·출석)이 합쳐진다
                (2026-11-23 보안 점검: 번호만으로는 합치지 않는다)
                (LinkAccountPrompt · link-imported-by-phone). 이미 아이디로 쓰는 회원은 연동이 막히므로 아이디 로그인 그대로. */}
            <section
              aria-labelledby="gym-member-kakao-guide"
              className="rounded-2xl border border-primary/30 bg-card p-4 shadow-elev-1"
            >
              <p id="gym-member-kakao-guide" className="text-body font-black text-foreground">
                🥊 153복싱짐 회원님이세요?
              </p>
              <p className="mt-0.5 text-label leading-relaxed text-muted-foreground">
                따로 가입하지 마시고 <b className="text-foreground">카카오로 시작하기</b>만 누르세요
              </p>
              <ol className="mt-3 space-y-1.5">
                {["아래 노란 '카카오로 시작하기' 누르기", "체육관에 등록한 이름 · 전화번호 · 생년월일로 내 기록 찾기", "끝! 레벨·출석 기록이 그대로 이어져요"].map((step, i) => (
                  <li key={step} className="flex items-center gap-2.5 text-label font-semibold text-foreground">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-micro font-black text-primary-foreground">
                      {i + 1}
                    </span>
                    {step}
                  </li>
                ))}
              </ol>
              <p className="mt-2.5 text-label leading-relaxed text-muted-foreground">
                이미 아이디로 쓰고 계시면 아래 아이디 로그인을 그대로 쓰세요
              </p>
            </section>
            <button
              type="button"
              disabled={isLoading}
              onClick={() => void startKakao()}
              className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-[#FEE500] py-4 text-body font-bold text-black shadow-elev-1 transition-all hover:brightness-95 active:scale-[0.98] disabled:opacity-50"
            >
              <svg className="h-6 w-6" viewBox="0 0 24 24" fill="#000000">
                <path d="M12 3C6.48 3 2 6.58 2 11c0 2.85 1.86 5.35 4.66 6.77-.2.74-.74 2.7-.85 3.12-.13.52.19.51.4.37.16-.11 2.6-1.77 3.66-2.49.69.1 1.4.15 2.13.15 5.52 0 10-3.58 10-8S17.52 3 12 3z"/>
              </svg>
              카카오로 시작하기
            </button>
            <div className="relative my-4">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center text-label">
                <span className="bg-background px-3 text-muted-foreground">또는 아이디로 로그인</span>
              </div>
            </div>
          </>
        )}

        <div>
          <label className="mb-1 block text-body font-medium text-muted-foreground">아이디</label>
          <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} placeholder={isSignUp ? "영문, 숫자 4자 이상" : "아이디 입력"} required className={inputClass} autoCapitalize="none" autoCorrect="off" />
        </div>
        <div>
          <label className="mb-1 block text-body font-medium text-muted-foreground">비밀번호</label>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="비밀번호 입력" required minLength={6} className={inputClass} />
        </div>
        {isSignUp && (
          <div>
            <label className="mb-1 block text-body font-medium text-muted-foreground">비밀번호 확인</label>
            <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="비밀번호를 다시 입력하세요" required className={inputClass} />
          </div>
        )}

        {/* Privacy consent status */}
        {isSignUp && (
          <div
            onClick={() => setShowPrivacy(true)}
            className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 transition-all ${
              signatureData
                ? "border-green-500/30 bg-green-500/10"
                : "border-border bg-card hover:border-primary/30"
            }`}
          >
            <span className="text-heading">{signatureData ? "✅" : "📋"}</span>
            <div className="flex-1">
              <p className="text-body font-medium text-foreground">개인정보 수집·이용 동의</p>
              <p className="text-label text-muted-foreground">
                {signatureData ? "동의 및 서명 완료" : "터치하여 동의서 확인 및 서명"}
              </p>
            </div>
          </div>
        )}

        {tab === "coach" && (
          <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-body text-amber-700">
            ⚠️ 관장님 가입은 관리자 승인 후 코치 권한이 부여됩니다.
          </div>
        )}

        {/* 🔒 사람 확인(Cloudflare Turnstile) — 보통은 안 보이고 확인이 필요할 때만 체크 칸이 뜬다 · 사이트 키 없으면 비어 있음 (문서 90) */}
        {captcha.on && <div ref={captcha.ref} className="flex justify-center" style={captcha.needsTap ? undefined : { marginTop: 0 }} />}

        {error && (
          <div className="rounded-xl bg-destructive/10 px-4 py-3 text-body text-destructive">{error}</div>
        )}

        <button
          type="submit"
          disabled={isLoading}
          className="w-full rounded-xl bg-primary py-4 text-heading font-bold text-primary-foreground shadow-glow-primary transition-all active:scale-[0.98] hover:shadow-glow-primary disabled:opacity-50"
        >
          {isLoading
            ? "처리 중..."
            : isSignUp
              ? tab === "coach"
                ? "관장님 가입"
                : "회원가입"
              : "로그인"}
        </button>

        {tab === "login" && (
          <>
            <button
              type="button"
              onClick={() => navigate("/signup")}
              className="w-full rounded-xl border border-primary/40 bg-primary/5 py-3.5 text-body font-bold text-primary transition-all active:scale-[0.98]"
            >
              🥊 처음 오셨나요? 신규 회원 가입 신청
            </button>
            {/* 2026-11-22: 다니는 회원이 앱을 처음 쓰면 정보부터 넣어 기록을 찾는다 (첫 질문 화면과 같은 길) */}
            <button
              type="button"
              onClick={() => { setError(""); setEntry("member"); }}
              className="w-full py-1.5 text-center text-body font-semibold text-primary"
            >
              체육관에 다니고 계세요? 내 기록 찾기
            </button>
            <div className="relative my-4">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center text-label">
                <span className="bg-background px-3 text-muted-foreground">또는</span>
              </div>
            </div>

            {/* 지문·얼굴 로그인 — 아이디도 비밀번호도 필요 없다. 지원 기기에서만 보인다. */}
            {passkeyReady && (
              <button
                type="button"
                disabled={passkeyBusy || isLoading}
                onClick={async () => {
                  setPasskeyBusy(true);
                  const next = peekPostLoginPath() ?? "/home";
                  const err = await signInWithPasskey();
                  setPasskeyBusy(false);
                  if (err) { setError(err); return; }
                  navigate(next);
                }}
                className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl border border-primary/40 bg-primary/10 py-3 text-body font-bold text-foreground transition-all hover:bg-primary/15 active:scale-[0.98] disabled:opacity-50"
              >
                <Fingerprint className="h-5 w-5 text-primary" />
                {passkeyBusy ? "확인 중…" : "지문 · 얼굴로 로그인"}
              </button>
            )}

            <div className="flex gap-3">
              <button
                type="button"
                disabled={isLoading}
                onClick={async () => {
                  setIsLoading(true);
                  try {
                    // 아이폰 앱: 구글은 앱 속 화면 로그인을 막는다 → 안전한 로그인 창으로 (src/lib/iosAppNative.ts)
                    if (isIosApp()) {
                      const err = await (await loadIosAppNative()).signInWithOAuthInApp("google");
                      if (err) setError("Google 로그인에 실패했습니다. " + err);
                      return;
                    }
                    // Supabase 직접 OAuth — Lovable broker (/~oauth/initiate, Lovable 호스팅 전용)
                    // 우회. 인증 후 redirectTo 로 돌아오면 Supabase JS 가 자동 세션 설정.
                    const { error } = await supabase.auth.signInWithOAuth({
                      provider: "google",
                      options: { redirectTo: window.location.origin },
                    });
                    if (error) {
                      setError("Google 로그인에 실패했습니다. " + (error.message ?? ""));
                    }
                    // 성공 시 브라우저가 Google 페이지로 redirect — 별도 navigate 불필요
                  } catch (e) {
                    setError("Google 로그인에 실패했습니다.");
                  } finally {
                    setIsLoading(false);
                  }
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-card py-3.5 text-body font-medium text-foreground transition-all hover:bg-muted active:scale-[0.98]"
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                </svg>
                Google
              </button>
              {/* 카카오는 맨 위 큰 버튼으로 이동 (2026-10-10).
                  Apple 로 로그인 — 아이폰 앱(App Store)에서만 보인다 (2026-10-19, 심사 4.8: 카카오·구글이 있으면 애플도).
                  앱의 기본 애플 로그인 창 → supabase.auth.signInWithIdToken. 웹·안드로이드에는 없다. */}
              {isIosApp() && (
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={async () => {
                    setIsLoading(true);
                    try {
                      const next = peekPostLoginPath() ?? "/home";
                      const r = await (await loadIosAppNative()).signInWithAppleInApp();
                      if (r === true) navigate(next);
                      else if (r) setError("Apple 로그인에 실패했습니다. " + r);
                    } catch (e) {
                      setError("Apple 로그인에 실패했습니다.");
                    } finally {
                      setIsLoading(false);
                    }
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-black py-3.5 text-body font-medium text-white transition-all hover:bg-black/85 active:scale-[0.98] disabled:opacity-50 dark:bg-white dark:text-black"
                >
                  <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.7-3.18-1.73-1.35-.14-2.64.8-3.33.8-.69 0-1.74-.78-2.87-.76-1.47.02-2.83.86-3.59 2.18-1.53 2.66-.39 6.59 1.1 8.75.73 1.05 1.6 2.24 2.73 2.2 1.1-.04 1.51-.71 2.84-.71 1.32 0 1.7.71 2.86.69 1.18-.02 1.93-1.07 2.65-2.13.84-1.22 1.18-2.4 1.2-2.46-.03-.01-2.3-.88-2.32-3.5zM14.2 6.13c.6-.73 1.01-1.75.9-2.76-.87.04-1.92.58-2.54 1.31-.56.64-1.05 1.67-.92 2.66.97.07 1.96-.49 2.56-1.21z" />
                  </svg>
                  Apple로 로그인
                </button>
              )}
            </div>

            <div className="flex items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setShowFindId(true)}
                disabled={isLoading}
                className="py-2 text-body text-muted-foreground hover:text-foreground transition-colors"
              >
                아이디 찾기
              </button>
              <span className="text-border">·</span>
              <button
                type="button"
                onClick={() => setShowForgotPassword(true)}
                disabled={isLoading}
                className="py-2 text-body text-muted-foreground hover:text-foreground transition-colors"
              >
                비밀번호 찾기
              </button>
            </div>
          </>
        )}
      </form>

      {/* Login Error Modal */}
      {loginErrorType && (
        <LoginErrorModal
          type={loginErrorType}
          onClose={() => setLoginErrorType(null)}
          onRetry={loginErrorType !== "approval_pending" && loginErrorType !== "coach_approval_pending" ? () => { setLoginErrorType(null); setError(""); } : undefined}
        />
      )}

      {/* Privacy consent modal */}
      {showPrivacy && (
        <PrivacyConsentModal
          onAccept={handlePrivacyAccept}
          onClose={() => setShowPrivacy(false)}
        />
      )}

      {/* Forgot Password Modal */}
      {showForgotPassword && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-elev-3">
            {forgotStep === "success" ? (
              <div className="text-center">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-green-500/20 text-title">✅</div>
                <h2 className="mb-2 text-heading font-bold text-foreground">비밀번호 변경 완료!</h2>
                <p className="mb-4 text-body text-muted-foreground">새 비밀번호로 로그인해주세요.</p>
                <button type="button" onClick={() => { setShowForgotPassword(false); setForgotStep("verify"); setForgotUsername(""); setForgotName(""); setForgotPhone(""); setForgotBirthDate(""); setForgotNewPassword(""); setForgotConfirmPassword(""); setForgotError(""); }}
                  className="w-full rounded-xl bg-primary py-3 text-body font-bold text-primary-foreground shadow-glow-soft hover:shadow-glow-primary active:scale-[0.98]">
                  확인
                </button>
              </div>
            ) : (
              <>
                <h2 className="mb-2 text-heading font-bold text-foreground">🔑 비밀번호 찾기</h2>
                <p className="mb-4 text-body text-muted-foreground">가입 시 등록한 아이디, 이름, 전화번호를 입력하세요.</p>
                <div className="space-y-3">
                  <input type="text" value={forgotUsername} onChange={(e) => setForgotUsername(e.target.value)} placeholder="아이디" className={inputClass} autoCapitalize="none" autoCorrect="off" />
                  <input type="text" value={forgotName} onChange={(e) => setForgotName(e.target.value)} placeholder="이름" className={inputClass} />
                  <input type="tel" value={forgotPhone} onChange={(e) => setForgotPhone(formatPhone(e.target.value))} placeholder="전화번호 (010-0000-0000)" className={inputClass} />
                  <input type="text" value={forgotBirthDate} onChange={(e) => setForgotBirthDate(e.target.value)} placeholder="생년월일 (선택, 예: 19990315)" className={inputClass} maxLength={8} inputMode="numeric" />
                  <div className="border-t border-border pt-3">
                    <p className="mb-2 text-body font-medium text-foreground">새 비밀번호 설정</p>
                    <input type="password" value={forgotNewPassword} onChange={(e) => setForgotNewPassword(e.target.value)} placeholder="새 비밀번호 (6자 이상)" className={inputClass} />
                  </div>
                  <input type="password" value={forgotConfirmPassword} onChange={(e) => setForgotConfirmPassword(e.target.value)} placeholder="새 비밀번호 확인" className={inputClass} />
                </div>
                {forgotError && <p className="mt-2 text-body text-destructive">{forgotError}</p>}
                <div className="mt-4 flex gap-3">
                  <button type="button" onClick={() => { setShowForgotPassword(false); setForgotError(""); setForgotUsername(""); setForgotName(""); setForgotPhone(""); setForgotBirthDate(""); setForgotNewPassword(""); setForgotConfirmPassword(""); }}
                    className="flex-1 rounded-xl border border-border py-3 text-body font-medium text-muted-foreground transition-all active:scale-[0.98]">
                    취소
                  </button>
                  <button type="button" onClick={handleForgotPassword} disabled={forgotLoading}
                    className="flex-1 rounded-xl bg-primary py-3 text-body font-bold text-primary-foreground shadow-glow-soft hover:shadow-glow-primary transition-all active:scale-[0.98] disabled:opacity-50">
                    {forgotLoading ? "확인 중..." : "비밀번호 변경"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {/* 아이디 찾기 모달 */}
      {showFindId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-elev-3">
            {findResults ? (
              <div>
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/15 text-title">🪪</div>
                <h2 className="mb-3 text-center text-heading font-bold text-foreground">가입 정보 확인</h2>
                {findResults.length === 0 ? (
                  <p className="mb-4 text-center text-body text-muted-foreground">일치하는 계정을 찾을 수 없습니다.</p>
                ) : (
                  <div className="mb-4 space-y-2">
                    {findResults.map((r, i) => (
                      <div key={i} className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-body">
                        {r.type === "username" ? (
                          <p className="text-foreground">아이디: <span className="font-bold text-primary">{r.username}</span></p>
                        ) : r.type === "social" ? (
                          <p className="text-foreground">{r.provider === "google" ? "구글" : r.provider === "kakao" ? "카카오" : "애플"}로 가입하셨습니다 <span className="text-muted-foreground">({r.email})</span></p>
                        ) : (
                          <p className="text-foreground">이메일로 가입: <span className="font-bold text-primary">{r.email}</span></p>
                        )}
                      </div>
                    ))}
                    <p className="text-label text-muted-foreground">보안을 위해 일부만 표시됩니다. 비밀번호를 모르면 '비밀번호 찾기'로 재설정하세요.</p>
                  </div>
                )}
                <button type="button" onClick={closeFindId} className="w-full rounded-xl bg-primary py-3 text-body font-bold text-primary-foreground shadow-glow-soft hover:shadow-glow-primary active:scale-[0.98]">확인</button>
              </div>
            ) : (
              <>
                <h2 className="mb-2 text-heading font-bold text-foreground">🪪 아이디 찾기</h2>
                <p className="mb-4 text-body text-muted-foreground">가입 시 등록한 이름과 전화번호를 입력하세요.</p>
                <div className="space-y-3">
                  <input type="text" value={findName} onChange={(e) => setFindName(e.target.value)} placeholder="이름" className={inputClass} />
                  <input type="tel" value={findPhone} onChange={(e) => setFindPhone(formatPhone(e.target.value))} placeholder="전화번호 (010-0000-0000)" className={inputClass} />
                  <input type="text" value={findBirth} onChange={(e) => setFindBirth(e.target.value)} placeholder="생년월일 (선택, 예: 19990315)" className={inputClass} maxLength={8} inputMode="numeric" />
                </div>
                {findError && <p className="mt-2 text-body text-destructive">{findError}</p>}
                <div className="mt-4 flex gap-3">
                  <button type="button" onClick={closeFindId} className="flex-1 rounded-xl border border-border py-3 text-body font-medium text-muted-foreground transition-all active:scale-[0.98]">취소</button>
                  <button type="button" onClick={handleFindId} disabled={findLoading} className="flex-1 rounded-xl bg-primary py-3 text-body font-bold text-primary-foreground shadow-glow-soft hover:shadow-glow-primary transition-all active:scale-[0.98] disabled:opacity-50">{findLoading ? "확인 중..." : "아이디 찾기"}</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default LoginPage;