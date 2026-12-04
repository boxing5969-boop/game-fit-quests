/**
 * 🔊 영상 소리 동의 — 한 사람 한 번 (2026-12-02 대표님 「미트트레이닝도 소리 동의서 받고 소리 나오게 해줘」 → 「소리 일단 켜지게 해줘」 ·
 *   12-03 「스파링소리도 넣자 모두동의하면 넣기 해서」)
 *
 *   링 카메라는 소리도 녹음한다(노트북 원본 · 7일). 회원 영상에 소리가 들어가는 건 나온 사람이 모두 켰을 때 —
 *   미트는 회원과 잡아 주는 코치님, 스파링은 두 사람(서버 _sparvid_audio_ok · DB 20261203124413_sparvid_after_record.sql).
 *   글 판 sa2(미트 · 스파링). 12-02 판 sa1(미트만)으로 켠 분은 「스파링도」를 누르면 sa2 로 다시 동의한다.
 *   켜기 전에 알림(MITT_AUDIO_POINTS)을 펼쳐 보여 주고 「동의하고 켜기」로만 켠다 · 끄기는 한 번 더 묻고 바로.
 *   쓰는 곳: 회원 셀프 촬영(SelfRecordSheet 미트) · 「내 영상」 맨 위 · 링 카메라 창(코치님).
 *   만 18세 미만 · 보호자 계정은 켤 수 없다(서버도 막음).
 *   12-04 대표님 「소리는 끄거나 링위 소리만 … 링밖에 소리가 더 잘들려서 그리고 소리 음질이 너무 안좋아」 → 링 소리 스위치
 *   (app_settings sparvid_ring_audio · 처음엔 꺼짐)가 꺼진 지점은 이 줄을 숨긴다(서버 ring_audio false). 동의 기록은 그대로 남는다.
 */
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Volume2, VolumeX } from "lucide-react";
import { toast } from "sonner";
import { MITT_AUDIO_POINTS } from "@/lib/sparringVideo";
import { cn } from "@/lib/utils";
import { SPARVID_KEY, setAudioConsent, useAudioMy } from "@/services/sparringVideoService";

const MittSoundRow = ({ who: whoProp = "member", className }: { who?: "member" | "coach"; className?: string }) => {
  const qc = useQueryClient();
  const q = useAudioMy(true);
  const [open, setOpen] = useState<null | "on" | "off">(null);
  const [busy, setBusy] = useState(false);
  const d = q.data;
  // 우리 지점 링 영상에 소리를 넣지 않는 동안(서버 스위치)은 동의 줄도 숨긴다 — 켜도 소리가 안 들어가 헷갈리기만 한다
  if (!d || d.ring_audio === false) return null;
  // 코치용 줄은 서버가 우리 지점 코치님 · 운영진이라고 한 분에게만 — 회원이 옛 링크로 링 카메라 창을 열어도 회원 문구로 (2026-12-03 검수)
  const who = whoProp === "coach" && d.staff ? "coach" : "member";

  const run = async (ok: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      await setAudioConsent(ok);
      toast.success(ok ? "영상 소리 동의를 켰어요" : "영상 소리 동의를 껐어요 · 다음 영상부터 소리 없이 와요");
      setOpen(null);
      void qc.invalidateQueries({ queryKey: SPARVID_KEY });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const Icon = d.on ? Volume2 : VolumeX;
  // 12-02 판(미트만)으로 켠 분 — 스파링 소리는 새 판(sa2) 동의가 있어야
  const mittOnly = d.on && d.sparring === false;
  const title = who === "coach" ? "영상 소리 동의 · 코치님" : "영상 소리도 담기";
  const sub = d.on
    ? mittOnly
      ? "켜짐 · 미트 영상만 · 스파링 소리도 담으려면 「스파링도」를 눌러 주세요"
      : who === "coach"
        ? "켜짐 · 잡아 준 미트 · 기록한 스파링에 소리가 들어가요(나온 사람이 모두 켰을 때)"
        : "켜짐 · 미트 · 스파링 영상에 소리가 들어가요(같이 나온 분도 켰을 때)"
    : !d.can
      ? d.reason || "켤 수 없어요"
      : who === "coach"
        ? "꺼짐 · 코치님이 나온 영상은 소리 없이 와요"
        : "꺼짐 · 영상이 소리 없이 와요";

  return (
    <div className={cn("rounded-2xl border border-border bg-card p-3", className)}>
      <div className="flex items-center gap-2.5">
        <Icon className={cn("h-5 w-5 shrink-0", d.on ? "text-primary" : "text-muted-foreground")} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-body font-bold text-foreground">{title}</p>
          <p className="text-label text-muted-foreground">{sub}</p>
        </div>
        {open === null && mittOnly && d.can && (
          <button
            type="button"
            onClick={() => setOpen("on")}
            className="h-9 shrink-0 rounded-full bg-primary px-3.5 text-label font-bold text-primary-foreground active:scale-95"
          >
            스파링도
          </button>
        )}
        {open === null && (d.on || d.can) && (
          <button
            type="button"
            onClick={() => setOpen(d.on ? "off" : "on")}
            className={
              d.on
                ? "h-9 shrink-0 rounded-full bg-secondary px-3.5 text-label font-bold text-foreground active:scale-95"
                : "h-9 shrink-0 rounded-full bg-primary px-3.5 text-label font-bold text-primary-foreground active:scale-95"
            }
          >
            {d.on ? "끄기" : "켜기"}
          </button>
        )}
      </div>

      {open === "on" && (
        <div className="mt-3 rounded-xl bg-secondary/50 p-3">
          <dl className="space-y-1.5">
            {MITT_AUDIO_POINTS.map((p) => (
              <div key={p.k} className="flex gap-2 text-label leading-relaxed">
                <dt className="w-[4.5rem] shrink-0 font-bold text-foreground">{p.k}</dt>
                <dd className="min-w-0 text-muted-foreground">{p.v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-micro leading-relaxed text-muted-foreground">
            영상에 나온 사람이 모두 켜야 소리가 들어가요 · 만 18세 이상만 켤 수 있어요
          </p>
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
            끄면 다음 영상부터 소리 없이 와요. 이미 올라간 영상은 「내 영상」에서 지울 수 있어요.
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

export default MittSoundRow;
