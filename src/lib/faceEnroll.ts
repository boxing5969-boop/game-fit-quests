/**
 * 얼굴 출석 셀카 등록 — 화면 규칙 · 글 (2026-12-01)
 *   대표님 12/1 「수강권 등록할때 안면인식에 사용할 사진도 … 사진찍어서 같이 업로드 할수있게 하자 153os에 바로 등록되게」
 *   · 「앱 카메라로 바로 찍기만」(갤러리 사진은 받지 않는다).
 *
 * 흐름: 생체정보 별도 동의 → 앞카메라 → 정면 사진 한 장(얼굴이 원 안에 맞으면 자동 촬영) →
 *       휴대폰 안에서 특징값(숫자 128개) 하나만 만들어 face-enroll(서버)로 → 153OS 가 암호화해 저장. 사진은 어디에도 저장하지 않는다.
 *   12/1 12:47 대표님 「얼굴사진 3장이나 받지 말자 간편해야되」 → 정면 · 왼쪽 · 오른쪽 3장을 한 장으로.
 *   한 장을 찍는 순간 0.3초 동안 화면 3개를 보고 평균 하나만 남긴다(흔들림 줄이기 · 회원은 한 번만 찍는다).
 * 서버 규칙(만 14세 · 같은 얼굴 · 하루 5번)은 supabase/functions/face-enroll — 여기 숫자와 같아야 하는 것은 표시해 둔다.
 */

/** 동의 글 판 — 서버 face-enroll CONSENT_VERSION 과 같아야 한다(바꾸면 둘 다) */
export const FACE_CONSENT_VERSION = "face-2026-12-01";

/** 동의 창에 보이는 줄(개인정보 보호법 제23조 별도 동의 — 항목 · 목적 · 보관 · 거부권) */
export const FACE_CONSENT_LINES: { label: string; text: string }[] = [
  { label: "수집 항목", text: "얼굴 특징값(숫자 128개). 사진은 저장하지 않아요." },
  { label: "쓰는 곳", text: "체육관 얼굴 출석 · 출입 확인에만 써요." },
  { label: "보관", text: "암호화해서 보관하고, 수강권이 끝나고 1년 뒤 자동으로 지워요. 해제하면 바로 지워요." },
  { label: "거부", text: "동의하지 않아도 지금처럼 QR · 번호로 출석할 수 있어요." },
];

export type FaceShotKey = "front" | "left" | "right";
/** 찍는 사진은 정면 한 장 */
export const FACE_GUIDE = "얼굴을 원 안에 맞추고 정면을 봐 주세요";
/** 한 장을 찍는 순간 볼 화면 수 · 간격(ms) — 평균 하나만 저장 */
export const FACE_BURST = 3;
export const FACE_BURST_GAP_MS = 120;

/** 같은 사람 여러 장끼리 이보다 멀면 다른 얼굴이 섞인 것(서버 SAME_PERSON_MAX 와 같음) */
export const FACE_SAME_PERSON_MAX = 0.6;
/** 정면 · 옆 판정 기준 — 코가 두 눈 가운데에서 눈 사이 거리의 몇 배만큼 비켜 있나 */
export const FACE_YAW_FRONT = 0.12;
export const FACE_YAW_SIDE = 0.14;
/** 자동 촬영이 안 될 때 「지금 찍기」 단추가 나오기까지(ms) */
export const FACE_MANUAL_AFTER_MS = 4000;

export interface Pt { x: number; y: number }
export interface Box { x: number; y: number; width: number; height: number }

export function descriptorDistance(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length) return Number.POSITIVE_INFINITY;
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return Math.sqrt(s);
}

/** 같은 순간의 화면 몇 개 → 평균 특징값 하나(길이가 다르거나 없으면 null) */
export function averageDescriptor(frames: ArrayLike<number>[]): number[] | null {
  if (!frames.length) return null;
  const n = frames[0].length;
  if (!n || frames.some((f) => f.length !== n)) return null;
  const out = new Array<number>(n).fill(0);
  for (const f of frames) for (let i = 0; i < n; i++) out[i] += f[i];
  return out.map((v) => v / frames.length);
}

/** 찍은 장들이 모두 같은 사람인가 */
export function shotsConsistent(shots: ArrayLike<number>[], max = FACE_SAME_PERSON_MAX): boolean {
  for (let i = 0; i < shots.length; i++) {
    for (let k = i + 1; k < shots.length; k++) {
      if (descriptorDistance(shots[i], shots[k]) >= max) return false;
    }
  }
  return true;
}

