/**
 * 153 — 라이브보드 하단 컴팩트 그리드 (Cinematic).
 *
 * 스포트라이트 무대 아래, 운동 중인 회원 전체를 라이센스 카드로 한눈에.
 *
 * 자동 크기 (2026-10-16 대표님: "사람이 없으면 크게 채우고, 많으면 작게 — 빈 공간 최소화, 최대·최소 크기는 정해서")
 *   · 남은 화면(아래 띠 위까지)을 재서, 인원이 다 들어가는 가장 큰 카드 크기와 칸×줄을 고른다.
 *   · 카드 폭 최대 MAX_W(560px) — 사람이 적어도 이보다 크게는 안 키우고 가운데로 모은다.
 *   · 카드 폭 최소 MIN_W(250px) — 이보다 작아져야 하면 그 크기로 한 화면(최대 7칸×6줄=42명 정도)씩 15초마다 넘긴다.
 *   · 카드는 기본 크기(BASE_W)로 그린 뒤 같은 비율로 키우고 줄인다(zoom) — 사진·캐릭터·닉네임·리그·메달이 함께 커진다.
 *   · 화면 크기가 바뀌거나 사람이 들어오고 나가면 다시 계산한다.
 *   기획안: claude.ai 문서 '라이브보드 카드 자동 크기 기획안'
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Users } from "lucide-react";

import LiveActiveMemberCard, { type LiveActiveMember, type LiveCardSize } from "./LiveActiveMemberCard";

const ROTATE_INTERVAL_MS = 15_000;
/** 카드를 그리는 기본 폭 — 예전 '작은 카드' 크기 */
const BASE_W = 300;
/** 카드 폭 최대·최소 (TV 1920×1080 기준 px) */
const MAX_W = 560;
const MIN_W = 250;
const GAP = 10;
const MAX_COLS = 8;
/** 카드 높이를 아직 못 쟀을 때 쓰는 값 (기본 폭 300 일 때 작은 카드 높이) */
const FALLBACK_H = 116;

/**
 * 153 ARENA (2026-12-21 · 문서 15) — 카드 크기 규칙을 카드 모양마다.
 *   · tile: 400×148 카드 (이름 34px)
 *   · row : 420×60 한 줄 (이름 26px · 40명 안팎이 한 화면)
 *   카드로 다 넣었을 때 TILE_MIN_READABLE 배보다 작아지면(이름 26px 아래 · 1920×1080 에서 25명 안팎부터) 한 줄로 바꾼다.
 */
export const TILE_MIN_READABLE = 0.78;
export interface GridSizing {
  baseW: number;
  maxW: number;
  minW: number;
  gap: number;
  maxCols: number;
  fallbackH: number;
}
export const GRID_SIZING: Record<"compact" | "tile" | "row", GridSizing> = {
  compact: { baseW: BASE_W, maxW: MAX_W, minW: MIN_W, gap: GAP, maxCols: MAX_COLS, fallbackH: FALLBACK_H },
  tile: { baseW: 400, maxW: 520, minW: 300, gap: 16, maxCols: 5, fallbackH: 148 },
  row: { baseW: 420, maxW: 560, minW: 330, gap: 10, maxCols: 5, fallbackH: 60 },
};

export interface LiveCompactGridProps {
  members: LiveActiveMember[];
  getElapsedMinutes: (startedAt: number) => number;
  showForceExit?: boolean;
  onForceExit?: (sessionId: string, name: string) => void;
  /** 카드 모양 — 기본 compact(라이선스 카드) · tile(153 ARENA · 19명부터 저절로 row) */
  cardSize?: "compact" | "tile";
  /** 위 '함께 운동 중 (N)' 제목 줄 숨기기 (153 ARENA 는 바깥 제목을 쓴다) */
  hideHeader?: boolean;
}

interface Layout {
  cols: number;
  rows: number;
  scale: number;
  pageSize: number;
}

