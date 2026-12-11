/**
 * 🟢 「네이버로 결제했어요」 (2026-12-12 · 문서 87)
 *   NaverPayFields — 예약자 이름 · 번호 · 산 수강권 · 결제한 날 · 예약 번호(선택) 입력 칸. 가입 화면 4단계와 이 카드가 같이 쓴다.
 *   NaverPayClaimCard — 승인 대기 화면 · 수강권 화면(?naver=1)
 *     · 보낸 게 없으면(또는 거절됐으면) 입력 칸 → 보내기
 *     · 보냈으면 상태(확인 중 · 확인됨 · 못 찾음) + 출입문 얼굴 사진 줄(선릉역점 만 18세 이상 · 서버가 정함)
 */
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock3, DoorOpen, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { kstToday } from "@/lib/levelPractice";
import {
  NAVER_BRANCH,
  dayText,
  emptyNaverForm,
  naverProducts,
  naverStatusText,
  validateNaverForm,
  type NaverForm,
  type NaverProductLike,
} from "@/lib/naverPay";
import { NAVER_KEY, cancelNaverClaim, submitNaverClaim, useMyNaverClaim } from "@/services/naverPayService";
import { BROJ_STATE_TEXT, brojState } from "@/lib/brojPhoto";
import { BROJ_KEY, useBrojPhotoStatus } from "@/services/brojPhotoService";
import FaceEnrollSheet from "@/components/face/FaceEnrollSheet";
import { cn } from "@/lib/utils";

const inputClass =
  "w-full rounded-xl border border-border bg-background px-3 py-2.5 text-body text-foreground placeholder:text-muted-foreground";
const won = (n: number) => Number(n).toLocaleString("ko-KR") + "원";
const formatPhone = (v: string) => {
  const d = v.replace(/[^0-9]/g, "").slice(0, 11);
  if (d.length < 4) return d;
  if (d.length < 8) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
};

/** 네이버로 살 수 있는 상품 목록 (비로그인 가입 화면에서도 읽힌다 — 상품 조회는 손님에게 열려 있음) */
export function useNaverProducts(enabled = true): NaverProductLike[] {
  const [rows, setRows] = useState<NaverProductLike[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void (async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("membership_products")
        .select("*")
        .eq("is_active", true)
        .gt("duration_days", 0)
        .order("sort_order", { ascending: true });
      if (error) console.error("[NaverPay] 상품 목록 조회 실패:", error);
      if (alive) setRows(naverProducts((data as NaverProductLike[]) || []));
    })();
    return () => {
      alive = false;
    };
  }, [enabled]);
  return rows;
}

export const NaverPayFields = ({
  value,
  onChange,
  products,
}: {
  value: NaverForm;
  onChange: (f: NaverForm) => void;
  products: NaverProductLike[];
}) => {
  const set = (k: keyof NaverForm, v: string) => onChange({ ...value, [k]: v });
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="네이버 예약자 이름">
          <input className={inputClass} value={value.bookerName} onChange={(e) => set("bookerName", e.target.value.slice(0, 40))} placeholder="예약한 분 이름" />
        </Field>
        <Field label="예약자 휴대폰">
          <input type="tel" className={inputClass} value={value.bookerPhone} onChange={(e) => set("bookerPhone", formatPhone(e.target.value))} placeholder="010-0000-0000" />
        </Field>
      </div>
      <Field label="네이버에서 결제한 수강권">
        <div className="space-y-2">
          {products.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => set("productId", p.id)}
              aria-pressed={value.productId === p.id}
              className={cn(
                "flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition-all active:scale-[0.99]",
                value.productId === p.id ? "border-primary bg-primary/10" : "border-border bg-card",
              )}
            >
              <span className="text-body font-bold text-foreground">{p.name}</span>
              <span className="shrink-0 text-label font-bold text-muted-foreground">{won(p.price)}</span>
            </button>
          ))}
          {products.length === 0 && <p className="py-3 text-center text-label text-muted-foreground">수강권 목록을 불러오는 중이에요</p>}
        </div>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="결제한 날">
          <input type="date" className={inputClass} value={value.paidOn} max={kstToday()} onChange={(e) => set("paidOn", e.target.value)} />
        </Field>
        <Field label="예약 번호 (선택)">
          <input className={inputClass} value={value.bookingNo} onChange={(e) => set("bookingNo", e.target.value.slice(0, 40))} placeholder="네이버 예약 확정 문자" inputMode="numeric" />
        </Field>
      </div>
      <p className="px-1 text-label leading-relaxed text-muted-foreground">
        네이버 예약 확정 문자에 있는 이름 · 번호와 같게 적어 주세요. 데스크가 네이버 예약과 맞춰 보고 바로 열어 드려요.
      </p>
    </div>
  );
};

