// 최초 로그인 아이디·비밀번호 변경 프롬프트 (권장·스킵 가능).
// 일괄등록 회원은 아이디·비번이 전화번호라, must_change_credentials=true 시 노출.
// "나중에" = 이번 세션 스킵(플래그 유지 → 다음 로그인 때 다시 권장).
// 다른 화면(닉네임 좋아요 등)이 openCredentialChange() 신호를 보내면 다시 연다 (2026-09-23).
// 이미 바꾼 회원도 신호로 열면 언제든 다시 바꾼다 — 그때는 지금 비밀번호를 먼저 확인한다 (2026-12-28 검수: 눌러도 안 뜨던 것).
import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { KeyRound } from "lucide-react";
import { OPEN_CREDENTIAL_CHANGE_EVENT } from "@/lib/appEvents";
import { useCaptcha } from "@/hooks/useCaptcha";
import { CAPTCHA_FAIL_TEXT, isCaptchaError } from "@/lib/errorMessages";

const USERNAME_RE = /^[a-z0-9_]{4,20}$/;

const ID_DOMAIN = "@153rankup.app";

/** 서버가 400 으로 준 까닭(「이미 사용 중인 아이디입니다」 …)을 꺼낸다 */
const reasonOf = async (err: unknown): Promise<string | null> => {
  try {
    const res = (err as { context?: Response } | null)?.context;
    const body = (await res?.clone().json()) as { error?: unknown } | undefined;
    return typeof body?.error === "string" ? body.error : null;
  } catch {
    return null;
  }
};

const CredentialChangePrompt = () => {
  const { user, profile, refreshProfile } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const [asked, setAsked] = useState(false);
  const [currentPw, setCurrentPw] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const mustChange = !!(profile as { must_change_credentials?: boolean } | null)?.must_change_credentials;
  const email = user?.email ?? "";
  // 카카오 · 구글로만 들어오는 계정은 바꿀 아이디가 없다
  const socialOnly = !mustChange && !email.endsWith(ID_DOMAIN);
  const visible = !!user && (mustChange ? !dismissed : asked);
  const captcha = useCaptcha(visible && !mustChange);

  const close = () => {
    setDismissed(true);
    setAsked(false);
    setCurrentPw("");
    setNewUsername("");
    setNewPassword("");
    setConfirmPw("");
    setError("");
  };

  useEffect(() => {
    const reopen = () => {
      if (socialOnly) {
        toast("카카오나 구글로 로그인하는 계정이라 바꿀 아이디가 없어요");
        return;
      }
      setDismissed(false);
      setAsked(true);
    };
    window.addEventListener(OPEN_CREDENTIAL_CHANGE_EVENT, reopen);
    return () => window.removeEventListener(OPEN_CREDENTIAL_CHANGE_EVENT, reopen);
  }, [socialOnly]);

  if (!visible) return null;

  const currentId = mustChange ? profile?.phone_number || "전화번호" : email.replace(ID_DOMAIN, "");

  const submit = async () => {
    setError("");
    const uname = newUsername.toLowerCase().trim();
    if (!USERNAME_RE.test(uname)) {
      setError("아이디는 영문·숫자·밑줄(_) 4~20자만 가능합니다.");
      return;
    }
    if (/^0\d{9,10}$/.test(uname)) {
      setError("전화번호는 아이디로 쓸 수 없어요. 다른 아이디를 정해 주세요.");
      return;
    }
    if (!mustChange && !currentPw) {
      setError("지금 쓰는 비밀번호를 넣어 주세요.");
      return;
    }
    if (newPassword.length < 6) {
      setError("비밀번호는 6자 이상이어야 합니다.");
      return;
    }
    if (newPassword !== confirmPw) {
      setError("비밀번호가 일치하지 않습니다.");
      return;
    }
    setLoading(true);
    try {
      if (!mustChange) {
        // 다른 사람이 휴대폰을 잠깐 잡고 바꾸지 못하게 — 서버도 방금 로그인했는지 본다
        const { error: pwErr } = await supabase.auth.signInWithPassword({
          email,
          password: currentPw,
          options: { captchaToken: await captcha.take() },
        });
        if (pwErr) {
          setError(isCaptchaError(pwErr) ? CAPTCHA_FAIL_TEXT : "지금 비밀번호가 맞지 않아요.");
          return;
        }
      }
      const { data, error: fnErr } = await supabase.functions.invoke("change-credentials", {
        body: { newUsername: uname, newPassword },
      });
      if (fnErr) {
        setError((await reasonOf(fnErr)) ?? "변경 중 오류가 발생했습니다. 다시 시도해주세요.");
        return;
      }
      if (data?.error) {
        setError(data.error);
        return;
      }
      await refreshProfile();
      close();
      toast.success("아이디·비밀번호가 변경되었습니다 🥊");
    } catch {
      setError("변경 중 오류가 발생했습니다. 다시 시도해주세요.");
    } finally {
      setLoading(false);
    }
  };

  const inputCls =
    "w-full rounded-xl border border-border bg-background px-4 py-3 text-body text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none";

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 px-4">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-elev-3">
        <div className="mb-3 flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <KeyRound className="h-4 w-4" />
          </span>
          <h2 className="text-body font-bold text-foreground">아이디·비밀번호 변경</h2>
        </div>
        <p className="mb-3 text-label leading-relaxed text-muted-foreground">
          {mustChange ? (
            <>
              지금은 아이디·비밀번호가 <b className="text-foreground">전화번호({currentId})</b> 로 설정돼 있어요.
              안전을 위해 나만의 아이디·비밀번호로 바꿔주세요.
            </>
          ) : (
            <>
              지금 아이디는 <b className="text-foreground">{currentId}</b> 예요. 바꾼 뒤에는 새 아이디로 로그인해요.
            </>
          )}
        </p>
        <div className="space-y-2.5">
          {!mustChange && (
            <input
              type="password"
              value={currentPw}
              onChange={(e) => setCurrentPw(e.target.value)}
              placeholder="지금 비밀번호"
              autoComplete="current-password"
              className={inputCls}
            />
          )}
          <input
            value={newUsername}
            onChange={(e) => setNewUsername(e.target.value)}
            placeholder="새 아이디 (영문·숫자 4~20자)"
            className={inputCls}
            autoCapitalize="none"
            autoCorrect="off"
          />
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="새 비밀번호 (6자 이상)"
            className={inputCls}
          />
          <input
            type="password"
            value={confirmPw}
            onChange={(e) => setConfirmPw(e.target.value)}
            placeholder="새 비밀번호 확인"
            className={inputCls}
          />
        </div>
        {captcha.on && <div ref={captcha.ref} className="flex justify-center" style={captcha.needsTap ? undefined : { marginTop: 0 }} />}
        {error && <p role="alert" className="mt-2 text-label text-destructive">{error}</p>}
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={close}
            className="flex-1 rounded-xl border border-border py-3 text-body font-medium text-muted-foreground transition-all active:scale-[0.98]"
          >
            {mustChange ? "나중에" : "닫기"}
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={loading}
            className="flex-1 rounded-xl bg-primary py-3 text-body font-bold text-primary-foreground shadow-glow-soft transition-all hover:shadow-glow-primary active:scale-[0.98] disabled:opacity-50"
          >
            {loading ? "변경 중..." : "변경하기"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default CredentialChangePrompt;
