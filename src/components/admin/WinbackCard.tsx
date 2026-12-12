/**
 * 🟢 회원관리 「21일 건강습관 선물」 할 일 카드 · 창 (2026-12-12 · 문서 88)
 *   대상(끝나기 전 출석이 적었던 회원) 고르기 → 문자 미리보기 → 「선물 보내기」(Edge winback offer)
 *   받은 분 → 브로제이에 0원 21일 수강권 넣고 「넣었어요」 · 진행 중 · 보낸 선물(취소) · 설정(대표님 · 관리자).
 *   볼 수 있는 사람은 서버가 정한다(대표님 · 관리자 · 그 지점 지점장).
 */
import { useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import { icon3dSrc } from "@/lib/emoji3d/map";
import { addDaysIso, daysBetween, mdText, sentText, type WinbackAdmin, type WinbackAdminGift, type WinbackCandidate, type WinbackSettings } from "@/lib/winback21";
import { WINBACK_STEP_LABEL, winbackSms } from "../../../supabase/functions/_shared/winback21.ts";
import { kstToday } from "@/lib/levelPractice";
import {
  WINBACK_KEY, cancelWinback, markWinbackBroj, offerWinback, saveWinbackSettings, useWinbackAdmin, useWinbackCandidates,
} from "@/services/winbackService";
import { cn } from "@/lib/utils";

const field = "w-full rounded-xl border border-input bg-background px-3 py-2 text-body text-foreground outline-none focus:border-primary";

const WinbackCard = () => {
  const { role } = useAuth();
  const staff = role === "super_admin" || role === "admin" || role === "branch_manager";
  const { data: admin } = useWinbackAdmin(staff);
  const { data: cands } = useWinbackCandidates(staff && !!admin);
  const [open, setOpen] = useState(false);
  if (!staff || !admin) return null;
  const brojTodo = admin.gifts.filter((g) => g.status === "claimed" && !g.broj_done_at).length;
  const nCand = cands?.length ?? 0;
  if (brojTodo === 0 && nCand === 0 && !admin.gifts.some((g) => g.status === "offered" || g.status === "claimed")) return null;
  const line = [nCand > 0 ? `선물 대상 ${nCand}명` : "", brojTodo > 0 ? `브로제이 넣기 ${brojTodo}명` : "", nCand === 0 && brojTodo === 0 ? "진행 중인 선물 보기" : ""]
    .filter(Boolean).join(" · ");
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mb-4 flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left active:scale-[0.99]"
      >
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-secondary">
          <img src={icon3dSrc("gift")} alt="" className="h-8 w-8 object-contain" loading="lazy" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-body font-black text-foreground">21일 건강습관 선물</span>
          <span className="block text-label text-muted-foreground">{line}</span>
        </span>
        {nCand + brojTodo > 0 && (
          <span className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-destructive px-1.5 text-micro font-black tabular-nums text-destructive-foreground">
            {nCand + brojTodo}
          </span>
        )}
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </button>
      <WinbackSheet open={open} onClose={() => setOpen(false)} admin={admin} cands={cands ?? []} />
    </>
  );
};

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="space-y-2">
    <p className="pt-2 text-label font-bold text-foreground">{title}</p>
    {children}
  </div>
);

