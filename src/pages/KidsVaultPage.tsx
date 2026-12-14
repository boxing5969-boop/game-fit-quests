/**
 * 🔐 153 금고 탈출 — 키즈 체력훈련 방탈출 (2026-12-14 · 문서 89).
 * 로그인 없이 열린다(체육관 태블릿 · TV 에 연결한 폰). 문제는 미션 번호로 만들고 기록은 이 기기에만 — 서버를 부르지 않는다.
 * ?m=4821 이면 그 미션 번호로 시작(같은 문제 다시).
 */
import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import VaultEscapeScreen from "@/features/minigame/vault/VaultEscapeScreen";

const KidsVaultPage = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const seed = Number(params.get("m")) || undefined;

  // 밝은 화면 — 브라우저 위 띠 색도 맞추고, 나가면 원래대로
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) return;
    const prev = meta.content;
    meta.content = "#F4F6F8";
    return () => {
      meta.content = prev;
    };
  }, []);

  const exit = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate("/home", { replace: true });
  };

  return <VaultEscapeScreen onExit={exit} seed={seed} />;
};

export default KidsVaultPage;
