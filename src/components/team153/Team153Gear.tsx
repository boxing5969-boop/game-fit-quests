/**
 * 🥊 대표선수단 「우리 팀」 · 준비물 체크 (2026-12-10 · 14:08 대표님 준비물 지시 · 문서 86)
 *   내가 준비(유니폼 · 마우스피스 · 핸드랩 · 신분증) → 있으면 좋아요(복싱화 — 없으면 운동화) → 체육관 공용(낭심 · 가슴 보호대)
 *   → 대회에서 줘요(글러브 · 헤드기어 — 헤드기어는 내 것도 · 16:36 대표님).
 *   맨 위 「153은 용품으로 남기지 않아요」 · 유니폼 「어디서 사요?」. 「153에 맡길래요」면 사이즈 메모 칸(운영진이 모아서 체육관 도매가로 주문).
 *   상태 칩을 한 번 더 누르면 지운다. 신청한 회원만(서버 NO_ENTRY).
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { gearDone, gearFor, gearProgress, type GearChecks, type GearItemId, type GearState, type Team153Gender } from "@/lib/team153";
import {
  GEAR_GLOVE,
  GEAR_STATE_LABEL,
  TEAM153_NO_PROFIT,
  UNIFORM_RULE,
  UNIFORM_WHERE,
  type GearItem,
} from "@/data/team153Content";
import { useTeam153Check } from "@/services/team153Service";

interface Props {
  checks: GearChecks;
  gender: Team153Gender;
  demo: boolean;
}

const NoteField = ({
  item,
  initial,
  onSave,
}: {
  item: GearItem;
  initial: string | null;
  onSave: (note: string) => void;
}) => {
  const [value, setValue] = useState(initial ?? "");
  useEffect(() => setValue(initial ?? ""), [initial]);
  const dirty = value.trim() !== (initial ?? "");
  return (
    <div className="mt-2 flex items-center gap-2">
      <input
        value={value}
        maxLength={40}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => dirty && onSave(value.trim())}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
        placeholder={item.noteHint ?? "사이즈"}
        aria-label={`${item.name} 사이즈`}
        className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-2 text-label text-foreground outline-none focus:ring-2 focus:ring-primary/40"
      />
      <button
        type="button"
        disabled={!dirty}
        onClick={() => onSave(value.trim())}
        className="shrink-0 rounded-xl bg-foreground px-3 py-2 text-label font-black text-background disabled:opacity-30"
      >
        저장
      </button>
    </div>
  );
};

const GearRow = ({
  item,
  checks,
  onSet,
}: {
  item: GearItem;
  checks: GearChecks;
  onSet: (id: GearItemId, state: GearState | null, note?: string | null) => void;
}) => {
  const c = checks[item.id];
  const done = gearDone(item.id, c);
  const [whereOpen, setWhereOpen] = useState(false);
  return (
    <li className="py-3">
      <div className="flex items-start gap-2.5">
        <span
          className={cn(
            "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
            done ? "bg-emerald-500 text-white" : "border border-border bg-background",
          )}
          aria-hidden
        >
          {done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-label font-black text-foreground">
            {item.name}
            {item.link && (
              <Link to={item.link.to} className="ml-2 text-micro font-bold text-primary underline-offset-2 hover:underline">
                {item.link.label}
              </Link>
            )}
          </p>
          <p className="text-micro text-muted-foreground">{item.note}</p>
          {item.states && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {item.states.map((s) => {
                const on = c?.state === s;
                return (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={on}
                    onClick={() => onSet(item.id, on ? null : s, s === "market" ? c?.note ?? null : null)}
                    className={cn(
                      "rounded-full px-3 py-1.5 text-micro font-bold transition-colors active:scale-[0.98]",
                      on
                        ? s === "market"
                          ? "bg-amber-500 text-white"
                          : "bg-foreground text-background"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {GEAR_STATE_LABEL[s]}
                  </button>
                );
              })}
            </div>
          )}
          {c?.state === "market" && item.noteHint && (
            <NoteField item={item} initial={c.note} onSave={(note) => onSet(item.id, "market", note || null)} />
          )}
          {item.id === "uniform" && (
            <div className="mt-2">
              <button
                type="button"
                onClick={() => setWhereOpen((v) => !v)}
                aria-expanded={whereOpen}
                className="flex items-center gap-1 text-micro font-bold text-primary"
              >
                유니폼은 어디서 사요?
                <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", whereOpen && "rotate-180")} aria-hidden />
              </button>
              {whereOpen && (
                <div className="mt-2 space-y-2 rounded-xl bg-muted/60 p-3">
                  {UNIFORM_WHERE.map((w) => (
                    <div key={w.title}>
                      <p className="text-micro font-black text-foreground">{w.title}</p>
                      <p className="text-micro text-muted-foreground">{w.body}</p>
                    </div>
                  ))}
                  <p className="text-micro text-muted-foreground">{UNIFORM_RULE}</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </li>
  );
};

/** 회원이 챙기지 않아도 되는 것 — 체육관 공용 · 대회에서 주는 것 */
const ReadyList = ({ title, rows }: { title: string; rows: readonly { name: string; note: string }[] }) =>
  rows.length === 0 ? null : (
    <div>
      <p className="text-micro font-black text-muted-foreground">{title}</p>
      <ul className="mt-1 space-y-1.5">
        {rows.map((it) => (
          <li key={it.name} className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600" aria-hidden>
              <Check className="h-3.5 w-3.5" strokeWidth={3} />
            </span>
            <span className="min-w-0">
              <span className="text-label font-black text-foreground">{it.name}</span>
              <span className="ml-1.5 text-micro text-muted-foreground">{it.note}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );

const Team153Gear = ({ checks, gender, demo }: Props) => {
  const items = gearFor(gender);
  const mine = items.filter((i) => i.who === "me");
  const nice = items.filter((i) => i.who === "nice");
  const gym = items.filter((i) => i.who === "gym");
  const event = items.filter((i) => i.who === "event");
  const p = gearProgress(checks);
  const save = useTeam153Check(demo);

  const onSet = (id: GearItemId, state: GearState | null, note?: string | null) => {
    save.mutate(
      { item: id, state, note },
      {
        onSuccess: (r) => {
          if (!r.ok) toast.error(r.message);
          else if (state === "market" && note) toast.success("사이즈를 적어 뒀어요");
        },
        onError: (e) => toast.error(e.message),
      },
    );
  };

  return (
    <section id="team153-gear" aria-label="준비물" className="space-y-3 rounded-card border border-border bg-card p-3.5 shadow-elev-1">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-body font-black text-foreground">준비물</h2>
        <span className="text-micro font-bold text-muted-foreground">
          꼭 챙길 것 {p.total}개 중 <span className="text-foreground">{p.done}개</span>
        </span>
      </div>

      <div className="rounded-2xl bg-amber-50 px-3 py-2.5 ring-1 ring-amber-200">
        <p className="text-label font-black text-foreground">{TEAM153_NO_PROFIT.title}</p>
        <p className="mt-0.5 text-micro text-muted-foreground">{TEAM153_NO_PROFIT.body}</p>
      </div>

      <div>
        <p className="text-micro font-black text-muted-foreground">내가 준비해요</p>
        <ul className="divide-y divide-border">
          {mine.map((it) => (
            <GearRow key={it.id} item={it} checks={checks} onSet={onSet} />
          ))}
        </ul>
      </div>

      {nice.length > 0 && (
        <div>
          <p className="text-micro font-black text-muted-foreground">있으면 좋아요</p>
          <ul className="divide-y divide-border">
            {nice.map((it) => (
              <GearRow key={it.id} item={it} checks={checks} onSet={onSet} />
            ))}
          </ul>
        </div>
      )}

      <ReadyList title="체육관이 준비해요 · 공용" rows={gym} />
      <ReadyList title="대회에서 줘요" rows={[GEAR_GLOVE, ...event]} />
    </section>
  );
};

export default Team153Gear;