const WinbackSheet = ({ open, onClose, admin, cands }: { open: boolean; onClose: () => void; admin: WinbackAdmin; cands: WinbackCandidate[] }) => {
  useModalDismiss(open, onClose, { back: true });
  const today = kstToday();
  const broj = admin.gifts.filter((g) => g.status === "claimed" && !g.broj_done_at);
  const running = admin.gifts.filter((g) => g.status === "claimed" && !!g.broj_done_at);
  const offered = admin.gifts.filter((g) => g.status === "offered");
  const past = admin.gifts.filter((g) => g.status === "expired" || g.status === "cancelled").slice(0, 10);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}
          className="fixed inset-0 z-[120] flex items-end justify-center bg-black/40 backdrop-blur-sm dark:bg-black/70 sm:items-center sm:p-4"
        >
          <motion.div
            initial={{ y: "100%", opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: "100%", opacity: 0 }}
            transition={{ type: "spring", damping: 28, stiffness: 280 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog" aria-modal="true" aria-label="21일 건강습관 선물"
            className="flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-3xl bg-card shadow-elev-3 sm:rounded-3xl"
          >
            <div className="flex items-start justify-between px-5 pt-5">
              <div className="min-w-0">
                <h2 className="text-body font-bold text-foreground">21일 건강습관 선물</h2>
                <p className="mt-0.5 text-label text-muted-foreground">
                  끝나기 전 {admin.settings.lookback_days}일 동안 {admin.settings.min_visits}~{admin.settings.max_visits}일만 나오고 끝난 회원 · 1인 1회
                </p>
              </div>
              <button type="button" onClick={onClose} aria-label="닫기"
                className="ml-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground active:scale-95">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-2 flex-1 space-y-3 overflow-y-auto px-5 pb-6">
              {broj.length > 0 && (
                <Section title="받았어요 · 브로제이에 넣어 주세요">
                  <p className="text-micro text-muted-foreground">0원 수강권으로 시작일 ~ 끝나는 날을 넣어야 출입문이 열려요</p>
                  {broj.map((g) => <BrojRow key={g.id} g={g} />)}
                </Section>
              )}
              <CandidatesBlock cands={cands} settings={admin.settings} />
              {running.length > 0 && (
                <Section title="진행 중">
                  {running.map((g) => (
                    <div key={g.id} className="rounded-xl bg-muted/50 px-3 py-2 text-label">
                      <p className="font-bold text-foreground">
                        {g.name || "회원"} · {g.start_on && today >= g.start_on ? `${Math.min(daysBetween(g.start_on, today) + 1, admin.settings.pass_days)}일째` : `${mdText(g.start_on)} 시작`}
                        {" · "}나온 날 {g.visit_days.length}/{admin.settings.goal_visits}
                      </p>
                      <p className="text-muted-foreground">{mdText(g.start_on)} ~ {mdText(g.end_on)}{g.membership_end && g.end_on && g.membership_end > g.end_on ? " · 재등록함" : ""}</p>
                      <SentLine g={g} />
                    </div>
                  ))}
                </Section>
              )}
              {offered.length > 0 && (
                <Section title="보냈어요 · 받기 기다림">
                  {offered.map((g) => <OfferedRow key={g.id} g={g} />)}
                </Section>
              )}
              {past.length > 0 && (
                <Section title="지난 선물">
                  {past.map((g) => (
                    <p key={g.id} className="rounded-xl bg-muted/50 px-3 py-2 text-label text-muted-foreground">
                      {g.name || "회원"} · {g.status === "expired" ? "기한 안에 안 받음" : "취소"}
                    </p>
                  ))}
                </Section>
              )}
              {admin.can_edit && <SettingsBlock s={admin.settings} />}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

const SentLine = ({ g }: { g: WinbackAdminGift }) => {
  const steps = Object.keys(g.sent ?? {});
  if (steps.length === 0) return null;
  return (
    <p className="text-micro text-muted-foreground">
      {steps.map((k) => `${WINBACK_STEP_LABEL[k] ?? k}: ${sentText(g.sent, k)}`).join(" · ")}
    </p>
  );
};

const CandidatesBlock = ({ cands, settings }: { cands: WinbackCandidate[]; settings: WinbackSettings }) => {
  const qc = useQueryClient();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const first = cands.find((c) => picked.has(c.user_id));
  const preview = useMemo(
    () => winbackSms("gift", {
      name: first?.name ?? "홍길동", branchName: first?.branch_name ?? settings.branches[0] ?? "153복싱짐",
      claimUntil: addDaysIso(kstToday(), settings.claim_days),
      passDays: settings.pass_days, goalVisits: settings.goal_visits, renewBenefit: settings.renew_benefit, optoutLine: settings.optout_line,
    }),
    [first, settings],
  );
  if (cands.length === 0) {
    return <Section title="선물 대상"><p className="text-label text-muted-foreground">지금은 대상이 없어요</p></Section>;
  }
  const all = picked.size === cands.length;
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const send = async () => {
    setBusy(true);
    try {
      const r = await offerWinback([...picked]);
      toast.success(`${r.made}명에게 선물했어요 · 문자 ${r.sms}명${r.app ? ` · 앱 알림만 ${r.app}명` : ""}${r.failed ? ` · 문자 실패 ${r.failed}명` : ""}`);
      setPicked(new Set());
      setConfirm(false);
    } catch (e) {
      toast.error((e as Error)?.message || "보내지 못했어요");
    } finally {
      setBusy(false);
      void qc.invalidateQueries({ queryKey: WINBACK_KEY });
    }
  };
  return (
    <Section title={`선물 대상 ${cands.length}명`}>
      <button type="button" onClick={() => setPicked(all ? new Set() : new Set(cands.map((c) => c.user_id)))} className="text-label font-bold text-primary">
        {all ? "모두 풀기" : "모두 고르기"}
      </button>
      {cands.map((c) => (
        <label key={c.user_id} className="flex items-center gap-3 rounded-xl border border-border px-3 py-2.5 text-label">
          <input type="checkbox" checked={picked.has(c.user_id)} onChange={() => toggle(c.user_id)} className="h-4 w-4 accent-primary" />
          <span className="min-w-0 flex-1">
            <span className="block font-bold text-foreground">{c.name || c.nickname || "회원"}{c.phone_tail ? ` · ${c.phone_tail}` : ""}</span>
            <span className="block text-muted-foreground">{mdText(c.pass_end)} 끝 · 끝나기 전 {c.visits}일 나옴{c.last_visit ? ` · 마지막 ${mdText(c.last_visit)}` : ""}</span>
          </span>
        </label>
      ))}
      {picked.size > 0 && !confirm && (
        <button type="button" onClick={() => setConfirm(true)} className="w-full rounded-xl bg-primary py-3 text-body font-black text-primary-foreground active:scale-[0.99]">
          {picked.size}명에게 선물 보내기
        </button>
      )}
      {picked.size > 0 && confirm && (
        <div className="space-y-2 rounded-xl bg-secondary/40 p-3">
          <p className="text-label font-bold text-foreground">이렇게 가요 ({first?.name ?? "회원"}님 글)</p>
          <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg bg-background p-2.5 font-sans text-label leading-relaxed text-foreground">{preview}</pre>
          <p className="text-micro text-muted-foreground">
            광고 문자라 153OS 에서 광고 수신에 동의한 분께만 문자가 가요(밤 9시 ~ 아침 8시는 아침 8시에). 동의 안 한 분은 앱 알림만 가요.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setConfirm(false)} disabled={busy} className="rounded-xl border border-border py-2.5 text-label font-bold text-muted-foreground">그만두기</button>
            <button type="button" onClick={() => void send()} disabled={busy} className="flex items-center justify-center gap-1.5 rounded-xl bg-primary py-2.5 text-label font-bold text-primary-foreground disabled:opacity-50">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}{picked.size}명 보내기
            </button>
          </div>
        </div>
      )}
    </Section>
  );
};

