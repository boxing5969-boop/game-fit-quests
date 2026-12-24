/**
 * 🎥 훈련 영상 — 훈련 탭 「오늘 할 것」 한 줄 (2026-11-25 · docs/features/64-스파링-영상.md)
 *   · 레벨 · 리그 상관없이 모든 회원 (2026-11-25 대표님 「레벨이랑 상관없이 회원님들이 본인의 영상과 다른 회원님들의 영상을 볼수있도록」)
 *   · 2026-11-26 회원이 직접 올리기(인스타처럼) — 대표님 「일단은 인스타그램처럼 회원님들 스스로가 직접 올리는 기능만 활성화해놓고
 *     노트북 카메라 등등 준비되면 시작하자」 → 줄은 늘 보이고 「+ 올리기」(VideoUploadSheet)
 *   · 칸: 「우리 지점」(같은 지점 · 나온 사람이 모두 공개를 켠 영상) / 「내 영상」(내가 나오거나 올린 영상 · 피드백 · 가려짐)
 *     / 「코치 확인」(코치 · 지점장만 — 신고로 가려진 영상 · 피드백 요청)
 *   · 주소 `/missions?sparvid=<영상 id>` → 그 영상, `?sparvid=1`(전체 메뉴 「훈련 영상」 · 신고 알림) → 목록. 연 뒤 주소에서 지운다.
 *     `?sparvid=mine`(12-04 전체 메뉴 「내 영상」 · 홈 링 영상 「내 영상 ›」) → 목록을 「내 영상」 칸으로.
 *   · 2026-12-02 회원 셀프 촬영(대표님 「셀프 촬영 만들어」): 링 카메라가 있는 지점이면 [● 촬영](SelfRecordSheet) ·
 *     받은 요청 · 촬영 중 · 기다림은 줄 아래 띠 · `?selfrec=<요청 id>` · `?selfrec=live` · `?selfrec=1` → 촬영 창.
 *   · 2026-12-03 「운동 끝나고 받기」(대표님 「해줘」): [받기] → 링 영상 받기 창(구간 고르기 · 미트 · 스파링) · 확인 요청은 띠 「확인하기」.
 *   · 2026-12-03 저녁: [찍기·받기] — 창 위 칸 「지금 찍기」(시작 · 끝 · 라운드 없이) · 「끝나고 받기」(대표님 「예전처럼 수동으로도」).
 *     밤(대표님 「간편하게 … 직관적이고」): 작은 [찍기·받기] 대신 큰 단추 「● 지금 찍기」 · 「끝나고 받기」(줄 아래 · 목록 창 위) → 그 칸으로 바로.
 *     전체 관리자는 첫 칸이 「전체」 — 모든 지점 · 공개 안 된 영상까지(「관리자만」 · 대표님 「관리자인나는 모든 영상을 볼수있게」).
 *   · 2026-12-22 대표님 「조금더 심플하고 쉽게 영상촬영하고 확인할수있도록」: 단추 하나 「● 영상 찍기」(링 카메라가 없거나 꺼졌으면 「휴대폰으로 찍기」 ·
 *     ?selfrec=phone) · 「내 영상」이 첫 칸 · 찍은 것은 「만드는 중」으로 바로 보인다 · 보관 · 소리는 아래 「영상 설정」에 접음.
 *   · 2026-12-02 유튜브 자동 보관(대표님 「이거진행하자」): 링 카메라 지점의 「내 영상」 맨 위 YoutubeKeepRow(켜기 · 끄기).
 *   · 2026-12-02 미트 소리(대표님 「미트트레이닝도 소리 동의서 받고 소리 나오게」): 그 아래 MittSoundRow(소리 동의 켜기 · 끄기).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { ChevronDown, ChevronRight, Film, Loader2, Plus, Video, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import { isManagerRole } from "@/lib/rankLabels";
import { isStaffProfile } from "@/lib/staffDisplay";
import { cn } from "@/lib/utils";
import { SPARRING_CAMERA_ON, kindLabel, myVideoTitle, selfPairLabel, thumbOf, whenLabel } from "@/lib/sparringVideo";
import {
  useFeedbackRequests,
  useMySparringVideos,
  usePosterUrls,
  useReported,
  useSelfStatus,
  useSharedVideos,
  type FeedbackRequest,
  type MyVideo,
  type ReportedVideo,
  type SelfStatus,
  type SharedVideo,
} from "@/services/sparringVideoService";
import { useRingCanPower, useRingReady } from "@/services/ringcamOn";
import type { AfterItem } from "@/lib/sparvidAfter";
import SelfRecordSheet, { type RecMode } from "./SelfRecordSheet";
import YoutubeKeepRow from "./YoutubeKeepRow";
import MittSoundRow from "./MittSoundRow";
import SparringVideoSheet, { type SheetVideo } from "./SparringVideoSheet";
import VideoUploadSheet from "./VideoUploadSheet";

type Tab = "branch" | "mine" | "coach";

const fromMine = (v: MyVideo): SheetVideo => ({
  video_id: v.video_id,
  provider: v.provider,
  external_id: v.external_id,
  kind: v.kind,
  title: v.title,
  caption: v.caption,
  recorded_at: v.recorded_at,
  opponent_name: v.opponent_name,
  my_share_ok: v.my_share_ok,
  others_share_ok: v.others_share_ok,
  is_mine: true,
  is_upload: !!v.is_upload,
  status: v.status ?? "ready",
});

const fromShared = (v: SharedVideo, staff: boolean): SheetVideo => ({
  video_id: v.video_id,
  provider: v.provider,
  external_id: v.external_id,
  kind: v.kind,
  title: v.title,
  caption: v.caption,
  recorded_at: v.recorded_at,
  names: v.names,
  is_mine: v.is_mine,
  my_share_ok: v.my_share_ok,
  others_share_ok: v.is_mine ? true : null,
  staff_view: staff,
});

const fromReported = (v: ReportedVideo): SheetVideo => ({
  video_id: v.video_id,
  provider: v.provider,
  external_id: v.external_id,
  kind: v.kind,
  caption: v.caption,
  recorded_at: v.recorded_at,
  names: v.names,
  is_mine: false,
  status: "hidden",
  reasons: v.reasons,
  staff_view: true,
});

const fromRequest = (v: FeedbackRequest): SheetVideo => ({
  video_id: v.video_id,
  provider: v.provider,
  external_id: v.external_id,
  kind: v.kind,
  caption: v.caption,
  recorded_at: v.recorded_at,
  names: v.names,
  is_mine: false,
  staff_view: true,
});

const isPublic = (v: MyVideo) => v.my_share_ok && v.others_share_ok !== false;

const Row = ({
  thumb,
  title,
  sub,
  note,
  noteStrong,
  badge,
  badgeWarn,
  onClick,
}: {
  thumb: string | null;
  title: string;
  sub: string;
  note?: string;
  noteStrong?: boolean;
  badge?: string;
  badgeWarn?: boolean;
  onClick: () => void;
}) => (
  <li>
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-2 text-left active:scale-[0.99]"
    >
      <span className="relative flex h-16 w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted">
        {thumb ? (
          <img src={thumb} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <Film className="h-6 w-6 text-muted-foreground" aria-hidden />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-body font-bold text-foreground">{title}</span>
          {badge && (
            <span
              className={cn(
                "shrink-0 rounded-full px-1.5 py-0.5 text-micro font-bold",
                badgeWarn ? "bg-amber-100 text-amber-800" : "bg-primary/15 text-primary",
              )}
            >
              {badge}
            </span>
          )}
        </span>
        <span className="block truncate text-label text-muted-foreground">{sub}</span>
        {note && (
          <span className={cn("block truncate text-label", noteStrong ? "font-bold text-primary" : "text-muted-foreground")}>{note}</span>
        )}
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
    </button>
  </li>
);

/** 큰 단추 하나 「● 영상 찍기」 — 링 카메라 지점은 링 카메라로(꺼져 있으면 휴대폰), 없는 지점은 휴대폰으로 (12-22 「조금더 심플하고 쉽게」) */
const RecButton = ({ onOpen, phone }: { onOpen: () => void; phone: boolean }) => (
  <button
    type="button"
    onClick={onOpen}
    className="flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-primary text-heading text-primary-foreground active:scale-[0.99]"
  >
    <span className="h-3 w-3 shrink-0 rounded-full bg-red-500 ring-2 ring-primary-foreground/70" aria-hidden />
    {phone ? "휴대폰으로 찍기" : "영상 찍기"}
  </button>
);

