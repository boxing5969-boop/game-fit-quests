// 수강권 전용 화면 (/membership) — 전체메뉴 "수강권"에서 진입.
// 디지털 멤버십 카드 + 홀딩/양도/환불 신청(회원) → 관장·마스터가 승인·처리.
// 규칙 근거: 153복싱짐 통합 상품 이용약관 — 제14조(일시정지), 제15조(양도), 제18조(환불).
// 홀딩 표는 회원 이용계약서 제3조와 같은 data/gymPolicies.holdPolicy (153OS 셀프 홀딩 app_hold_policy 와도 동일).
// 서류 홀딩(부상·질병 = 진단서 등 병원 서류 · 회사 출장 = 출장 서류, lib/holdDocs → 비공개 버킷): 일반 홀딩 횟수·일수와 별도 ·
//   횟수 제한 없음 · 한 번에 7~30일 · 관장 확인 후 승인 (2026-11-30 대표님 — 옛 부상·질병은 1~90일).
import { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MILEAGE_KEY } from "@/hooks/useMileage";
import { addDays, dayText, validYmd } from "@/lib/cartPricing";
import { holdDaysOf, holdEndOf, holdRangeError, holdRangeText, holdServerMessage } from "@/lib/holdDates";
import { passRefund } from "@/lib/passRefund";
import { COOLING_OFF_TEXT } from "@/lib/refundPolicy";
import { fetchPaidPasses } from "@/services/passRefundService";
import { holdPolicy, type HoldTier, DOC_HOLD_MIN_DAYS, DOC_HOLD_MAX_DAYS, TRANSFER_FEE } from "@/data/gymPolicies";
import { uploadHoldDoc, removeHoldDoc, HOLD_DOC_ACCEPT } from "@/lib/holdDocs";
import { ArrowLeft, Pause, ArrowLeftRight, X, Clock, CheckCircle2, XCircle, Stethoscope, Paperclip, ChevronRight, Briefcase } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { isManagerRole } from "@/lib/rankLabels";
import { isStaffProfile } from "@/lib/staffDisplay";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import MembershipCard from "@/components/MembershipCard";
import RenewalStoryCard from "@/components/attendance/RenewalStoryCard";
import RenewalMileageLine from "@/components/membership/RenewalMileageLine";
import { ptTicketView, rentalUseRows } from "@/lib/gymTicketInfo";
import MembershipProducts from "@/components/MembershipProducts";
import FaceEnrollCard from "@/components/face/FaceEnrollCard";
import NaverPayClaimCard from "@/components/membership/NaverPayClaimCard";
import WinbackGiftCard from "@/components/membership/WinbackGiftCard";
import { useMyNaverClaim } from "@/services/naverPayService";
import { hasRecentPayment } from "@/services/myPayHistoryService";
import { clearPostLoginPath } from "@/lib/postLoginRedirect";
import KwsaAddOnCard from "@/components/membership/KwsaAddOnCard";
import PushOptInCard from "@/components/notifications/PushOptInCard";

interface MReq {
  id: string;
  type: string;
  status: string;
  hold_days: number | null;
  /** 쉬는 기간 — 회원이 고른 날(승인이 늦으면 승인한 날부터로 밀린다). 2026-12-31 전 신청은 없음 */
  hold_start: string | null;
  hold_end: string | null;
  hold_kind: string | null; // regular | medical(부상·질병, 서류 첨부) | business_trip(회사 출장, 서류 첨부)
  reason: string | null;
  created_at: string;
  processed_at: string | null;
  transferee_name: string | null;
  est_refund: number | null;
}

const DAY = 86400000;
const NO_REQUESTS: MReq[] = [];

// 환불 사유 빠른 고르기 — 사유는 선택(안 적어도 신청된다 · 2026-11-30).
// 해지 전에 설문·사유를 꼭 받게 하면 공정위 소비자보호지침 개정안(2026-11)의 '취소·탈퇴 방해' 예시에 든다.
const REFUND_REASONS = ["운동할 시간이 없어요", "다쳤어요", "이사 · 이직", "비용이 부담돼요", "운동이 맞지 않아요"] as const;

// 홀딩 종류 — 일반(이용권 표대로) · 부상·질병(진단서) · 회사 출장(출장 서류). 뒤의 둘이 「서류 홀딩」(2026-11-30)
/** 결제가 끝나면 다시 읽을 것 — 마일리지 · 운동복 서비스 · 이어질 수강권 · 환불 예상액 · 행사 칸 · 결제 내역 */
const PAID_KEYS = [MILEAGE_KEY, ["rental-gift"], ["membership", "upcoming-start"], ["membership", "paid-passes"], ["153kwsa"], ["153promo:status"], ["myPayHistory"]] as const;
const PAID_TOAST = "paid-return";

type HoldKind = "regular" | "medical" | "business_trip";
const isDocKind = (k: string | null | undefined) => k === "medical" || k === "business_trip";
const HOLD_DATE_CLS =
  "h-full min-w-0 flex-1 bg-transparent text-body font-bold tabular-nums text-foreground focus:outline-none disabled:opacity-40 [&::-webkit-date-and-time-value]:text-left";

const fmt = (d: string) => new Date(d).toLocaleDateString("ko-KR");
const won = (n: number) => n.toLocaleString("ko-KR") + "원";

const typeLabel = (t: string) =>
  t === "hold"
    ? "홀딩"
    : t === "transfer"
    ? "양도"
    : t === "refund"
    ? "환불"
    : t === "postpone"
    ? "연기"
    : t === "exam"
    ? "수험생 할인 · 수험표" // 2026-11-30 — 올리자마자 결제할 수 있고, 관장님이 사진을 확인한다
    : t;
const statusMeta = (s: string) =>
  s === "approved"
    ? { label: "승인됨", cls: "bg-status-complete/15 text-status-complete", Icon: CheckCircle2 }
    : s === "rejected"
    ? { label: "반려됨", cls: "bg-destructive/15 text-destructive", Icon: XCircle }
    : { label: "대기 중", cls: "bg-status-pending/15 text-status-pending", Icon: Clock };

