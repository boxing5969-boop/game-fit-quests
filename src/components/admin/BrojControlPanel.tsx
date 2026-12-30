/**
 * 🔁 관리자 대시보드 「브로제이」 칸 — 앱 결제 · 진흥회 등록 · 출입문 사진 · 환불 기록을 브로제이에 올리는 자동 연동을 앱에서 켜고 끄고 본다
 *   (2026-12-08 대표님 「자동으로 매시간 올라가는걸 마이복서 153에서 통제하고 컨트롤」 → 13:21 「하루에 두번만 · 오전 7시 · 저녁 11시」 · 「하루 두 번만」 · 문서 82)
 *   로봇은 매일 07:12 · 23:12 두 번만 깨어나 밀린 것을 모두 넣는다 — 주기 칸 · 「지금 올리기」 단추는 뺐다.
 *   12/11 「결제 직후 바로」 스위치 — 대표님 PC 문지기(~/.153broj · 작업 스케줄러 1분)가 broj_watch_due 로 묻고 바로 실행.
 *   12/15 「홀딩 승인 → 브로제이 홀딩」 스위치 · 홀딩 줄(BrojHoldList) — DB broj_hold_set · broj_hold_action.
 *   12/17 「양도 승인 → 브로제이 양도」 스위치 · 양도 줄(BrojTransferList) — DB broj_transfer_set · broj_transfer_action.
 *   글 · 계산은 lib/brojControl.ts · DB broj_control_get · broj_control_set · broj_entry_action.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { RefreshCw, Repeat2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { translateError } from "@/lib/errorMessages";
import { cn } from "@/lib/utils";
import {
  BROJ_REFUND_MODES,
  brojCounts,
  brojRunLine,
  brojStatusLine,
  type BrojControl,
  type BrojRefundMode,
  type BrojTone,
} from "@/lib/brojControl";
import { BROJ_RUN_TIMES, brojWhen } from "@/lib/brojEntry";
import BrojOrderList from "./BrojOrderList";
import BrojHoldList from "./BrojHoldList";
import BrojTransferList from "./BrojTransferList";
import { TRANSFER_FEE } from "@/data/gymPolicies";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;

const BROJ_TONE_CLS: Record<BrojTone, string> = {
  ok: "text-primary",
  wait: "text-muted-foreground",
  warn: "text-amber-600",
  bad: "text-destructive",
  muted: "text-muted-foreground",
};

async function loadControl(): Promise<BrojControl> {
  const { data, error } = await sb.rpc("broj_control_get");
  if (error) throw new Error(translateError(error));
  return data as BrojControl;
}

/** 「결제 직후 바로」 스위치 (2026-12-11 · PC 문지기) — 함수가 없는 DB면 null(칸을 안 그림) */
async function loadInstant(): Promise<{ on: boolean; watch_at: string | null } | null> {
  const { data, error } = await sb.rpc("broj_instant_get");
  if (error) return null;
  return data as { on: boolean; watch_at: string | null };
}

const Toggle = ({ on, disabled, onChange, label, desc }: { on: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string; desc: string }) => (
  <button
    onClick={() => onChange(!on)}
    disabled={disabled}
    className="flex w-full items-center justify-between gap-3 py-2 text-left disabled:opacity-60"
  >
    <span className="min-w-0">
      <span className="block text-label font-bold text-foreground">{label}</span>
      <span className="block text-micro text-muted-foreground">{desc}</span>
    </span>
    <span className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", on ? "bg-primary" : "bg-muted")}>
      <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", on ? "left-[22px]" : "left-0.5")} />
    </span>
  </button>
);

