/**
 * 브로제이 자동 입력 — 관리자 「앱 결제」 칸 줄마다 상태 한 줄 (2026-12-08 대표님 「개월수에 따라 니가 브로제이에 직접 입력해주는 프로그램」 · 문서 82)
 *   · 클로드 예약 작업(07~23시 매시간 12분 · 대표님 PC 크롬)이 선릉역점 앱 결제를 브로제이 현장판매에 넣고
 *     DB broj_entries 에 결과를 적는다(done 넣음 · skipped 이미 있음 · desk 데스크 확인 · failed 다시 시도 3번까지).
 *   · 데스크가 직접 넣었으면 「데스크가 넣었어요」 → DB broj_entry_resolve.
 */

/** 자동 입력하는 지점 — DB broj_entry_settings.branch_name */
export const BROJ_ENTRY_BRANCH = "153복싱짐 선릉역점";
/** 이 시각 뒤 결제부터 자동(그 전 결제 3건은 따로 넣음) — DB broj_entry_settings.go_live_at */
export const BROJ_ENTRY_SINCE = "2026-12-07T16:02:13Z";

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
          return { label: "앱 결제 취소 · 「브로제이」 칸에서 환불 진행을 눌러 주세요", tone: "bad", canResolve: false };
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
  return { label: "브로제이 입력 대기 · 「브로제이」 칸에서 지금 올리기 가능", tone: "wait", canResolve: false };
}
