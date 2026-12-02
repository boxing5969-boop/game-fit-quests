/**
 * ▶ 유튜브에 1년 보관 — 「훈련 영상 › 내 영상」 맨 위 (2026-12-02 대표님 「이거진행하자」 · docs/features/64-스파링-영상.md 「유튜브 자동 보관」)
 *
 *   링 카메라 스파링 영상은 앱 서버(서울)에 30일. 켜면(같이 나온 회원도 켠 영상만) 153 유튜브 채널에 일부공개로 1년.
 *   켜기 전에 국외 이전 알림(YT_KEEP_POINTS — 동의서와 같은 글)을 펼쳐 보여 주고 「동의하고 켜기」로만 켠다.
 *   끄기는 한 번 더 묻고 바로 — 다음 크론(10분)에서 유튜브에 있는 내 영상을 지운다.
 *   보이는 사람: 이미 켠 회원(끄기는 늘) · 또는 채널이 연결돼 돌아갈 때(live) 켤 수 있는 회원(촬영 동의 · 만 18세 이상)
 *   — 처리방침 새 판 시행일(YT_KEEP_FROM) 전에는 켜기 줄을 숨긴다.
 */
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Youtube } from "lucide-react";
import { toast } from "sonner";
import { YT_KEEP_POINTS, YT_KEEP_RULE, ytKeepOpen } from "@/lib/sparringVideo";
import { SPARVID_KEY, setYtConsent, useYtMyConsent } from "@/services/sparringVideoService";

const YoutubeKeepRow = () => {
  const qc = useQueryClient();
  const q = useYtMyConsent(true);
  const [open, setOpen] = useState<null | "on" | "off">(null);
  const [busy, setBusy] = useState(false);
  const d = q.data;
  // 켠 회원은 늘(끄기) · 아직 안 켠 회원은 처리방침 새 판 시행일(YT_KEEP_FROM)부터
  if (!d || (!d.on && (!d.live || !d.can || !ytKeepOpen()))) return null;

  const run = async (ok: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      await setYtConsent(ok);
      toast.success(ok ? "유튜브 1년 보관을 켰어요" : "유튜브 보관을 껐어요 · 유튜브에 있는 내 영상은 곧 지워져요");
      setOpen(null);
      void qc.invalidateQueries({ queryKey: SPARVID_KEY });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mb-3 rounded-2xl border border-border bg-card p-3">
      <div className="flex items-center gap-2.5">
        <Youtube className="h-5 w-5 shrink-0 text-red-600" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-body font-bold text-foreground">유튜브에 1년 보관</p>
          <p className="text-label text-muted-foreground">
            {d.on
              ? `켜짐${d.videos > 0 ? ` · 보관 중인 영상 ${d.videos}개` : ""}`
              : "꺼짐 · 스파링 영상은 30일 뒤 지워져요"}
          </p>
        </div>
        {open === null && (
          <button
            type="button"
            onClick={() => setOpen(d.on ? "off" : "on")}
            disabled={!d.on && !d.can}
            className={
              d.on
                ? "h-9 shrink-0 rounded-full bg-secondary px-3.5 text-label font-bold text-foreground active:scale-95"
                : "h-9 shrink-0 rounded-full bg-primary px-3.5 text-label font-bold text-primary-foreground active:scale-95 disabled:opacity-40"
            }
          >
            {d.on ? "끄기" : "켜기"}
          </button>
        )}
      </div>

      {open === "on" && (
        <div className="mt-3 rounded-xl bg-secondary/50 p-3">
          <dl className="space-y-1.5">
            {YT_KEEP_POINTS.map((p) => (
              <div key={p.k} className="flex gap-2 text-label leading-relaxed">
                <dt className="w-[5.5rem] shrink-0 font-bold text-foreground">{p.k}</dt>
                <dd className="min-w-0 text-muted-foreground">{p.v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-micro leading-relaxed text-muted-foreground">{YT_KEEP_RULE}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setOpen(null)}
              className="h-10 rounded-xl border border-border bg-card text-label font-bold text-foreground active:scale-[0.98]"
            >
              취소
            </button>
            <button
              type="button"
              onClick={() => void run(true)}
              disabled={busy}
              className="h-10 rounded-xl bg-primary text-label font-bold text-primary-foreground active:scale-[0.98] disabled:opacity-50"
            >
              {busy ? "켜는 중…" : "동의하고 켜기"}
            </button>
          </div>
        </div>
      )}

      {open === "off" && (
        <div className="mt-3 rounded-xl bg-secondary/50 p-3">
          <p className="text-label leading-relaxed text-foreground">
            끄면 유튜브에 올라간 내 영상을 10분 안에 지워요. 지운 영상은 앱에서도 다시 볼 수 없어요.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setOpen(null)}
              className="h-10 rounded-xl border border-border bg-card text-label font-bold text-foreground active:scale-[0.98]"
            >
              그대로 두기
            </button>
            <button
              type="button"
              onClick={() => void run(false)}
              disabled={busy}
              className="h-10 rounded-xl bg-destructive text-label font-bold text-destructive-foreground active:scale-[0.98] disabled:opacity-50"
            >
              {busy ? "끄는 중…" : "끄기"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default YoutubeKeepRow;
