/**
 * ⚙️ 다운로드 · 공유 설정 — 영상에 나온 사람만 (2026-12-02 대표님 「원작자가 다운로드 공유 가능하게 설정하였을때만
 * 누구나 다운로드 가능 누구나 공유 가능 파트너만 공유가능 파트너만 다운로드 가능 혹은 비공개로 본인만 다운로드 가능」)
 *   · 다운로드 · 공유를 각각 「누구나 · 짝꿍만 · 나만」 — 기본 다운로드 나만 · 공유 누구나
 *   · 같이 나온 사람이 더 좁게 정하면 좁은 쪽(서버 _sparvid_right_ok) · 18세 미만이 나온 영상은 다운로드 없음
 *   · 짝꿍 = 운동 짝꿍(복싱파트너 · 최근 서로 응원한 동료 — 커뮤니티 「친구만」과 같은 뜻)
 * 2026-12-03 「앱 밖 링크」 칸 (대표님 「2단계 진행하자!」 — 올린 회원만 열고 · 나온 다른 사람은 막기 · 닉네임만 · 영상 있는 동안)
 *   · 올린 회원: 만들기(경고 세 줄 → 한 번 더 누르기) · 보내기 · 복사 · 끄기 · 본 횟수
 *   · 나온 다른 사람(잡아 준 코치님 포함): 「앱 밖 링크 막기」 스위치 — 켜면 바로 닫힘
 *   · 스위치(video_public_link_since) 전에는 전체관리자에게만 보인다 — 열린 링크가 있으면 나온 사람 누구에게나(막기)
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Copy, Globe, Loader2, Send, X } from "lucide-react";
import { toast } from "sonner";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import { cn } from "@/lib/utils";
import { copyText } from "@/lib/appInvite";
import { Switch } from "@/components/ui/switch";
import {
  DOWNLOAD_HINT,
  PUBLIC_REASON,
  PUBLIC_WARN,
  RIGHTS_RULE,
  RIGHT_LABEL,
  SHARE_HINT,
  VIDEO_DOWNLOAD_FROM,
  VIDEO_RIGHTS,
  publicShareText,
  publicWatchLink,
  type VideoRight,
} from "@/lib/communityVideo";
import {
  SPARVID_KEY,
  blockVideoPublic,
  closeVideoPublic,
  openVideoPublic,
  setVideoRights,
  useVideoPublic,
  useVideoRights,
  type VideoPublic,
} from "@/services/sparringVideoService";

const Group = ({
  title,
  value,
  onPick,
  hint,
  disabled,
}: {
  title: string;
  value: VideoRight;
  onPick: (v: VideoRight) => void;
  hint: Record<VideoRight, string>;
  disabled?: boolean;
}) => (
  <div>
    <p className="mb-1.5 text-label font-bold text-foreground">{title}</p>
    <div className="grid grid-cols-3 gap-2">
      {VIDEO_RIGHTS.map((r) => (
        <button
          key={r}
          type="button"
          disabled={disabled}
          onClick={() => onPick(r)}
          aria-pressed={value === r}
          className={cn(
            "h-10 rounded-xl border text-label font-bold transition-all disabled:opacity-40",
            value === r ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground",
          )}
        >
          {RIGHT_LABEL[r]}
        </button>
      ))}
    </div>
    <p className="mt-1.5 text-micro leading-relaxed text-muted-foreground">{hint[value]}</p>
  </div>
);

/** 이 칸을 보일지 — 나온 사람(또는 전체관리자 + 열린 링크)이고, 스위치가 켜졌거나 열린 링크가 있을 때 */
const showPublicOf = (p: VideoPublic | undefined): boolean =>
  !!p && (p.person || !!p.link) && (p.feature_on || !!p.link_open);

