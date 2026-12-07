/**
 * 🎓 수험생 할인 칸 — 수강권 가격표 맨 위 (2026-11-30 대표님 「수험생들 수험표 업로드후 1개월은 10% 할인 3개월은 +1개월 할인
 *    + 글러브 붕대 무료증정 월 몇만원 대 총 얼마 할인 등을 자세히 표현해주고 마이복서 153에서 수험생들 결제할수있도록」)
 *
 *   · 주인공 숫자 하나씩: 3개월+1개월 = 「월 13만 5천 원」 · 1개월 = 「19만 8천 원」. 아래에 1개월권으로 같은 기간 · 덜 내는 돈 ·
 *     증정품 · 총 혜택. 숫자는 모두 상품 행에서 센다(lib/examPromo).
 *   · 수험표가 없으면 「수험표 올리고 이 가격으로 결제」 → 사진 창 → 올리면 바로 결제 확인 창(부모 MembershipProducts 의 askConfirm).
 *     올리자마자 결제할 수 있고, 관장님은 관리자 홈에서 사진을 보고 확인 · 반려한다. 처음 오는 날 데스크가 원본을 보고 증정품을 준다.
 *   · 받을 수 있나는 서버가 센다(my_promo_status) — 결제 때도 같은 함수로 다시 본다(payment_orders 트리거).
 *   · 열려 있는 행사가 없거나 다른 지점 회원이면 아무것도 안 보인다(코치진은 미리 본다).
 *   · (2026-12-02 대표님 「수능 이벤트는 전체 공개 하지말고 수험생인가요? 물어보고 수험표 업로드를 한 회원에게만 가격표를 공개」)
 *     수험표를 아직 안 낸 회원(반려 포함)에게는 가격 없이 「수험생인가요?」 판만 — 「네, 수험표 올리기」로 사진을 내면 그때 가격표가 열린다.
 *     「아니에요」는 이번에 앱을 연 동안 이 칸을 접는다. 코치진은 늘 가격표까지 본다(미리 보기).
 *   · (2026-12-07 대표님 「수험생만 볼 수 있게」 → 「「아니에요」만 계속 숨김」) 「아니에요」를 한 번 누르면 이 기기에서 그 행사가
 *     끝날 때까지 칸이 다시 안 뜬다(localStorage NOT_EXAM_KEY = 행사 열쇠). 생년월일로 거르지 않는다 — 지금까지 앱 수험생 결제
 *     1건이 부모님 나이 계정이라(부모님이 아이 대신 결제) 나이로 거르면 그 길이 막힌다. 수험표를 낸 회원 · 코치진은 그대로.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, X, FileText } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import { HOLD_DOC_ACCEPT } from "@/lib/holdDocs";
import {
  EXAM_GIFT_TEXT,
  blockText,
  campaignEndText,
  examOptions,
  isPromoProduct,
  manwon,
  NOT_EXAM_KEY,
  pickExamCampaign,
  plusLabel,
  type PromoOption,
  type PromoProductLike,
} from "@/lib/examPromo";
import { fetchMyPromoStatus, fetchPromoCampaigns, submitExamProof } from "@/services/examPromoService";
import { cn } from "@/lib/utils";

const won = (n: number) => n.toLocaleString("ko-KR") + "원";
const PASSES = ["주5회", "주3회"] as const;
type Pass = (typeof PASSES)[number];

interface Props {
  /** 가격표에 올린 상품 전부(활성) — 이 칸이 행사 상품 · 같은 값 일반권을 골라 쓴다 */
  products: readonly PromoProductLike[];
  branch: string | null;
  isStaff: boolean;
  /** 지금 가격표 탭 (주5회 · 주3회) — 처음 보일 횟수 */
  pass: Pass;
  /** 이 상품으로 결제 확인 창 열기 */
  onBuy: (productId: string) => void;
  /** 주소에 ?exam=1 — 가입 · 공지에서 바로 사진 창으로 */
  autoOpen?: boolean;
  /** 결제 링크를 만드는 중 — 단추를 막는다 */
  busy?: boolean;
  className?: string;
}

