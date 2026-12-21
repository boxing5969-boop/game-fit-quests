/**
 * 153 — 라이브보드 QR 출석 카드 (2026-09-22)
 *
 * 왜 있나:
 *   (2026-10-21) 칠금점은 브로제이가 없어 이 QR 이 유일한 출석 방법이다 — 안내 문구가 지점별로 다르다(lib/checkinMode).
 *   브로제이(얼굴 인식) 서버가 느려지면 출석이 보드에 늦게 뜬다. 문은 얼굴 인식으로만
 *   열리니 출석 자체는 이미 된 상태 — 회원이 앱에서 이 QR을 찍으면 보드에 바로 올라간다.
 *   대표님 지시: 장애 때만이 아니라 "항상" 띄운다. 안내 문구도 그대로 상시 노출.
 *
 * 동작:
 *   · get_board_qr_token(지점) — anon 호출 가능. 토큰은 서버가 5분마다 바꾼다(HMAC).
 *   · 만료 직후 또는 늦어도 30초마다 다시 받아 QR 을 갱신한다.
 *   · QR 내용은 https://myboxer153.com/qr-checkin?b=<지점코드>&t=<토큰>.
 *     앱 안 스캐너(QrCheckinPage)가 이 URL 에서 b·t 를 꺼내 qr_manual_checkin 을 부른다.
 *   · 토큰을 못 받으면 카드 자리에 안내만 남긴다 — 보드의 다른 부분은 영향 없음.
 *   · 보드 키(선택): 지점에 키가 등록되면(internal_sync_config board_key:<지점명>) 그 키를 가진
 *     TV 에만 토큰이 나온다. TV 에서 /tv/<코드>?k=<키> 를 한 번 열면 localStorage 에 남는다.
 *     키가 등록되지 않은 지점은 지금처럼 열려 있다.
 *
 * variant:
 *   · sidebar  — 오른쪽 패널 맨 위 (기본 화면·2번 화면)
 *   · floating — 1번 화면(운동 중만)엔 오른쪽 패널이 없어서 우하단에 띄운다
 *
 * 2026-09-28 "QR 인식이 잘 안 된다" — TV 에서 QR 이 168px(55형 기준 약 10cm, 칸 하나 2mm 남짓)라 1m 밖에서는
 * 폰 카메라가 칸을 못 가렸다. 오른쪽 패널에서는 QR 을 위로 올려 크게(256px), 1번 화면 떠 있는 카드는 220px 로 키우고,
 * 둘레에 여백(quiet zone)을 규격대로 둔다. 내용·토큰 규칙은 그대로.
 */

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { QrCode } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { readBoardKey } from "@/lib/boardKey";
import { boardQrNotice } from "@/lib/checkinMode";

/** 회원 앱의 공식 주소 — 보드가 어느 도메인에서 열려도 QR 은 항상 이 주소를 가리킨다.
 *  (pages.dev 등 다른 도메인이면 회원 폰의 로그인 세션이 없어 로그인부터 다시 하게 된다) */
const QR_CHECKIN_ORIGIN = "https://myboxer153.com";

function buildQrCheckinUrl(branchKey: string, token: string): string {
  const u = new URL("/qr-checkin", QR_CHECKIN_ORIGIN);
  u.searchParams.set("b", branchKey);
  u.searchParams.set("t", token);
  return u.toString();
}

/** 보드에 항상 나오는 두 줄 — 브로제이 지점은 대표님 문구 그대로, 칠금점(QR 로만 출석)은 'QR 을 찍어 출석' (lib/checkinMode) */

/**
 * QR 바로 밑 — 이 QR 로 앱도 받을 수 있다는 안내 (2026-10-01 대표님: 출석 전용인 줄 알고 앱을 안 받는다).
 * 폰 기본 카메라로 찍으면 회원 앱이 열리고(로그인 전이면 로그인 화면), 로그인 화면에
 * '앱으로 설치하기' 버튼(아이폰은 홈 화면에 추가 안내)이 있다 — components/install/InstallAppButton.
 * 첫 로그인 정보는 안내물에 쓰지 않는다 — 데스크에서 안내 (안내물 보안 규칙).
 * 2026-10-20 대표님: 구글 스토어 출시 — 안드로이드는 찍으면 구글 플레이로(components/install/AndroidAppGate),
 *   아이폰은 지금처럼 로그인 화면 '앱으로 설치하기'.
 */