/** 남은 공간(w×h)에 n명을 넣는 가장 큰 배치. 최소 크기보다 작아지면 최소 크기로 한 화면씩 */
export function computeGridLayout(n: number, w: number, h: number, cardH: number, sizing: GridSizing = GRID_SIZING.compact): Layout {
  const { baseW, maxW, minW, gap, maxCols, fallbackH } = sizing;
  const baseH = cardH > 0 ? cardH : fallbackH;
  if (n <= 0 || w <= 0 || h <= 0) return { cols: 1, rows: 1, scale: 1, pageSize: Math.max(1, n) };
  const maxScale = maxW / baseW;
  const minScale = minW / baseW;
  let best: Layout | null = null;
  for (let cols = 1; cols <= Math.min(maxCols, n); cols++) {
    const rows = Math.ceil(n / cols);
    const byW = (w - gap * (cols - 1)) / cols / baseW;
    const byH = (h - gap * (rows - 1)) / rows / baseH;
    const scale = Math.min(byW, byH, maxScale);
    // 더 크면 바꾸고, 크기가 같으면(최대 크기에 걸린 경우 등) 줄이 적은 쪽 — 가로로 넓게
    if (!best || scale > best.scale * 1.005 || (scale >= best.scale * 0.995 && rows < best.rows)) {
      best = { cols, rows, scale, pageSize: n };
    }
  }
  if (best && best.scale >= minScale) return best;
  // 최소 크기로도 다 안 들어감 → 최소 크기로 한 화면에 들어가는 만큼씩 넘긴다
  const cols = Math.max(1, Math.min(maxCols, Math.floor((w + gap) / (minW + gap))));
  const rows = Math.max(1, Math.floor((h + gap) / (baseH * minScale + gap)));
  return { cols, rows, scale: minScale, pageSize: Math.max(1, cols * rows) };
}

