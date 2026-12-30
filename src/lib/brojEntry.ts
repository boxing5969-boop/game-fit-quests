/**
 * 브로제이 자동 입력 — 관리자 「앱 결제」 칸 줄마다 상태 한 줄 (2026-12-08 대표님 「개월수에 따라 니가 브로제이에 직접 입력해주는 프로그램」 · 문서 82)
 *   · 클로드 예약 작업(매일 07:12 · 23:12 · 대표님 PC 크롬 — 12/08 13:21 대표님 「하루에 두번만」)이 선릉역점 앱 결제를 브로제이 현장판매에 넣고
 *     DB broj_entries 에 결과를 적는다(done 넣음 · skipped 이미 있음 · desk 데스크 확인 · failed 다시 시도 3번까지).
 *   · 데스크가 직접 넣었으면 「데스크가 넣었어요」 → DB broj_entry_resolve.
 */

/** 자동 입력하는 지점 — DB broj_entry_settings.branch_name */
export const BROJ_ENTRY_BRANCH = "153복싱짐 선릉역점";
/** 락카 · 운동복 고치는 칸 아래 안내 — 이 지점은 매일 밤 브로제이 날짜 · 번호로 다시 맞춘다(DB broj_rental_sync · 2026-12-30) */
export const BROJ_RENTAL_HINT = "선릉역점은 매일 밤 브로제이 날짜 · 번호로 다시 맞춰져요. 줄이거나 지울 때는 브로제이에서 바꿔 주세요.";
/** 이 시각 뒤 결제부터 자동(그 전 결제 3건은 따로 넣음) — DB broj_entry_settings.go_live_at */
export const BROJ_ENTRY_SINCE = "2026-12-07T16:02:13Z";
/** 예약 작업이 깨어나는 시각(한국) — 예약 작업 cron `CRON_TZ=Asia/Seoul 12 7,23 * * *` 과 같게 (12/08 13:21 대표님 「오전 7시에 한번 저녁 11시에한번」) */
export const BROJ_RUN_SLOTS: readonly { h: number; m: number }[] = [
  { h: 7, m: 12 },
  { h: 23, m: 12 },
];
/** "07:12 · 23:12" */
export const BROJ_RUN_TIMES = BROJ_RUN_SLOTS.map((s) => `${String(s.h).padStart(2, "0")}:${String(s.m).padStart(2, "0")}`).join(" · ");

export type BrojEntryStatus = "done" | "skipped" | "desk" | "failed";

export interface BrojEntryLite {
  status: BrojEntryStatus;
  note: string | null;
  entered_at: string | null;
  attempts: number;
  cancel_noticed_at: string | null;
  refund_status?: "wait" | "approved" | "done" | "desk" | "failed" | null;
}

export type BrojTone = "ok" | "wait" | "warn" | "bad" | "muted";

export interface BrojView {
  label: string;
  tone: BrojTone;
  /** 데스크가 볼 이유 · 확인할 것 (있을 때만) */
  note?: string;
  /** 「데스크가 넣었어요」 단추 */
  canResolve: boolean;
}

const KST = 9 * 3600_000;

/** 12/8 오전 7:12 */
export function brojWhen(iso: string): string {
  const d = new Date(new Date(iso).getTime() + KST);
  const h = d.getUTCHours();
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${h < 12 ? "오전" : "오후"} ${h % 12 === 0 ? 12 : h % 12}:${mm}`;
}

const clean = (s: string | null | undefined) => {
  const t = (s ?? "").trim();
  return t ? t : undefined;
};

/** 앱 결제 한 줄의 브로제이 상태 — 선릉역점이 아니거나 자동 입력 전 결제면 null(아무것도 안 그림) */
export function brojEntryView(
  e: BrojEntryLite | null | undefined,
  o: { status: string; branch: string; paidAt: string | null },
): BrojView | null {
  if (o.branch !== BROJ_ENTRY_BRANCH) return null;
  if (e) {
    if (e.status === "done") {
      if (o.status === "canceled") {
        // 2026-12-08 「브로제이」 칸 — 환불 기록(관리자 확인 뒤 · 자동)
        if (e.refund_status === "done") return { label: "앱 결제 취소 · 브로제이 환불 기록 끝", tone: "muted", canResolve: false };
        if (e.refund_status === "approved" || e.refund_status === "failed") {
          return { label: "앱 결제 취소 · 브로제이 환불 기록 대기", tone: "warn", canResolve: false };
        }
        if (e.refund_status === "wait" || e.refund_status === "desk") {
          return { label: "앱 결제 취소 · 브로제이에서 환불한 뒤 「브로제이」 칸 「데스크가 환불했어요」를 눌러 주세요", tone: "bad", canResolve: false };
        }
        return {
          label: e.cancel_noticed_at ? "앱 결제 취소 · 브로제이 환불은 데스크가 해 주세요" : "앱 결제 취소 · 브로제이 환불 필요",
          tone: "bad",
          canResolve: false,
        };
      }
      return {
        label: `브로제이 입력 끝${e.entered_at ? ` · ${brojWhen(e.entered_at)}` : ""}`,
        tone: "ok",
        note: clean(e.note),
        canResolve: false,
      };
    }
    if (e.status === "skipped") {
      // 데스크가 먼저 넣어 둔 결제의 취소 — 브로제이에 있는 것은 데스크가 환불한다(12/31)
      if (o.status === "canceled") {
        return e.refund_status === "done"
          ? { label: "앱 결제 취소 · 브로제이 환불 기록 끝", tone: "muted", canResolve: false }
          : { label: "앱 결제 취소 · 데스크가 넣어 둔 것이라 브로제이 환불도 데스크가 해 주세요", tone: "bad", canResolve: false };
      }
      return { label: "브로제이에 이미 있어서 건너뜀", tone: "muted", note: clean(e.note), canResolve: false };
    }
    if (e.status === "desk") {
      return { label: "브로제이 · 데스크 확인 필요", tone: "warn", note: clean(e.note), canResolve: true };
    }
    const tries = Math.max(0, e.attempts | 0);
    return tries >= 3
      ? { label: "브로제이 입력 3번 실패 · 데스크 확인 필요", tone: "bad", note: clean(e.note), canResolve: true }
      : { label: `브로제이 입력 다시 시도 중 (${tries}/3)`, tone: "warn", note: clean(e.note), canResolve: true };
  }
  if (o.status !== "paid" || !o.paidAt) return null;
  if (Date.parse(o.paidAt) < Date.parse(BROJ_ENTRY_SINCE)) return null;
  return { label: `브로제이 입력 대기 · 다음 회차(${BROJ_RUN_TIMES})에 들어가요`, tone: "wait", canResolve: false };
}
