/**
 * 👦 설정 「키즈 화면」 스위치 — 만 13세 이하 회원 · 주소 ?kids=1 미리 보기 중에만 보인다 (문서 89).
 * 아이가 끄면 이 기기에 기억한다(다시 켜면 처음처럼 나이로).
 *
 * KidsPreviewRow — 설정 › 관리자 「키즈 화면으로 보기」(2026-12-15 대표님 「내 계정에서 아이 회원 홈화면을 확인할 수 있게 스위치」).
 * 「회원으로 보기」처럼 이 폰 · 이 계정만 · 켜면 홈이 아이 회원 홈(키즈 홈 · 어른용 칸 숨김 · 지도자 홈 뺌), 내 카드 아래 띠 「끄기」.
 * 관리자 칸이 없는 코치 · 지점장은 설정 「화면 · 알림」에 같은 줄이 보인다(SettingsPage · 2026-12-15 검수).
 */
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { SettingsSwitchRow } from "@/components/settings/SettingsList";
import { useKidsMode } from "@/hooks/useKidsMode";

export const KidsPreviewRow = () => {
  const kids = useKidsMode();
  const navigate = useNavigate();
  if (!kids.canPreview) return null;
  return (
    <SettingsSwitchRow
      label="🌱 키즈 화면으로 보기"
      sub="아이 회원(만 13세 이하) 홈으로 · 이 폰에서만"
      checked={kids.on}
      onCheckedChange={(on) => {
        kids.setPreview(on);
        toast.success(on ? "키즈 화면으로 보는 중이에요 · 홈 「끄기」로 돌아와요" : "원래 화면으로 돌아왔어요");
        if (on) navigate("/home");
      }}
    />
  );
};

const KidsModeRow = () => {
  const kids = useKidsMode();
  // 운영진은 설정 › 관리자 「키즈 화면으로 보기」(KidsPreviewRow) 하나로 — 두 칸이 겹치지 않게
  if (kids.canPreview || (!kids.eligible && !kids.forced)) return null;
  return (
    <SettingsSwitchRow
      label="키즈 화면"
      sub={kids.forced ? "미리 보기 중 · 이번 창만" : "큰 타일 · 오늘의 미션 스티커 (만 13세 이하)"}
      checked={kids.on}
      onCheckedChange={(on) => {
        // 주소 ?kids 로 켠 창이면 그것부터 걷고, 아이 회원이면 이 폰 설정도 누른 대로(?kids=1 로 연 아이가 첫 탭에 꺼지지 않던 것 · 2026-12-15 검수)
        if (kids.forced) kids.stopForce();
        if (kids.eligible) kids.setPref(on ? null : "off");
      }}
    />
  );
};

export default KidsModeRow;