const BrojRow = ({ g }: { g: WinbackAdminGift }) => {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const done = async () => {
    setBusy(true);
    try {
      await markWinbackBroj(g.id);
      toast.success("브로제이 넣음으로 적었어요");
    } catch (e) {
      toast.error((e as Error)?.message || "처리하지 못했어요");
    } finally {
      setBusy(false);
      void qc.invalidateQueries({ queryKey: WINBACK_KEY });
    }
  };
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border px-3.5 py-3">
      <div className="min-w-0 flex-1 text-label">
        <p className="font-bold text-foreground">{g.name || "회원"}</p>
        <p className="text-muted-foreground">{mdText(g.start_on)} ~ {mdText(g.end_on)} · 0원 수강권</p>
      </div>
      <button type="button" onClick={() => void done()} disabled={busy} className="shrink-0 rounded-lg bg-primary px-3 py-2 text-label font-bold text-primary-foreground disabled:opacity-50">넣었어요</button>
    </div>
  );
};

const OfferedRow = ({ g }: { g: WinbackAdminGift }) => {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const cancel = async () => {
    setBusy(true);
    try {
      await cancelWinback(g.id);
      toast.success("선물을 거뒀어요");
    } catch (e) {
      toast.error((e as Error)?.message || "처리하지 못했어요");
    } finally {
      setBusy(false);
      void qc.invalidateQueries({ queryKey: WINBACK_KEY });
    }
  };
  return (
    <div className="flex items-center gap-3 rounded-xl bg-muted/50 px-3 py-2 text-label">
      <div className="min-w-0 flex-1">
        <p className="font-bold text-foreground">{g.name || "회원"} · {mdText(g.claim_until)}까지</p>
        <SentLine g={g} />
      </div>
      <button type="button" onClick={() => void cancel()} disabled={busy} className="shrink-0 rounded-lg border border-border px-2.5 py-1.5 text-micro font-bold text-muted-foreground">거두기</button>
    </div>
  );
};

