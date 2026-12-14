/**
 * 👦 키즈 홈 — 내 카드 바로 아래 「오늘의 미션 스티커」 + 큰 타일 (2026-12-14 · 문서 89).
 * 스티커는 이 기기에 남는다(1차 · DB 변경 없음): 출석은 서버 출석(오늘 왔는지)으로, 금고 탈출은 이 기기 탈출 기록으로 저절로 붙고,
 * 저절로 안 붙었으면 아이가 눌러 붙인다(칠금처럼 출석이 앱에 안 들어오는 지점 · 수업 태블릿에서 깬 금고 — 2026-12-15 검수).
 * 「엄마 · 아빠에게 보여 주기」는 늘 아이가 누른다. 세 개를 다 모은 날은 이번 주 줄에 금별(하나를 떼면 다시 빈칸).
 */
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ChevronRight, Eye, Star } from "lucide-react";
import GlyphTile from "@/components/icons/GlyphTile";
import { cn } from "@/lib/utils";
import {
  KIDS_MISSIONS,
  KIDS_TILES,
  WEEK_KO,
  kidsGreeting,
  kstDate,
  readStickers,
  saveStickers,
  weekDates,
  type KidsMissionId,
  type StickerBook,
} from "@/lib/kids153";
import { loadHistory, todayEscapes } from "@/features/minigame/vault/vaultStore";

interface Props {
  uid: string;
  name: string;
  checkedIn: boolean;
  /** 화면 예시(운영진 미리 보기) — 저장하지 않는다 */
  demo?: boolean;
  /** 운영진 「키즈 화면으로 보기」 중 — 맨 위 띠 「끄기」 */
  onStopPreview?: () => void;
}

