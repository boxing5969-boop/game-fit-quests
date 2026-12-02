/**
 * 🔖 내 저장함 — 커뮤니티에서 저장한 한 줄 · 영상 글 (2026-12-02 대표님 「인스타그램처럼 … 저장도 할수있게」)
 *   · 저장은 앱 안 북마크(휴대폰에 파일로 받는 건 「다운로드」 — 권한 있는 영상만)
 *   · 지금 볼 수 없게 된 글(공개를 거둠 · 숨김 · 지움)은 서버가 빼고 준다
 */
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, Loader2, MessageCircle, X } from "lucide-react";
import { toast } from "sonner";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import { COMMUNITY_SAVED_KEY, getMySavedCommunity, toggleCommunitySave, type FeedItem } from "@/services/communityFeedService";
import CommunityVideoBlock from "./CommunityVideoBlock";

const ago = (iso: string) => {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? `${d.getMonth() + 1}월 ${d.getDate()}일` : "";
};

const Body = ({ onClose, onComments }: { onClose: () => void; onComments: (i: FeedItem) => void }) => {
  useModalDismiss(true, onClose, { back: true });
  const qc = useQueryClient();
  const q = useQuery({ queryKey: COMMUNITY_SAVED_KEY, queryFn: () => getMySavedCommunity(60), staleTime: 10_000 });
  const unsave = useMutation({
    mutationFn: (i: FeedItem) => toggleCommunitySave(i.id),
    onSuccess: () => {
      toast.success("저장함에서 뺐어요");
      void qc.invalidateQueries({ queryKey: COMMUNITY_SAVED_KEY });
      void qc.invalidateQueries({ queryKey: ["community-feed"] });
      void qc.invalidateQueries({ queryKey: ["community-feed-mv"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const items = q.data?.items ?? [];

  return (
    <div role="dialog" aria-modal="true" aria-label="저장함" className="fixed inset-0 z-[126] flex flex-col bg-background">
      <div className="flex items-center gap-2 px-4 pb-2 pt-[calc(env(safe-area-inset-top)+12px)]">
        <Bookmark className="h-5 w-5 shrink-0 text-primary" aria-hidden />
        <p className="min-w-0 flex-1 text-heading text-foreground">저장함</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="닫기"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary text-foreground active:scale-95"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-[calc(env(safe-area-inset-bottom)+24px)]">
        {q.isLoading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-label text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> 불러오는 중…
          </div>
        ) : q.isError ? (
          <p className="py-16 text-center text-label text-muted-foreground">{(q.error as Error).message}</p>
        ) : items.length === 0 ? (
          <div className="rounded-card border border-dashed border-border bg-muted/30 px-4 py-8 text-center">
            <p className="text-label font-bold text-foreground">아직 저장한 글이 없어요</p>
            <p className="mt-1 text-label text-muted-foreground">커뮤니티 글 아래 🔖 저장을 누르면 여기 모여요</p>
          </div>
        ) : (
          items.map((i) => (
            <article key={i.id} className="rounded-card border border-border bg-card p-4">
              <p className="text-label text-muted-foreground">
                <span className="font-bold text-foreground">{i.nickname}</span> · {ago(i.at)}
              </p>
              {i.content && <p className="mt-2 whitespace-pre-wrap text-body leading-relaxed text-foreground">{i.content}</p>}
              {i.type === "video" && i.video ? (
                <>
                  {i.video.names && <p className="mt-1 text-label text-muted-foreground">{i.video.names}</p>}
                  <CommunityVideoBlock video={i.video} />
                </>
              ) : i.photoUrl ? (
                <img src={i.photoUrl} alt="" loading="lazy" className="mt-3 max-h-[360px] w-full rounded-xl object-cover" />
              ) : null}
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onComments(i)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-pill px-2.5 text-label font-bold text-muted-foreground active:scale-95"
                >
                  <MessageCircle className="h-4 w-4" />
                  {i.comments > 0 ? `댓글 ${i.comments}` : "댓글"}
                </button>
                <button
                  type="button"
                  disabled={unsave.isPending}
                  onClick={() => unsave.mutate(i)}
                  className="ml-auto inline-flex min-h-[40px] items-center gap-1.5 rounded-pill px-2.5 text-label font-bold text-primary active:scale-95 disabled:opacity-50"
                >
                  <Bookmark className="h-4 w-4" fill="currentColor" /> 저장 취소
                </button>
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  );
};

const SavedCommunitySheet = ({
  open,
  onClose,
  onComments,
}: {
  open: boolean;
  onClose: () => void;
  onComments: (i: FeedItem) => void;
}) => {
  if (!open || typeof document === "undefined") return null;
  return createPortal(<Body onClose={onClose} onComments={onComments} />, document.body);
};

export default SavedCommunitySheet;