const LiveCompactGrid = ({ members, getElapsedMinutes, showForceExit, onForceExit, cardSize = "compact", hideHeader = false }: LiveCompactGridProps) => {
  const totalCount = members.length;
  const hasMembers = totalCount > 0;
  // 남은 공간과 카드 기본 높이를 잰다
  const areaRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState({ w: 0, h: 0 });
  const [cardH, setCardH] = useState(0);

  // 153 ARENA: 카드로 넣어 이름이 26px 아래로 작아지거나 넘겨야 하면 한 줄(row) — 40명 안팎도 넘기지 않고 한 화면에
  const tileFit = computeGridLayout(totalCount, area.w, area.h, GRID_SIZING.tile.fallbackH, GRID_SIZING.tile);
  const dense = cardSize === "tile" && area.w > 0 && (tileFit.pageSize < totalCount || tileFit.scale < TILE_MIN_READABLE);
  const itemSize: LiveCardSize = cardSize === "tile" ? (dense ? "row" : "tile") : "compact";
  const sizing = GRID_SIZING[itemSize as "compact" | "tile" | "row"];

  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const measure = () => setArea({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    const el = probeRef.current;
    if (!el) return;
    const measure = () => {
      const hh = el.offsetHeight;
      if (hh > 0) setCardH((prev) => (Math.abs(prev - hh) > 1 ? hh : prev));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasMembers, itemSize]);

  // tile · row 는 높이가 정해져 있다(148 · 60) — 잰 값 대신 그 값으로(모양이 바뀌는 순간 옛 높이로 한 번 잘못 재지 않게)
  const baseH = itemSize === "compact" ? cardH : sizing.fallbackH;
  const layout = useMemo(() => computeGridLayout(totalCount, area.w, area.h, baseH, sizing), [totalCount, area.w, area.h, baseH, sizing]);
  const totalPages = Math.max(1, Math.ceil(totalCount / layout.pageSize));
  const shouldRotate = totalPages > 1;

  const [pageIndex, setPageIndex] = useState(0);

  useEffect(() => {
    if (totalPages <= 1) return;
    const t = setInterval(() => {
      setPageIndex((p) => (p + 1) % totalPages);
    }, ROTATE_INTERVAL_MS);
    return () => clearInterval(t);
  }, [totalPages]);

  useEffect(() => {
    if (pageIndex >= totalPages) setPageIndex(0);
  }, [pageIndex, totalPages]);

  const currentPage = shouldRotate
    ? members.slice(pageIndex * layout.pageSize, (pageIndex + 1) * layout.pageSize)
    : members;

  if (totalCount === 0) return null;

  // 153 ARENA(tile · row): 칸을 화면 폭에 꽉 채운다 — 글자 배율(zoom)은 그대로 두고 카드 폭만 넓힌다(왼쪽에 몰리고 오른쪽이 비지 않게)
  const fill = itemSize !== "compact" && area.w > 0;
  const cellW = fill
    ? Math.floor((area.w - sizing.gap * (layout.cols - 1)) / layout.cols)
    : Math.floor(sizing.baseW * layout.scale);
  const innerW = fill ? cellW / layout.scale : sizing.baseW;
  // 카드가 크면(예전 '중간' 카드 이상) 지점장 퇴장 버튼도 보인다
  const big = itemSize === "compact" ? layout.scale >= 1.4 : itemSize === "tile";

  return (
    <div className="mt-2 flex min-h-0 w-full flex-1 flex-col">
      {/* 헤더 */}
      {!hideHeader && (
      <div className="mb-2 flex flex-shrink-0 items-center gap-2">
        <Users className="h-7 w-7 text-emerald-400" />
        <h3 className="text-[28px] font-black tracking-wide text-emerald-300">
          함께 운동 중 ({totalCount})
        </h3>
        {shouldRotate && (
          <div className="flex items-center gap-1">
            {Array.from({ length: totalPages }).map((_, i) => (
              <span
                key={i}
                className={`h-2 rounded-full transition-all ${i === pageIndex ? "w-8 bg-emerald-400" : "w-2 bg-emerald-400/30"}`}
              />
            ))}
          </div>
        )}
        <div className="h-px flex-1 bg-gradient-to-r from-emerald-500/30 to-transparent" />
      </div>
      )}
      {hideHeader && shouldRotate && (
        <div className="mb-2 flex flex-shrink-0 items-center justify-end gap-1.5">
          {Array.from({ length: totalPages }).map((_, i) => (
            <span key={i} className={`h-2 rounded-full ${i === pageIndex ? "w-8 bg-[#3fe8c0]" : "w-2 bg-[#3fe8c0]/30"}`} />
          ))}
        </div>
      )}

      {/* 카드 자리 — 아래 띠 위까지 늘어난다. 카드는 이 안에 절대 위치라 자리 크기에 영향을 주지 않는다 */}
      <div ref={areaRef} className="relative min-h-[160px] flex-1">
        {/* 카드 기본 높이 재기용 (안 보임) */}
        <div ref={probeRef} aria-hidden className="pointer-events-none invisible absolute left-0 top-0" style={{ width: sizing.baseW }}>
          <LiveActiveMemberCard member={members[0]} size={itemSize} elapsedMinutes={0} />
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={pageIndex}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.4, ease: "easeOut" }}
            className={`absolute inset-0 flex items-start ${itemSize === "compact" ? "justify-center" : "justify-start"}`}
          >
            <div
              className="grid"
              style={{ gap: sizing.gap, gridTemplateColumns: `repeat(${layout.cols}, ${cellW}px)` }}
            >
              {currentPage.map((m) => (
                <div key={m.user_id} style={{ width: cellW }}>
                  <div style={{ width: innerW, zoom: layout.scale } as React.CSSProperties}>
                    <LiveActiveMemberCard
                      member={m}
                      size={itemSize}
                      isFresh={itemSize !== "compact" && Date.now() - m.startedAt < 5 * 60_000}
                      exitOnCompact
                      elapsedMinutes={getElapsedMinutes(m.startedAt)}
                      showForceExit={showForceExit && big}
                      onForceExit={onForceExit ? () => onForceExit(m.id, m.name) : undefined}
                    />
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
};

export default LiveCompactGrid;
