import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { addSurveyComment, getSurveyComments } from "@/services/memberSurveyService";

// 카드마다 요청하지 않고 목록 전체를 한 번에 읽는다.
export function useSurveyComments(ids: string[], staff: boolean) {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["survey-comments", user?.id, staff, ids],
    queryFn: () => getSurveyComments(ids, staff),
    enabled: !!user && ids.length > 0,
    retry: 1,
  });
  return { query, staff };
}

type Props = { id: string; thread: ReturnType<typeof useSurveyComments> };

export function SurveyComments({ id, thread: { query, staff } }: Props) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const comments = query.data?.[id] ?? [];

  async function save() {
    if (busy || !text.trim()) return;
    setBusy(true);
    try {
      await addSurveyComment(id, staff, text.trim());
      setText("");
      setOpen(false);
      toast.success("댓글을 남겼어요");
      void qc.invalidateQueries({ queryKey: ["survey-comments"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "댓글을 저장하지 못했어요");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2 border-t border-border/60 pt-1">
      {comments.map((comment) => (
        <div key={comment.id} className="py-1.5">
          <div className="flex flex-wrap items-center gap-2 text-micro text-muted-foreground">
            <strong className={comment.staff ? "text-primary" : "text-foreground"}>
              {comment.staff ? "운영진" : staff ? "익명 회원" : "나"}
            </strong>
            <time dateTime={comment.created_at}>
              {new Date(comment.created_at).toLocaleString("ko-KR", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
            </time>
          </div>
          <p className="mt-0.5 whitespace-pre-wrap break-words text-label leading-relaxed">{comment.body}</p>
        </div>
      ))}
      {query.isError && (
        <button type="button" className="py-2 text-label text-destructive" onClick={() => void query.refetch()}>
          댓글을 불러오지 못했어요 · 다시 시도
        </button>
      )}
      {open ? (
        <div className="mt-2">
          <textarea
            autoFocus
            rows={3}
            maxLength={1000}
            disabled={busy}
            aria-label="답변에 댓글 남기기"
            placeholder={staff ? "회원에게 전할 댓글을 적어 주세요" : "운영진에게 익명으로 전달돼요"}
            className="w-full rounded-xl border border-border bg-background p-3 text-body text-foreground"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="flex items-center gap-3 text-label font-bold">
            <span className="mr-auto text-micro font-normal text-muted-foreground">{text.length}/1000</span>
            <button type="button" disabled={busy} onClick={() => { setOpen(false); setText(""); }}>취소</button>
            <button type="button" disabled={busy || !text.trim()} onClick={save}
              className="rounded-xl bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50">
              {busy ? "등록 중…" : "댓글 등록"}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="flex items-center gap-1 py-2 text-label font-bold text-primary" onClick={() => setOpen(true)}>
          <MessageCircle className="h-4 w-4" /> 댓글 남기기
        </button>
      )}
    </div>
  );
}