const NUMS: { key: keyof WinbackSettings; label: string }[] = [
  { key: "min_visits", label: "출석 최소(일)" },
  { key: "max_visits", label: "출석 최대(일)" },
  { key: "lookback_days", label: "끝나기 전 볼 기간(일)" },
  { key: "ended_min_days", label: "끝난 뒤 최소(일)" },
  { key: "ended_max_days", label: "끝난 뒤 최대(일)" },
  { key: "claim_days", label: "받기 기한(일)" },
  { key: "pass_days", label: "수강권 기간(일)" },
  { key: "goal_visits", label: "목표 나온 날(일)" },
  { key: "remind_after_days", label: "다시 알림(보낸 뒤 일)" },
];

const SettingsBlock = ({ s }: { s: WinbackSettings }) => {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<WinbackSettings>(s);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await saveWinbackSettings({ ...f, renew_benefit: f.renew_benefit ?? "" });
      toast.success("설정을 저장했어요");
    } catch (e) {
      toast.error((e as Error)?.message || "저장하지 못했어요");
    } finally {
      setBusy(false);
      void qc.invalidateQueries({ queryKey: WINBACK_KEY });
    }
  };
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="w-full rounded-xl border border-border py-2.5 text-label font-bold text-muted-foreground">
        설정 · 재등록 혜택{s.renew_benefit ? "" : " (아직 안 정함)"}
      </button>
    );
  }
  return (
    <Section title="설정">
      <div className="grid grid-cols-2 gap-2">
        {NUMS.map((n) => (
          <label key={n.key} className="block text-micro font-bold text-muted-foreground">
            {n.label}
            <input type="number" inputMode="numeric" value={Number(f[n.key])} onChange={(e) => setF({ ...f, [n.key]: Number(e.target.value) })} className={cn(field, "mt-0.5")} />
          </label>
        ))}
      </div>
      <label className="block text-micro font-bold text-muted-foreground">
        재등록 혜택(비우면 문자 · 카드에서 그 문장을 빼요)
        <input value={f.renew_benefit ?? ""} onChange={(e) => setF({ ...f, renew_benefit: e.target.value.slice(0, 60) })} placeholder="예: 1개월 수강권 2만원 할인" className={cn(field, "mt-0.5")} />
      </label>
      <label className="block text-micro font-bold text-muted-foreground">
        수신거부 줄
        <input value={f.optout_line} onChange={(e) => setF({ ...f, optout_line: e.target.value.slice(0, 60) })} className={cn(field, "mt-0.5")} />
      </label>
      <label className="flex items-center gap-2 text-label font-medium text-foreground">
        <input type="checkbox" checked={f.auto_offer} onChange={(e) => setF({ ...f, auto_offer: e.target.checked })} className="h-4 w-4 accent-primary" />
        새 대상에게 자동으로 선물 문자
      </label>
      <label className="flex items-center gap-2 text-label font-medium text-foreground">
        <input type="checkbox" checked={f.steps_on} onChange={(e) => setF({ ...f, steps_on: e.target.checked })} className="h-4 w-4 accent-primary" />
        단계 알림(다시 알림 · 첫 출석 · 7 · 14일째 · 끝 3일 전)
      </label>
      <p className="text-micro text-muted-foreground">두 스위치는 자동 크론을 켠 뒤부터 움직여요. 지점: {f.branches.join(", ")}</p>
      <button type="button" onClick={() => void save()} disabled={busy} className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary py-2.5 text-label font-bold text-primary-foreground disabled:opacity-50">
        {busy && <Loader2 className="h-4 w-4 animate-spin" />}저장
      </button>
    </Section>
  );
};

export default WinbackCard;
