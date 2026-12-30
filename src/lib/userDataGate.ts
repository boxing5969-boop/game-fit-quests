/**
 * 로그인한 사람 정보(회원 · 역할 · 레벨)를 여러 번 받지 않게 (2026-12-09 문서 85 · DB 느려짐 대책 2단계 ②)
 *
 * 전: 앱을 열면 같은 3가지를 두 번(로그인 알림 + 세션 확인) 받았고, 앱으로 돌아올 때마다(SIGNED_IN) ·
 *     토큰을 새로 받을 때마다(TOKEN_REFRESHED) 또 받았다. 받을 때마다 회원 · 레벨 객체가 새로 만들어져
 *     그 값을 보는 화면들도 다시 돌았다.
 * 후: 받는 중이면 그 결과를 같이 쓰고, 방금(freshMs 안) 받았으면 건너뛴다. 바로 새로 받아야 할 때는 force.
 *     늦게 도착한 앞 요청의 답은 버린다(isCurrent) — 고친 뒤 새로 읽은 값을 옛 값이 덮지 않게.
 *     못 받았으면 RETRY_MS 뒤에 스스로 다시 — 처음 켠 휴대폰은 이것이 없으면 첫 화면을 못 그린다 (2026-12-30 검수)
 */
export const RETRY_MS = [2_000, 5_000, 15_000, 30_000, 60_000, 120_000];

export interface UserDataGate {
  /** uid 의 정보를 받는다 — 받는 중이면 같이 기다리고, 방금 받았으면 건너뛴다(force 면 새로 받는다) */
  load(uid: string, opts?: { force?: boolean }): Promise<void>;
  /** 이 uid 를 받았거나 받는 중인가 */
  knows(uid: string): boolean;
  /** 로그아웃 · 계정 바뀜 — 받는 중인 답도 버린다 */
  reset(): void;
}

/**
 * @param fetcher 정보를 받는다. 화면에 넣기 전에 isCurrent() 로 아직 맞는 요청인지 본다.
 *                잘 받았으면 true(실패면 false — 조금 뒤 다시 받는다)
 * @param freshMs 이 시간 안에 받은 것은 다시 받지 않는다
 */
export function createUserDataGate(
  fetcher: (uid: string, isCurrent: () => boolean) => Promise<boolean>,
  freshMs: number,
  now: () => number = () => Date.now(),
): UserDataGate {
  let uid: string | null = null;
  let at = 0;
  let inflight: Promise<void> | null = null;
  let seq = 0;
  /** 잇달아 못 받은 횟수 */
  let failed = 0;

  const gate: UserDataGate = {
    load(target, opts) {
      if (uid !== target) {
        uid = target;
        at = 0;
        inflight = null;
        failed = 0;
      }
      const force = !!opts?.force;
      if (inflight && !force) return inflight;
      if (!force && at > 0 && now() - at < freshMs) return Promise.resolve();
      const mySeq = ++seq;
      const isCurrent = () => uid === target && seq === mySeq;
      const p: Promise<void> = fetcher(target, isCurrent)
        .catch(() => false)
        .then((ok) => {
          if (!isCurrent()) return;
          if (ok) {
            at = now();
            failed = 0;
          } else if (failed < RETRY_MS.length) {
            setTimeout(() => {
              if (isCurrent()) void gate.load(target, { force: true });
            }, RETRY_MS[failed++]);
          }
        })
        .finally(() => {
          if (inflight === p) inflight = null;
        });
      inflight = p;
      return p;
    },
    knows(target) {
      return uid === target && (at > 0 || inflight !== null);
    },
    reset() {
      uid = null;
      at = 0;
      inflight = null;
      seq += 1;
    },
  };
  return gate;
}

/** 값이 같으면 앞 객체를 그대로 — 화면이 같은 값으로 다시 돌지 않게 */
export function keepIfSame<T>(prev: T, next: T): T {
  if (prev === next) return prev;
  if (prev == null || next == null) return next;
  try {
    return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
  } catch {
    return next;
  }
}
