/**
 * 🥊 대표선수단 「모임 공지」 · 코치님 올리기 · 고치기 칸 (2026-12-30 대표님 「대회 메뉴에 코치님이 모임 공지 올릴수있는 기능 만들어줘」 · 문서 86)
 *   이름 · 날짜 · 장소는 단추로 고르고, 다른 것만 직접 적는다. 시각은 저절로 채우지 않는다 — 틀린 시각이 모두에게 나가지 않게.
 *   올리면 대회 신청 회원 모두에게 알림이 가므로, 단추 바로 위에 언제 · 어디 · 몇 명에게인지 보여 준다.
 */
import type { ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { shortDate } from "@/lib/team153";
import { kstToday } from "@/lib/team153Band";
import {
  MEET_LIMITS,
  MEET_MINUTES,
  MEET_TITLES,
  chipDate,
  isQuiet,
  kstIso,
  meetArgs,
  meetMoved,
  meetReach,
  meetTime,
  minutesText,
  nextSaturdays,
  placeChips,
  type MeetArgs,
  type MeetDraft,
  type MeetPerson,
  type TeamMeet,
} from "@/lib/team153Meet";

// text-body — 글씨가 16px 아래면 아이폰이 칸을 누를 때 화면을 확대한다
const field =
  "w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2.5 text-body text-foreground outline-none focus:ring-2 focus:ring-primary/40";

const Chip = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    aria-pressed={on}
    onClick={onClick}
    className={cn(
      "whitespace-nowrap rounded-full px-3 py-1.5 text-label font-bold transition-transform active:scale-95",
      on ? "bg-foreground text-background" : "bg-muted text-foreground",
    )}
  >
    {children}
  </button>
);

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="space-y-1.5">
    <p className="text-micro font-black text-muted-foreground">{label}</p>
    {children}
  </div>
);

interface Props {
  draft: MeetDraft;
  setDraft: (d: MeetDraft) => void;
  /** 고치는 중이면 지금 모임 */
  old: TeamMeet | null;
  people: readonly MeetPerson[];
  myId: string | null;
  eventDate: string | null;
  pending: boolean;
  onSave: (args: MeetArgs) => void;
  onCancel: () => void;
}

