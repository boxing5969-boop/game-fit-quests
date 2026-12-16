/**
 * 📨 설정 「광고 수신」 — 앱 알림 · 문자 · 카카오톡을 따로 켜고 끄기 (2026-12-17 · 문서 93)
 *   바꿀 때마다 서버가 기록을 쌓고 처리 결과를 알림함에 한 통 넣는다(정보통신망법 제50조 제7항).
 *   지도진 · 운영진 · 키즈 화면 · 만 14세 미만은 칸이 숨는다(아무것도 그리지 않음 → SettingsExpandRow embed 가 줄도 숨김).
 *   아직 첫 동의를 안 한 회원은 홈의 동의 화면으로 보낸다(필수 항목이 먼저).
 */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/contexts/AuthContext";
import { useKidsMode } from "@/hooks/useKidsMode";
import { isManagerRole } from "@/lib/rankLabels";
import { isStaffProfile } from "@/lib/staffDisplay";
import {
  AD_CHANNELS,
  AD_CHANNEL_LABEL,
  CONSENT_COPY,
  consentDateLabel,
  isUnder14,
  type AdChannel,
} from "@/lib/marketingConsent";
import { CONSENT_KEY, saveMyConsent, useMyConsent } from "@/services/marketingConsentService";

/** 「앱 알림으로 · 문자로 · 카카오톡으로」 — 받침에 맞춘 조사 */
const AD_CHANNEL_VIA: Record<AdChannel, string> = { push: "앱 알림으로", sms: "문자로", kakao: "카카오톡으로" };

const AdConsentSettings = () => {
  const { user, profile, role } = useAuth();
  const kids = useKidsMode();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const uid = user?.id ?? null;
  const birth = (profile as { birth_date?: string | null } | null)?.birth_date ?? null;
  const eligible = !!uid && !!profile && !isManagerRole(role) && !isStaffProfile(profile) && !kids.on && !isUnder14(birth);
  const q = useMyConsent(uid, eligible);
  const [busy, setBusy] = useState<AdChannel | null>(null);

  if (!eligible || !q.data) return null;
  const cur = q.data;

  if (!cur.answered) {
    return (
      <div className="space-y-2 rounded-2xl border border-border bg-card p-4">
        <p className="break-keep text-label text-muted-foreground">아직 이용 동의를 하지 않으셨어요. 홈에서 필수 항목에 먼저 동의해 주세요.</p>
        <button type="button" onClick={() => navigate("/home")} className="min-h-10 rounded-xl bg-primary px-4 text-label font-bold text-primary-foreground">
          동의하러 가기
        </button>
      </div>
    );
  }

  const flip = async (ch: AdChannel, v: boolean) => {
    if (busy) return;
    setBusy(ch);
    try {
      const next = await saveMyConsent({ [ch]: v }, "settings");
      qc.setQueryData([...CONSENT_KEY, uid], next);
      toast.success(`${AD_CHANNEL_LABEL[ch]} 광고를 ${v ? "받기로" : "받지 않기로"} 했어요`, { description: CONSENT_COPY.savedNote });
    } catch {
      toast.error(CONSENT_COPY.failed);
    } finally {
      setBusy(null);
    }
  };

  const since = consentDateLabel(cur.answeredAt);
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <p className="break-keep text-label text-muted-foreground">
        153복싱짐 혜택 · 마일리지 할인 · 이벤트 소식을 받을 방법이에요. 오전 8시부터 밤 9시 전까지만 보내요.
      </p>
      {AD_CHANNELS.map((ch) => (
        <div key={ch} className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-body font-medium text-foreground">{AD_CHANNEL_LABEL[ch]}</p>
            {ch === "kakao" && <p className="break-keep text-label text-muted-foreground">{CONSENT_COPY.kakaoNote}</p>}
          </div>
          <Switch
            checked={cur[ch]}
            disabled={busy !== null}
            onCheckedChange={(v) => void flip(ch, v)}
            aria-label={`${AD_CHANNEL_VIA[ch]} 광고 받기`}
          />
        </div>
      ))}
      {since && <p className="text-micro text-muted-foreground">마지막으로 바꾼 날 {since} · 바꿀 때마다 알림함에 처리 결과가 남아요.</p>}
    </div>
  );
};

export default AdConsentSettings;