const MembershipPage = () => {
  const navigate = useNavigate();
  const { profile, role, user, refreshProfile } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const qc = useQueryClient();
  const memEnd = (profile as { membership_end?: string } | null)?.membership_end ?? null;
  const regDate = (profile as { gym_reg_date?: string } | null)?.gym_reg_date ?? null;
  // 지도진(profiles.is_staff)은 역할이 member 여도 무제한 이용권 (2026-09-23).
  // 홀딩·양도·환불 "본사 테스트 모드" 는 관리 역할(관장·본사)에게만 — 코치님 화면엔 안 보인다.
  const isManager = role === "branch_manager" || role === "admin" || role === "super_admin";
  const isStaff = isManagerRole(role) || isStaffProfile(profile);
  const canRequest = !!memEnd || isManager;
  // PT 수업권만 있는 회원도 카드(남은 횟수·락카·운동복)를 본다 (2026-10-19 · 운동복 2026-10-27)
  const hasMembership = isStaff || !!memEnd || !!ptTicketView(profile) || rentalUseRows(profile).length > 0;

  // 결제 페이지에서 돌아옴(?paid=1) — 얼굴 출석 카드를 「결제 완료! 얼굴 출석도 등록할까요?」로 · 아래에서 반영될 때까지 다시 읽는다
  const [paidReturn] = useState(() => searchParams.get("paid") === "1");
  // 생활건강체육진흥회 전용 링크로 가입하고 막 들어옴(?kwsa=1) — 얼굴 출석 · MOU 용품 칸을 강조 (2026-12-07)
  const [kwsaReturn] = useState(() => searchParams.get("kwsa") === "1");
  // 「사진 부탁」 알림을 누르고 들어옴(?photo=1) — 얼굴 출석 카드로 내려 주고 코치 확인 사진 줄을 강조 (2026-12-10 진흥회 명단)
  const [photoAsk] = useState(() => searchParams.get("photo") === "1");
  // 네이버 예약 결제 손님(?naver=1 · 문서 87) — 「네이버로 결제했어요」 카드 · 확인되면 얼굴 출석 등록 강조
  const [naverReturn] = useState(() => searchParams.get("naver") === "1");
  const { data: naverClaim } = useMyNaverClaim();
  const naverOpen = naverClaim?.status === "waiting" || naverClaim?.status === "rejected";
  const naverDone = naverReturn && naverClaim?.status === "matched";
  const [modal, setModal] = useState<null | "hold" | "transfer" | "refund">(null);
  // 환불 창 1장째 = 「환불 전에 확인해 주세요」(손해액 + 홀딩 · 양도 대안, 한 번만) → 2장째 = 신청서 (2026-11-30)
  const [refundStep, setRefundStep] = useState<"check" | "form">("check");
  // 쉬는 기간 = 시작하는 날 + 일수. 시작하는 날을 바꾸면 끝나는 날이 같은 일수로 따라온다(일수 null = 끝나는 날을 안 고름)
  const [holdStart, setHoldStart] = useState("");
  const [holdLen, setHoldLen] = useState<number | null>(null);
  const [holdKind, setHoldKind] = useState<HoldKind>("regular");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [medConsent, setMedConsent] = useState(false);
  const [reason, setReason] = useState("");
  const [tName, setTName] = useState("");
  const [tPhone, setTPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // 양도 · 환불 · 부상 홀딩 규정 — 접어 두고 필요할 때 (2026-10-28 리디자인 — 설명은 접기)
  const [rulesOpen, setRulesOpen] = useState(false);

  // 「홀딩이 승인됐어요」 알림을 누르고 들어옴(?mine=1) — 이미 열려 있던 화면이면 다시 읽고, 아래에서 「내 신청 내역」으로 내려 준다 (2026-12-31)
  const mineAsk = searchParams.get("mine") === "1";
  const uid = user?.id;
  const requestsQ = useQuery({
    queryKey: ["membership", "requests", uid, mineAsk],
    enabled: !!uid && canRequest,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    networkMode: "always",
    queryFn: async (): Promise<MReq[]> => {
      const { data, error } = await (supabase as any)
        .from("membership_requests")
        .select("id, type, status, hold_days, hold_start, hold_end, hold_kind, reason, created_at, processed_at, transferee_name, est_refund")
        .eq("user_id", uid)
        .order("created_at", { ascending: false });
      if (error) throw error;
      if (!Array.isArray(data)) throw new Error("신청 내역을 확인하지 못했어요");
      return data;
    },
  });
  const requestsReady = !!uid && canRequest && requestsQ.isSuccess && !requestsQ.isFetching;
  const requests = requestsQ.isSuccess ? requestsQ.data : NO_REQUESTS;
  const activeUid = useRef(uid);
  useEffect(() => {
    activeUid.current = uid;
    setModal(null);
    setDocFile(null);
    return () => { activeUid.current = undefined; };
  }, [uid, canRequest, isManager]);

  useEffect(() => clearPostLoginPath(), []); // 로그인하고 이 화면으로 돌아왔으면 적어 둔 주소를 지운다
  useEffect(() => {
    if (searchParams.get("paid") === "1") setSearchParams({}, { replace: true }); // 새로고침 때 또 뜨지 않게
  }, [searchParams, setSearchParams]);

  // 결제 페이지에서 돌아옴 → 반영될 때까지 다시 읽는다. 결제선생 통보는 결제하고 1~4초 뒤에 온다(실측 32건).
  //   예전엔 「3초 뒤 다시 읽기」가 주소에서 paid=1 을 지우는 순간 스스로 취소돼 한 번도 돌지 않았다 — 통보가 화면보다 늦으면
  //   결제했는데 옛 만료일과 「연장하기」가 그대로 보였다 (2026-12-31 검수).
  const refreshRef = useRef(refreshProfile);
  refreshRef.current = refreshProfile;
  useEffect(() => {
    if (mineAsk) void refreshRef.current?.(); // 승인하면서 늘어난 만료일
  }, [mineAsk]);
  const mineRef = useRef<HTMLDivElement>(null);
  const hasRequests = requests.length > 0;
  useEffect(() => {
    if (!mineAsk || !hasRequests) return;
    // 위의 상품 목록이 늦게 뜨면 자리가 밀린다 → 두 번 더 맞춘다. 회원이 손을 대면 그만둔다
    const timers = [300, 1000, 2000].map((ms) =>
      window.setTimeout(() => mineRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), ms),
    );
    const stop = () => timers.forEach((t) => window.clearTimeout(t));
    window.addEventListener("touchstart", stop, { once: true, passive: true });
    window.addEventListener("wheel", stop, { once: true, passive: true });
    return () => {
      stop();
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("wheel", stop);
    };
  }, [mineAsk, hasRequests]);
  useEffect(() => {
    if (!paidReturn || !uid) return;
    let left = 12; // 2.5초마다 30초까지
    let more = 2; // 통보를 본 뒤 두 번 더 — 기간 · 마일리지가 다 반영될 때까지
    let said = false;
    let off = false;
    let t = 0;
    const again = async () => {
      const paid = await hasRecentPayment(uid).catch(() => false);
      if (off) return;
      void refreshRef.current?.();
      for (const queryKey of PAID_KEYS) void qc.invalidateQueries({ queryKey });
      if (paid && !said) {
        said = true;
        toast.success("결제가 확인됐어요. 수강권에 바로 반영돼요.", { id: PAID_TOAST });
      }
      if (paid ? more-- > 0 : --left > 0) t = window.setTimeout(() => void again(), 2500);
      else if (!paid)
        toast("결제가 아직 확인되지 않았어요. 결제를 마치셨다면 다시 결제하지 말고 잠시만 기다려 주세요.", { id: PAID_TOAST, duration: 10_000 });
    };
    // 알림 틀이 화면에 붙은 다음에 — 바로 부르면 글이 사라진다
    t = window.setTimeout(() => {
      toast.loading("결제를 확인하고 있어요", { id: PAID_TOAST, duration: 35_000 });
      void again();
    }, 0);
    return () => {
      off = true;
      window.clearTimeout(t);
      toast.dismiss(PAID_TOAST);
    };
  }, [paidReturn, uid, qc]);

  // ── 약관 기반 계산 ──────────────────────────────
  // 승인된 홀딩은 만료일을 그만큼 늘렸으므로, 계약 개월 계산에서 빼야 홀딩해도 구간이 바뀌지 않는다 (환불 이용일수는 lib/passRefund).
  // 부상·질병 홀딩도 만료일을 늘리므로 날짜 계산에서는 빼고(allHoldDays), 일반 홀딩 횟수·일수 한도에서는 제외한다.
  const approvedHolds = requests.filter((r) => r.type === "hold" && r.status === "approved");
  const allHoldDays = approvedHolds.reduce((s, r) => s + (r.hold_days || 0), 0);
  // 일반 홀딩 횟수·일수에는 서류 홀딩(부상·질병 · 출장)을 세지 않는다 — 서류 홀딩은 횟수 제한 없음
  const regularHolds = approvedHolds.filter((r) => !isDocKind(r.hold_kind));
  const usedHoldCount = regularHolds.length;
  const usedHoldDays = regularHolds.reduce((s, r) => s + (r.hold_days || 0), 0);
  const totalDays = useMemo(
    () => (regDate && memEnd ? Math.round((new Date(memEnd).getTime() - new Date(regDate).getTime()) / DAY) : null),
    [regDate, memEnd],
  );
  const contractDays = totalDays != null ? Math.max(0, totalDays - allHoldDays) : null;
  // 만료된 이용권은 일반 홀딩 불가(부상·질병은 서류 기간이 이용 중이었다면 관장 판단으로 가능)
  const todayKst = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const memEndDay = validYmd(memEnd);
  const expired = !!memEndDay && memEndDay < todayKst;
  const contractMonths = contractDays ? contractDays / 30 : null;

  // 일시정지(홀딩) 자격 — 회원 이용계약서 제3조: 1~2개월 불가 · 3~4개월 1회 15일 · 5~11개월 2회 합계 30일 · 12개월 이상 3회 합계 60일
  // (1회 최대 3~4개월 15일, 5개월 이상 30일). 부상·질병 홀딩은 이 표와 별도.
  const holdTier: HoldTier | null =
    isManager
      ? holdPolicy(12) // 본사 테스트: 12개월+ 자격으로 가정
      : contractMonths == null
      ? null
      : holdPolicy(Math.round(contractMonths));
  const remainCount = holdTier ? Math.max(0, holdTier.maxCount - usedHoldCount) : 0;
  const remainDays = holdTier ? Math.max(0, holdTier.maxDays - usedHoldDays) : 0;
  // 이번 신청 최대 = min(남은 합계, 1회 최대) — 5개월 이상은 30일까지 한 번에 몰아 쓸 수 있다
  const perRequestMax = holdTier ? Math.min(remainDays, holdTier.perHold) : 0;
  const pendingHold = requests.some((r) => r.type === "hold" && r.status === "pending");
  const regularEligible = (isManager || !expired) && !!holdTier && holdTier.maxCount > 0 && remainCount > 0 && perRequestMax > 0;
  // 서류 홀딩(부상·질병 · 출장)은 한 번에 7~30일(DB membership_requests_hold_days_chk 와 같음) · 일반은 1일 ~ 이번 최대
  const docHold = isDocKind(holdKind);
  const holdMin = docHold ? DOC_HOLD_MIN_DAYS : 1;
  const holdMax = docHold ? DOC_HOLD_MAX_DAYS : perRequestMax;
  const holdStartOk = !!validYmd(holdStart);
  const holdEnd = holdStartOk && holdLen != null ? holdEndOf(holdStart, holdLen) : "";
  // 지나간 날짜 · 수강권이 끝난 뒤 시작 · 일수 한도 — 까닭을 보여 주고 신청 단추를 끈다(서버도 같은 규칙)
  const holdError = holdRangeError(holdStart, holdEnd, { today: todayKst, memEnd, minDays: holdMin, maxDays: holdMax });
  // 서류 홀딩(부상·질병 · 출장)은 이용권만 있으면 언제든 서류를 첨부해 신청(관장 승인). 대기 중 신청이 있으면 하나씩.
  const holdEligible = !pendingHold;

  // 제15조 양도 — 1회만
  const transferApproved = requests.some((r) => r.type === "transfer" && r.status === "approved");
  const transferUsed = transferApproved || requests.some((r) => r.type === "transfer" && r.status === "pending");

  // 환불 예상액 — 이번 수강권(앱 결제)의 결제 금액 − 1개월 정상가 ÷ 30 × 이용일수 − 위약금 10% (lib/passRefund · 2026-12-31).
  // 최종은 관장이 153경영앱에서 확정. 환불 창을 열 때만 읽고, 못 읽어도 신청은 막지 않는다.
  const paidPassesQ = useQuery({
    queryKey: ["membership", "paid-passes", uid],
    enabled: modal === "refund" && !!uid,
    staleTime: 60_000,
    retry: 1,
    queryFn: () => fetchPaidPasses(uid as string),
  });
  const est = useMemo(
    () => (paidPassesQ.data ? passRefund({ passes: paidPassesQ.data, requests, memEnd, today: todayKst }) : null),
    [paidPassesQ.data, requests, memEnd, todayKst],
  );
  const pendingRefund = requests.some((r) => r.type === "refund" && r.status === "pending");

  const holdPresets = (docHold ? [7, 14, 21, 30] : [7, 15, 30]).filter((d) => d >= holdMin && d <= holdMax);

  const pickHoldKind = (k: HoldKind) => {
    setHoldKind(k);
    setDocFile(null);
    setHoldLen(k === "medical" ? 14 : k === "business_trip" ? DOC_HOLD_MIN_DAYS : Math.min(7, perRequestMax || 7));
  };

  // 환불 대신 고를 수 있는 길 — 홀딩(대기 중 신청이 없을 때 · 일반이 안 되면 부상·질병) · 양도(1회)
  const refundHasAlt = holdEligible || !transferUsed;

  const canApply = (t: "hold" | "transfer" | "refund") =>
    requestsReady && !submitting && (t === "hold" ? holdEligible : t === "transfer" ? !transferUsed : !pendingRefund);

  const openModal = (t: "hold" | "transfer" | "refund") => {
    if (!canApply(t)) return;
    setReason("");
    setTName("");
    setTPhone("");
    setDocFile(null);
    setMedConsent(false);
    if (t === "hold") {
      setHoldStart(todayKst);
      pickHoldKind(regularEligible ? "regular" : "medical");
    }
    // 대안이 하나도 없으면 확인 장을 건너뛰고 바로 신청서 (신청서에도 예상 환불액 · 손해액이 그대로 있다)
    if (t === "refund") setRefundStep(refundHasAlt ? "check" : "form");
    setModal(t);
  };

  const submit = async () => {
    if (!user || !modal || !canApply(modal)) return;
    if (modal === "transfer" && (!tName.trim() || !tPhone.trim())) {
      toast.error("양수인 이름과 연락처를 입력해주세요");
      return;
    }
    const medical = modal === "hold" && holdKind === "medical";
    const withDoc = modal === "hold" && isDocKind(holdKind);
    if (modal === "hold" && !withDoc && !regularEligible) {
      toast.error("일반 홀딩은 더 신청할 수 없어요. 부상·질병은 진단서, 회사 출장은 출장 서류를 첨부해 신청해 주세요");
      return;
    }
    if (withDoc && !docFile) {
      toast.error(medical ? "진단서 등 병원 서류를 첨부해 주세요" : "출장 서류(출장 명령서 · 출장 확인서 등)를 첨부해 주세요");
      return;
    }
    if (medical && !medConsent) {
      toast.error("건강정보 수집·이용에 동의해야 부상·질병 홀딩을 신청할 수 있어요");
      return;
    }
    if (modal === "hold" && holdError) {
      toast.error(holdError);
      return;
    }
    setSubmitting(true);
    let uploadedPath: string | null = null;
    try {
      // 다른 기기에서 먼저 신청·승인한 경우 서류를 올리기 전에 멈춘다.
      const latest = await requestsQ.refetch();
      if (activeUid.current !== user.id) return;
      if (!latest.isSuccess) {
        setModal(null);
        toast.error("신청 내역을 확인하지 못해 전송하지 않았어요. 다시 확인해 주세요.");
        return;
      }
      const changed = latest.data.length !== requests.length || latest.data.some((row, i) =>
        row.id !== requests[i].id || row.status !== requests[i].status || row.hold_days !== requests[i].hold_days
      );
      if (changed) {
        setModal(null);
        toast("신청 내역이 바뀌었어요. 최신 내역을 확인해 주세요.");
        return;
      }
      const payload: Record<string, unknown> = {
        user_id: user.id,
        branch_name: profile?.branch_name ?? null,
        type: modal,
        reason: reason.trim() || null,
        member_name: profile?.nickname || profile?.name || null,
      };
      if (modal === "hold") {
        payload.hold_start = holdStart;
        payload.hold_end = holdEnd;
        payload.hold_days = holdLen;
        if (withDoc && docFile) {
          uploadedPath = await uploadHoldDoc(user.id, docFile);
          payload.hold_kind = holdKind;
          payload.doc_path = uploadedPath;
          // 건강정보 별도 동의 시각 — 부상·질병만(서버가 필수로 확인). 출장 서류는 건강정보가 아니다
          if (medical) payload.med_consent_at = new Date().toISOString();
        }
      }
      if (modal === "transfer") {
        payload.transferee_name = tName.trim();
        payload.transferee_phone = tPhone.trim();
      }
      if (modal === "refund") {
        payload.payment_total = est?.paid ?? null;
        payload.est_refund = est?.refund ?? null;
      }
      const { error } = await (supabase as any).from("membership_requests").insert(payload);
      if (error) throw error;
      toast.success(
        withDoc
          ? `${medical ? "부상·질병" : "출장"} 홀딩 신청이 접수되었습니다. 관장님이 서류를 확인한 뒤 처리합니다`
          : "신청이 접수되었습니다",
      );
      setModal(null);
      setReason("");
      setTName("");
      setTPhone("");
      setDocFile(null);
      setMedConsent(false);
      await requestsQ.refetch();
    } catch (e) {
      // 신청이 들어가지 않았으면 방금 올린 서류도 지운다(건강정보를 남기지 않게)
      if (uploadedPath) void removeHoldDoc(uploadedPath);
      const err = e as { code?: string; message?: string };
      if (err?.code === "23505") {
        setModal(null);
        toast.error("이미 접수된 신청이 있어요. 신청 내역을 확인해 주세요.");
        await requestsQ.refetch();
      } else {
        toast.error(holdServerMessage(err?.message) ?? "신청 실패: " + (err?.message || ""));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg px-4 pb-24 pt-4">
      <div className="mb-6 flex items-center gap-3">
        <button onClick={() => navigate(-1)} className="rounded-full bg-secondary p-2 active:scale-95">
          <ArrowLeft className="h-5 w-5 text-secondary-foreground" />
        </button>
        {/* 제목만 — 결제 · 양도 · 환불 · 홀딩은 아래 단추가 말한다 (2026-10-28 리디자인) */}
        <h1 className="min-w-0 text-title text-foreground">수강권</h1>
      </div>

      <div className="space-y-4">
        {/* 다시 시작 21일 건강습관 수강권 — 선물이 왔거나 받은 분만 (?gift=1 이면 강조 · 문서 88) */}
        <WinbackGiftCard highlight={searchParams.get("gift") === "1"} />
        {hasMembership ? (
          <>
            <MembershipCard />
            {/* 나의 153 기록 — 수강권이 끝나 갈 때 지금까지 쌓은 출석 (이 화면이 결제 화면이라 버튼은 없다 · 2026-10-21) */}
            <RenewalStoryCard showCta={false} />
            {/* 수강권 끝나기 3일 안 · 마일리지 1,000점 이상 — 결제 화면에 마일리지가 미리 들어가 있다는 한 줄 (선릉역점 · 문서 91) */}
            <RenewalMileageLine />
          </>
        ) : (
          <div className="rounded-2xl border border-dashed border-border p-6 text-center">
            <span className="text-title">🎫</span>
            <p className="mt-2 text-body font-medium text-foreground">아직 등록된 수강권이 없습니다</p>
            <p className="mt-1 text-label leading-relaxed text-muted-foreground">아래에서 수강권을 골라 결제해 주세요</p>
          </div>
        )}

          {/* 얼굴 출석 등록 — 얼굴 키오스크 지점 · 153OS 준비됨일 때만 보인다 (2026-12-01 대표님 「수강권 등록할때 … 사진찍어서 … 153os에 바로 등록되게」) */}
          {/* 네이버 예약으로 결제했어요 — 보낼 것 · 확인 중 · 못 찾음일 때 (확인되면 수강권 카드로 보인다) */}
          {(naverOpen || (naverReturn && !naverDone)) && <NaverPayClaimCard />}

          {(hasMembership || paidReturn || kwsaReturn || photoAsk || naverDone) && (
            <FaceEnrollCard
              highlight={paidReturn || kwsaReturn || photoAsk || naverDone}
              highlightTitle={photoAsk && !paidReturn ? "회원 확인 사진을 남겨 주세요" : kwsaReturn && !paidReturn ? "가입 완료! 얼굴 사진 한 장을 등록해 주세요" : naverDone && !paidReturn ? "네이버 결제 확인 끝! 얼굴 출석도 등록해 주세요" : undefined}
              askPhoto={photoAsk}
            />
          )}

          {/* 생활건강체육진흥회 회원 전용 MOU 용품 — 진흥회 명단에 있는 회원만 보인다 (2026-12-07 대표님) */}
          <KwsaAddOnCard highlight={kwsaReturn} />

          {/* 수강권 결제 — 회원: 상품 결제하기 / 관장·마스터: 상품 관리 */}
          <MembershipProducts />

          {/* 홀딩/양도/환불 신청 — 회원은 본인 수강권 기준, 본사는 테스트 모드 */}
          {canRequest && (
            <>
              {isManager && (
                <div className="rounded-xl border border-primary/30 bg-primary/5 px-3 py-2.5 text-micro leading-relaxed text-muted-foreground">
                  <span className="font-bold text-primary">관리자 테스트 모드</span> — 무제한 계정이라 실제 회원에겐 없는 신청 버튼이 테스트용으로 표시됩니다. 신청하면 아래 내역과 홈 화면 관리 메뉴에서 승인/반려를 확인할 수 있습니다.
                </div>
              )}
              {/* 큰 단추는 홀딩 · 양도 두 개 — 환불은 이 화면 아래 「환불 신청」 줄 (2026-11-30 대표님 · 같은 화면에 그대로 둔다) */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={() => openModal("hold")}
                  disabled={!canApply("hold")}
                  className="flex flex-col items-center gap-1.5 rounded-2xl border border-border bg-card py-4 text-body font-bold text-foreground transition-all active:scale-95 disabled:opacity-50"
                >
                  <Pause className="h-5 w-5 text-status-pending" />
                  {pendingHold ? "신청 중" : "홀딩"}
                </button>
                <button
                  onClick={() => openModal("transfer")}
                  disabled={!canApply("transfer")}
                  className="flex flex-col items-center gap-1.5 rounded-2xl border border-border bg-card py-4 text-body font-bold text-foreground transition-all active:scale-95 disabled:opacity-50"
                >
                  <ArrowLeftRight className="h-5 w-5 text-primary" />
                  {transferApproved ? "양도 승인됨" : transferUsed ? "양도 신청 중" : "양도"}
                </button>
              </div>

              {/* 자격 안내 (약관 기준) */}
              <div className="rounded-xl bg-muted/40 px-4 py-3">
                {requestsQ.isFetching || requestsQ.isPending ? (
                  <p role="status" className="text-label text-muted-foreground">신청 내역을 확인하고 있어요.</p>
                ) : requestsQ.isError ? (
                  <div role="alert" className="space-y-1 text-label">
                    <p>신청 내역을 불러오지 못했어요. 신청이나 환불 문의는 데스크에서도 가능해요.</p>
                    <button type="button" onClick={() => void requestsQ.refetch()} className="min-h-10 font-bold text-foreground underline underline-offset-2">
                      다시 확인
                    </button>
                  </div>
                ) : (
                  <p className="text-label leading-relaxed text-foreground">
                    {expired && !isManager
                      ? "이용권이 만료되어 일반 홀딩은 신청할 수 없어요."
                      : holdTier && holdTier.maxCount > 0
                        ? `홀딩 남은 ${remainCount}회 · ${remainDays}일 · 한 번에 최대 ${holdTier.perHold}일${isManager ? " (관리자 테스트)" : ` (약정 ${Math.round(contractMonths ?? 0)}개월 기준)`}`
                        : holdTier
                          ? "1~2개월 이용권은 일반 홀딩이 없어요."
                          : "일반 홀딩 가능 여부는 데스크에서 확인해 드려요."}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => setRulesOpen((v) => !v)}
                  aria-expanded={rulesOpen}
                  className="mt-1.5 text-label font-bold text-muted-foreground underline-offset-2 active:underline"
                >
                  부상 · 출장 홀딩 · 양도 · 환불 규정 {rulesOpen ? "접기" : "보기"}
                </button>
                {rulesOpen && (
                  <ul className="mt-2 space-y-1.5 text-label leading-relaxed text-muted-foreground">
                    <li>
                      부상·질병은 진단서, 회사 출장은 출장 서류를 첨부하면 위 횟수·일수와 별도로 홀딩할 수 있어요 — 횟수 제한 없이 한 번에{" "}
                      {DOC_HOLD_MIN_DAYS}~{DOC_HOLD_MAX_DAYS}일 (관장님이 서류를 확인한 뒤 승인).
                    </li>
                    <li>양도 1회 가능 · 수수료 {won(TRANSFER_FEE)} (관장 승인 후 처리, 재양도 불가).</li>
                    <li>
                      환불은 결제금액에서 이용하신 기간(홀딩 기간 제외)과 위약금(결제금액의 10%)을 빼서 산정하며, 지급 장비(글러브 50,000원·붕대 10,000원)·부대서비스는 별도 반영될 수 있습니다. 카드 수수료 등 다른 비용은 받지 않으며, 최종 금액은 관장님이 확정합니다. {COOLING_OFF_TEXT}
                    </li>
                  </ul>
                )}
              </div>

              {/* 승인을 기다리는 동안 — 휴대폰 알림을 안 켠 회원에게만 (2026-12-31) */}
              {pendingHold && <PushOptInCard variant="hold" />}

              {/* 내 신청 내역 */}
              {requests.length > 0 && (
                <div ref={mineRef} className={`scroll-mt-20 rounded-2xl border bg-card ${mineAsk ? "border-primary shadow-elev-2" : "border-border"}`}>
                  <div className="border-b border-border px-4 py-2.5 text-label font-bold text-foreground">내 신청 내역</div>
                  <div className="divide-y divide-border">
                    {requests.map((r) => {
                      const base = statusMeta(r.status);
                      // 수험표는 '대기'여도 이미 할인 결제가 열려 있다 → 「확인 중」 · 확인되면 「확인됨」
                      const m = r.type === "exam" && r.status !== "rejected" ? { ...base, label: r.status === "approved" ? "확인됨" : "확인 중" } : base;
                      return (
                        <div key={r.id} className="flex items-start justify-between gap-3 px-4 py-3">
                          <div className="min-w-0">
                            <p className="text-body font-semibold text-foreground">
                              {r.type === "hold" && r.hold_kind === "medical"
                                ? "부상·질병 홀딩"
                                : r.type === "hold" && r.hold_kind === "business_trip"
                                ? "출장 홀딩"
                                : typeLabel(r.type)}
                              {r.type === "hold" && r.hold_days ? ` ${r.hold_days}일` : ""}
                              {r.type === "transfer" && r.transferee_name ? ` → ${r.transferee_name}` : ""}
                              {r.type === "refund" && r.est_refund != null ? ` (예상 ${won(r.est_refund)})` : ""}
                            </p>
                            {r.hold_start && r.hold_end && (
                              <p className="mt-0.5 text-label tabular-nums text-foreground">{holdRangeText(r.hold_start, r.hold_end)}</p>
                            )}
                            {r.reason && <p className="mt-0.5 truncate text-label text-muted-foreground">{r.reason}</p>}
                            <p className="mt-0.5 text-label text-muted-foreground">{fmt(r.created_at)} 신청</p>
                          </div>
                          <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-micro font-bold ${m.cls}`}>
                            <m.Icon className="h-3 w-3" />
                            {m.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 환불 신청 — 큰 단추 대신 맨 아래 한 줄. 숨기거나 단계를 늘리지 않는다:
                  전자상거래법 제21조의2 ①4(2025-02-14 시행)가 앱에서 해지를 찾기 어렵게 두거나 절차를 복잡하게 하는 것을 금지한다.
                  결제(위 MembershipProducts)와 같은 화면 · 글자 크기는 본문 보조(text-label) 그대로 (2026-11-30) */}
              <button
                type="button"
                onClick={() => openModal("refund")}
                disabled={!canApply("refund")}
                className="flex w-full items-center justify-between rounded-xl px-4 py-3 text-label text-muted-foreground transition-colors active:bg-muted/40 disabled:opacity-60"
              >
                <span>{pendingRefund ? "환불 신청 처리 중" : "환불 신청"}</span>
                {!pendingRefund && <ChevronRight className="h-4 w-4" />}
              </button>
            </>
          )}
        </div>

      {/* 신청 모달 */}
      {modal && canRequest && !requestsQ.isError && (
        // z-[70] + 높이 한도 + 안쪽 스크롤 (2026-11-30 회원 제보 「밑에 신청이 안 돼요」 — 서류 홀딩 안내가 붙어 창이 화면보다 길어지자
        // 신청 단추가 화면 밖 · 아래 메뉴 바(z-50) 뒤로 숨었다. 같은 화면 결제 창 MembershipProducts 와 같은 방식)
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 px-4" onClick={() => setModal(null)}>
          <div
            className="max-h-[88dvh] w-full max-w-sm overflow-y-auto overscroll-contain rounded-2xl border border-border bg-card p-5 shadow-elev-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-body font-bold text-foreground">
                {modal === "hold"
                  ? "수강권 홀딩 신청"
                  : modal === "transfer"
                  ? "수강권 양도 신청"
                  : refundStep === "check"
                  ? "환불 전에 확인해 주세요"
                  : "수강권 환불 신청"}
              </h2>
              <button onClick={() => setModal(null)} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted active:scale-95">
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 홀딩 — 종류(일반 / 부상·질병 / 출장) + 쉬는 기간 · 서류 홀딩 둘은 횟수 제한 없이 7~30일 (2026-11-30) */}
            {modal === "hold" && (
              <div className="mb-4">
                <div className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
                  <button
                    type="button"
                    onClick={() => pickHoldKind("regular")}
                    disabled={!regularEligible}
                    className={`flex items-center justify-center gap-1 rounded-lg py-2 text-label font-bold transition-all active:scale-95 disabled:opacity-40 ${
                      holdKind === "regular" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
                    }`}
                  >
                    <Pause className="h-3.5 w-3.5" /> 일반
                  </button>
                  <button
                    type="button"
                    onClick={() => pickHoldKind("medical")}
                    className={`flex items-center justify-center gap-1 rounded-lg py-2 text-label font-bold transition-all active:scale-95 ${
                      holdKind === "medical" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
                    }`}
                  >
                    <Stethoscope className="h-3.5 w-3.5" /> 부상·질병
                  </button>
                  <button
                    type="button"
                    onClick={() => pickHoldKind("business_trip")}
                    className={`flex items-center justify-center gap-1 rounded-lg py-2 text-label font-bold transition-all active:scale-95 ${
                      holdKind === "business_trip" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
                    }`}
                  >
                    <Briefcase className="h-3.5 w-3.5" /> 회사 출장
                  </button>
                </div>

                {docHold && (
                  <p className="mb-2 rounded-xl bg-primary/10 px-3 py-2 text-label leading-relaxed text-foreground">
                    {holdKind === "medical" ? "진단서" : "출장 서류"}를 첨부하면 <b>횟수 제한 없이</b> 한 번에 {DOC_HOLD_MIN_DAYS}~
                    {DOC_HOLD_MAX_DAYS}일 쉴 수 있어요. 관장님이 서류를 확인한 뒤 승인해요.
                  </p>
                )}

                {/* 며칠부터 며칠까지 (2026-12-16 대표님) — 휴대폰 달력이 지난 날을 막지 않는 기기도 있어 고른 뒤에도 까닭을 보인다 */}
                <p className="mb-1.5 text-label font-medium text-muted-foreground">
                  쉬는 기간 (
                  {docHold
                    ? `${holdKind === "medical" ? "서류의 치료·안정 기간" : "출장 기간"} 안에서 · ${holdMin}~${holdMax}일`
                    : `남은 ${remainCount}회 · 이번에 최대 ${perRequestMax}일`}
                  )
                </p>
                <div className="divide-y divide-border rounded-xl border border-border bg-background">
                  <label className="flex h-12 items-center gap-3 px-3">
                    <span className="w-[5.5em] shrink-0 text-label font-bold text-muted-foreground">시작하는 날</span>
                    <input
                      type="date"
                      value={holdStart}
                      min={todayKst}
                      max={memEndDay && !expired ? memEndDay : undefined}
                      onChange={(e) => setHoldStart(e.target.value)}
                      className={HOLD_DATE_CLS}
                    />
                  </label>
                  <label className="flex h-12 items-center gap-3 px-3">
                    <span className="w-[5.5em] shrink-0 text-label font-bold text-muted-foreground">끝나는 날</span>
                    <input
                      type="date"
                      value={holdEnd}
                      disabled={!holdStartOk}
                      min={holdStartOk ? holdEndOf(holdStart, holdMin) : undefined}
                      max={holdStartOk ? holdEndOf(holdStart, Math.max(holdMin, holdMax)) : undefined}
                      onChange={(e) => setHoldLen(validYmd(e.target.value) ? holdDaysOf(holdStart, e.target.value) : null)}
                      className={HOLD_DATE_CLS}
                    />
                  </label>
                </div>
                {holdPresets.length > 0 && (
                  <div className="mt-2 flex gap-2">
                    {holdPresets.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setHoldLen(d)}
                        aria-pressed={holdLen === d}
                        className={`flex-1 rounded-xl py-2 text-body font-bold transition-all active:scale-95 ${
                          holdLen === d ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {d}일
                      </button>
                    ))}
                  </div>
                )}
                <div className="mt-2 text-label leading-relaxed" aria-live="polite">
                  {holdError || holdLen == null ? (
                    <p className="font-bold text-destructive">{holdError}</p>
                  ) : (
                    <p className="text-foreground">
                      {/* 글씨 크게에서도 날짜 하나는 한 줄에 */}
                      <b className="tabular-nums">
                        <span className="whitespace-nowrap">{dayText(holdStart, todayKst)}</span> ~{" "}
                        <span className="whitespace-nowrap">{dayText(holdEnd, todayKst)}</span> <span className="whitespace-nowrap">· {holdLen}일</span>
                      </b>
                      {memEndDay && (
                        <span className="block">
                          승인되면 만료일이 <span className="whitespace-nowrap">{dayText(addDays(memEndDay, holdLen), todayKst)}로</span> 늘어나요
                        </span>
                      )}
                    </p>
                  )}
                </div>
                <p className="mt-1 text-micro leading-relaxed text-muted-foreground">
                  지나간 날짜는 신청할 수 없어요. 승인이 시작하는 날보다 늦으면 승인한 날부터 같은 일수로 쉬어요.
                </p>

                {docHold && (
                  <>
                    <p className="mb-1.5 mt-3 text-label font-medium text-muted-foreground">
                      {holdKind === "medical"
                        ? "진단서 (소견서 · 입퇴원 확인서 등 병원 서류)"
                        : "출장 서류 (출장 명령서 · 출장 확인서 등 출장 기간이 보이는 회사 서류)"}
                    </p>
                    <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-border bg-background px-3 py-3 text-body text-foreground transition-all active:scale-[0.99]">
                      <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 truncate">{docFile ? docFile.name : "사진 찍기 또는 파일 선택 (사진·PDF)"}</span>
                      <input
                        type="file"
                        accept={HOLD_DOC_ACCEPT}
                        className="hidden"
                        onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
                      />
                    </label>
                    <p className="mt-1 text-micro leading-relaxed text-muted-foreground">
                      {holdKind === "medical"
                        ? "주민등록번호(특히 뒷자리)는 가리고 올려 주세요. 진단명과 치료·안정 기간만 보이면 됩니다."
                        : "주민등록번호는 가리고 올려 주세요. 이름 · 회사 · 출장 기간만 보이면 됩니다. 서류는 관장님이 승인·반려하면 바로 지워요."}
                    </p>

                    {holdKind === "medical" && (
                      <label className="mt-3 flex items-start gap-2 rounded-xl bg-muted/40 px-3 py-2.5 text-micro leading-relaxed text-muted-foreground">
                        <input
                          type="checkbox"
                          checked={medConsent}
                          onChange={(e) => setMedConsent(e.target.checked)}
                          className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                        />
                        <span>
                          <b className="text-foreground">[필수] 건강정보 수집·이용 동의</b> — 목적: 부상·질병 홀딩 심사 · 항목: 병원 서류에 적힌 진단명·치료 기간 · 보관: 관장님이 승인·반려하면 바로 삭제. 동의하지 않으면 부상·질병 홀딩은 신청할 수 없고, 일반 홀딩은 그대로 이용할 수 있습니다.
                        </span>
                      </label>
                    )}
                  </>
                )}
              </div>
            )}

            {/* 양도 — 양수인 정보 */}
            {modal === "transfer" && (
              <div className="mb-4 space-y-2">
                <div className="rounded-xl bg-muted/40 px-3 py-2 text-micro leading-relaxed text-muted-foreground">
                  양도 수수료 {won(TRANSFER_FEE)} · 1회만 가능 · 재양도 불가. 관장님 승인 후 처리됩니다.
                </div>
                <input
                  value={tName}
                  onChange={(e) => setTName(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-body text-foreground"
                  placeholder="양수인 이름"
                />
                <input
                  value={tPhone}
                  onChange={(e) => setTPhone(e.target.value)}
                  inputMode="tel"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-body text-foreground"
                  placeholder="양수인 연락처"
                />
              </div>
            )}

            {/* 환불 1장째 — 손해액 + 홀딩 · 양도 대안 (한 번만 · 세 단추 같은 크기 · 「환불 계속하기」를 작거나 흐리게 만들지 않는다:
                같은 법 ①3 잘못된 계층구조) */}
            {modal === "refund" && refundStep === "check" && (
              <div className="space-y-2.5">
                {est && est.loss > 0 ? (
                  <div className="rounded-xl bg-destructive/10 px-3 py-3 text-center">
                    <p className="text-body font-black text-destructive">지금 환불하면 약 {won(est.loss)} 손해예요</p>
                    <p className="mt-0.5 text-micro text-muted-foreground">
                      {est.lines.map((l) => l.name).join(" + ")} · 결제 {won(est.paid)}
                    </p>
                    <p className="mt-0.5 text-micro text-muted-foreground">
                      예상 환불액 {won(est.refund)} · 최종 금액은 관장님이 확정해요
                    </p>
                  </div>
                ) : est ? (
                  // 손해가 없는 때 = 결제한 지 7일 안 · 시작 전
                  <div className="rounded-xl bg-muted/40 px-3 py-3 text-center">
                    <p className="text-body font-black text-foreground">{won(est.refund)}을 모두 돌려받아요</p>
                    <p className="mt-0.5 text-micro text-muted-foreground">
                      {est.lines.map((l) => l.name).join(" + ")} · 결제한 지 7일 안이고 시작 전이라 위약금이 없어요
                    </p>
                    <p className="mt-0.5 text-micro text-muted-foreground">최종 금액은 관장님이 확정해요</p>
                  </div>
                ) : (
                  <p className="rounded-xl bg-muted/40 px-3 py-2.5 text-label leading-relaxed text-muted-foreground">
                    {paidPassesQ.isPending
                      ? "예상 환불액을 계산하고 있어요"
                      : "환불은 이용하신 기간과 위약금(결제금액의 10%)을 빼고 돌려드려요. 최종 금액은 관장님이 확정해요."}
                  </p>
                )}
                <p className="pt-1 text-label font-bold text-foreground">이런 방법도 있어요</p>
                {canApply("hold") && (
                  <button
                    type="button"
                    onClick={() => openModal("hold")}
                    className="w-full rounded-xl border border-border bg-background px-3 py-3 text-left transition-all active:scale-[0.99]"
                  >
                    <span className="flex items-center gap-1.5 text-body font-bold text-foreground">
                      {regularEligible ? (
                        <>
                          <Pause className="h-4 w-4 text-status-pending" /> 잠깐 쉬기 · 홀딩
                        </>
                      ) : (
                        <>
                          <Stethoscope className="h-4 w-4 text-status-pending" /> 다치거나 출장이면 · 서류 홀딩
                        </>
                      )}
                    </span>
                    <span className="mt-0.5 block text-label leading-relaxed text-muted-foreground">
                      {regularEligible
                        ? `손해 없이 최대 ${perRequestMax}일 쉬고, 쉰 만큼 만료일이 늘어나요 (남은 ${remainCount}회)`
                        : `진단서나 출장 서류를 첨부하면 횟수 제한 없이 한 번에 ${DOC_HOLD_MIN_DAYS}~${DOC_HOLD_MAX_DAYS}일 쉴 수 있어요`}
                    </span>
                  </button>
                )}
                {canApply("transfer") && (
                  <button
                    type="button"
                    onClick={() => openModal("transfer")}
                    className="w-full rounded-xl border border-border bg-background px-3 py-3 text-left transition-all active:scale-[0.99]"
                  >
                    <span className="flex items-center gap-1.5 text-body font-bold text-foreground">
                      <ArrowLeftRight className="h-4 w-4 text-primary" /> 다른 분께 넘기기 · 양도
                    </span>
                    <span className="mt-0.5 block text-label leading-relaxed text-muted-foreground">
                      남은 기간을 그대로 넘겨요 · 수수료 {won(TRANSFER_FEE)} · 1회
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRefundStep("form")}
                  className="w-full rounded-xl border border-border bg-background py-3 text-body font-bold text-foreground transition-all active:scale-[0.99]"
                >
                  환불 계속하기
                </button>
              </div>
            )}

            {/* 환불 2장째 — 예상액 */}
            {modal === "refund" && refundStep === "form" && (
              <div className="mb-4 rounded-xl border border-border bg-muted/30 p-3 text-label leading-relaxed">
                {est ? (
                  <>
                    {est.lines.map((l, i) => (
                      <div key={`${l.start}-${i}`} className={i > 0 ? "mt-2 border-t border-border pt-2" : ""}>
                        <div className="flex items-center justify-between gap-3">
                          <span className="min-w-0 font-bold text-foreground">{l.name}</span>
                          <span className="shrink-0 text-muted-foreground">{dayText(l.start, todayKst)} 시작</span>
                        </div>
                        <div className="mt-1 flex items-center justify-between">
                          <span className="text-muted-foreground">결제 금액</span>
                          <span className="font-semibold text-foreground">{won(l.paid)}</span>
                        </div>
                        <div className="mt-1 flex items-center justify-between">
                          <span className="text-muted-foreground">이용 경과{l.held > 0 ? ` (홀딩 ${l.held}일 제외)` : ""}</span>
                          <span className="text-foreground">{l.start > todayKst ? "시작 전" : `${l.elapsedDays} / ${l.days}일`}</span>
                        </div>
                        <div className="mt-1 flex items-center justify-between">
                          <span className="text-muted-foreground">이용분 차감 (정상가 재산정)</span>
                          <span className="font-semibold text-destructive">{l.usedNormal > 0 ? "-" : ""}{won(l.usedNormal)}</span>
                        </div>
                        <div className="mt-1 flex items-center justify-between">
                          <span className="text-muted-foreground">위약금 {l.noPenalty ? "(결제 7일 안 · 시작 전)" : "(10%)"}</span>
                          <span className={l.noPenalty ? "text-foreground" : "font-semibold text-destructive"}>{l.noPenalty ? "없음" : `-${won(l.penalty)}`}</span>
                        </div>
                        {est.lines.length > 1 && (
                          <div className="mt-1 flex items-center justify-between">
                            <span className="text-muted-foreground">돌려받을 금액</span>
                            <span className="font-semibold text-foreground">{won(l.refund)}</span>
                          </div>
                        )}
                      </div>
                    ))}
                    <div className="mt-2 flex items-center justify-between border-t border-border pt-2">
                      <span className="font-bold text-foreground">예상 환불액</span>
                      <span className="text-body font-black text-primary">{won(est.refund)}</span>
                    </div>
                    {est.loss > 0 && (
                      <div className="mt-2 rounded-lg bg-destructive/10 px-2.5 py-2 text-center">
                        <span className="text-micro font-bold text-destructive">지금 환불하면 약 {won(est.loss)} 손해예요</span>
                      </div>
                    )}
                    {est.partial && (
                      <p className="mt-1.5 text-micro text-foreground">앱에서 결제하지 않은 기간은 이 금액에 들어 있지 않아요. 관장님이 함께 계산해 드려요.</p>
                    )}
                    <p className="mt-1.5 text-micro text-muted-foreground">할인 상품은 중도 해지 시 이용기간이 정상가로 재산정됩니다. 예상액은 1개월 정상가(무제한 22만원 · 주3회 18만원) ÷ 30일 기준이고, 앱에서 승인된 홀딩 기간은 빼고 계산합니다. 지급 장비·부대서비스는 별도이며 최종 금액은 관장님이 확정합니다.</p>
                  </>
                ) : (
                  <p className="text-muted-foreground">
                    {paidPassesQ.isPending
                      ? "예상 환불액을 계산하고 있어요"
                      : paidPassesQ.isError
                      ? "결제 기록을 불러오지 못했어요. 그대로 신청하셔도 돼요. 관장님이 계산해서 알려 드려요."
                      : "앱 결제 기록만으로는 예상액을 계산할 수 없어요. 신청하시면 관장님이 계산해서 알려 드려요."}
                  </p>
                )}
              </div>
            )}

            {/* 사유 · 신청 단추 — 환불 확인 장(1장째)에서는 숨긴다 */}
            {!(modal === "refund" && refundStep === "check") && (
            <>
            <div className="mb-4">
              <label className="mb-1.5 block text-label font-medium text-muted-foreground">사유 (선택)</label>
              {modal === "refund" && (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {REFUND_REASONS.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setReason((cur) => (cur === t ? "" : t))}
                      className={`rounded-full px-2.5 py-1 text-micro font-bold transition-all active:scale-95 ${
                        reason === t ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                className="w-full resize-none rounded-xl border border-border bg-background px-3 py-2 text-body text-foreground"
                placeholder={
                  modal === "hold"
                    ? holdKind === "medical"
                      ? "예: 다쳐서 4주 동안 운동이 어렵습니다 (진단명은 서류로 확인하니 적지 않아도 돼요)"
                      : holdKind === "business_trip"
                      ? "예: 2주 동안 해외 출장입니다"
                      : "예: 개인 일정으로 2주간 이용이 어렵습니다"
                    : modal === "transfer"
                    ? "예: 지인에게 남은 기간을 양도합니다"
                    : "적지 않아도 신청돼요"
                }
              />
            </div>

            <button
              onClick={submit}
              disabled={
                !canApply(modal) ||
                (modal === "transfer" && (!tName.trim() || !tPhone.trim())) ||
                (modal === "hold" && holdKind === "regular" && !regularEligible) ||
                (modal === "hold" && holdKind === "medical" && (!docFile || !medConsent)) ||
                (modal === "hold" && holdKind === "business_trip" && !docFile) ||
                (modal === "hold" && !!holdError)
              }
              className="w-full rounded-xl bg-primary py-3 text-body font-bold text-primary-foreground transition-all active:scale-[0.98] disabled:opacity-50"
            >
              {submitting
                ? "신청 중..."
                : modal === "hold"
                ? `${holdKind === "medical" ? "부상·질병 " : holdKind === "business_trip" ? "출장 " : ""}${holdError ? "" : `${holdLen}일 `}홀딩 신청`
                : modal === "transfer"
                ? "양도 신청"
                : "환불 신청"}
            </button>
            </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default MembershipPage;
