/**
 * 🟢 회원관리 「네이버 결제 확인」 할 일 카드 · 창 (2026-12-12 · 문서 87)
 *   손님이 앱에 적은 네이버 예약(예약자 · 번호 · 수강권 · 결제한 날)을 데스크가 네이버 예약 관리 화면과 맞춰 보고
 *   「맞아요」(가입 승인 + 수강권 기간) 또는 「아니에요」(사유 → 손님 화면에 보임).
 *   볼 수 있는 사람은 서버가 정한다(대표님 · 관리자 · 선릉 지점장) — 목록을 못 읽으면 카드가 안 보인다.
 */
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import { icon3dSrc } from "@/lib/emoji3d/map";
import { kstToday } from "@/lib/levelPractice";
import { dayText, naverTodo, type NaverClaimAdmin } from "@/lib/naverPay";
import { NAVER_KEY, markNaverBrojDone, resolveNaverClaim, useNaverClaimsAdmin } from "@/services/naverPayService";
import { useNaverProducts } from "@/components/membership/NaverPayClaimCard";
import { cn } from "@/lib/utils";

const digits = (s: string | null | undefined) => (s ?? "").replace(/[^0-9]/g, "");
const fmtPhone = (s: string | null | undefined) => {
  const d = digits(s);
  return d.length === 11 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : d;
};
const field = "w-full rounded-xl border border-input bg-background px-3 py-2.5 text-body text-foreground outline-none focus:border-primary";

const NaverPayClaimsCard = () => {
  const { role } = useAuth();
  const staff = role === "super_admin" || role === "admin" || role === "branch_manager";
  const { data } = useNaverClaimsAdmin(staff);
  const [open, setOpen] = useState(false);
  if (!staff || !data) return null;
  const t = naverTodo(data);
  if (t.total === 0) return null;
  const line = [t.waiting > 0 ? `확인 기다림 ${t.waiting}명` : "", t.broj > 0 ? `브로제이 넣기 ${t.broj}명` : ""].filter(Boolean).join(" · ");
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mb-4 flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left active:scale-[0.99]"
      >
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-secondary">
          <img src={icon3dSrc("ticket")} alt="" className="h-8 w-8 object-contain" loading="lazy" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-body font-black text-foreground">네이버 결제 확인</span>
          <span className="block text-label text-muted-foreground">{line}</span>
        </span>
        <span className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-destructive px-1.5 text-micro font-black tabular-nums text-destructive-foreground">
          {t.total}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </button>
      <NaverPayClaimsSheet open={open} onClose={() => setOpen(false)} rows={data} />
    </>
  );
};

