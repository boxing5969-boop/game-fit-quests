/**
 * 로그인한 회원에게만 뜨는 안내 창 묶음 — 첫 화면 파일을 가볍게 하려고 따로 받는다 (2026-12-22 · 문서 96).
 * 한 파일에 같이 두는 까닭: 레벨업 안내가 먼저 「편지는 다음 접속에」를 알려야 한다(GuideGate). 순서를 바꾸지 않는다.
 */
import CredentialChangePrompt from "@/components/CredentialChangePrompt";
import LinkAccountPrompt from "@/components/LinkAccountPrompt";
import WelcomeLetter from "@/components/WelcomeLetter";
import PostActionReflectionSheet from "@/components/home/PostActionReflectionSheet";
import LevelGuideHost from "@/components/levelGuide/LevelGuideHost";

const MemberOverlays = () => (
  <>
    {/* 🥊 레벨업 안내 — 새 튜토리얼 5장 (2026-11-27 대표님 「7일 캠프는 이제 빼자 … 어떻게 레벨이 올라가는지 왜 하는지 알려주는
        듀토리얼으로」). 회원에게 계정당 한 번 · 다시 보기는 설정 · 내정보 · 홈 레벨 카드 ? · ?guide=level */}
    <LevelGuideHost />
    {/* 감동편지 — 웰컴 1통 + 리그 승급(블루/레드/블랙) 3통, localStorage 1회 노출. 레벨업 안내를 띄운 접속에는 다음 접속에 */}
    <WelcomeLetter />
    {/* 활동 후 30초 마무리 sheet — 글로벌 trigger 이벤트 listen, 하루 1회 큰 sheet */}
    <PostActionReflectionSheet />
    {/* 최초 로그인 아이디·비번 변경 권장(스킵 가능) — 일괄등록 회원 must_change_credentials */}
    <CredentialChangePrompt />
    {/* 소셜 첫 로그인 전화번호 연동(권장·스킵) — phone 없는 소셜 회원 */}
    <LinkAccountPrompt />
  </>
);

export default MemberOverlays;