const BrojControlPanel = () => {
  const [busy, setBusy] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["admin-broj-control"], queryFn: loadControl, staleTime: 10_000, refetchInterval: 30_000 });
  const c = q.data;
  const instant = useQuery({ queryKey: ["admin-broj-instant"], queryFn: loadInstant, staleTime: 10_000, refetchInterval: 60_000 });

  const call = async (key: string, fn: string, args: Record<string, unknown>, ok: string) => {
    setBusy(key);
    const { data, error } = await sb.rpc(fn, args);
    setBusy(null);
    if (error || data?.ok === false) {
      toast.error(error ? translateError(error) : "이미 바뀐 줄이에요 · 새로고침해 주세요");
      return false;
    }
    toast.success(ok);
    void q.refetch();
    return true;
  };

  const set = (patch: { p_enabled?: boolean; p_photo_enabled?: boolean; p_refund_mode?: BrojRefundMode }, ok: string) =>
    call("set", "broj_control_set", patch, ok);

  if (q.isLoading) return <p className="py-8 text-center text-label text-muted-foreground">불러오는 중...</p>;
  if (q.error || !c) return <p className="py-8 text-center text-label text-destructive">{(q.error as Error)?.message ?? "불러오지 못했어요"}</p>;

  const s = c.settings;
  const n = brojCounts(c);
  const st = brojStatusLine(s, c.running);
  const admin = c.admin;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="flex items-center gap-1.5 text-body font-black text-foreground">
            <Repeat2 className="h-4 w-4 text-primary" /> 브로제이 연동
          </h2>
          <p className="text-micro text-muted-foreground">{s.branch.replace("153복싱짐 ", "")} · 앱 결제 · 홀딩 · 출입문 사진을 브로제이에 올려요(환불은 데스크가)</p>
        </div>
        <button
          onClick={() => q.refetch()}
          className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-secondary px-3 py-1.5 text-micro font-bold text-secondary-foreground active:scale-95"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", q.isFetching && "animate-spin")} /> 새로고침
        </button>
      </div>

      {/* 지금 상태 · 다음 회차 */}
      <div className="rounded-2xl bg-card p-3 shadow-elev-1">
        <div className="grid grid-cols-4 gap-1 text-center">
          {[
            { k: "대기", v: n.wait },
            { k: "데스크 확인", v: n.desk, warn: n.desk > 0 },
            { k: "사진", v: n.photos },
            { k: "환불 확인", v: n.refundWait, warn: n.refundWait > 0 },
          ].map((x) => (
            <div key={x.k}>
              <p className={cn("text-title font-black", x.warn ? "text-destructive" : "text-foreground")}>{x.v}</p>
              <p className="text-micro text-muted-foreground">{x.k}</p>
            </div>
          ))}
        </div>
        <p className={cn("mt-2 text-micro font-bold", BROJ_TONE_CLS[st.tone])}>{st.text}</p>
        <p className="mt-1 text-micro text-muted-foreground">아침 7:12 · 밤 11:12 하루 두 번, 로봇이 밀린 것을 모두 넣어요 · 로봇 노트북이 꺼져 있으면 다음 회차에</p>
      </div>

      {/* 설정 — 관리자만 바꾼다 */}
      <div className="rounded-2xl bg-card px-3 py-1 shadow-elev-1">
        <Toggle on={s.enabled} disabled={!admin || busy === "set"} label="앱 결제 자동 입력" desc="수강권 · 락카 · 운동복 결제(카드) · 진흥회 3개월 등록(계좌이체)을 브로제이 현장판매로"
          onChange={(v) => void set({ p_enabled: v }, v ? "결제 자동 입력을 켰어요" : "결제 자동 입력을 껐어요")} />
        {instant.data && (
          <>
            <div className="border-t border-border" />
            <Toggle on={instant.data.on} disabled={!admin || busy === "instant"} label="결제 직후 바로 넣기"
              desc={`대표님 PC가 켜져 있으면 결제 1~5분 뒤 바로 넣어요(07~23시) · 꺼져 있으면 ${BROJ_RUN_TIMES}${instant.data.watch_at ? ` · 마지막 ${brojWhen(instant.data.watch_at)}` : ""}`}
              onChange={(v) => void call("instant", "broj_instant_set", { p_on: v }, v ? "결제 직후 바로 넣기를 켰어요" : "결제 직후 바로 넣기를 껐어요").then(() => instant.refetch())} />
          </>
        )}
        {s.hold_enabled !== undefined && (
          <>
            <div className="border-t border-border" />
            <Toggle on={s.hold_enabled} disabled={!admin || busy === "hold"} label="홀딩 승인 → 브로제이 홀딩"
              desc="회원이 고른 기간(승인이 늦으면 승인한 날부터) · 수강권 + 락커 · 운동복 · 회원 사유는 브로제이 홀딩 사유 칸에"
              onChange={(v) => void call("hold", "broj_hold_set", { p_on: v }, v ? "홀딩 자동 입력을 켰어요" : "홀딩 자동 입력을 껐어요")} />
          </>
        )}
        {s.transfer_enabled !== undefined && (
          <>
            <div className="border-t border-border" />
            <Toggle on={s.transfer_enabled} disabled={!admin || busy === "transfer"} label="양도 승인 → 브로제이 양도"
              desc={`받는 분은 전화번호로 찾아요 · 수강권 남은 기간 전부 · 양도 비용 0원(수수료 ${TRANSFER_FEE.toLocaleString("ko-KR")}원은 데스크에서) · 켠 뒤에 승인한 양도만`}
              onChange={(v) => void call("transfer", "broj_transfer_set", { p_on: v }, v ? "양도 자동 입력을 켰어요" : "양도 자동 입력을 껐어요")} />
          </>
        )}
        <div className="border-t border-border" />
        <Toggle on={s.photo_enabled} disabled={!admin || busy === "set"} label="출입문 사진 자동 올리기" desc="동의한 회원 얼굴 사진을 브로제이 고객 사진으로"
          onChange={(v) => void set({ p_photo_enabled: v }, v ? "사진 올리기를 켰어요" : "사진 올리기를 껐어요")} />
        <div className="border-t border-border py-2">
          <p className="text-label font-bold text-foreground">앱 결제 취소 → 브로제이 환불 기록</p>
          <div className="mt-1.5 flex gap-1.5">
            {BROJ_REFUND_MODES.map((m) => (
              <button key={m.v} disabled={!admin || busy === "set"}
                onClick={() => void set({ p_refund_mode: m.v }, `환불 기록: ${m.label}`)}
                className={cn("flex-1 rounded-full px-2 py-1.5 text-micro font-bold active:scale-95 disabled:opacity-60",
                  s.refund_mode === m.v ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground")}>
                {m.label}
              </button>
            ))}
          </div>
          <p className="mt-1 text-micro text-muted-foreground">
            {BROJ_REFUND_MODES.find((m) => m.v === s.refund_mode)?.desc} · 카드 취소는 앱 결제사에서 이미 끝난 결제만
          </p>
        </div>
        {!admin && <p className="pb-2 text-micro text-muted-foreground">설정은 대표님(관리자)만 바꿀 수 있어요</p>}
        {s.updated_by && <p className="pb-2 text-micro text-muted-foreground">마지막 설정 · {s.updated_by}</p>}
      </div>

      <BrojOrderList control={c} admin={admin} busy={busy} onAction={(order, action, ok) => call(order + action, "broj_entry_action", { p_order: order, p_action: action }, ok)} />

      {c.holds && (
        <BrojHoldList holds={c.holds} admin={admin} busy={busy}
          onAction={(request, action, ok) => call(request + action, "broj_hold_action", { p_request: request, p_action: action }, ok)} />
      )}

      {c.transfers && (s.transfer_enabled || c.transfers.length > 0) && (
        <BrojTransferList transfers={c.transfers} admin={admin} busy={busy}
          onAction={(request, action, ok) => call(request + action, "broj_transfer_action", { p_request: request, p_action: action }, ok)} />
      )}

      {c.runs.length > 0 && (
        <div className="rounded-2xl bg-card p-3 shadow-elev-1">
          <p className="text-label font-bold text-foreground">실행 기록</p>
          <ul className="mt-1 space-y-0.5">
            {c.runs.map((r) => (
              <li key={r.started_at} className="text-micro text-muted-foreground">{brojRunLine(r)}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default BrojControlPanel;
