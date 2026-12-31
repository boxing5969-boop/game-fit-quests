/**
 * 🌳 웰니스 월드로 들어가는 문 (2026-12-29 대표님 「시작」 · 문서 107)
 *
 * 월드(WORLD_ORIGIN)를 화면 가득 띄우고 로그인 표를 건네준다. 월드와 주고받는 말은 다섯 가지뿐이다.
 *   월드 → 앱  hi    : 열렸어요, 표를 주세요        token : 표가 끝나 가요, 새 표를 주세요        exit : 앱으로 돌아갈게요
 *   앱 → 월드  session : { access_token, expires_at, inset } — 그 주소의 그 창에만 보낸다 · inset : 화면을 돌렸을 때 여백만
 * 새 표를 받는 열쇠(refresh token)는 보내지 않는다. 들어갈 수 있는지는 서버가 정하고, 아직이면 월드가 까닭을 보여 준다.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { WORLD_ORIGIN } from "@/services/worldService";

/** 노치 · 아래 막대에 가리지 않는 안쪽 여백(px) — iframe 안에서는 알 수 없는 기기가 있어 앱이 재서 알려 준다 */
const readInset = () => {
  const el = document.createElement("div");
  el.style.cssText =
    "position:fixed;visibility:hidden;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)";
  document.body.append(el);
  const s = getComputedStyle(el);
  const n = (v: string) => Math.round(parseFloat(v) || 0);
  const out = [n(s.paddingTop), n(s.paddingRight), n(s.paddingBottom), n(s.paddingLeft)];
  el.remove();
  return out;
};

const WorldPage = () => {
  const navigate = useNavigate();
  const frame = useRef<HTMLIFrameElement>(null);
  const [open, setOpen] = useState(false);
  const [slow, setSlow] = useState(false);

  const exit = useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate("/home", { replace: true });
  }, [navigate]);

  useEffect(() => {
    const t = window.setTimeout(() => setSlow(true), 9000);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    const give = async () => {
      // getSession 은 표가 곧 끝나면 새로 받아서 돌려준다
      const { data } = await supabase.auth.getSession();
      frame.current?.contentWindow?.postMessage(
        {
          w153: "session",
          access_token: data.session?.access_token ?? null,
          expires_at: data.session?.expires_at ?? 0,
          inset: readInset(),
        },
        WORLD_ORIGIN,
      );
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== WORLD_ORIGIN || !e.source || e.source !== frame.current?.contentWindow) return;
      const kind = (e.data as { w153?: unknown } | null)?.w153;
      if (kind === "hi" || kind === "token") {
        setOpen(true);
        void give();
      } else if (kind === "exit") exit();
    };
    const onTurn = () => frame.current?.contentWindow?.postMessage({ w153: "inset", inset: readInset() }, WORLD_ORIGIN);
    window.addEventListener("message", onMessage);
    window.addEventListener("orientationchange", onTurn);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("orientationchange", onTurn);
    };
  }, [exit]);

  // 밝은 화면 — 브라우저 위 띠 색도 맞추고, 나가면 원래대로
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) return;
    const prev = meta.content;
    meta.content = "#EAF3F0";
    return () => {
      meta.content = prev;
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 bg-[#EEF5F2] text-[#15191D]">
      <iframe
        ref={frame}
        src={`${WORLD_ORIGIN}/`}
        title="153 웰니스 월드"
        // 운동하는 동안 화면이 안 꺼지게 · 결과를 베낄 수 있게. 위치는 회원에게 묻는 일이라 대표님 확인 뒤에 더한다
        allow="autoplay; fullscreen; screen-wake-lock; clipboard-write"
        className="absolute inset-0 h-full w-full border-0"
      />
      {!open && (
        <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#EEF5F2] px-6 text-center">
          <Loader2 className="h-7 w-7 animate-spin text-[#0A8A63]" aria-hidden />
          <p className="text-body font-bold">웰니스 월드로 가는 중</p>
          {slow && <p className="text-label text-[#5A6763]">연결이 느려요. 조금 더 기다리거나 다시 들어와 주세요.</p>}
          <button
            type="button"
            onClick={exit}
            className="mt-2 min-h-11 rounded-xl bg-white px-5 text-body font-bold shadow-sm"
          >
            돌아가기
          </button>
        </div>
      )}
    </div>
  );
};

export default WorldPage;