/** 🌐 앱 밖 링크 — 회원이 아닌 사람도 링크로 보는 영상 (2026-12-03) */
const PublicLinkSection = ({
  videoId,
  kind,
  pub,
  onChanged,
}: {
  videoId: string;
  kind?: string | null;
  pub: VideoPublic;
  /** 커뮤니티 글의 「앱 밖 링크 열림」 표시를 새로 — 피드가 넘긴다 */
  onChanged?: () => void;
}) => {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const link = pub.link ? publicWatchLink(pub.link.token) : null;
  const opened = pub.link_open && pub.ok;

  const run = async (fn: () => Promise<VideoPublic>, done: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const next = await fn();
      qc.setQueryData([...SPARVID_KEY, "public", videoId], next);
      void qc.invalidateQueries({ queryKey: SPARVID_KEY });
      onChanged?.();
      setConfirm(false);
      toast.success(done);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    if (!link) return;
    const text = publicShareText(kind);
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title: "153복싱짐", text, url: link });
        return;
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
    }
    if (await copyText(`${text}\n${link}`)) toast.success("링크를 복사했어요 · 회원이 아니어도 열려요");
    else toast.error("링크를 복사하지 못했어요");
  };
  const copy = async () => {
    if (link && (await copyText(link))) toast.success("링크를 복사했어요");
  };

  const status = opened ? "열려 있음" : "닫혀 있음";

  return (
    <div className="space-y-2.5 rounded-2xl border border-border bg-card p-3">
      <div className="flex items-center gap-2">
        <Globe className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        <p className="min-w-0 flex-1 text-label font-bold text-foreground">앱 밖 링크</p>
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-micro font-bold",
            opened ? "bg-emerald-50 text-emerald-700" : "bg-secondary text-muted-foreground",
          )}
        >
          {status}
        </span>
      </div>
      <p className="text-micro leading-relaxed text-muted-foreground">회원이 아닌 사람도 링크만 있으면 볼 수 있어요 · 닉네임만 보여요</p>

      {pub.is_author ? (
        opened && link ? (
          <>
            <p className="truncate rounded-xl bg-secondary px-3 py-2 text-label text-foreground">{link.replace(/^https?:\/\//, "")}</p>
            <p className="text-micro text-muted-foreground">본 횟수 {pub.link?.views ?? 0}번 · 보관이 끝나면(30일) 저절로 닫혀요</p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => void send()}
                className="flex h-10 items-center justify-center gap-1 rounded-xl bg-primary text-label font-bold text-primary-foreground active:scale-[0.98]"
              >
                <Send className="h-4 w-4" aria-hidden /> 보내기
              </button>
              <button
                type="button"
                onClick={() => void copy()}
                className="flex h-10 items-center justify-center gap-1 rounded-xl border border-border bg-card text-label font-bold text-foreground active:scale-[0.98]"
              >
                <Copy className="h-4 w-4" aria-hidden /> 복사
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(() => closeVideoPublic(videoId), "앱 밖 링크를 껐어요 · 그 링크는 이제 안 열려요")}
                className="h-10 rounded-xl border border-border bg-card text-label font-bold text-destructive active:scale-[0.98] disabled:opacity-50"
              >
                링크 끄기
              </button>
            </div>
          </>
        ) : !pub.ok ? (
          <p className="text-label font-bold text-amber-700">{PUBLIC_REASON[pub.reason ?? ""] ?? "지금은 앱 밖 링크를 열 수 없어요"}</p>
        ) : (
          <>
            <ul className="space-y-1 rounded-xl bg-secondary px-3 py-2.5">
              {PUBLIC_WARN.map((w) => (
                <li key={w} className="text-micro leading-relaxed text-muted-foreground">
                  · {w}
                </li>
              ))}
            </ul>
            {confirm ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run(() => openVideoPublic(videoId), "앱 밖 링크를 만들었어요")}
                  className="h-11 rounded-xl bg-primary text-label font-bold text-primary-foreground active:scale-[0.98] disabled:opacity-50"
                >
                  {busy ? "만드는 중…" : "알겠어요, 만들기"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirm(false)}
                  className="h-11 rounded-xl border border-border bg-card text-label font-bold text-muted-foreground active:scale-[0.98]"
                >
                  그만
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirm(true)}
                className="h-11 w-full rounded-xl border border-primary text-label font-bold text-primary active:scale-[0.99]"
              >
                앱 밖 링크 만들기
              </button>
            )}
          </>
        )
      ) : pub.person ? (
        <label className="flex items-center gap-3 rounded-xl bg-secondary px-3 py-2.5">
          <span className="min-w-0 flex-1">
            <span className="block text-label font-bold text-foreground">앱 밖 링크 막기</span>
            <span className="block text-micro leading-relaxed text-muted-foreground">
              켜면 {pub.author_name ? `${pub.author_name}님이` : "올린 회원이"} 만든 앱 밖 링크가 바로 닫히고, 켜 둔 동안 다시 열 수 없어요
            </span>
          </span>
          <Switch
            checked={!!pub.my_block}
            disabled={busy}
            onCheckedChange={(on) =>
              void run(() => blockVideoPublic(videoId, on), on ? "앱 밖 링크를 막았어요" : "막기를 풀었어요")
            }
            aria-label="앱 밖 링크 막기"
          />
        </label>
      ) : link ? (
        // 전체관리자 — 다른 회원이 연 링크 끄기(신고 · 다툼 때)
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(() => closeVideoPublic(videoId), "앱 밖 링크를 껐어요")}
          className="h-10 w-full rounded-xl border border-border bg-card text-label font-bold text-destructive active:scale-[0.98] disabled:opacity-50"
        >
          링크 끄기(전체관리자)
        </button>
      ) : null}
    </div>
  );
};