const NaverPayClaimCard = ({ className }: { className?: string }) => {
  const qc = useQueryClient();
  const { profile } = useAuth();
  const { data: claim, isLoading } = useMyNaverClaim();
  const { data: bs } = useBrojPhotoStatus();
  const products = useNaverProducts();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<NaverForm>(() => emptyNaverForm(profile?.name ?? "", formatPhone(profile?.phone_number ?? ""), kstToday()));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [photoOpen, setPhotoOpen] = useState(false);

  if (isLoading) return null;
  const showForm = editing || !claim || claim.status === "rejected";
  const st = naverStatusText(claim);
  const door = !!bs?.eligible;
  const dst = brojState(bs);

  const openEdit = () => {
    if (claim) {
      setForm({
        bookerName: claim.booker_name,
        bookerPhone: formatPhone(claim.booker_phone),
        productId: claim.product_id ?? "",
        paidOn: claim.paid_on,
        bookingNo: claim.booking_no ?? "",
      });
    }
    setErr("");
    setEditing(true);
  };

  const send = async () => {
    const e = validateNaverForm(form, kstToday());
    if (e) return setErr(e);
    setErr("");
    setBusy(true);
    try {
      await submitNaverClaim(form);
      await qc.invalidateQueries({ queryKey: NAVER_KEY });
      setEditing(false);
      toast.success("보냈어요. 데스크가 네이버 예약을 확인하면 앱이 열려요.");
    } catch (x) {
      setErr((x as Error)?.message || "보내지 못했어요.");
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    setBusy(true);
    try {
      await cancelNaverClaim();
      await qc.invalidateQueries({ queryKey: NAVER_KEY });
    } catch (x) {
      toast.error((x as Error)?.message || "취소하지 못했어요.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cn("rounded-2xl border border-border bg-card p-4 text-left", className)}>
      <p className="text-body font-black text-foreground">네이버로 결제했어요</p>

      {!showForm && st && (
        <div className="mt-2.5 flex items-start gap-2.5">
          {st.tone === "ok" ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
          ) : st.tone === "bad" ? (
            <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden />
          ) : (
            <Clock3 className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
          )}
          <div className="min-w-0">
            <p className="text-body font-bold text-foreground">{st.title}</p>
            <p className="mt-0.5 text-label leading-relaxed text-muted-foreground">{st.body}</p>
            {claim && (
              <p className="mt-1 text-label text-muted-foreground">
                {claim.product_name} · {dayText(claim.paid_on)} 결제 · 예약자 {claim.booker_name}
              </p>
            )}
          </div>
        </div>
      )}
      {!showForm && claim?.status === "waiting" && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={openEdit} disabled={busy} className="rounded-xl border border-border py-2.5 text-label font-bold text-foreground active:scale-[0.99] disabled:opacity-50">
            내용 고치기
          </button>
          <button type="button" onClick={() => void cancel()} disabled={busy} className="rounded-xl border border-border py-2.5 text-label font-bold text-muted-foreground active:scale-[0.99] disabled:opacity-50">
            보낸 것 취소
          </button>
        </div>
      )}

      {showForm && (
        <div className="mt-3 space-y-3">
          {claim?.status === "rejected" && st && (
            <p className="rounded-xl bg-destructive/10 px-3 py-2.5 text-label leading-relaxed text-destructive">{st.body}</p>
          )}
          <NaverPayFields value={form} onChange={setForm} products={products} />
          {err && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-label font-medium text-destructive">{err}</p>}
          <button type="button" onClick={() => void send()} disabled={busy} className="w-full rounded-xl bg-primary py-3 text-body font-bold text-primary-foreground active:scale-[0.99] disabled:opacity-50">
            {busy ? "보내는 중..." : "데스크에 확인 요청 보내기"}
          </button>
          {editing && (
            <button type="button" onClick={() => setEditing(false)} className="w-full py-1.5 text-label font-bold text-muted-foreground">
              그대로 두기
            </button>
          )}
        </div>
      )}

      {/* 출입문 얼굴 사진 — 첫날 바로 들어오게 (승인 전에도 보낼 수 있다 · 선릉역점 만 18세 이상) */}
      {door && claim && claim.status !== "rejected" && (
        <div className="mt-3 flex items-center gap-3 rounded-xl bg-muted/50 px-3.5 py-3">
          <DoorOpen className="h-5 w-5 shrink-0 text-primary" aria-hidden />
          <p className="min-w-0 flex-1 text-label leading-relaxed text-foreground">{BROJ_STATE_TEXT[dst]}</p>
          {(dst === "none" || dst === "withdraw") && (
            <button type="button" onClick={() => setPhotoOpen(true)} className="shrink-0 rounded-lg bg-primary px-3 py-2 text-label font-bold text-primary-foreground active:scale-95">
              사진 보내기
            </button>
          )}
        </div>
      )}
      {photoOpen && (
        <FaceEnrollSheet
          doorOnly
          broj
          branchName={profile?.branch_name ?? NAVER_BRANCH}
          onClose={() => {
            setPhotoOpen(false);
            void qc.invalidateQueries({ queryKey: BROJ_KEY });
          }}
        />
      )}
    </div>
  );
};

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div>
    <label className="mb-1 block text-label font-medium text-muted-foreground">{label}</label>
    {children}
  </div>
);

export default NaverPayClaimCard;
