/**
 * 📋 진흥회 명단 한 번에 넣기 — 카톡 명단을 그대로 붙여 넣으면 줄마다 이름 · 번호 · 성별을 찾아 한꺼번에 넣는다
 *    (2026-12-09 대표님 「이렇게 한번에 넣을수있는 기능 만들어줘 하나씩 하니까 시간도 오래 걸리고 불편해」 · docs/features/80)
 *    붙여 넣으면 서버가 이미 명단 · 기존 회원(153OS)을 확인한다 — 진흥회가 부탁하는 「기존 회원 여부 확인」.
 *    기존 회원은 처음에 빼 둔다(골라서 넣을 수 있다). 읽기 규칙은 _shared/kwsaLink.ts parseRosterPaste.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ClipboardPaste, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useKwsaCheck, type KwsaAction } from "@/services/kwsaRosterService";
import {
  defaultStart, fmtPhone, koDate, memberStatusKo, parseRosterPaste, pasteNote, pasteSelectable, pasteState, programEnd,
  type KwsaAddResult, type KwsaCheck, type KwsaGender, type KwsaPasteLine, type KwsaResult, type PasteState,
} from "../../../supabase/functions/_shared/kwsaLink.ts";

const field = "w-full rounded-xl border border-input bg-background px-3 py-2.5 text-body text-foreground outline-none focus:border-primary";
const STATE_TEXT: Record<PasteState, string> = {
  new: "신규", member: "기존 회원", roster: "이미 명단에 있어요", checking: "확인 중",
  dup: "위 줄과 같은 번호", phone: "휴대폰 번호를 확인해 주세요", name: "이름을 못 찾았어요", multi: "한 줄에 두 명 — 줄을 나눠 주세요",
};
const STATE_TONE: Record<PasteState, string> = {
  new: "text-primary", member: "text-amber-600", roster: "text-muted-foreground", checking: "text-muted-foreground",
  dup: "text-muted-foreground", phone: "text-destructive", name: "text-destructive", multi: "text-destructive",
};
const PLACEHOLDER = "진흥회 카톡 명단을 그대로 붙여 넣으세요\n예) 홍길동 010-1234-5678 서초구 남성 19세 이상";

type ManyAction = Extract<KwsaAction, { action: "add_many" }>;

export const KwsaRosterBulk = ({ today, starts, ends, left, busy, onAddMany, onDone }: {
  today: string; starts: string; ends: string; left: number; busy: boolean;
  onAddMany: (a: ManyAction) => Promise<KwsaResult | null>;
  onDone: () => void;
}) => {
  const [text, setText] = useState("");
  const [start, setStart] = useState(defaultStart(today));
  const [auto, setAuto] = useState(true);
  const [genders, setGenders] = useState<Record<string, KwsaGender>>({});
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [checks, setChecks] = useState<Record<string, KwsaCheck>>({});
  const [checkErr, setCheckErr] = useState<string | null>(null);
  const [results, setResults] = useState<KwsaAddResult[] | null>(null);
  const check = useKwsaCheck();
  const checkRef = useRef(check.mutateAsync);
  checkRef.current = check.mutateAsync;

  const lines = useMemo(() => parseRosterPaste(text, today), [text, today]);
  const toCheck = lines.filter((l) => !l.problem && !checks[l.phone]).map((l) => l.phone);
  const key = toCheck.join(",");
  useEffect(() => {
    if (!key) return;
    const t = setTimeout(() => {
      setCheckErr(null);
      checkRef.current(key.split(","))
        .then((list) => setChecks((prev) => ({ ...prev, ...Object.fromEntries(list.map((c) => [c.phone, c])) })))
        .catch((e) => setCheckErr(e instanceof Error ? e.message : "기존 회원을 확인하지 못했어요"));
    }, 400);
    return () => clearTimeout(t);
  }, [key]);

  const stateOf = (l: KwsaPasteLine) => pasteState(l, checks[l.phone]);
  const genderOf = (l: KwsaPasteLine) => genders[l.phone] ?? l.gender;
  const isPicked = (l: KwsaPasteLine) => {
    const s = stateOf(l);
    return pasteSelectable(s) && (picked[l.phone] ?? s === "new");
  };
  const chosen = lines.filter(isPicked);
  const missing = chosen.filter((l) => !genderOf(l)).length;
  const okStart = !!start && start >= starts && start <= ends;
  const can = chosen.length > 0 && !missing && chosen.length <= left && okStart && !busy && !results;
  const resultOf = new Map((results ?? []).map((r) => [r.phone, r]));

  const pasteFromClipboard = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (t.trim()) setText(t);
      else toast.error("복사한 글이 없어요");
    } catch {
      toast.error("칸을 길게 눌러 붙여 넣어 주세요");
    }
  };

  const submit = async () => {
    if (!can) return;
    const res = await onAddMany({
      action: "add_many", start_date: start, auto_send: auto,
      items: chosen.map((l) => ({
        name: l.name!, phone: l.phone, gender: genderOf(l)!, birth_date: l.birth_date ?? undefined, note: pasteNote(l.extra, today),
      })),
    });
    if (!res?.results) return;
    const added = new Set(res.results.filter((r) => r.ok).map((r) => r.phone));
    setChecks((prev) => Object.fromEntries(Object.entries(prev).map(([ph, c]) => [ph, added.has(ph) ? { ...c, in_roster: true } : c])));
    if (res.results.every((r) => r.ok)) onDone();
    else setResults(res.results);
  };

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-secondary/40 p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-label text-muted-foreground">줄마다 이름 · 번호 · 성별을 찾아요 · 인사말 같은 줄은 빼요</p>
        <button type="button" onClick={pasteFromClipboard} disabled={!!results}
          className="flex shrink-0 items-center gap-1 rounded-full border border-input bg-background px-3 py-1.5 text-label font-bold text-foreground active:scale-95 disabled:opacity-40">
          <ClipboardPaste className="h-4 w-4" /> 붙여넣기
        </button>
      </div>
      <textarea value={text} onChange={(e) => { setText(e.target.value); setResults(null); }} rows={5} placeholder={PLACEHOLDER}
        aria-label="진흥회 명단 붙여 넣기" className={cn(field, "resize-y leading-relaxed")} />

      {lines.length > 0 && (
        <ul className="space-y-1.5" aria-label="넣을 사람">
          {lines.map((l) => {
            const s = stateOf(l);
            const c = checks[l.phone];
            const g = genderOf(l);
            const on = isPicked(l);
            const done = resultOf.get(l.phone);
            const label = s === "member" && c?.member ? `기존 회원 · ${c.member.branch} ${memberStatusKo(c.member.status)}` : STATE_TEXT[s];
            return (
              <li key={`${l.line}-${l.phone}`} className={cn("rounded-xl border bg-background px-3 py-2", on ? "border-primary/40" : "border-border")}>
                <div className="flex items-center gap-2">
                  <input type="checkbox" checked={on} disabled={!pasteSelectable(s) || !!results} aria-label={`${l.name ?? "이름 없음"} 넣기`}
                    onChange={(e) => setPicked((p) => ({ ...p, [l.phone]: e.target.checked }))}
                    className="h-5 w-5 shrink-0 accent-[hsl(var(--primary))]" />
                  <span className="truncate text-body font-bold text-foreground">{l.name ?? "이름 없음"}</span>
                  <span className="shrink-0 text-label tabular-nums text-muted-foreground">{l.phone ? fmtPhone(l.phone) : "번호 없음"}</span>
                  <span className="ml-auto flex shrink-0 gap-1" role="radiogroup" aria-label="성별">
                    {(["남성", "여성"] as const).map((x) => (
                      <button key={x} type="button" role="radio" aria-checked={g === x} disabled={!!results}
                        onClick={() => setGenders((p) => ({ ...p, [l.phone]: x }))}
                        className={cn(
                          "rounded-lg border px-2 py-1 text-label font-bold",
                          g === x ? "border-primary bg-primary/10 text-primary" : "border-input text-muted-foreground",
                          on && !g && "border-destructive/60",
                        )}>
                        {x === "남성" ? "남" : "여"}
                      </button>
                    ))}
                  </span>
                </div>
                <p className={cn("mt-1 text-micro", done ? (done.ok ? "text-primary" : "text-destructive") : STATE_TONE[s])}>
                  {done ? (done.ok ? <><Check className="mr-0.5 inline h-3.5 w-3.5" />넣었어요</> : done.message) : label}
                  {!done && l.extra ? <span className="text-muted-foreground"> · {l.extra}</span> : null}
                  {!done && l.birth_date ? <span className="text-muted-foreground"> · {l.birth_date}</span> : null}
                </p>
              </li>
            );
          })}
        </ul>
      )}
      {checkErr && <p className="text-label text-destructive">{checkErr} · 글을 조금 고치면 다시 확인해요</p>}

      {!results && (
        <>
          <label className="block text-label font-bold text-foreground">시작일
            <input type="date" value={start} min={starts} max={ends} onChange={(e) => setStart(e.target.value)} className={`${field} mt-1`} />
            {okStart && <span className="mt-1 block font-normal text-muted-foreground">운동 기간 {koDate(start)} ~ {koDate(programEnd(start))}</span>}
          </label>
          <label className="flex items-start gap-2 text-label text-foreground">
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[hsl(var(--primary))]" />
            <span>브로제이 등록이 앱에 연결되면 가입 링크 문자 자동으로 보내기</span>
          </label>
          {missing > 0 && <p className="text-label font-bold text-destructive">성별을 골라 주세요 ({missing}명)</p>}
          {chosen.length > left && <p className="text-label font-bold text-destructive">{left}자리 남았어요 — {left}명까지 고를 수 있어요</p>}
        </>
      )}
      <button
        type="button"
        onClick={results ? onDone : submit}
        disabled={!results && !can}
        className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary py-3 text-body font-bold text-primary-foreground active:scale-[0.98] disabled:opacity-40"
      >
        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
        {results ? "닫기" : chosen.length ? `${chosen.length}명 명단에 넣기` : "넣을 사람을 골라 주세요"}
      </button>
    </div>
  );
};

export default KwsaRosterBulk;