const BOARD_APP_NOTICE_MAIN = "📲 이 QR로 앱 다운로드도 돼요";
const BOARD_APP_NOTICE_SUB = "안드로이드: 찍으면 구글 플레이 · 아이폰: 로그인 화면 ‘앱으로 설치하기’";
const BOARD_APP_NOTICE_HINT = "첫 로그인은 데스크에서 안내해 드려요";

interface TokenRes {
  ok: boolean;
  branch?: string;
  code?: string | null;
  token?: string;
  expires_in_sec?: number;
  rotate_sec?: number;
  error?: string;
}

interface Props {
  branchName: string;
  /** rail = 153 ARENA 왼쪽 기둥 맨 아래 흰 카드 (2026-12-21 · 문서 15) */
  variant?: "sidebar" | "floating" | "rail";
  /** sidebar 변형에 덧붙일 클래스 (2번 화면은 폭 제한) */
  className?: string;
}

const POLL_MS = 30_000;
/** 오른쪽 패널(26rem)에서는 QR 을 위에 크게, 1번 화면 떠 있는 카드는 옆에 글과 함께 */
const QR_SIZE_SIDEBAR = 300;
const QR_SIZE_FLOATING = 220;
/** 153 ARENA 왼쪽 기둥 — 1~2m 에서 폰 카메라가 잡는 크기 (2026-09-28 기준: 256 이상이 안전 · 흰 카드 여백이 규격 여백을 더한다) */
const QR_SIZE_RAIL = 236;

