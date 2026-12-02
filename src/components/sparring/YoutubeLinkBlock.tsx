/**
 * ▶ 유튜브 자동 보관 — 링 카메라 카드 아래 (전체관리자만 = 처음엔 대표님만 · 2026-12-02 대표님 「이거진행하자」)
 *   docs/features/64-스파링-영상.md 「유튜브 자동 보관」 · 서버 sparvid_yt_admin_status · Edge sparvid-youtube
 *
 *   연결 상태 · 숫자(올릴 영상 · 처리 중 · 보관 중 · 실패 · 오늘 몇 개/90 · 켠 회원) · [연결하기] · [시험 올리기] · [연결 끊기]
 *   연결은 구글 로그인이라 진짜 브라우저로 연다(아이폰 앱 = 사파리 창). 돌아오면 주소의 ?yt= 결과를 한 줄로 알려 준다.
 *   볼 수 있는 사람은 서버가 정한다(_sparvid_yt_can_admin) — 아니면 아무것도 안 그린다.
 */
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { Loader2, Youtube } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { isIosApp, loadIosAppNative } from "@/lib/iosApp";
import { ytLinkLine, ytResultText } from "@/lib/sparringVideo";
import {
  SPARVID_KEY,
  useYtAdminStatus,
  ytConnectUrl,
  ytDisconnect,
  ytTest,
} from "@/services/sparringVideoService";

const YT_ADMIN_KEY = [...SPARVID_KEY, "yt-admin"];