const NaverPayClaimsSheet = ({ open, onClose, rows }: { open: boolean; onClose: () => void; rows: NaverClaimAdmin[] }) => {
  useModalDismiss(open, onClose, { back: true });
  const waiting = rows.filter((r) => r.status === "waiting");
  const brojTodo = rows.filter((r) => r.status === "matched" && (r.broj_status === "desk" || r.broj_status === "failed"));
  const recent = rows.filter((r) => r.status !== "waiting" && !brojTodo.includes(r)).slice(0, 10);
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
            role="dialog" aria-modal="true" aria-label="네이버 결제 확인"
            className="flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-3xl bg-card shadow-elev-3 sm:rounded-3xl"
          >
            <div className="flex items-start justify-between px-5 pt-5">
              <div className="min-w-0">
                <h2 className="text-body font-bold text-foreground">네이버 결제 확인</h2>
                <p className="mt-0.5 text-label text-muted-foreground">네이버 예약 관리 화면과 이름 · 번호 · 수강권을 맞춰 보세요</p>
              </div>
              <button type="button" onClick={onClose} aria-label="닫기"
                className="ml-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground active:scale-95">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-3 flex-1 space-y-3 overflow-y-auto px-5 pb-6">
              {waiting.length === 0 && brojTodo.length === 0 && (
                <p className="py-6 text-center text-label text-muted-foreground">확인할 손님이 없어요</p>
              )}
              {waiting.map((r) => <WaitingRow key={r.id} r={r} />)}
              {brojTodo.length > 0 && <p className="pt-2 text-label font-bold text-foreground">브로제이에 넣어야 해요</p>}
              {brojTodo.map((r) => <BrojRow key={r.id} r={r} />)}
              {recent.length > 0 && <p className="pt-2 text-label font-bold text-muted-foreground">최근 30일</p>}
              {recent.map((r) => (
                <p key={r.id} className="rounded-xl bg-muted/50 px-3 py-2 text-label text-muted-foreground">
                  {r.member_name || r.booker_name} · {r.product_name} · {r.status === "matched" ? `확인됨${r.membership_end ? ` (${dayText(r.membership_end)}까지)` : ""}` : r.status === "rejected" ? "못 찾음" : "취소"}
                </p>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

const WaitingRow = ({ r }: { r: NaverClaimAdmin }) => {
  const qc = useQueryClient();
  const products = useNaverProducts();
  const [mode, setMode] = useState<null | "match" | "reject">(null);
  const [start, setStart] = useState(kstToday());
  const [productId, setProductId] = useState(r.product_id ?? "");
  const [brojDone, setBrojDone] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const samePhone = !!r.member_phone && digits(r.member_phone) === digits(r.booker_phone);

  const go = async (action: "match" | "reject") => {
    if (action === "reject" && !reason.trim()) return toast.error("손님에게 보일 사유를 적어 주세요");
    setBusy(true);
    try {
      const res = await resolveNaverClaim({ id: r.id, action, start, productId: productId || null, reason, brojDone });
      toast.success(action === "match" ? `가입을 열었어요${res.membership_end ? ` · ${dayText(res.membership_end)}까지` : ""}` : "손님 화면에 사유를 보냈어요");
    } catch (e) {
      toast.error((e as Error)?.message || "처리하지 못했어요");
    } finally {
      setBusy(false);
      void qc.invalidateQueries({ queryKey: NAVER_KEY });
    }
  };

  return (
    <div className="rounded-2xl border border-border p-3.5">
      <div className="grid grid-cols-2 gap-3 text-label">
        <div className="min-w-0">
          <p className="font-bold text-muted-foreground">네이버 예약 (손님이 적음)</p>
          <p className="mt-0.5 font-bold text-foreground">{r.booker_name}</p>
          <p className="tabular-nums text-foreground">{fmtPhone(r.booker_phone)}</p>
          <p className="text-foreground">{r.product_name}</p>
          <p className="text-muted-foreground">{dayText(r.paid_on)} 결제{r.booking_no ? ` · ${r.booking_no}` : ""}</p>
        </div>
        <div className="min-w-0">
          <p className="font-bold text-muted-foreground">앱 가입</p>
          <p className="mt-0.5 font-bold text-foreground">{r.member_name || "-"}{r.member_nickname ? ` (${r.member_nickname})` : ""}</p>
          <p className="tabular-nums text-foreground">{fmtPhone(r.member_phone) || "-"}</p>
          <p className={cn("font-bold", samePhone ? "text-primary" : "text-muted-foreground")}>{samePhone ? "번호 같음" : "번호 다름"}</p>
        </div>
      </div>

      {mode === null && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setMode("match")} className="rounded-xl bg-primary py-2.5 text-label font-bold text-primary-foreground active:scale-[0.99]">맞아요</button>
          <button type="button" onClick={() => setMode("reject")} className="rounded-xl border border-border py-2.5 text-label font-bold text-foreground active:scale-[0.99]">아니에요</button>
        </div>
      )}

      {mode === "match" && (
        <div className="mt-3 space-y-2.5 rounded-xl bg-secondary/40 p-3">
          <label className="block text-label font-bold text-foreground">첫 운동일
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className={`${field} mt-1`} />
          </label>
          <label className="block text-label font-bold text-foreground">수강권
            <select value={productId} onChange={(e) => setProductId(e.target.value)} className={`${field} mt-1`}>
              {!products.some((p) => p.id === productId) && <option value={productId}>{r.product_name}</option>}
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 text-label font-medium text-foreground">
            <input type="checkbox" checked={brojDone} onChange={(e) => setBrojDone(e.target.checked)} className="h-4 w-4 accent-primary" />
            브로제이에는 이미 넣었어요
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setMode(null)} disabled={busy} className="rounded-xl border border-border py-2.5 text-label font-bold text-muted-foreground">그만두기</button>
            <button type="button" onClick={() => void go("match")} disabled={busy} className="flex items-center justify-center gap-1.5 rounded-xl bg-primary py-2.5 text-label font-bold text-primary-foreground disabled:opacity-50">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}가입 열기
            </button>
          </div>
        </div>
      )}

      {mode === "reject" && (
        <div className="mt-3 space-y-2.5 rounded-xl bg-secondary/40 p-3">
          <label className="block text-label font-bold text-foreground">손님에게 보일 사유
            <input value={reason} onChange={(e) => setReason(e.target.value.slice(0, 200))} placeholder="예: 이 이름 · 번호로 된 네이버 예약이 없어요" className={`${field} mt-1`} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setMode(null)} disabled={busy} className="rounded-xl border border-border py-2.5 text-label font-bold text-muted-foreground">그만두기</button>
            <button type="button" onClick={() => void go("reject")} disabled={busy} className="rounded-xl bg-destructive py-2.5 text-label font-bold text-destructive-foreground disabled:opacity-50">사유 보내기</button>
          </div>
        </div>
      )}
    </div>
  );
};

const BrojRow = ({ r }: { r: NaverClaimAdmin }) => {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const done = async () => {
    setBusy(true);
    try {
      await markNaverBrojDone(r.id);
      toast.success("브로제이 넣음으로 적었어요");
    } catch (e) {
      toast.error((e as Error)?.message || "처리하지 못했어요");
    } finally {
      setBusy(false);
      void qc.invalidateQueries({ queryKey: NAVER_KEY });
    }
  };
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border px-3.5 py-3">
      <div className="min-w-0 flex-1 text-label">
        <p className="font-bold text-foreground">{r.member_name || r.booker_name} · {r.product_name}</p>
        <p className="text-muted-foreground">{r.broj_status === "failed" ? "로봇이 넣지 못했어요" : "데스크가 넣을 차례"}{r.broj_note ? ` · ${r.broj_note}` : ""}</p>
      </div>
      <button type="button" onClick={() => void done()} disabled={busy} className="shrink-0 rounded-lg bg-primary px-3 py-2 text-label font-bold text-primary-foreground disabled:opacity-50">넣었어요</button>
    </div>
  );
};

export default NaverPayClaimsCard;