const Team153MeetForm = ({ draft, setDraft, old, people, myId, eventDate, pending, onSave, onCancel }: Props) => {
  const set = (patch: Partial<MeetDraft>) => setDraft({ ...draft, ...patch });
  const saturdays = nextSaturdays(eventDate);
  const places = placeChips(people);
  const minutes = draft.minutes !== null && !MEET_MINUTES.includes(draft.minutes) ? [draft.minutes, ...MEET_MINUTES] : MEET_MINUTES;
  const { args, why } = meetArgs(draft);
  const reach = meetReach(people, myId);
  const moved = old && args ? meetMoved(old, args) : false;
  const tells = !old || moved;

  const picked = [
    draft.date ? shortDate(draft.date) : "",
    draft.date && draft.time ? meetTime(kstIso(draft.date, draft.time), args?.ends ?? null) : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <section aria-label={old ? "모임 고치기" : "모임 올리기"} className="space-y-3.5 rounded-card border border-border bg-card p-3.5 shadow-elev-1">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-body font-black text-foreground">{old ? "모임 고치기" : "모임 올리기"}</h3>
        <button type="button" onClick={onCancel} aria-label="닫기" className="-mr-1 flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground active:bg-muted">
          <X className="h-5 w-5" />
        </button>
      </div>

      <Row label="무슨 모임">
        <div className="flex flex-wrap gap-1.5">
          {MEET_TITLES.map((t) => (
            <Chip key={t} on={draft.title === t} onClick={() => set({ title: t })}>
              {t}
            </Chip>
          ))}
        </div>
        <input
          value={draft.title}
          maxLength={MEET_LIMITS.title}
          onChange={(e) => set({ title: e.target.value })}
          placeholder="직접 적기"
          aria-label="모임 이름"
          className={field}
        />
      </Row>

      <Row label="언제">
        {saturdays.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {saturdays.map((d) => (
              <Chip key={d} on={draft.date === d} onClick={() => set({ date: d })}>
                {chipDate(d)}
              </Chip>
            ))}
          </div>
        )}
        {/* 아이폰은 빈 날짜 · 시각 칸에 아무 글자도 없어서 이름을 위에 적는다 */}
        <div className="grid grid-cols-2 gap-2">
          <label className="min-w-0 space-y-1">
            <span className="block text-micro text-muted-foreground">날짜</span>
            <input type="date" value={draft.date} min={kstToday()} onChange={(e) => set({ date: e.target.value })} className={cn(field, "h-12 appearance-none")} />
          </label>
          <label className="min-w-0 space-y-1">
            <span className="block text-micro text-muted-foreground">시작 시각</span>
            <input
              type="time"
              value={draft.time}
              onChange={(e) => set({ time: e.target.value.slice(0, 5) })}
              className={cn(field, "h-12 appearance-none")}
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Chip on={draft.minutes === null} onClick={() => set({ minutes: null })}>
            끝나는 시각 없이
          </Chip>
          {minutes.map((n) => (
            <Chip key={n} on={draft.minutes === n} onClick={() => set({ minutes: n })}>
              {minutesText(n)}
            </Chip>
          ))}
        </div>
      </Row>

      <Row label="어디서">
        {places.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {places.map((p) => (
              <Chip key={p} on={draft.place === p} onClick={() => set({ place: p })}>
                {p}
              </Chip>
            ))}
          </div>
        )}
        <input
          value={draft.place}
          maxLength={MEET_LIMITS.place}
          onChange={(e) => set({ place: e.target.value })}
          placeholder="직접 적기"
          aria-label="장소"
          className={field}
        />
      </Row>

      <Row label="알릴 말 (빈칸이어도 돼요)">
        <textarea
          value={draft.body}
          maxLength={MEET_LIMITS.body}
          onChange={(e) => set({ body: e.target.value })}
          placeholder="예) 1분 30초 2라운드 스파링해요. 글러브 · 마우스피스 챙겨 오세요."
          aria-label="알릴 말"
          rows={3}
          className={cn(field, "resize-none leading-relaxed")}
        />
      </Row>

      <Row label="정원 (빈칸이면 제한 없어요)">
        <input
          value={draft.capacity}
          inputMode="numeric"
          maxLength={3}
          onChange={(e) => set({ capacity: e.target.value.replace(/\D/g, "") })}
          placeholder="예) 12"
          aria-label="정원"
          className={cn(field, "w-28")}
        />
      </Row>

      <div className="space-y-2 border-t border-border pt-3">
        <p className="text-label font-black text-foreground">
          {picked || "날짜와 시각을 골라 주세요"}
          {draft.place.trim() ? ` · ${draft.place.trim()}` : ""}
        </p>
        <p className="text-micro leading-relaxed text-muted-foreground">
          {!tells
            ? "날짜 · 시간 · 장소가 그대로라 알림은 다시 가지 않아요"
            : `${old ? "바뀐 내용을 " : ""}대회 신청 회원 ${reach.told}명에게 알려요 · 휴대폰 알림을 켠 분 ${reach.push}명${
                reach.unlinked > 0 ? ` · 앱 연결 전 ${reach.unlinked}명은 따로 알려 주세요` : ""
              }`}
        </p>
        {tells && isQuiet() && <p className="text-micro text-amber-700">지금은 밤이라 휴대폰은 울리지 않고 알림함에만 들어가요</p>}
        <button
          type="button"
          disabled={!args || pending}
          onClick={() => args && onSave(args)}
          className="w-full rounded-2xl bg-foreground px-3 py-3 text-label font-black text-background transition-transform active:scale-[0.99] disabled:opacity-40"
        >
          {pending ? "올리는 중…" : why ? why : old ? (moved ? "고치고 다시 알리기" : "고친 내용 저장") : "올리고 알리기"}
        </button>
      </div>
    </section>
  );
};

export default Team153MeetForm;
