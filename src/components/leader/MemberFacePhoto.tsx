/**
 * 🙂 회원 상세 맨 위 — 회원 확인 사진 (2026-12-10 대표님 「마이복서153에서도 앞으로 사진 확인하게 해줘 얼굴을 알면 회원관리할때 더편할것같아」)
 *   사진 = 코치 확인 사진(member_coach_photos · coach-photos 비공개 저장소 · 그 지점 지도진 · 본사만 — 서버 member_photo_info).
 *   누르면 크게. 지도자 홈을 켠 지점의 회원이면 「사진 찍기 · 바꾸기」(LeaderPhotoSheet 그대로 · 선릉은 같은 사진이 출입문에도).
 *   볼 수 없는 회원(다른 지점 등)이면 아무것도 그리지 않는다.
 */
import { useState } from "react";
import { createPortal } from "react-dom";
import { Camera, UserRound } from "lucide-react";
import { useCoachPhotoUrls, useMemberPhotoInfo } from "@/services/leaderHomeService";
import LeaderPhotoSheet from "@/components/leader/LeaderPhotoSheet";
import { cn } from "@/lib/utils";

const MemberFacePhoto = ({ memberId, name }: { memberId: string; name: string }) => {
  const { data: info } = useMemberPhotoInfo(memberId);
  const { data: urls } = useCoachPhotoUrls(info?.path ? [info.path] : []);
  const url = info?.path ? (urls?.[info.path] ?? null) : null;
  const [zoom, setZoom] = useState(false);
  const [shoot, setShoot] = useState(false);

  if (!info || (!info.path && !info.can_take)) return null;

  return (
    <div className="flex shrink-0 flex-col items-center gap-1">
      <button
        type="button"
        onClick={() => (url ? setZoom(true) : info.can_take && setShoot(true))}
        aria-label={url ? `${name}님 사진 크게 보기` : `${name}님 사진 찍기`}
        className={cn(
          "flex h-14 w-14 items-center justify-center overflow-hidden rounded-full border bg-secondary active:scale-95",
          info.path ? "border-primary/40" : "border-dashed border-border",
        )}
      >
        {url ? (
          <img src={url} alt="" className="h-full w-full object-cover" />
        ) : info.path ? (
          <span className="h-full w-full animate-pulse bg-muted" aria-hidden />
        ) : (
          <UserRound className="h-7 w-7 text-muted-foreground" aria-hidden />
        )}
      </button>
      {info.can_take && (
        <button
          type="button"
          onClick={() => setShoot(true)}
          className="flex items-center gap-0.5 text-micro font-bold text-primary active:scale-95"
        >
          <Camera className="h-3 w-3" aria-hidden /> {info.path ? "바꾸기" : "사진 찍기"}
        </button>
      )}

      {zoom && url && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${name}님 사진`}
          onClick={() => setZoom(false)}
          className="fixed inset-0 z-[130] flex flex-col items-center justify-center bg-black/80 p-6"
        >
          <img src={url} alt={`${name}님 회원 확인 사진`} className="aspect-square w-full max-w-sm rounded-3xl object-cover" />
          <p className="mt-4 text-body font-black text-white">{name}</p>
          <p className="mt-1 text-label text-white/70">우리 지점 지도진만 봐요 · 누르면 닫혀요</p>
        </div>,
        document.body,
      )}

      {info.can_take && (
        <LeaderPhotoSheet
          open={shoot}
          onOpenChange={setShoot}
          target={{ userId: memberId, name, photoPath: info.path }}
          photoUrl={url}
        />
      )}
    </div>
  );
};

export default MemberFacePhoto;
