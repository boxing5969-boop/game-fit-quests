/**
 * 👦 설정 「키즈 화면」 스위치 — 만 13세 이하 회원 · 주소 ?kids=1 미리 보기 중에만 보인다 (문서 89).
 * 아이가 끄면 이 기기에 기억한다(다시 켜면 처음처럼 나이로).
 */
import { SettingsSwitchRow } from "@/components/settings/SettingsList";
import { useKidsMode } from "@/hooks/useKidsMode";

const KidsModeRow = () => {
  const kids = useKidsMode();
  if (!kids.eligible && !kids.forced) return null;
  return (
    <SettingsSwitchRow
      label="키즈 화면"
      sub={kids.forced ? "미리 보기 중 · 이번 창만" : "큰 타일 · 오늘의 미션 스티커 (만 13세 이하)"}
      checked={kids.on}
      onCheckedChange={(on) => {
        if (kids.forced) {
          kids.stopForce();
          return;
        }
        kids.setPref(on ? null : "off");
      }}
    />
  );
};

export default KidsModeRow;