/** 찍었는데 아직 안 온 영상 — 「내 영상」 맨 위에 「만드는 중」으로 (12-22 · 어디까지 됐는지 여기서 확인) */
const MakingRow = ({ it }: { it: AfterItem }) => (
  <li className="flex items-center gap-3 rounded-2xl border border-dashed border-primary/40 bg-primary/5 p-3">
    <Loader2 className={cn("h-5 w-5 shrink-0 text-primary", it.status === "accepted" && "animate-spin")} aria-hidden />
    <span className="min-w-0 flex-1">
      <span className="block truncate text-body font-bold text-foreground">
        {kindLabel(it.kind)}
        {it.other_name ? ` · ${it.other_name}` : ""} · {whenLabel(it.start_at)}
      </span>
      <span className="block text-label text-muted-foreground">
        {it.status === "pending" ? `${it.other_name ?? "상대"} 님이 확인하면 만들어요` : "영상을 만들고 있어요 · 다 되면 알림이 가요"}
      </span>
    </span>
  </li>
);

/** 「153복싱짐 선릉역점」 → 「선릉역점」 */
const shortBranch = (b: string | null | undefined) => (b ?? "").replace(/^153복싱짐\s*/, "").trim();

const Empty = ({ children }: { children: string }) => (
  <p className="rounded-2xl border border-dashed border-border p-4 text-center text-label leading-relaxed text-muted-foreground">{children}</p>
);

