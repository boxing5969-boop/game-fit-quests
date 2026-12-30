/**
 * 💳 결제 페이지(결제선생)로 보내기 — 결제 화면이 모두 같이 쓴다 (2026-12-31 · 문서 23)
 *
 *   아이폰 앱 = 앱 안 사파리 창(카드사 앱 이동이 된다 · 닫으면 결제 결과를 다시 읽는다), 나머지 = 이 창에서.
 *
 *   예전엔 주소를 바꾸자마자 단추가 「결제하기」로 돌아왔다. 결제 페이지가 열리는 1~3초 동안 아무 일도 안 일어난 것처럼 보여
 *   「결제창이 막혔다」고 느끼거나 한 번 더 누르게 됐다. → 떠나는 동안은 「여는 중」 그대로 두고(release 를 부르지 않는다),
 *   결제 페이지에서 뒤로 돌아왔거나 · STUCK_MS 넘게 안 열리면 그때 푼다.
 */
import { isIosApp, loadIosAppNative } from "@/lib/iosApp";

/** 결제 링크 만들기를 기다리는 시간 — 넘으면 「다시 눌러 주세요」(서버가 이미 만든 링크는 다시 누를 때 그대로 돌려준다) */
export const PAY_BILL_TIMEOUT_MS = 20_000;
/** 주소를 바꿨는데 이만큼 지나도 이 화면이면 단추를 풀어 준다(인터넷이 끊긴 때) */
export const STUCK_MS = 15_000;
const PAY_ORIGIN = "https://bill.payssam.kr";

/** 상품 하나를 결제할 때 서버로 보낼 것 — 수강권은 장바구니 길(cart), 그 밖(1일권 · PT · 용품)은 상품 하나 */
export const billBody = (category: string | null | undefined, productId: string | null) =>
  category === "membership" ? { cart: { membership_product_id: productId } } : { product_id: productId };

/** 결제 확인 창을 열 때 결제 페이지 주소에 미리 연결해 둔다 — 누른 뒤 여는 시간이 조금 준다 */
export function warmPayPage() {
  if (typeof document === "undefined" || document.querySelector(`link[href="${PAY_ORIGIN}"]`)) return;
  const l = document.createElement("link");
  l.rel = "preconnect";
  l.href = PAY_ORIGIN;
  document.head.appendChild(l);
}

let leavingNow: (() => void) | null = null;
/**
 * 결제 페이지로 떠나는 중이면 「여는 중」을 바로 푼다(true) — 크롬은 그때 뒤로가기를 누르면 이동이 취소되는데 화면만 15초 묶여 있었다.
 * 아직 링크를 만드는 중이면 아무 일도 하지 않는다(false).
 */
export function releasePayPage(): boolean {
  if (!leavingNow) return false;
  leavingNow();
  return true;
}

/** 결제 페이지 열기. release = 「여는 중」을 푸는 일. replace = 뒤로 가도 이 화면으로 안 돌아오게(가입 화면) */
export async function openPayPage(url: string, release: () => void, opts?: { replace?: boolean }): Promise<void> {
  if (isIosApp()) {
    await (await loadIosAppNative()).openInAppBrowser(url, () => (opts?.replace ? window.location.replace("/") : window.location.reload()));
    release();
    return;
  }
  const done = () => {
    if (leavingNow === done) leavingNow = null;
    window.clearTimeout(timer);
    window.removeEventListener("pageshow", onShow);
    release();
  };
  // 뒤로 돌아오면 브라우저가 떠나기 전 화면을 그대로 되살린다(persisted)
  const onShow = (e: PageTransitionEvent) => {
    if (e.persisted) done();
  };
  const timer = window.setTimeout(done, STUCK_MS);
  window.addEventListener("pageshow", onShow);
  leavingNow = done;
  if (opts?.replace) window.location.replace(url);
  else window.location.href = url;
}
