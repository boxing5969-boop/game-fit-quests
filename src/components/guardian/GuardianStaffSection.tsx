/**
 * 회원 상세(지도진) › 「보호자」 — 연결된 엄마 · 아빠 보기 · 데스크 QR 만들기 · 끊기 (2026-11-23 대표님 「추천대로」).
 *
 * 권한은 서버(guardian_staff_links · guardian_invite_create_for · guardian_unlink — 같은 지점 코치 · 지점장 · 전체관리자)가 본다.
 * 서버에 함수가 없거나 권한이 없으면 칸을 안 그린다. QR(24시간 · 한 번)은 처음 열 때만 따로 받는다.
 * 미성년 · 나이를 모르는 회원은 데스크 QR 로 바로 이어지고, 성인 회원은 본인이 앱에서 수락해야 이어진다.
 * 2026-11-30: 보호자가 앱에서 이름 · 번호로 보낸 요청(parent_request) — 미성년 · 나이 모름이면 「확인하고 연결」(보호자를 확인한 뒤) ·
 *   수험생 할인 행사 중이면 「수험표 원본 확인」(staff_exam_verify — 사진 없이 할인 결제가 열린다 · 보호자 결제도).
 */
import { Suspense, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { GraduationCap, HeartHandshake, QrCode } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { copyText } from "@/lib/appInvite";
import { lazyWithRetry } from "@/lib/lazyWithRetry";
import { pickExamCampaign } from "@/lib/examPromo";
import { RELATION_LABEL, guardianInviteUrl } from "@/lib/guardian";
import { fetchPromoCampaigns } from "@/services/examPromoService";
import {
  createGuardianInviteFor,
  staffConfirmGuardian,
  staffExamVerify,
  useGuardianActions,
  useGuardianStaffLinks,
  type InviteMade,
} from "@/services/guardianService";

const GuardianQrSheet = lazyWithRetry(() => import("./GuardianQrSheet"));

const kstText = (iso: string | null): string | null => {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
};

interface Props {
  memberId: string;
  memberName: string;
}

const GuardianStaffSection = ({ memberId, memberName }: Props) => {
  const { data } = useGuardianStaffLinks(memberId);
  const { unlink, changed } = useGuardianActions();
  const [qr, setQr] = useState<InviteMade | null>(null);
  const [making, setMaking] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [linking, setLinking] = useState<string | null>(null);
  const [examBusy, setExamBusy] = useState(false);
  // 수험생 할인 행사 — 내 지점 행사가 열려 있을 때만 「수험표 원본 확인」 (관리자는 어느 지점이든)
  const { profile, role } = useAuth();
  const campaignsQ = useQuery({ queryKey: ["153promo:campaigns"], queryFn: fetchPromoCampaigns, staleTime: 5 * 60_000 });
  const examCampaign = useMemo(
    () =>
      pickExamCampaign(campaignsQ.data ?? [], profile?.branch_name ?? null, {
        isStaff: role === "admin" || role === "super_admin",
      }),
    [campaignsQ.data, profile?.branch_name, role],
  );

  if (!data) return null;

  const confirmLink = async (id: string) => {
    if (linking) return;
    setLinking(id);
    try {
      await staffConfirmGuardian(id);
      toast.success("보호자와 연결했어요 · 보호자 휴대폰에 알림이 가요");
      await changed();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "연결하지 못했어요");
    } finally {
      setLinking(null);
    }
  };

  const verifyExam = async () => {
    if (examBusy) return;
    setExamBusy(true);
    try {
      const r = await staffExamVerify(memberId);
      toast.success(r.already ? "이미 수험표가 확인된 회원이에요" : "수험표 원본 확인 · 수험생 할인 결제가 열렸어요");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "확인하지 못했어요");
    } finally {
      setExamBusy(false);
    }
  };
  const url = qr ? guardianInviteUrl(qr.token, window.location.origin) : "";

  const make = async () => {
    if (making) return;
    setMaking(true);
    try {
      setQr(await createGuardianInviteFor(memberId));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "QR 을 만들지 못했어요");
    } finally {
      setMaking(false);
    }
  };

  const doUnlink = (id: string) => {
    if (confirm !== id) {
      setConfirm(id);
      return;
    }
    setConfirm(null);
    unlink.mutate(id, {
      onSuccess: () => toast.success("보호자 연결을 끊었어요"),
      onError: (e) => toast.error(e instanceof Error ? e.message : "연결을 끊지 못했어요"),
    });
  };

  const ageNote =
    data.minor === true ? "미성년 회원 · QR 로 바로 연결" : data.minor === false ? "성인 회원 · 본인이 앱에서 수락해야 연결" : "나이 정보 없음 · QR 로 바로 연결";

  return (
    <div className="rounded-xl border border-border bg-card px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-1.5 text-label text-muted-foreground">
          <HeartHandshake className="h-4 w-4" /> 보호자
        </span>
        <button
          type="button"
          onClick={() => void make()}
          disabled={making}
          className="flex shrink-0 items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-micro font-bold text-primary-foreground active:scale-95 disabled:opacity-60"
        >
          <QrCode className="h-3.5 w-3.5" />
          {making ? "만드는 중" : "보호자 연결 QR"}
        </button>
      </div>
      {data.links.length === 0 ? (
        <p className="mt-1.5 text-label text-foreground">연결된 보호자가 없어요</p>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {data.links.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-label font-medium text-foreground">
                {RELATION_LABEL[l.relation]} · {l.name}
                {l.status === "pending" && (
                  <span className="ml-1.5 text-micro font-bold text-primary">
                    {l.via === "parent_request" && data.minor !== false ? "확인 기다림" : "회원 수락 기다림"}
                  </span>
                )}
              </span>
              {l.status === "pending" && l.via === "parent_request" && data.minor !== false && (
                <button
                  type="button"
                  onClick={() => void confirmLink(l.id)}
                  disabled={linking === l.id}
                  className="shrink-0 rounded-lg bg-primary px-2.5 py-1 text-micro font-bold text-primary-foreground active:scale-95 disabled:opacity-60"
                >
                  {linking === l.id ? "잇는 중" : "확인하고 연결"}
                </button>
              )}
              <button
                type="button"
                onClick={() => doUnlink(l.id)}
                disabled={unlink.isPending}
                className={`shrink-0 rounded-lg px-2.5 py-1 text-micro font-bold active:scale-95 disabled:opacity-60 ${
                  confirm === l.id ? "bg-destructive text-destructive-foreground" : "bg-secondary text-secondary-foreground"
                }`}
              >
                {confirm === l.id ? "한 번 더 누르면 끊겨요" : "끊기"}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1.5 text-micro text-muted-foreground">{ageNote} · 보호자는 출석 시각 · 운동 시간 · 레벨 · 코치 한마디만 봐요</p>
      {data.links.some((l) => l.status === "pending" && l.via === "parent_request" && data.minor !== false) && (
        <p className="mt-1 text-micro font-bold text-foreground">앱에서 온 보호자 요청이에요. 보호자(어머님 · 아버님)가 맞는지 확인한 뒤 「확인하고 연결」을 눌러 주세요</p>
      )}
      {examCampaign && (
        <div className="mt-2.5 flex items-center justify-between gap-3 border-t border-border pt-2.5">
          <span className="flex min-w-0 items-center gap-1.5 text-label text-muted-foreground">
            <GraduationCap className="h-4 w-4 shrink-0" /> 수험생 할인 · 수험표 원본을 봤으면
          </span>
          <button
            type="button"
            onClick={() => void verifyExam()}
            disabled={examBusy}
            className="shrink-0 rounded-lg bg-secondary px-2.5 py-1 text-micro font-bold text-secondary-foreground active:scale-95 disabled:opacity-60"
          >
            {examBusy ? "확인 중" : "수험표 원본 확인"}
          </button>
        </div>
      )}
      {qr && (
        <Suspense fallback={null}>
          <GuardianQrSheet
            url={url}
            memberName={memberName}
            expiresText={kstText(qr.expiresAt)}
            needsAccept={qr.minor === false}
            onClose={() => {
              setQr(null);
              void changed();
            }}
            onCopy={() => void copyText(url).then((ok) => (ok ? toast.success("링크를 복사했어요") : toast.error("복사하지 못했어요")))}
          />
        </Suspense>
      )}
    </div>
  );
};

export default GuardianStaffSection;