const LiveBoardQrCard = ({ branchName, variant = "sidebar", className = "" }: Props) => {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState<null | "key" | "net">(null);
  // 마지막으로 받은 토큰이 서버에서 거부되기 시작하는 시각(만료 + 직전 구간 허용 300초).
  // 네트워크가 끊겨 갱신을 못 하면 이 시각 뒤엔 QR 을 내린다 — 멀쩡해 보이는 죽은 QR 을 두지 않는다.
  const [staleAt, setStaleAt] = useState<number>(0);

  useEffect(() => {
    if (!branchName) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      let nextMs = POLL_MS;
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data, error } = await (supabase as any).rpc("get_board_qr_token", {
          p_branch: branchName,
          p_key: readBoardKey(branchName),
        });
        if (!alive) return;
        const res = (data ?? null) as TokenRes | null;
        if (error || !res?.ok || !res.token) {
          setFailed(res?.error === "board_key_required" ? "key" : "net");
          if (res?.error === "board_key_required") setUrl(null); // 잠긴 지점 — 이전 QR 을 남기지 않는다
          else if (staleAt && Date.now() > staleAt) setUrl(null); // 갱신 실패가 길어져 토큰이 죽었다
        } else {
          setFailed(null);
          setUrl(buildQrCheckinUrl(res.code || res.branch || branchName, res.token));
          setStaleAt(Date.now() + ((res.expires_in_sec ?? 300) + (res.rotate_sec ?? 300)) * 1000);
          // 토큰이 바뀌는 순간 바로 새 QR 로 — 단, 3초보다 잦게는 안 부른다.
          const untilRotate = ((res.expires_in_sec ?? 30) + 1) * 1000;
          nextMs = Math.min(POLL_MS, Math.max(3_000, untilRotate));
        }
      } catch {
        if (!alive) return;
        setFailed("net");
        if (staleAt && Date.now() > staleAt) setUrl(null);
      }
      timer = setTimeout(load, nextMs);
    };

    void load();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
    // staleAt 은 load 안에서 최신값을 읽기만 하면 되므로 effect 재시작 대상이 아니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchName]);

  const stacked = variant === "sidebar";
  const qrSize = stacked ? QR_SIZE_SIDEBAR : QR_SIZE_FLOATING;
  const notice = boardQrNotice(branchName);

  // 153 ARENA (2026-12-21) — 흰 카드 한 장: QR → 무엇을 하는 QR 인지 → 지점 안내 두 줄 → 앱 받기 한 줄
  if (variant === "rail") {
    return (
      <div className={`flex flex-col items-center rounded-[22px] bg-white px-5 pb-5 pt-5 text-center text-[#0a0d11] ${className}`}>
        {url ? (
          <QRCodeSVG value={url} size={QR_SIZE_RAIL} level="M" marginSize={2} bgColor="#ffffff" fgColor="#000000" />
        ) : (
          <div className="flex items-center justify-center rounded-xl bg-gray-100 text-gray-400" style={{ width: QR_SIZE_RAIL, height: QR_SIZE_RAIL }}>
            <QrCode className="h-12 w-12" />
          </div>
        )}
        <p className="mt-3 text-[30px] font-black leading-tight tracking-[-0.03em]">폰으로 찍고 바로 출석</p>
        <p className="mt-1.5 text-[18px] font-semibold leading-snug text-[#4b5560]">
          {notice.main}
          <br />
          {notice.sub}
        </p>
        <p className="mt-3 rounded-lg bg-[#e7fbf5] px-3 py-1.5 text-[17px] font-bold text-[#07784f]">
          앱 설치도 이 QR로 · 첫 로그인은 데스크에서
        </p>
        {failed === "key" && <p className="mt-2 text-[15px] font-bold text-red-600">이 TV 는 보드 키 등록이 필요해요 — 관리자에게 문의</p>}
        {failed === "net" && !url && <p className="mt-2 text-[15px] font-bold text-red-600">QR 을 불러오지 못했어요 — 잠시 후 다시 시도합니다</p>}
      </div>
    );
  }
  const qr = (
    // 흰 바탕 + marginSize 2(칸 2개) + 패딩 — 규격 여백(칸 4개) 이상을 흰색으로 확보해야 TV 화면에서도 잘 잡힌다
    <div className="shrink-0 rounded-xl bg-white p-2">
      {url ? (
        <QRCodeSVG value={url} size={qrSize} level="M" marginSize={2} bgColor="#ffffff" fgColor="#000000" />
      ) : (
        <div
          className="flex items-center justify-center rounded-lg bg-gray-200 text-gray-400"
          style={{ width: qrSize, height: qrSize }}
        >
          <QrCode className="h-10 w-10" />
        </div>
      )}
    </div>
  );
  const text = (
    <div className={stacked ? "mt-3 w-full text-center" : "min-w-0 flex-1"}>
      <p className={`flex items-center gap-2 text-[30px] font-black tracking-tight text-primary ${stacked ? "justify-center" : ""}`}>
        <QrCode className="h-8 w-8" /> 앱에서 QR 출석
      </p>
      <p className="mt-2 text-xl font-bold leading-snug text-white">{notice.main}</p>
      <p className="mt-1 text-xl font-bold leading-snug text-white/80">{notice.sub}</p>
      <p className="mt-2 text-base font-bold leading-snug text-white/50">
        마이복서153 → 홈 → 오늘의 시작 → QR 출석 · 폰 기본 카메라로 찍어도 돼요
      </p>
      {failed === "key" && (
        <p className="mt-1 text-xs font-bold text-destructive/80">이 TV 는 보드 키 등록이 필요해요 — 관리자에게 문의</p>
      )}
      {failed === "net" && !url && (
        <p className="mt-1 text-xs font-bold text-destructive/80">QR 을 불러오지 못했어요 — 잠시 후 다시 시도합니다</p>
      )}
    </div>
  );
  // 앱 받기 안내 — 금색 띠로 QR 바로 밑에 (오른쪽 패널: QR 아래 · 1번 화면 떠 있는 카드: QR·글 줄 아래 전체 폭)
  const appNote = (
    <div className="mt-3 w-full rounded-xl bg-reward px-3.5 py-2.5 text-center text-reward-foreground">
      <p className="text-[26px] font-black leading-tight">{BOARD_APP_NOTICE_MAIN}</p>
      <p className="mt-1 text-lg font-bold leading-snug">{BOARD_APP_NOTICE_SUB}</p>
      <p className="mt-0.5 text-base font-bold leading-snug opacity-75">{BOARD_APP_NOTICE_HINT}</p>
    </div>
  );
  const body = stacked ? (
    // 2026-12-21 사이니지 업그레이드: QR 바로 밑에 '무엇을 하는 QR 인지'(출석)를 먼저, 앱 받기 안내는 그 다음
    <div className="flex flex-col items-center">
      {qr}
      {text}
      {appNote}
    </div>
  ) : (
    <div>
      <div className="flex items-center gap-4">
        {qr}
        {text}
      </div>
      {appNote}
    </div>
  );

  if (variant === "floating") {
    // 뒤 흐림(backdrop-blur)은 뺀다 — TV 가 카드 뒤를 매 순간 다시 흐리게 그리느라 1번 화면이 끊겼다. 바탕을 조금 더 진하게 (2026-10-26)
    return (
      <div className="fixed bottom-5 right-5 z-40 w-[33rem] rounded-2xl border border-primary/30 bg-gray-950/95 p-4 shadow-2xl">
        {body}
      </div>
    );
  }
  return (
    <div className={`mx-3 mt-3 flex-shrink-0 rounded-2xl border border-primary/30 bg-gray-950/70 p-4 ${className}`}>
      {body}
    </div>
  );
};

export default LiveBoardQrCard;
