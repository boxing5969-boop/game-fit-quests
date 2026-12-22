/**
 * 📩 회원 확인 사진 창 아래 — 「문자로 사진 링크 보내기」 (2026-12-22 대표님 「사진찍는걸안내를안해드려서 이런경우는 안면인식
 *    사진등록할수있는 링크와 안내를 문자로 드리고」 · 문서 97)
 *   회원님이 체육관에 안 계실 때: 로그인 없는 링크 문자 → 회원님이 찍어 올리면 프로필 · 출입문(브로제이) · 코치 확인 사진에 함께.
 *   보낼 수 있는 회원인지(출입문 사진 자격 · 그 지점 지도진 · 본사)는 서버가 정한다 — 아니면 아무것도 그리지 않는다.
 */
import { MessageSquareText } from "lucide-react";
import { toast } from "sonner";

import { canResendPhotoLink, photoLinkStatusText } from "@/lib/photoLink";
import { useFaceLinkStatus, useSendPhotoLink } from "@/services/photoLinkService";

const PhotoLinkSmsButton = ({ memberId, name }: { memberId: string; name: string }) => {
  const { data: st } = useFaceLinkStatus(memberId);
  const send = useSendPhotoLink(memberId);
  if (!st?.can_send) return null;

  const line = photoLinkStatusText(st);
  const ready = canResendPhotoLink(st);

  const onSend = async () => {
    try {
      toast.success(await send.mutateAsync());
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="mt-4 rounded-xl border border-border p-3">
      <button
        type="button"
        onClick={onSend}
        disabled={send.isPending || !ready}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-secondary text-body font-bold text-foreground active:scale-[0.99] disabled:opacity-50"
      >
        <MessageSquareText className="h-5 w-5" aria-hidden />
        {send.isPending ? "보내는 중" : ready ? "문자로 사진 링크 보내기" : "1시간 뒤 다시 보낼 수 있어요"}
      </button>
      <p className="mt-2 text-label leading-relaxed text-muted-foreground">
        {name}님이 체육관에 안 계실 때 써요. 링크에서 직접 찍어 올리면 프로필 · 출입문 · 확인 사진에 함께 들어가요.
      </p>
      {line && <p className="mt-1 text-label font-bold text-foreground">{line}</p>}
    </div>
  );
};

export default PhotoLinkSmsButton;