const KidsHome = ({ uid, name, checkedIn, demo = false, onStopPreview }: Props) => {
  const navigate = useNavigate();
  const today = kstDate();
  const [book, setBook] = useState<StickerBook>(() => (demo ? {} : readStickers(uid)));
  const vaultToday = useMemo(() => todayEscapes(loadHistory()) > 0, []);
  // 저절로 받은 스티커(서버 출석 · 이 폰 탈출) — 이건 뗄 수 없다
  const autoDone: Record<KidsMissionId, boolean> = { checkin: checkedIn, vault: vaultToday, show: false };
  const done: Record<KidsMissionId, boolean> = {
    checkin: autoDone.checkin || !!book[today]?.checkin,
    vault: autoDone.vault || !!book[today]?.vault,
    show: !!book[today]?.show,
  };
  const count = KIDS_MISSIONS.filter((m) => done[m.id]).length;
  const allDone = count === KIDS_MISSIONS.length;

  // 오늘 다 모았는지를 이번 주 줄에 남긴다 — 하나를 떼면 다시 지운다
  useEffect(() => {
    if (demo || allDone === !!book[today]?.full) return;
    const next = { ...book, [today]: { ...book[today], full: allDone } };
    setBook(next);
    saveStickers(uid, next);
  }, [allDone, book, today, uid, demo]);

  const toggle = (id: KidsMissionId) => {
    const day = book[today] ?? {};
    const next = { ...book, [today]: { ...day, [id]: !day[id] } };
    setBook(next);
    if (!demo) saveStickers(uid, next);
  };

  const week = weekDates();
  const [vaultTile, ...tiles] = KIDS_TILES;

  return (
    <section aria-label="키즈 홈" className="space-y-3">
      {/* 운영진 미리 보기 띠 — 아이 회원에게는 안 보인다 */}
      {onStopPreview && (
        <div className="flex items-center gap-3 rounded-2xl border border-primary/40 bg-primary/10 px-3 py-2.5">
          <Eye className="h-5 w-5 shrink-0 text-primary" aria-hidden />
          <p className="min-w-0 flex-1 text-label font-bold text-foreground">
            키즈 화면 미리 보기 중 · 아이 회원에게 보이는 홈이에요
          </p>
          <button
            type="button"
            onClick={onStopPreview}
            className="shrink-0 rounded-full bg-foreground px-3.5 py-1.5 text-label font-black text-background active:scale-95"
          >
            끄기
          </button>
        </div>
      )}

      {/* 오늘의 미션 스티커 */}
      <div className="rounded-3xl border border-border bg-card p-4 shadow-elev-1">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-label font-bold text-muted-foreground">{kidsGreeting(name)}</p>
            <h2 className="text-heading font-black text-foreground">오늘의 미션 스티커</h2>
          </div>
          <span
            className={cn(
              "shrink-0 rounded-full px-3 py-1 text-label font-black tabular-nums",
              allDone ? "bg-reward text-reward-foreground" : "bg-primary/15 text-primary",
            )}
          >
            {count} / {KIDS_MISSIONS.length}
          </span>
        </div>

        <ul className="mt-3 space-y-2">
          {KIDS_MISSIONS.map((m) => {
            const ok = done[m.id];
            const onClick = autoDone[m.id] ? undefined : () => toggle(m.id);
            return (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={onClick}
                  disabled={!onClick}
                  aria-pressed={autoDone[m.id] ? undefined : ok}
                  className={cn(
                    "flex min-h-16 w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-transform",
                    ok ? "bg-reward/10" : "bg-muted/60",
                    onClick ? "active:scale-[0.99]" : "cursor-default",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-11 w-11 shrink-0 items-center justify-center rounded-full",
                      ok ? "bg-reward text-reward-foreground shadow-sm" : "border-2 border-dashed border-muted-foreground/40 text-muted-foreground/50",
                    )}
                    aria-hidden
                  >
                    {ok ? <Star className="h-6 w-6" fill="currentColor" /> : <Check className="h-5 w-5" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-body font-extrabold text-foreground">{m.label}</span>
                    <span className="block text-label text-muted-foreground">{ok ? "스티커 받았어요!" : m.sub}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {allDone && (
          <p className="mt-3 rounded-2xl bg-reward/15 px-3 py-2 text-center text-body font-black text-foreground">
            오늘 스티커를 모두 모았어요! 최고의 복서예요
          </p>
        )}

        {/* 이번 주 */}
        <div className="mt-3 grid grid-cols-7 gap-1.5" aria-label="이번 주 스티커">
          {week.map((d, i) => {
            const full = d === today ? allDone : !!book[d]?.full;
            const isToday = d === today;
            return (
              <div key={d} className="flex flex-col items-center gap-1">
                <span className={cn("text-micro font-bold", isToday ? "text-primary" : "text-muted-foreground")}>{WEEK_KO[i]}</span>
                <span
                  className={cn(
                    "flex h-9 w-9 items-center justify-center rounded-full",
                    full ? "bg-reward text-reward-foreground" : isToday ? "border-2 border-primary" : "bg-muted",
                  )}
                  aria-label={`${WEEK_KO[i]}요일 ${full ? "완료" : ""}`}
                >
                  {full && <Star className="h-4 w-4" fill="currentColor" aria-hidden />}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 큰 타일 — 첫 칸(금고 탈출)은 넓게 */}
      <button
        type="button"
        onClick={() => navigate(vaultTile.path)}
        className="flex w-full items-center gap-4 rounded-3xl border-2 border-primary/40 bg-card p-4 text-left shadow-elev-1 transition-transform active:scale-[0.99]"
      >
        <GlyphTile name={vaultTile.glyph} size={64} />
        <span className="min-w-0 flex-1">
          <span className="block text-title font-black text-foreground">{vaultTile.label}</span>
          <span className="block text-body text-muted-foreground">자물쇠를 풀어라! 틀리면 다 같이 벌칙 운동</span>
        </span>
        <ChevronRight className="h-6 w-6 shrink-0 text-primary" aria-hidden />
      </button>
      <div className="grid grid-cols-2 gap-3">
        {tiles.map((t) => (
          <button
            key={t.path}
            type="button"
            onClick={() => navigate(t.path)}
            className="flex min-h-[124px] flex-col items-start justify-between gap-2 rounded-3xl border border-border bg-card p-4 text-left shadow-elev-1 transition-transform active:scale-[0.98]"
          >
            <GlyphTile name={t.glyph} size={52} />
            <span>
              <span className="block text-heading font-black leading-tight text-foreground">{t.label}</span>
              <span className="block text-label text-muted-foreground">{t.sub}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
};

export default KidsHome;
