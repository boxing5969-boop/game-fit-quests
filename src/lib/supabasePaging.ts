/**
 * PostgREST 1,000행 상한 우회 (2026-09-23)
 *
 * Supabase 는 한 요청에 최대 1,000행(max-rows)만 돌려준다. `.select()` 를 그냥 부르면 회원이
 * 3,000명이어도 1,000명만 오고, 그 길이를 그대로 세면 "전체 회원 1000명" 이 된다.
 * 총원은 `count` 헤더로, 목록은 1,000행씩 range 로 끝까지 읽는다.
 *
 * `.in()` 은 값이 URL 쿼리스트링에 들어가서(uuid 1개 ≈ 39자) 수백 개가 넘으면 URL 길이 한도에
 * 걸린다. 150개씩 나눠 부른다.
 *
 * 조각 요청은 앱 전체에서 한 번에 MAX_PARALLEL(4)개까지만 DB 로 보낸다 (2026-12-09 DB 느려짐 대책 · 문서 85).
 * 회원관리 화면이 회원 3,599명을 150명씩 24조각 × 5종 = 120개 요청으로 0.05초 안에 한꺼번에 보내
 * DB 가 몇 초 꽉 찼고, 그 순간 시작한 예약 작업 14개가 실패했다(12/08 은 두 번 열려 240개 · 응답 최대 131초).
 * 큰 목록을 조각 요청으로 `Promise.all` 에 한꺼번에 넣지 말고 inChunks 를 쓴다.
 */

export const PAGE_SIZE = 1000;
export const IN_CHUNK = 150;
/** 앱 전체(모든 inChunks 호출이 함께)에서 동시에 DB 로 보내는 조각 요청 수 상한 */
export const MAX_PARALLEL = 4;

let activeSlots = 0;
const waitingSlots: Array<() => void> = [];

function acquireSlot(): Promise<void> {
  if (activeSlots < MAX_PARALLEL) {
    activeSlots++;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => waitingSlots.push(resolve));
}

function releaseSlot(): void {
  const next = waitingSlots.shift();
  // 기다리는 요청이 있으면 자리를 그대로 넘긴다(activeSlots 그대로) — 그 사이 새 요청이 끼어들어 상한을 넘지 않게.
  if (next) next();
  else activeSlots--;
}

/** 자리가 날 때까지 기다렸다가 task 를 실행한다. task 는 자리를 얻은 뒤에야 만들어진다(Supabase 쿼리는 then 할 때 나간다). */
export async function withDbSlot<T>(task: () => PromiseLike<T>): Promise<T> {
  await acquireSlot();
  try {
    return await task();
  } finally {
    releaseSlot();
  }
}

type RowsResult<T> = { data: T[] | null; error: { message: string; code?: string } | null };

/**
 * range 페이징으로 전부 읽는다. build 는 (from, to) 를 받아 `.range(from, to)` 까지 붙인 쿼리를 돌려준다.
 * 정렬은 build 안에서 반드시 고유 키까지 지정한다 (예: created_at desc, user_id) — 동률이 많으면
 * 페이지 경계에서 같은 사람이 두 번 오거나 빠진다.
 */
export async function fetchAllRows<T>(
  build: (from: number, to: number) => PromiseLike<RowsResult<T>>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await build(from, from + PAGE_SIZE - 1);
    // PGRST103 = 요청 범위가 총 행수를 넘음(정확히 1,000의 배수일 때 마지막 빈 페이지) → 끝.
    if (error) {
      if (error.code === "PGRST103") break;
      throw new Error(error.message);
    }
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < PAGE_SIZE) break;
  }
  return out;
}

export function chunk<T>(arr: readonly T[], size = IN_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/**
 * ids 를 IN_CHUNK 개씩 나눠 run 을 부르고 결과를 조각 순서대로 합친다. 한 조각이라도 실패하면 throw.
 * 조각은 앱 전체에서 동시에 MAX_PARALLEL 개까지만 나간다(나머지는 줄을 선다).
 */
export async function inChunks<T>(
  ids: readonly string[],
  run: (ids: string[]) => PromiseLike<RowsResult<T>>,
  size = IN_CHUNK,
): Promise<T[]> {
  if (!ids.length) return [];
  const results = await Promise.all(chunk(ids, size).map((part) => withDbSlot(() => run(part))));
  const out: T[] = [];
  for (const r of results) {
    if (r.error) throw new Error(r.error.message);
    out.push(...(r.data ?? []));
  }
  return out;
}
