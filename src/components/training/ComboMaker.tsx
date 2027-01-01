/** 내 콤보 만들기 — 단추를 눌러 이어 붙이고 넣는다 (콤보 구령 · 문서 110) */
import { useState } from "react";
import { Check, Delete, Trash2, Volume2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { MINE_MAX, MOVES, MOVES_MAX, mineCombo, nameOf, type Combo, type MoveKey } from "@/lib/comboCall";
import { HAND_CLS } from "./comboHand";
import ComboWords from "./ComboWords";

const ROWS: readonly [string, readonly MoveKey[]][] = [
  ["앞손", ["J", "K", "H", "U", "B"]],
  ["뒷손", ["T", "R", "V", "X"]],
  ["피하기", ["D", "W", "S", "G"]],
  ["발", ["Q", "F", "L", "M", "P"]],
];

const ComboMaker = ({ mine, setMine, onHear, selected, onToggle }: { mine: readonly Combo[]; setMine: (m: Combo[]) => void; onHear: (x: Combo) => void; selected: readonly string[]; onToggle: (id: string) => void }) => {
  const [draft, setDraft] = useState<MoveKey[]>([]);
  const code = draft.join("");
  const have = mine.some((x) => x.moves.join("") === code);
  const full = mine.length >= MINE_MAX;
  const add = () => {
    if (!draft.length || have || full) return;
    setMine([...mine, mineCombo(code)]);
    setDraft([]);
  };
  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-border bg-card p-3">
        <div className="flex min-h-[56px] items-center gap-2 rounded-xl bg-secondary px-3 py-2">
          <p className="min-w-0 flex-1 text-heading" aria-live="polite">
            {draft.length ? <ComboWords moves={draft} /> : <span className="text-body text-muted-foreground">아래 단추를 순서대로 눌러요</span>}
          </p>
          <button
            type="button"
            onClick={() => setDraft((d) => d.slice(0, -1))}
            disabled={!draft.length}
            aria-label="하나 지우기"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-foreground active:scale-95 disabled:opacity-30"
          >
            <Delete className="h-6 w-6" />
          </button>
        </div>
        <div className="mt-3 space-y-2">
          {ROWS.map(([label, keys]) => (
            <div key={label} className="flex items-center gap-2">
              <span className="w-11 shrink-0 text-micro font-bold text-muted-foreground">{label}</span>
              <div className="grid flex-1 grid-cols-5 gap-1.5">
                {keys.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setDraft((d) => (d.length < MOVES_MAX ? [...d, k] : d))}
                    disabled={draft.length >= MOVES_MAX}
                    aria-label={`${MOVES[k].say} · ${MOVES[k].help}`}
                    className={cn("h-11 whitespace-nowrap rounded-xl bg-secondary text-label font-bold active:scale-95 disabled:opacity-40", HAND_CLS[MOVES[k].hand])}
                  >
                    {MOVES[k].say}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onHear(mineCombo(code))}
            disabled={!draft.length}
            className="flex h-12 items-center justify-center gap-2 rounded-xl border border-border text-body font-bold text-foreground active:scale-[0.99] disabled:opacity-40"
          >
            <Volume2 className="h-5 w-5" /> 들어 보기
          </button>
          <button
            type="button"
            onClick={add}
            disabled={!draft.length || have || full}
            className="h-12 rounded-xl bg-foreground text-body font-bold text-background active:scale-[0.99] disabled:opacity-40"
          >
            {have ? "이미 있어요" : full ? `${MINE_MAX}개까지예요` : "내 콤보에 넣기"}
          </button>
        </div>
      </div>

      {mine.length > 0 && (
        <div className="divide-y divide-border rounded-2xl border border-border bg-card" role="list" aria-label="내 콤보">
          {mine.map((x) => (
            <div key={x.id} role="listitem" className="flex items-center pl-4 pr-1">
              <button type="button" onClick={() => onToggle(x.id)} aria-label={`${nameOf(x.moves)} 연습에 포함`} aria-pressed={selected.includes(x.id)} className="flex min-h-[48px] min-w-0 flex-1 items-center gap-2 py-3 text-left">
                <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded border", selected.includes(x.id) ? "border-primary bg-primary text-primary-foreground" : "border-border")}>
                  {selected.includes(x.id) && <Check className="h-4 w-4" />}
                </span>
                <ComboWords moves={x.moves} className={cn("min-w-0 text-body font-bold", !selected.includes(x.id) && "opacity-40")} />
              </button>
              <button
                type="button"
                onClick={() => onHear(x)}
                aria-label={`${nameOf(x.moves)} 들어 보기`}
                className="flex h-12 w-11 shrink-0 items-center justify-center text-muted-foreground active:scale-95"
              >
                <Volume2 className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setMine(mine.filter((q) => q.id !== x.id))}
                aria-label={`${nameOf(x.moves)} 빼기`}
                className="flex h-12 w-11 shrink-0 items-center justify-center text-muted-foreground active:scale-95"
              >
                <Trash2 className="h-5 w-5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default ComboMaker;
