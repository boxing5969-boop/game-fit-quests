/** 세금 · 영수증 › 신고 준비 — 1년 매출 · 비용 모으기 (2026-12-29 · 문서 106). 서버 새 함수 없이 있는 것(ops-sales · biz_month)을 달마다 부른다. */
import { useQuery } from "@tanstack/react-query";
import type { YearRaw } from "@/lib/taxYear";
import { fetchBizMonth } from "./bizLedgerService";
import { fetchOpsSales } from "./opsSalesService";
import { OPS_KEY } from "./opsService";

/** 한 번에 넷씩 */
async function pool<T, R>(list: readonly T[], fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(list.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, list.length) }, async () => {
      while (i < list.length) {
        const n = i++;
        out[n] = await fn(list[n]);
      }
    }),
  );
  return out;
}

/** book undefined = 아직 모름(기다림) · null = 이어진 가계부 없음 */
export const useTaxYear = (branch: string | null, book: string | null | undefined, months: readonly string[], enabled: boolean) =>
  useQuery({
    queryKey: [...OPS_KEY, "tax", "year", branch, book, months[0], months.length],
    enabled: enabled && !!branch && book !== undefined && months.length > 0,
    staleTime: 300_000,
    retry: 1,
    queryFn: async (): Promise<YearRaw> => {
      const [sales, costs] = await Promise.all([
        pool(months, async (month) => {
          const r = await fetchOpsSales(branch, month, 1);
          if (r.truncated) throw new Error("매출 줄이 너무 많아 합계를 낼 수 없어요");
          return { month, rows: r.rows };
        }),
        book ? pool(months, async (month) => ({ month, entries: (await fetchBizMonth(book, month)).entries })) : null,
      ]);
      return { sales, costs };
    },
  });
