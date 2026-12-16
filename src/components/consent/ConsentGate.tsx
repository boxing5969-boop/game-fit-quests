/**
 * 📨 첫 화면 이용 동의 — 홈(/home · /myboxer)에 들어올 때 (2026-12-17 대표님 「추천대로 하자」 · 문서 93)
 *   대상: 회원 — 지도진 · 운영진 · 키즈 화면 · 만 14세 미만은 빼고(아이 광고 동의는 보호자 몫).
 *   답한 적이 없거나 다시 확인할 때(동의한 지 23개월)만 홈 대신 이 화면을 그린다 → 홈의 편지 · 안내 창과 겹치지 않는다.
 *   읽기에 실패하면 홈을 그대로 그린다(앱을 막지 않는다). 저장에 실패하면 이 화면에 남아 다시 누르게 한다.
 *   저장하면 서버가 기록(쌓기만)과 처리 결과 알림을 남기고, 홈이 이어서 뜬다.
 */
import { useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useKidsMode } from "@/hooks/useKidsMode";
import { isManagerRole } from "@/lib/rankLabels";
import { isStaffProfile } from "@/lib/staffDisplay";
import { CONSENT_COPY, consentSummary, isUnder14, needsConsentPrompt, type ConsentChoice } from "@/lib/marketingConsent";
import { CONSENT_KEY, saveMyConsent, useMyConsent } from "@/services/marketingConsentService";
import ConsentScreen from "./ConsentScreen";

const ConsentGate = ({ children }: { children: ReactNode }) => {
  const { user, profile, role } = useAuth();
  const kids = useKidsMode();
  const qc = useQueryClient();
  const uid = user?.id ?? null;
  const birth = (profile as { birth_date?: string | null } | null)?.birth_date ?? null;
  const eligible = !!uid && !!profile && !isManagerRole(role) && !isStaffProfile(profile) && !kids.on && !isUnder14(birth);
  const q = useMyConsent(uid, eligible);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 저장이 끝나면 바로 홈 — 캐시를 다시 읽기 전에도
  const [done, setDone] = useState(false);

  if (!eligible || q.isError || done) return <>{children}</>;
  if (q.isLoading || !q.data) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center" aria-busy="true">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="불러오는 중" />
      </div>
    );
  }
  const cur = q.data;
  if (!needsConsentPrompt(cur)) return <>{children}</>;

  // 다시 확인할 때만 지금 동의를 켜 둔다 — 처음엔 선택 칸 모두 꺼짐
  const initial: ConsentChoice = cur.reconfirm
    ? { privacy: false, push: cur.push, sms: cur.sms, kakao: cur.kakao }
    : { privacy: false, push: false, sms: false, kakao: false };

  const submit = async (c: ConsentChoice) => {
    if (!c.privacy || busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = await saveMyConsent(c, cur.reconfirm ? "reconfirm" : "first");
      qc.setQueryData([...CONSENT_KEY, uid], next);
      setDone(true);
      toast.success(CONSENT_COPY.saved, { description: `${consentSummary(c)}. ${CONSENT_COPY.savedNote}` });
    } catch {
      setError(CONSENT_COPY.failed);
    } finally {
      setBusy(false);
    }
  };

  return <ConsentScreen initial={initial} reconfirm={cur.reconfirm} busy={busy} error={error} onSubmit={(c) => void submit(c)} />;
};

export default ConsentGate;