const ListSheet = ({
  mine,
  shared,
  reported,
  requests,
  coach,
  posters,
  tab,
  setTab,
  onPick,
  onUpload,
  onRec,
  recPhone,
  ring,
  making,
  myName,
  adminAll,
  onClose,
}: {
  mine: MyVideo[];
  shared: SharedVideo[];
  reported: ReportedVideo[];
  requests: FeedbackRequest[];
  coach: boolean;
  /** 전체 관리자 — 첫 칸에 모든 지점 · 공개 안 된 영상까지(서버가 admin_only 로 표시) */
  adminAll: boolean;
  posters: Record<string, string>;
  tab: Tab;
  setTab: (t: Tab) => void;
  onPick: (v: SheetVideo) => void;
  onUpload: () => void;
  /** 「● 영상 찍기」 */
  onRec: () => void;
  /** 휴대폰으로 찍기(링 카메라가 없거나 꺼짐) */
  recPhone: boolean;
  /** 링 카메라가 있는 지점 — 유튜브 보관 · 소리 설정 */
  ring: boolean;
  /** 찍었는데 아직 안 온 영상 */
  making: AfterItem[];
  myName: string;
  onClose: () => void;
}) => {
  useModalDismiss(true, onClose, { back: true });
  const thumb = (provider: string, externalId: string, poster?: string | null) =>
    provider === "storage" ? (poster ? (posters[poster] ?? null) : null) : thumbOf(provider, externalId);
  const waiting = requests.filter((r) => r.comment_count === 0).length;
  const tabs: [Tab, string][] = [
    ["mine", `내 영상 ${mine.length}`],
    ["branch", `${adminAll ? "전체" : "우리 지점"} ${shared.length}`],
  ];
  if (coach) tabs.push(["coach", `코치 확인 ${reported.length + waiting}`]);

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="훈련 영상" className="fixed inset-0 z-[118] flex flex-col bg-background">
      <div className="flex items-center gap-2 px-4 pb-2 pt-[calc(env(safe-area-inset-top)+12px)]">
        <Video className="h-5 w-5 shrink-0 text-primary" aria-hidden />
        <p className="min-w-0 flex-1 text-heading text-foreground">훈련 영상</p>
        <button
          type="button"
          onClick={onUpload}
          className="flex h-10 items-center gap-1 rounded-full bg-secondary px-3.5 text-label font-bold text-foreground active:scale-95"
        >
          <Plus className="h-4 w-4" /> 올리기
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="닫기"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary text-foreground active:scale-95"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="mx-4 mb-3">
        <RecButton onOpen={onRec} phone={recPhone} />
      </div>
      <div
        className={cn("mx-4 mb-3 grid gap-1 rounded-full bg-secondary p-1", coach ? "grid-cols-3" : "grid-cols-2")}
        role="tablist"
        aria-label="훈련 영상 칸"
      >
        {tabs.map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cn(
              "h-9 truncate rounded-full px-1 text-label font-bold transition-all",
              tab === k ? "bg-card text-foreground shadow-elev-1" : "text-muted-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(env(safe-area-inset-bottom)+24px)]">
        {tab === "branch" && (
          <>
            <p className="mb-2 text-label text-muted-foreground">
              {adminAll
                ? "전체 관리자 화면 · 모든 지점 영상이에요 · 「관리자만」은 회원 목록에 안 보이는 영상"
                : "우리 지점 회원이 공개로 올린 영상이에요"}
            </p>
            {shared.length === 0 ? (
              <Empty>
                {adminAll ? "아직 올라온 영상이 없어요" : "아직 공개된 영상이 없어요 · 「+ 올리기」로 첫 영상을 올려 보세요"}
              </Empty>
            ) : (
              <ul className="space-y-2">
                {shared.map((v) => (
                  <Row
                    key={v.video_id}
                    thumb={thumb(v.provider, v.external_id, v.poster_path)}
                    title={v.caption || v.names || `${kindLabel(v.kind)} 영상`}
                    sub={[whenLabel(v.recorded_at), kindLabel(v.kind), adminAll ? shortBranch(v.branch_name) : ""].filter(Boolean).join(" · ")}
                    note={v.caption ? (v.names ?? undefined) : v.is_mine ? "내가 나온 영상" : undefined}
                    badge={v.admin_only ? "관리자만" : v.is_mine ? "나" : undefined}
                    badgeWarn={!!v.admin_only}
                    onClick={() => onPick(fromShared(v, coach))}
                  />
                ))}
              </ul>
            )}
          </>
        )}

        {tab === "mine" && making.length > 0 && (
          <ul className="mb-2 space-y-2">
            {making.map((it) => (
              <MakingRow key={it.id} it={it} />
            ))}
          </ul>
        )}
        {tab === "mine" &&
          (mine.length === 0 ? (
            making.length === 0 && <Empty>아직 내 영상이 없어요 · 위 단추로 찍으면 여기에 모여요</Empty>
          ) : (
            <ul className="space-y-2">
              {mine.map((v) => {
                const hidden = v.status === "hidden";
                const upload = !!v.is_upload;
                return (
                  <Row
                    key={v.video_id}
                    thumb={thumb(v.provider, v.external_id, v.poster_path)}
                    title={myVideoTitle(v, myName)}
                    sub={`${whenLabel(v.recorded_at)} · ${kindLabel(v.kind)}`}
                    note={
                      hidden
                        ? "신고가 들어와 코치님이 확인하고 있어요"
                        : v.comment_count > 0
                          ? `코치 피드백 ${v.comment_count}`
                          : !upload || v.want_feedback
                            ? "피드백 기다리는 중"
                            : isPublic(v)
                              ? "우리 지점에 공개"
                              : "나만 보기"
                    }
                    noteStrong={!hidden && v.comment_count > 0}
                    badge={hidden ? "가려짐" : isPublic(v) ? "공개" : undefined}
                    badgeWarn={hidden}
                    onClick={() => onPick(fromMine(v))}
                  />
                );
              })}
            </ul>
          ))}
        {tab === "mine" && ring && (
          <details className="group mt-4">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-1 px-1 text-label font-bold text-muted-foreground">
              영상 설정 · 보관 · 소리
              <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <YoutubeKeepRow />
            <MittSoundRow className="mb-3" />
          </details>
        )}

        {tab === "coach" && (
          <div className="space-y-5">
            <section>
              <p className="mb-2 text-body font-bold text-foreground">🚩 신고 {reported.length > 0 ? reported.length : ""}</p>
              {reported.length === 0 ? (
                <Empty>신고로 가려진 영상이 없어요</Empty>
              ) : (
                <ul className="space-y-2">
                  {reported.map((v) => (
                    <Row
                      key={v.video_id}
                      thumb={thumb(v.provider, v.external_id, v.poster_path)}
                      title={v.caption || v.names || `${kindLabel(v.kind)} 영상`}
                      sub={`${whenLabel(v.recorded_at)} · ${v.names ?? kindLabel(v.kind)}`}
                      note={v.reasons?.length ? `신고 이유: ${Array.from(new Set(v.reasons)).join(" · ")}` : undefined}
                      badge="가려짐"
                      badgeWarn
                      onClick={() => onPick(fromReported(v))}
                    />
                  ))}
                </ul>
              )}
            </section>
            <section>
              <p className="mb-2 text-body font-bold text-foreground">
                피드백 요청 {requests.length > 0 ? requests.length : ""}
                {waiting > 0 && <span className="ml-1 text-label font-bold text-primary">· 기다리는 영상 {waiting}</span>}
              </p>
              {requests.length === 0 ? (
                <Empty>회원이 「코치님 피드백 받기」를 켜고 올린 영상이 여기에 모여요</Empty>
              ) : (
                <ul className="space-y-2">
                  {requests.map((v) => (
                    <Row
                      key={v.video_id}
                      thumb={thumb(v.provider, v.external_id, v.poster_path)}
                      title={v.caption || v.names || `${kindLabel(v.kind)} 영상`}
                      sub={`${whenLabel(v.recorded_at)} · ${v.names ?? ""} · ${kindLabel(v.kind)}`}
                      note={v.comment_count > 0 ? `피드백 ${v.comment_count}개 보냄` : "피드백 기다리는 중"}
                      noteStrong={v.comment_count === 0}
                      badge={v.share_ok ? undefined : "나만 보기"}
                      onClick={() => onPick(fromRequest(v))}
                    />
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};

const SparringVideoEntry = () => {
  const { user, role, profile } = useAuth();
  // 코치 · 지점장 칸은 서버가 다시 본다 — 여기서는 부를지 말지만 (BoxingTimerSheet 와 같은 기준)
  const staffGuess = !!user && (isManagerRole(role) || (!!profile && isStaffProfile(profile)));
  // 전체 관리자 — 첫 칸 이름 · 안내만 바꾼다(모든 지점 · 공개 안 된 영상은 서버 sparvid_shared_videos_v2 가 정한다)
  const adminAll = !!user && (role === "super_admin" || role === "admin");
  const [params, setParams] = useSearchParams();
  const want = params.get("sparvid");
  const wantSelf = params.get("selfrec");
  const mineQ = useMySparringVideos(!!user);
  const sharedQ = useSharedVideos(!!user);
  const reportedQ = useReported(staffGuess);
  const requestsQ = useFeedbackRequests(staffGuess);
  const mine = useMemo(() => mineQ.data ?? [], [mineQ.data]);
  const shared = useMemo(() => sharedQ.data ?? [], [sharedQ.data]);
  const reported = useMemo(() => reportedQ.data ?? [], [reportedQ.data]);
  const requests = useMemo(() => requestsQ.data ?? [], [requestsQ.data]);
  // 서버가 코치진으로 인정했을 때만 「코치 확인」 칸
  const coach = staffGuess && (reportedQ.isSuccess || requestsQ.isSuccess);
  const ready = mineQ.isFetched && sharedQ.isFetched && (!staffGuess || (reportedQ.isFetched && requestsQ.isFetched));

  const posterPaths = useMemo(() => {
    const s = new Set<string>();
    for (const v of [...mine, ...shared, ...reported, ...requests]) if (v.provider === "storage" && v.poster_path) s.add(v.poster_path);
    return Array.from(s).sort();
  }, [mine, shared, reported, requests]);
  const postersQ = usePosterUrls(posterPaths);
  const posters = useMemo(() => postersQ.data ?? {}, [postersQ.data]);

  const [listOpen, setListOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState<false | "pick" | "camera">(false);
  const [tab, setTab] = useState<Tab>("mine");
  const [openVideo, setOpenVideo] = useState<SheetVideo | null>(null);

  // 🎥 셀프 촬영 상태 (2026-12-02) — 링 카메라가 없는 지점은 첫 한 번만 묻고 멈춘다.
  // 창을 열었거나 촬영 · 요청 중이면 짧게, 아니면 출석한 날 30초 · 출석 전 2분(받은 요청은 출석한 회원에게만 온다)
  const [selfOpen, setSelfOpen] = useState(false);
  const [selfFocus, setSelfFocus] = useState<string | null>(null);
  // 큰 단추로 열면 그 칸(「지금 찍기」 · 「끝나고 받기」) · 알림 · 띠로 열면 null(창이 정한다)
  const [selfMode, setSelfMode] = useState<RecMode | null>(null);
  const selfEvery = useCallback(
    (d: SelfStatus | undefined): number | false => {
      if (!d?.available) return false;
      // 하루 동안 기다리는 「끝나고 받기」 확인 요청은 짧게 묻지 않는다(옛 3분 요청 · 촬영 중만)
      const liveIn = (d.incoming ?? []).some((r) => (r.mode ?? "live") === "live");
      const active = !!d.live || d.outgoing?.status === "pending" || liveIn;
      if (selfOpen) return active ? 3_000 : 10_000;
      if (active) return 5_000;
      return d.checked_in ? 30_000 : 120_000;
    },
    [selfOpen],
  );
  const selfQ = useSelfStatus(!!user && SPARRING_CAMERA_ON, selfEvery);
  const self = selfQ.data;
  const selfOn = SPARRING_CAMERA_ON && !!self?.available;
  const refetchSelf = selfQ.refetch;
  const ringReady = useRingReady(selfOn);
  const canPower = useRingCanPower(selfOn && !ringReady); // 켤 수 있는 코치님은 꺼져 있어도 찍기 창(「링 카메라 켜기」)으로
  const recPhone = !selfOn || (!ringReady && !canPower);
  // 찍었는데 아직 안 온 영상(하루 안) — 동의가 없어 안 만드는 것 · 취소한 것은 뺀다
  const making = useMemo(
    () =>
      (self?.after ?? []).filter(
        (r) => !r.video_id && (r.status === "pending" ? r.mine : r.status === "accepted" && r.film_ok !== false && r.match_status !== "cancelled"),
      ),
    [self?.after],
  );
  const myName = String(profile?.nickname || profile?.name || "").trim();
  const openSelf = useCallback((focus: string | null, mode: RecMode | null = null) => {
    setSelfFocus(focus);
    setSelfMode(mode);
    setSelfOpen(true);
  }, []);

  // 알림(「○○ 님이 스파링 영상 촬영을 요청했어요」 · 「수락했어요」) · 앱 업데이트로 들어오면 촬영 창
  // 홈 · 전체 메뉴 「영상 찍기」(12-03 밤) = ?selfrec=live(지금 찍기) · ?selfrec=after(끝나고 받기) → 그 칸으로
  useEffect(() => {
    if (!wantSelf || !user) return;
    if (wantSelf === "phone") {
      setUploadOpen("camera");
      const next = new URLSearchParams(params);
      next.delete("selfrec");
      setParams(next, { replace: true });
      return;
    }
    const mode: RecMode | null = wantSelf === "live" || wantSelf === "after" ? wantSelf : null;
    openSelf(wantSelf === "1" || mode ? null : wantSelf, mode);
    void refetchSelf();
    const next = new URLSearchParams(params);
    next.delete("selfrec");
    setParams(next, { replace: true });
  }, [wantSelf, user, openSelf, refetchSelf, params, setParams]);

  const firstTab = useCallback(
    (): Tab => (coach && reported.length > 0 ? "coach" : mine.length > 0 || shared.length === 0 ? "mine" : "branch"),
    [coach, reported.length, shared.length, mine.length],
  );

  // 알림 · 전체 메뉴로 들어오면 그 영상(또는 목록)을 연다
  useEffect(() => {
    if (!want || !ready) return;
    const m = mine.find((v) => v.video_id === want);
    const s = shared.find((v) => v.video_id === want);
    const q = requests.find((v) => v.video_id === want);
    const r = reported.find((v) => v.video_id === want);
    if (want === "mine") {
      // 전체 메뉴 「내 영상」 — 내 영상이 없어도 그 칸(찍기 · 올리기 안내가 거기 있다)
      setTab("mine");
      setListOpen(true);
    } else if (m) setOpenVideo(fromMine(m));
    else if (r) setOpenVideo(fromReported(r));
    else if (s) setOpenVideo(fromShared(s, coach));
    else if (q) setOpenVideo(fromRequest(q));
    else {
      setTab(firstTab());
      setListOpen(true);
    }
    const next = new URLSearchParams(params);
    next.delete("sparvid");
    setParams(next, { replace: true });
  }, [want, ready, mine, shared, requests, reported, coach, firstTab, params, setParams]);

  const rec = () => (recPhone ? setUploadOpen("camera") : openSelf(null, "live"));

  if (!user) return null;

  const fb = mine.reduce((n, v) => n + (v.comment_count > 0 ? 1 : 0), 0);
  const todo = coach ? reported.length + requests.filter((r) => r.comment_count === 0).length : 0;
  const empty = mine.length + shared.length === 0;

  // 줄 아래 띠 — 촬영 중 · 받은 요청(끝나고 받기 확인 · 옛 3분 촬영) · 답 기다림
  const selfLive = selfOn ? (self?.live ?? null) : null;
  const selfIn = selfOn ? (self?.incoming ?? []) : [];
  const selfWait = selfOn && self?.outgoing?.status === "pending" ? self.outgoing : null;
  const strip = selfLive
    ? { text: `● 촬영 중 · ${selfPairLabel(selfLive.a_name, selfLive.b_name)}`, action: selfLive.can_end ? "끝내기" : "보기", rec: true }
    : selfIn.length > 0
      ? (selfIn[0].mode ?? "live") === "after"
        ? { text: `🎥 ${selfIn[0].from_name} 님이 같이 찍힌 스파링 영상 확인을 부탁했어요`, action: "확인하기", rec: false }
        : { text: `🎥 ${selfIn[0].from_name} 님이 스파링 촬영을 요청했어요`, action: "답하기", rec: false }
      : selfWait
        ? { text: `${selfWait.partner_name} 님 답을 기다리는 중`, action: "보기", rec: false }
        : null;

  return (
    <>
      {/* 훈련 탭 「운동할 때 쓰는 것」 카드의 한 줄 — 누르면 목록, 오른쪽 단추는 바로 찍기 (2026-12-24 · 문서 102) */}
      <div>
        <div className="flex min-h-[72px] w-full items-center gap-3 py-3 pl-5 pr-4">
          <button
            type="button"
            onClick={() => {
              setTab(firstTab());
              setListOpen(true);
            }}
            className="flex min-w-0 flex-1 items-center gap-3 py-1 text-left"
          >
            <Video className="h-6 w-6 shrink-0 text-foreground" strokeWidth={1.75} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-body font-bold text-foreground">훈련 영상</span>
              <span className="block truncate text-label text-muted-foreground">
                {empty && todo === 0
                  ? "찍고 · 보고 · 코치님 피드백까지"
                  : [
                      `내 영상 ${mine.length}`,
                      `${adminAll ? "전체" : "우리 지점"} ${shared.length}`,
                      fb > 0 ? `피드백 온 영상 ${fb}` : "",
                      todo > 0 ? `확인할 영상 ${todo}` : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={rec}
            aria-label={recPhone ? "휴대폰으로 찍기" : "영상 찍기"}
            className="flex h-11 shrink-0 items-center gap-2 rounded-full bg-primary px-4 text-body font-bold text-primary-foreground active:scale-95"
          >
            <span className="h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-primary-foreground/70" aria-hidden />
            찍기
          </button>
        </div>
        {strip && (
          <button
            type="button"
            onClick={() => openSelf(selfIn[0]?.id ?? null)}
            className="flex min-h-[44px] w-full items-center gap-2 border-t border-border bg-primary/5 px-5 py-2.5 text-left"
          >
            <span className={cn("min-w-0 flex-1 truncate text-label font-bold", strip.rec ? "text-red-600" : "text-foreground")}>
              {strip.text}
            </span>
            <span className="shrink-0 text-label font-bold text-primary">{strip.action}</span>
          </button>
        )}
      </div>
      {listOpen && (
        <ListSheet
          mine={mine}
          shared={shared}
          reported={reported}
          requests={requests}
          coach={coach}
          posters={posters}
          tab={tab}
          setTab={setTab}
          onPick={setOpenVideo}
          onUpload={() => setUploadOpen("pick")}
          onRec={rec}
          recPhone={recPhone}
          ring={selfOn}
          making={making}
          myName={myName}
          adminAll={adminAll}
          onClose={() => setListOpen(false)}
        />
      )}
      <SelfRecordSheet
        open={selfOpen}
        initialMode={selfMode}
        status={self}
        loading={selfQ.isLoading}
        errorText={selfQ.isError ? (selfQ.error instanceof Error ? selfQ.error.message : "촬영 상태를 불러오지 못했어요") : null}
        focusId={selfFocus}
        myName={myName}
        defaultName={String(profile?.name ?? "")}
        onRefresh={refetchSelf}
        ringReady={ringReady}
        onPhone={() => {
          setSelfOpen(false);
          setSelfFocus(null);
          setUploadOpen("camera");
        }}
        onClose={() => {
          setSelfOpen(false);
          setSelfFocus(null);
        }}
        onOpenVideos={() => {
          setSelfOpen(false);
          setSelfFocus(null);
          setTab("mine");
          setListOpen(true);
          // 받은 영상이 방금 올라왔을 수 있다 — 1분 캐시를 기다리지 않고 다시 부른다(12-03 시험: 옛 목록이 보였다)
          void mineQ.refetch();
          void sharedQ.refetch();
        }}
      />
      <VideoUploadSheet
        open={!!uploadOpen}
        camera={uploadOpen === "camera"}
        onClose={() => setUploadOpen(false)}
        onDone={() => {
          setUploadOpen(false);
          setTab("mine");
          setListOpen(true);
        }}
      />
      <SparringVideoSheet video={openVideo} onClose={() => setOpenVideo(null)} />
    </>
  );
};

export default SparringVideoEntry;