const YoutubeLinkBlock = () => {
  const qc = useQueryClient();
  const q = useYtAdminStatus(true);
  const [params, setParams] = useSearchParams();
  const [busy, setBusy] = useState<null | "connect" | "test" | "disconnect">(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const [testLine, setTestLine] = useState<{ ok: boolean; text: string } | null>(null);

  // 구글에서 돌아오면(?yt=ok|cancel|…) 결과 한 줄 · 주소에서 지운다
  const ytCode = params.get("yt");
  useEffect(() => {
    if (!ytCode) return;
    const r = ytResultText(ytCode);
    if (r) {
      if (r.ok) toast.success(r.text);
      else toast.error(r.text);
    }
    const next = new URLSearchParams(params);
    next.delete("yt");
    setParams(next, { replace: true });
    void qc.invalidateQueries({ queryKey: YT_ADMIN_KEY });
  }, [ytCode, params, setParams, qc]);

  const s = q.data;
  if (!s?.can) return null;
  const line = ytLinkLine(s);
  const connected = s.status === "ok";
  const jobs = s.jobs ?? { uploading: 0, processing: 0, done: 0, failed: 0, deleted: 0 };

  const connect = async () => {
    if (busy) return;
    setBusy("connect");
    try {
      const url = await ytConnectUrl(window.location.href);
      if (isIosApp()) {
        const n = await loadIosAppNative();
        await n.openInAppBrowser(url, () => void qc.invalidateQueries({ queryKey: YT_ADMIN_KEY }));
      } else {
        window.location.href = url;
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const test = async () => {
    if (busy) return;
    setBusy("test");
    setTestLine(null);
    try {
      const r = await ytTest();
      const sec = Math.max(1, Math.round((r.ms ?? 0) / 1000));
      const cmt = r.comments === "off" ? " · 댓글 꺼짐 확인" : r.comments === "on" ? " · 달린 댓글은 1시간마다 자동으로 숨겨요" : "";
      setTestLine(
        r.ok
          ? { ok: true, text: `시험 통과 · 올리기 → 유튜브 처리(${r.processing ?? "?"}) → 지우기 · ${sec}초${cmt}` }
          : { ok: false, text: `시험 실패(${r.step ?? (r.deleted === false ? "지우기" : "?")}) · ${r.message ?? r.delete_error ?? ""}` },
      );
      void qc.invalidateQueries({ queryKey: YT_ADMIN_KEY });
    } catch (e) {
      setTestLine({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async () => {
    if (busy) return;
    setBusy("disconnect");
    try {
      await ytDisconnect();
      toast.success("유튜브 연결을 끊었어요");
      setConfirmOff(false);
      void qc.invalidateQueries({ queryKey: YT_ADMIN_KEY });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const btn = "flex h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-label font-bold active:scale-[0.98] disabled:opacity-50";

  return (
    <div className="rounded-2xl border border-border bg-card p-3">
      <div className="flex items-center gap-2">
        <Youtube className="h-5 w-5 shrink-0 text-red-600" aria-hidden />
        <p className="min-w-0 flex-1 text-body font-bold text-foreground">유튜브 자동 보관</p>
        <span
          className={cn(
            "max-w-[55%] truncate rounded-full px-2.5 py-1 text-micro font-bold",
            line.tone === "ok" && "bg-emerald-50 text-emerald-700",
            line.tone === "warn" && "bg-amber-50 text-amber-700",
            line.tone === "off" && "bg-muted text-muted-foreground",
          )}
        >
          {line.text}
        </span>
      </div>

      {connected && (
        <p className="mt-2 text-label leading-relaxed text-muted-foreground">
          올릴 영상 {s.waiting ?? 0} · 처리 중 {jobs.processing + jobs.uploading} · 보관 중 {jobs.done} · 실패 {jobs.failed} ·
          오늘 {s.today ?? 0}/90 · 켠 회원 {s.consented ?? 0}명
        </p>
      )}
      {s.status === "error" && s.last_error && (
        <p className="mt-1 text-micro leading-relaxed text-amber-700">{s.last_error}</p>
      )}
      {connected && jobs.failed > 0 && s.recent_error && (
        <p className="mt-1 text-micro leading-relaxed text-amber-700">최근 실패: {s.recent_error}</p>
      )}

      {confirmOff ? (
        <div className="mt-3 rounded-xl bg-secondary/50 p-3">
          <p className="text-label leading-relaxed text-foreground">
            끊으면 새 영상을 올리지 않고, 이미 올린 영상도 1년 · 동의 거둠이 와도 자동으로 지우지 못해요. 그때는 유튜브
            스튜디오에서 직접 지워야 해요.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setConfirmOff(false)} className={cn(btn, "border border-border bg-card text-foreground")}>
              그대로 두기
            </button>
            <button
              type="button"
              onClick={() => void disconnect()}
              disabled={!!busy}
              className={cn(btn, "bg-destructive text-destructive-foreground")}
            >
              {busy === "disconnect" ? <Loader2 className="h-4 w-4 animate-spin" /> : "끊기"}
            </button>
          </div>
        </div>
      ) : (
        <div className={cn("mt-3 grid gap-2", connected ? "grid-cols-3" : "grid-cols-1")}>
          <button
            type="button"
            onClick={() => void connect()}
            disabled={!!busy}
            className={cn(btn, connected ? "border border-border bg-card text-foreground" : "bg-primary text-primary-foreground")}
          >
            {busy === "connect" ? <Loader2 className="h-4 w-4 animate-spin" /> : connected ? "다시 연결" : s.status === "error" ? "다시 연결하기" : "153 채널 연결하기"}
          </button>
          {connected && (
            <button
              type="button"
              onClick={() => void test()}
              disabled={!!busy}
              className={cn(btn, "bg-primary text-primary-foreground")}
            >
              {busy === "test" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> 1분쯤
                </>
              ) : (
                "시험 올리기"
              )}
            </button>
          )}
          {connected && (
            <button
              type="button"
              onClick={() => setConfirmOff(true)}
              disabled={!!busy}
              className={cn(btn, "border border-border bg-card text-destructive")}
            >
              연결 끊기
            </button>
          )}
        </div>
      )}
      {testLine && (
        <p className={cn("mt-2 text-label leading-relaxed", testLine.ok ? "text-emerald-700" : "text-amber-700")}>{testLine.text}</p>
      )}
      <p className="mt-2 text-micro leading-relaxed text-muted-foreground">
        링 카메라 스파링 영상 중 나온 회원 모두가 켠 영상만 일부공개로 올려요 · 1년이 지나거나 내리거나 동의를 거두면
        유튜브에서도 지워요 · 지금은 대표님만 보여요
      </p>
    </div>
  );
};

export default YoutubeLinkBlock;