const ExamPromoCard = ({ products, branch, isStaff, pass, onBuy, autoOpen, busy, className }: Props) => {
  const { user, profile } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Pass>(pass);
  useEffect(() => setTab(pass), [pass]);

  const campaignsQ = useQuery({ queryKey: ["153promo:campaigns"], queryFn: fetchPromoCampaigns, staleTime: 5 * 60_000 });
  const campaign = useMemo(
    () => pickExamCampaign(campaignsQ.data ?? [], branch, { isStaff }),
    [campaignsQ.data, branch, isStaff],
  );
  const statusQ = useQuery({
    queryKey: ["153promo:status", campaign?.key ?? "", user?.id ?? ""],
    queryFn: () => fetchMyPromoStatus(campaign!.key),
    enabled: !!campaign && !!user,
    staleTime: 30_000,
  });

  const promo = useMemo(
    () => (campaign ? products.filter((p) => p.promo === campaign.key) : []),
    [products, campaign],
  );
  const regular = useMemo(() => products.filter((p) => !isPromoProduct(p)), [products]);
  const passes = PASSES.filter((ps) => promo.some((p) => p.pass_type === ps));
  const shownPass: Pass = passes.includes(tab) ? tab : passes[0] ?? tab;
  const options = examOptions(promo, regular, shownPass);

  // 사진 창 — 고른 상품이 있으면 올린 뒤 바로 결제 확인 창으로
  const [sheet, setSheet] = useState<{ productId: string | null } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const closeSheet = () => {
    if (sending) return;
    setSheet(null);
    setFile(null);
  };
  useModalDismiss(!!sheet, closeSheet, { back: true });
  useEffect(() => {
    if (!file || !file.type.startsWith("image/") || /hei[cf]/i.test(file.type)) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const status = statusQ.data;
  const blocked = status ? status.blocked : null;
  // 「아니에요」 — 이 기기에서 그 행사가 끝날 때까지 다시 묻지 않기(행사 열쇠를 기억)
  const [notExamKey, setNotExamKey] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(NOT_EXAM_KEY);
    } catch {
      return null;
    }
  });
  // 「아니에요」를 누른 회원 — 칸을 안 보인다. 잘못 눌렀어도 공지의 「수험생 할인 보기」(?exam=1)로 오면 다시 보인다.
  // 수험표를 한 번이라도 낸 회원(반려 포함)은 그대로 보인다(다시 올릴 수 있게).
  const hiddenForMe = !!campaign && !isStaff && !autoOpen && !status?.claim_status && notExamKey === campaign.key;
  const opened = useRef(false);
  useEffect(() => {
    if (!autoOpen || opened.current || !status || hiddenForMe) return;
    if (status.blocked === "proof" || status.blocked === "rejected") {
      opened.current = true;
      setSheet({ productId: null });
    }
  }, [autoOpen, status, hiddenForMe]);

  if (!campaign || promo.length === 0) return null;

  const end = campaignEndText(campaign);
  const loading = !!user && statusQ.isLoading;
  const needProof = blocked === "proof" || blocked === "rejected";
  const canBuy = !!status && blocked === null;

  const headline = (() => {
    if (loading) return "수험표 사진만 올리면 이 가격으로 바로 결제돼요";
    if (!status) return "수험표 사진만 올리면 이 가격으로 바로 결제돼요";
    if (blocked === null)
      return status.claim_status === "approved"
        ? "수험표 확인 끝 · 할인 가격으로 결제할 수 있어요"
        : "수험표를 받았어요 · 지금 바로 결제할 수 있어요";
    if (blocked === "used") return "수험생 할인을 받으셨어요 · 처음 오시는 날 수험표 원본을 보여 주세요";
    return blockText(blocked, campaign) ?? "";
  })();

  const buy = (o: PromoOption) => {
    if (canBuy) onBuy(o.product.id);
    else if (needProof) setSheet({ productId: o.product.id });
  };
  const buyLabel = (o: PromoOption) => {
    if (loading) return "확인 중...";
    if (canBuy) return `${won(o.product.price)} 결제하기`;
    if (needProof) return "수험표 올리고 이 가격으로 결제";
    if (blocked === "used") return "할인 받음";
    return "결제할 수 없어요";
  };

  const send = async () => {
    if (!user || !sheet) return;
    if (!file) {
      toast.error("수험표 사진을 골라 주세요");
      return;
    }
    setSending(true);
    try {
      await submitExamProof(user.id, file, {
        campaign,
        branch: profile?.branch_name ?? null,
        memberName: profile?.nickname || profile?.name || null,
      });
      await qc.invalidateQueries({ queryKey: ["153promo:status"] });
      const next = sheet.productId;
      setSheet(null);
      setFile(null);
      toast.success("수험표를 받았어요. 수험생 가격표가 열렸어요");
      if (next) onBuy(next);
    } catch (e) {
      toast.error((e as Error)?.message || "수험표를 올리지 못했어요. 다시 해 주세요");
    } finally {
      setSending(false);
    }
  };

  const picked = sheet?.productId ? options.find((o) => o.product.id === sheet.productId) ?? null : null;

  // 가격표는 수험표를 낸 회원(확인 중 · 확인됨 · 할인 받음)과 코치진에게만
  const gated = !isStaff && (!status || needProof);
  if (gated && hiddenForMe) return null;
  const sayNotExam = () => {
    setNotExamKey(campaign.key);
    try {
      window.localStorage.setItem(NOT_EXAM_KEY, campaign.key);
    } catch {
      /* 저장이 막혀도 이번 화면은 접힌다 */
    }
  };

  return (
    <section
      className={cn("overflow-hidden rounded-2xl border border-reward/40 bg-card", className)}
      aria-label="수험생 할인"
    >
      <div className="bg-reward/10 px-4 pb-3 pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-body font-black text-foreground">🎓 {campaign.title}</p>
          <span className="shrink-0 rounded-full bg-background px-2.5 py-1 text-micro font-bold text-reward">{end}</span>
        </div>
        <p className="mt-1 text-label leading-snug text-muted-foreground">
          {gated ? (blocked === "rejected" ? headline : "수험표를 올린 분께만 수험생 전용 가격표가 열려요") : headline}
        </p>
      </div>

      {gated ? (
        <div className="p-4 pt-3">
          <p className="text-body font-black text-foreground">수험생인가요?</p>
          <p className="mt-0.5 text-label text-muted-foreground">
            올해 수능 수험표 사진을 올리면 바로 가격표를 보고 결제할 수 있어요.
          </p>
          <button
            onClick={() => (user ? setSheet({ productId: null }) : undefined)}
            disabled={loading || !user}
            className="mt-3 w-full rounded-xl bg-primary py-3 text-body font-bold text-primary-foreground transition-all active:scale-[0.98] disabled:opacity-40"
          >
            {loading ? "확인 중..." : "네, 수험표 올리기"}
          </button>
          <button
            onClick={sayNotExam}
            className="mt-2 w-full rounded-xl bg-muted py-2.5 text-label font-bold text-muted-foreground active:scale-95"
          >
            아니에요
          </button>
        </div>
      ) : (
      <div className="p-4 pt-3">
        {passes.length > 1 && (
          <div role="tablist" aria-label="횟수" className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
            {passes.map((ps) => (
              <button
                key={ps}
                role="tab"
                aria-selected={shownPass === ps}
                onClick={() => setTab(ps)}
                className={cn(
                  "rounded-lg py-2 text-label font-bold transition-all active:scale-95",
                  shownPass === ps ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
                )}
              >
                {ps}
              </button>
            ))}
          </div>
        )}

        <div className="space-y-2.5">
          {options.map((o) =>
            o.kind === "plus" ? (
              <div key={o.product.id} className="rounded-xl border border-border bg-background p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-label font-black text-foreground">{plusLabel(o)}</p>
                  <span className="shrink-0 rounded-full bg-[#f97316]/10 px-2 py-0.5 text-micro font-black text-[#f97316]">
                    총 {manwon(o.benefit)} 혜택
                  </span>
                </div>
                <p className="mt-1 text-title text-foreground">월 {manwon(o.monthly)}</p>
                <p className="text-label text-muted-foreground">
                  {manwon(o.product.price)}에 {o.months}개월 다녀요
                </p>
                <dl className="mt-2.5 space-y-1 border-t border-border/70 pt-2.5 text-label">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">1개월권으로 {o.months}달 다니면</dt>
                    <dd className="tabular-nums text-muted-foreground line-through">{won(o.normal)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">덜 내는 돈</dt>
                    <dd className="font-bold tabular-nums text-foreground">{manwon(o.saving)}</dd>
                  </div>
                  {o.gift > 0 && (
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-muted-foreground">{EXAM_GIFT_TEXT} 무료</dt>
                      <dd className="font-bold tabular-nums text-foreground">{manwon(o.gift)} 상당</dd>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3 border-t border-border/70 pt-1.5">
                    <dt className="font-black text-foreground">총 혜택</dt>
                    <dd className="font-black tabular-nums text-reward">{manwon(o.benefit)}</dd>
                  </div>
                </dl>
                <button
                  onClick={() => buy(o)}
                  disabled={busy || (!canBuy && !needProof)}
                  className="mt-3 w-full rounded-xl bg-primary py-3 text-body font-bold text-primary-foreground transition-all active:scale-[0.98] disabled:opacity-40"
                >
                  {buyLabel(o)}
                </button>
              </div>
            ) : (
              <div key={o.product.id} className="rounded-xl border border-border bg-background p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-label font-black text-foreground">
                    {o.months}개월 {o.offPct}% 할인
                  </p>
                  <span className="shrink-0 rounded-full bg-[#f97316]/10 px-2 py-0.5 text-micro font-black text-[#f97316]">
                    {manwon(o.saving)} 할인
                  </span>
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <p className="text-title text-foreground">{manwon(o.product.price)}</p>
                  <p className="text-label tabular-nums text-muted-foreground line-through">{won(o.normal)}</p>
                </div>
                <button
                  onClick={() => buy(o)}
                  disabled={busy || (!canBuy && !needProof)}
                  className="mt-3 w-full rounded-xl border border-primary bg-background py-2.5 text-body font-bold text-primary transition-all active:scale-[0.98] disabled:opacity-40"
                >
                  {buyLabel(o)}
                </button>
              </div>
            ),
          )}
        </div>

        <p className="mt-3 text-micro leading-relaxed text-muted-foreground">
          처음 오시는 날 수험표 원본을 보여 주세요{options.some((o) => o.gift > 0) ? ` · ${EXAM_GIFT_TEXT}는 그때 드려요` : ""} · 한 사람 한 번 ·{" "}
          {end.replace("까지", "")} 결제분까지
        </p>
      </div>
      )}

      {sheet && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 sm:items-center" onClick={closeSheet}>
          <div
            className="max-h-[88dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-2xl bg-card p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="수험표 올리기"
          >
            <div className="mb-1 flex items-center justify-between">
              <h3 className="text-body font-black text-foreground">수험표 올리기</h3>
              <button onClick={closeSheet} aria-label="닫기" className="rounded-lg p-1 text-muted-foreground active:scale-95">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-label leading-relaxed text-muted-foreground">
              수능 수험표를 찍어서 올려 주세요. 이름만 보이면 돼요. 수험번호는 가려도 괜찮아요.
            </p>

            {picked && (
              <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-muted/50 px-3 py-2.5">
                <span className="min-w-0 truncate text-label font-bold text-foreground">
                  {shownPass} {picked.kind === "plus" ? plusLabel(picked) : `${picked.months}개월 ${picked.offPct}% 할인`}
                </span>
                <span className="shrink-0 text-label font-black tabular-nums text-foreground">{won(picked.product.price)}</span>
              </div>
            )}

            <input
              ref={fileRef}
              type="file"
              accept={HOLD_DOC_ACCEPT}
              className="hidden"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            <button
              onClick={() => fileRef.current?.click()}
              disabled={sending}
              className="mt-3 flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-border bg-background px-3 py-5 text-label font-bold text-foreground transition-all active:scale-[0.99] disabled:opacity-50"
            >
              {preview ? (
                <img src={preview} alt="고른 수험표" className="max-h-56 w-full rounded-lg bg-muted object-contain" />
              ) : file ? (
                <span className="flex items-center gap-1.5">
                  <FileText className="h-4 w-4" /> {file.name}
                </span>
              ) : (
                <>
                  <Camera className="h-6 w-6 text-muted-foreground" />
                  사진 찍기 · 고르기
                </>
              )}
              {file && <span className="text-micro font-normal text-muted-foreground">눌러서 다른 사진으로 바꾸기</span>}
            </button>

            <p className="mt-2.5 text-micro leading-relaxed text-muted-foreground">
              사진은 관장님이 확인하면 바로 지워요. 처음 오시는 날 수험표 원본을 보여 주세요.
            </p>

            <button
              onClick={send}
              disabled={sending || !file}
              className="mt-3 w-full rounded-xl bg-primary py-3 text-body font-bold text-primary-foreground transition-all active:scale-[0.98] disabled:opacity-40"
            >
              {sending ? "올리는 중..." : picked ? "올리고 결제하기" : "올리고 가격표 보기"}
            </button>
            <button
              onClick={closeSheet}
              disabled={sending}
              className="mt-2 w-full rounded-xl bg-muted py-2.5 text-body font-bold text-muted-foreground active:scale-95"
            >
              다음에 할게요
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

export default ExamPromoCard;
