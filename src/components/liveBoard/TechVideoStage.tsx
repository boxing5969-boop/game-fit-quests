/**
 * 라이브보드 TV 2번 「실전 기술」 탭 — 기술 분석 영상이 나오는 큰 창
 * (2026-12-25 대표님 「사이니지에 영상 플레이되는 창을 만들어 기술분석영상을 보이게하자」 · 문서 98 실전 기술)
 *
 *   왼쪽 = 영상(칸 높이를 다 쓴다 · 소리 없이 · 한 편을 처음부터 끝까지, 끝나면 연습법 장면에서 멈춘다) / 오른쪽 = 누구와 · 기술 순서 · 연습법 · QR.
 *   제목은 영상 안에 있어 오른쪽에 다시 쓰지 않는다. 차례는 시계 기준(lib/tv2Tech.ts) — TV 를 껐다 켜면 지금 차례의 그 자리부터.
 *   영상을 못 받으면 첫 장면 그림이 그 자리에 남는다(화면이 비지 않게). 글자 28px 이상.
 */
import { useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

import { usePublishTv2Now } from "@/components/liveBoard/Tv2TabPills";
import { TV2_POSTER_BG, TV2_XMAS_POSTER_BG } from "@/components/liveBoard/tv2CardFit";
import { useXmas } from "@/components/liveBoard/xmas/xmasContext";
import { noticeQrUrl } from "@/lib/gymNotices";
import { REAL_TECH_NAME, REAL_TECH_PATH, type RealTechRow } from "@/lib/realTech";
import { cn } from "@/lib/utils";

/** 앱용 영상 크기 864×984 — 이 비율로 자리를 먼저 잡아 영상이 와도 칸이 움직이지 않게 */
const VIDEO_RATIO = "864 / 984";
/** 차례 중간에 켜졌을 때만 그 자리로 옮긴다 — 받는 데 걸린 1~2초는 처음부터 튼다 */
const SEEK_FROM_MS = 4_000;

interface Props {
  row: RealTechRow;
  /** 모두 몇 편 중 몇 번째 */
  index: number;
  total: number;
  startedAt: number;
}

const TechVideoStage = ({ row, index, total, startedAt }: Props) => {
  usePublishTv2Now({ tab: "tech", index, total, tabbed: true });
  const xmas = useXmas();
  const [offset] = useState(() => Math.max(0, Date.now() - startedAt));
  const [failed, setFailed] = useState(false);
  const placed = useRef(false);
  const steps = row.steps ?? [];
  const many = steps.length > 4;
  const packed = steps.length > 8;
  const practice = many ? [] : (row.practice ?? []);

  return (
    <article
      aria-label={`${REAL_TECH_NAME} · ${row.title}`}
      className="flex h-full min-h-0 overflow-hidden rounded-[36px] text-[#F4F7F8] animate-in fade-in duration-500"
      style={xmas ? TV2_XMAS_POSTER_BG : TV2_POSTER_BG}
    >
      <div className="relative h-full shrink-0 bg-[#F0F0EC]" style={{ aspectRatio: VIDEO_RATIO }}>
        {failed ? (
          row.poster_url && <img src={row.poster_url} alt={row.title} className="h-full w-full object-cover" />
        ) : (
          <video
            src={row.video_url}
            poster={row.poster_url ?? undefined}
            aria-label={row.title}
            autoPlay
            muted
            playsInline
            preload="auto"
            className="h-full w-full object-cover"
            onLoadedMetadata={(e) => {
              if (placed.current) return;
              placed.current = true;
              const v = e.currentTarget;
              if (offset > SEEK_FROM_MS && Number.isFinite(v.duration)) v.currentTime = Math.min(offset / 1000, Math.max(0, v.duration - 0.2));
            }}
            onError={() => setFailed(true)}
          />
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col px-11 pb-9 pt-10">
        <p className="break-keep text-[34px] font-black leading-[1.25] text-[#F7C948]">
          {row.opponent ? (
            <>
              {row.opponent}
              <br />
              VS 이용희 관장님
            </>
          ) : (
            <>
              이용희 관장님
              <br />
              {row.badge}
            </>
          )}
        </p>
        <ol className={cn("flex flex-col", packed ? "mt-6 gap-2" : many ? "mt-7 gap-3" : "mt-8 gap-[18px]")}>
          {steps.map((s, i) => (
            <li key={s} className={cn("flex break-keep font-extrabold", many ? "gap-3.5 text-[31px] leading-[1.25]" : "gap-4 text-[38px] leading-[1.25]")}>
              <span className="shrink-0 tabular-nums text-[#3FE8C0]">{i + 1}</span>
              <span className="min-w-0">{s}</span>
            </li>
          ))}
        </ol>
        {practice.length > 0 && (
          <div className="mt-8 border-t-2 border-white/10 pt-6 text-[29px] leading-[1.35] text-[#C3CDD3]">
            <p className="break-keep font-extrabold text-[#F4F7F8]">{row.practice_title}</p>
            {practice.map((p) => (
              <p key={p} className="mt-2 break-keep font-semibold">
                {p}
              </p>
            ))}
          </div>
        )}
        <div className="mt-auto flex items-center gap-5 self-start rounded-[24px] bg-white p-4 pr-7">
          <QRCodeSVG value={noticeQrUrl(REAL_TECH_PATH)} size={120} level="M" marginSize={0} className="shrink-0" />
          <p className="whitespace-nowrap text-[30px] font-black leading-[1.25] text-[#0B0F12]">
            내 휴대폰으로
            <br />
            {row.tv_only ? "기술 영상 보기" : "다시 보기"}
          </p>
        </div>
      </div>
    </article>
  );
};

export default TechVideoStage;