const Body = ({
  videoId,
  kind,
  onClose,
  onSaved,
}: {
  videoId: string;
  kind?: string | null;
  onClose: () => void;
  onSaved?: () => void;
}) => {
  useModalDismiss(true, onClose, { back: true });
  const qc = useQueryClient();
  const q = useVideoRights(videoId, true);
  const pubQ = useVideoPublic(videoId, true);
  const pub = pubQ.data;
  const showPublic = showPublicOf(pub);
  const [download, setDownload] = useState<VideoRight>("self");
  const [share, setShare] = useState<VideoRight>("anyone");
  const [busy, setBusy] = useState(false);
  const d = q.data;

  useEffect(() => {
    if (!d) return;
    setDownload((d.download ?? "self") as VideoRight);
    setShare((d.share ?? "anyone") as VideoRight);
  }, [d]);

  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await setVideoRights(videoId, download, share);
      toast.success("다운로드 · 공유 설정을 바꿨어요");
      void qc.invalidateQueries({ queryKey: SPARVID_KEY });
      onSaved?.();
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const fromDay = new Date(VIDEO_DOWNLOAD_FROM);
  const beforeOpen = Date.now() < fromDay.getTime();

  return (
    <div role="dialog" aria-modal="true" aria-label="다운로드 · 공유 설정" className="fixed inset-0 z-[130] flex items-end bg-black/40" onClick={onClose}>
      <div
        className="w-full rounded-t-3xl bg-background px-4 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center gap-2">
          <p className="min-w-0 flex-1 text-heading text-foreground">다운로드 · 공유 설정</p>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary text-foreground active:scale-95"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {!d?.in_video && showPublic && pub ? (
          // 잡아 준 코치님 · 전체관리자 — 다운로드 · 공유는 영상에 나온 회원만, 앱 밖 링크 칸만
          <div className="max-h-[75vh] space-y-4 overflow-y-auto">
            <PublicLinkSection videoId={videoId} kind={kind} pub={pub} onChanged={onSaved} />
          </div>
        ) : !d ? (
          <div className="flex items-center justify-center gap-2 py-10 text-label text-muted-foreground">
            {q.isError ? (q.error as Error).message : (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> 불러오는 중…
              </>
            )}
          </div>
        ) : !d.in_video ? (
          <p className="py-8 text-center text-label text-muted-foreground">내가 나온 영상만 설정을 바꿀 수 있어요</p>
        ) : (
          <div className="max-h-[75vh] space-y-4 overflow-y-auto">
            <Group title="휴대폰에 저장(다운로드)" value={download} onPick={setDownload} hint={DOWNLOAD_HINT} disabled={d.minor} />
            {d.minor && <p className="-mt-2 text-micro font-bold text-amber-700">만 18세 미만이 나온 영상이라 다운로드는 꺼져 있어요</p>}
            <Group title="공유(링크 보내기)" value={share} onPick={setShare} hint={SHARE_HINT} />
            <p className="rounded-xl bg-secondary px-3 py-2.5 text-micro leading-relaxed text-muted-foreground">
              {d.people > 1 ? `${RIGHTS_RULE} · ` : ""}한 번 휴대폰에 저장된 영상은 앱에서 되돌릴 수 없어요
              {beforeOpen ? ` · 다른 사람 다운로드 버튼은 ${fromDay.getMonth() + 1}월 ${fromDay.getDate()}일부터 보여요` : ""}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void save()}
              className="h-12 w-full rounded-2xl bg-primary text-body font-bold text-primary-foreground active:scale-[0.99] disabled:opacity-50"
            >
              {busy ? "저장하는 중…" : "이대로 저장"}
            </button>
            {showPublic && pub && <PublicLinkSection videoId={videoId} kind={kind} pub={pub} onChanged={onSaved} />}
          </div>
        )}
      </div>
    </div>
  );
};

const VideoRightsSheet = ({
  videoId,
  kind,
  onClose,
  onSaved,
}: {
  videoId: string | null;
  /** 공유 글(앱 밖 링크)에 쓰는 종류 — mitt · sparring */
  kind?: string | null;
  onClose: () => void;
  onSaved?: () => void;
}) => {
  if (!videoId || typeof document === "undefined") return null;
  return createPortal(<Body videoId={videoId} kind={kind} onClose={onClose} onSaved={onSaved} />, document.body);
};

export default VideoRightsSheet;