export type FrameCheck = "ok" | "none" | "many" | "far" | "near" | "off";

/** 얼굴이 하나 · 알맞은 크기 · 가운데에 있나 (카메라 원본 좌표 기준) */
export function frameCheck(faces: Box[], frameW: number, frameH: number): FrameCheck {
  if (faces.length === 0) return "none";
  if (faces.length > 1) return "many";
  if (!frameW || !frameH) return "none";
  const f = faces[0];
  const ratio = f.width / frameW;
  if (ratio < 0.22) return "far";
  if (ratio > 0.72) return "near";
  const cx = (f.x + f.width / 2) / frameW;
  const cy = (f.y + f.height / 2) / frameH;
  if (Math.abs(cx - 0.5) > 0.2 || Math.abs(cy - 0.5) > 0.25) return "off";
  return "ok";
}

export const FRAME_HINT: Record<FrameCheck, string> = {
  ok: "좋아요, 그대로 계세요",
  none: "얼굴이 화면 안에 보이게 해 주세요",
  many: "혼자 화면에 나오게 해 주세요",
  far: "조금 더 가까이 와 주세요",
  near: "조금만 뒤로 가 주세요",
  off: "얼굴을 가운데 원 안에 맞춰 주세요",
};

const mean = (pts: Pt[]): Pt => ({
  x: pts.reduce((s, p) => s + p.x, 0) / Math.max(1, pts.length),
  y: pts.reduce((s, p) => s + p.y, 0) / Math.max(1, pts.length),
});

/**
 * 고개 돌림 — (코 끝 x − 두 눈 가운데 x) / 두 눈 사이 거리. 카메라 원본(거울 아님) 좌표 기준.
 *   앞카메라 원본에서 본인 왼쪽은 화면 오른쪽 → 본인이 왼쪽으로 돌리면 값이 + 가 된다.
 */
export function yawOf(leftEye: Pt[], rightEye: Pt[], nose: Pt[]): number | null {
  if (!leftEye.length || !rightEye.length || !nose.length) return null;
  const l = mean(leftEye);
  const r = mean(rightEye);
  const eyeDist = Math.hypot(r.x - l.x, r.y - l.y);
  if (eyeDist < 1) return null;
  const tip = nose[Math.min(3, nose.length - 1)]; // 68점 기준 코 끝(30번 = 코 줄의 4번째)
  return (tip.x - (l.x + r.x) / 2) / eyeDist;
}

/** 지금 자세가 이 장에 맞나 */
export function poseMatches(shot: FaceShotKey, yaw: number | null): boolean {
  if (yaw === null) return false;
  if (shot === "front") return Math.abs(yaw) <= FACE_YAW_FRONT;
  if (shot === "left") return yaw >= FACE_YAW_SIDE;
  return yaw <= -FACE_YAW_SIDE;
}

export function poseHint(shot: FaceShotKey, yaw: number | null): string {
  if (yaw === null) return FRAME_HINT.none;
  if (poseMatches(shot, yaw)) return "좋아요, 그대로 계세요";
  if (shot === "front") return "정면을 바라봐 주세요";
  return shot === "left" ? "고개를 조금 더 왼쪽으로" : "고개를 조금 더 오른쪽으로";
}

export interface FaceEnrollStatus {
  linked: boolean;
  branch_name?: string | null;
  kiosk?: boolean;
  ready?: boolean;
  minor?: boolean;
  enrolled: boolean;
  enrolled_at?: string | null;
}

/** 수강권 화면 카드를 보일지 — 얼굴 키오스크가 있는 지점 회원 · 서버 준비됨일 때만 */
export function showFaceCard(s: FaceEnrollStatus | null | undefined): boolean {
  return !!s && s.linked && !!s.kiosk && (!!s.ready || s.enrolled);
}

/** 등록한 날 — "12월 1일" (KST) */
export function enrolledDayText(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const d = new Date(t + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
}

/** 카메라를 못 열었을 때 글 */
export function cameraErrorText(name: string | null | undefined): string {
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "카메라 권한이 꺼져 있어요. 휴대폰 설정에서 이 앱(또는 브라우저)의 카메라를 허용해 주세요.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") return "앞카메라를 찾지 못했어요.";
  if (name === "NotReadableError") return "다른 앱이 카메라를 쓰고 있어요. 그 앱을 닫고 다시 해 주세요.";
  return "카메라를 열지 못했어요. 데스크 키오스크에서도 등록할 수 있어요.";
}
