/**
 * 😀 얼굴 출석 등록 창 — 동의 → 앞카메라 정면 한 장(자동 촬영) → 153OS 등록 (2026-12-01)
 *   대표님 12/1 「수강권 등록할때 안면인식에 사용할 사진도 … 사진찍어서 같이 업로드 할수있게 하자 153os에 바로 등록되게」
 *   · 「앱 카메라로 바로 찍기만」 — 갤러리 사진은 받지 않는다 · 12:47 「얼굴사진 3장이나 받지 말자 간편해야되」 → 한 장.
 *
 *   · 사진은 휴대폰 밖으로 나가지 않는다 — face-api(키오스크와 같은 0.22.2)로 특징값(숫자 128개)만 만들어 face-enroll 로.
 *   · 얼굴이 원 안에 맞고 정면이면 저절로 찍힌다. 4초가 지나도 안 찍히면 「지금 찍기」.
 *   · 찍는 순간 0.3초 동안 화면 3개를 보고 평균 하나만 보낸다(그사이 다른 얼굴이 섞이면 다시). 만 14세 · 같은 얼굴 · 하루 5번은 서버가 막는다.
 *   · 선릉역점 회원(broj · 진흥회 12/07 → 전체 12/08)은 「출입문(브로제이)에도 등록」에 따로 동의하면 같은 순간의 정면 한 장(정사각형 JPEG)을
 *     broj_photo_submit 으로 보낸다 — 클로드가 브로제이 프로필 사진(= 출입문 얼굴 인식)에 올린 뒤 바로 지운다 (2026-12-07 · 문서 80).
 *   · 지도자 홈을 켠 지점 회원(coachPhoto · 서버 member_face_photo_status)은 「코치님 화면에도」에 따로 동의하면 같은 순간의 정면 한 장을
 *     코치 확인 사진(coach-photos · 그 지점 지도진만)으로 남긴다 (2026-12-10 대표님 「1번진행하자」 · 문서 66 · 63).
 *   · 둘 다 쓰는 회원(선릉)은 칸 하나 「회원 확인 사진」(판 member-photo-2026-12-10 · 맨 위 · 추천 · 선택) — 같은 사진이 출입문 대기열과
 *     코치 확인 사진으로 함께 간다 (2026-12-10 대표님 「사진저장 해서 브로제이에 올려야되 그리고 마이복서153에서도 앞으로 사진 확인하게 해줘」 → 「한 칸 · 선택」).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, DoorOpen, Loader2, ScanFace, ShieldCheck, UserRound, X } from "lucide-react";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import {
  FACE_BURST,
  FACE_BURST_GAP_MS,
  FACE_CONSENT_LINES,
  FACE_GUIDE,
  FACE_MANUAL_AFTER_MS,
  FRAME_HINT,
  averageDescriptor,
  cameraErrorText,
  frameCheck,
  poseHint,
  poseMatches,
  shotsConsistent,
  yawOf,
} from "@/lib/faceEnroll";
import { loadFaceApi, type FaceApiLite } from "@/lib/faceApiLoader";
import { FACE_KEY, enrollFace } from "@/services/faceEnrollService";
import { BROJ_CONSENT_LINES, BROJ_PHOTO_QUALITY, outputSize, squareCrop, type FaceBox } from "@/lib/brojPhoto";
import { BROJ_KEY, submitBrojPhoto } from "@/services/brojPhotoService";
import { COACH_PHOTO_SELF_LINES, MEMBER_PHOTO_LINES, MEMBER_PHOTO_VERSION } from "@/lib/leaderHome";
import { LEADER_KEY, saveMyCoachPhoto } from "@/services/leaderHomeService";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";

type Step = "consent" | "camera" | "saving" | "done" | "error";

interface Props {
  branchName?: string | null;
  onClose: () => void;
  /** 선릉역점 회원(서버가 정함) — 「출입문(브로제이)에도 등록」 동의 칸을 보인다 */
  broj?: boolean;
  /** 「출입문 사진 보내기」로 열었을 때 — 글을 출입문 쪽으로 */
  brojFocus?: boolean;
  /** 지도자 홈을 켠 지점 회원(서버가 정함) — 「코치님 화면에도 이 사진을 둬요」 칸을 보인다 */
  coachPhoto?: boolean;
  /** 「코치님 확인 사진 남기기」로 열었을 때 — 그 칸을 미리 고르고 제목을 그쪽으로 */
  coachFocus?: boolean;
  /** 「회원 확인 사진 남기기」로 열었을 때(출입문 + 코치 둘 다 쓰는 회원) — 한 칸을 미리 고르고 제목을 그쪽으로 */
  photoFocus?: boolean;
  /** 출입문 사진만 — 아직 체육관(153OS) 회원으로 이어지기 전(네이버 결제 손님 승인 대기 · 문서 87).
   *  키오스크 얼굴 출석(특징값)은 건너뛰고 출입문(브로제이) 사진 한 장만 보낸다. 얼굴 출석은 승인 뒤 수강권 화면에서. */
  doorOnly?: boolean;
}

/** 지금 화면에서 얼굴 둘레 정사각형 JPEG 한 장 (실패하면 null — 얼굴 등록은 그대로 간다) */
function grabPhoto(v: HTMLVideoElement, box: FaceBox): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      const c = squareCrop(box, v.videoWidth, v.videoHeight);
      const out = outputSize(c.size);
      const canvas = document.createElement("canvas");
      canvas.width = out;
      canvas.height = out;
      const ctx = canvas.getContext("2d");
      if (!ctx) return resolve(null);
      ctx.drawImage(v, c.sx, c.sy, c.size, c.size, 0, 0, out, out);
      canvas.toBlob((b) => resolve(b), "image/jpeg", BROJ_PHOTO_QUALITY);
    } catch {
      resolve(null);
    }
  });
}

const FaceEnrollSheet = ({ branchName, onClose, broj = false, brojFocus = false, coachPhoto = false, coachFocus = false, photoFocus = false, doorOnly = false }: Props) => {
  // 출입문 + 코치 확인 사진을 둘 다 쓰는 회원 — 동의 칸 하나(회원 확인 사진) · 출입문 사진만이면 따로 없음
  const unified = !doorOnly && broj && coachPhoto;
  const qc = useQueryClient();
  const { user } = useAuth();
  const [step, setStep] = useState<Step>("consent");
  const [agree, setAgree] = useState(false);
  const [prep, setPrep] = useState(true);
  const [hint, setHint] = useState("");
  const [frameOk, setFrameOk] = useState(false);
  const [flash, setFlash] = useState(false);
  const [manual, setManual] = useState(false);
  const [error, setError] = useState("");
  const [faceErr, setFaceErr] = useState("");
  const [brojAgree, setBrojAgree] = useState(false);
  const brojAgreeRef = useRef(false);
  const [brojResult, setBrojResult] = useState<"" | "sent" | string>("");
  const [coachAgree, setCoachAgree] = useState(coachPhoto && coachFocus);
  const coachAgreeRef = useRef(false);
  const [coachResult, setCoachResult] = useState<"" | "saved" | string>("");
  const [photoAgree, setPhotoAgree] = useState(unified && (photoFocus || coachFocus || brojFocus));
  const versionRef = useRef<string | undefined>(undefined);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const faRef = useRef<FaceApiLite | null>(null);
  const takenRef = useRef(false); // 한 장 찍고 저장으로 넘어갔나
  const stableRef = useRef(0);
  const busyRef = useRef(false);
  const shotStartRef = useRef(0);

  useModalDismiss(true, () => step !== "saving" && onClose(), { back: true });

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);
  useEffect(() => stopCamera, [stopCamera]);

  const save = useCallback(async (embs: number[][], photo: Blob | null) => {
    setStep("saving");
    stopCamera();
    let faceMsg = ""; // 얼굴 출석만 안 된 까닭 — 사진은 따로 간다
    let photoOk = false;
    try {
      // 출입문 사진만(doorOnly) — 153OS 회원으로 이어지기 전이라 얼굴 출석 등록은 건너뛴다
      if (!doorOnly) {
        try {
          await enrollFace(embs);
        } catch (e) {
          faceMsg = (e as Error)?.message || "등록하지 못했어요. 잠시 뒤에 다시 해 주세요.";
        }
        await qc.invalidateQueries({ queryKey: FACE_KEY });
      }
      // 출입문(브로제이) 사진 — 얼굴 출석 등록과 따로. 한쪽이 안 돼도 다른 쪽은 보낸다 (2026-12-29)
      if (brojAgreeRef.current) {
        try {
          if (!photo) throw new Error("사진이 제대로 찍히지 않았어요. 다시 등록해서 보내 주세요.");
          await submitBrojPhoto(photo, versionRef.current);
          setBrojResult("sent");
          photoOk = true;
        } catch (e) {
          setBrojResult((e as Error)?.message || "출입문 사진을 보내지 못했어요.");
        }
        await qc.invalidateQueries({ queryKey: BROJ_KEY });
      }
      // 코치 확인 사진 — 이것도 따로
      if (coachAgreeRef.current) {
        try {
          if (!photo || !user?.id) throw new Error("사진이 제대로 찍히지 않았어요. 다시 등록해서 남겨 주세요.");
          await saveMyCoachPhoto(user.id, photo, versionRef.current);
          setCoachResult("saved");
          photoOk = true;
        } catch (e) {
          setCoachResult((e as Error)?.message || "코치님 확인 사진을 남기지 못했어요.");
        }
        await qc.invalidateQueries({ queryKey: LEADER_KEY });
      }
      if (faceMsg && !photoOk) {
        setError(faceMsg);
        setStep("error");
        return;
      }
      setFaceErr(faceMsg);
      setStep("done");
    } catch (e) {
      setError((e as Error)?.message || "등록하지 못했어요. 잠시 뒤에 다시 해 주세요.");
      setStep("error");
    }
  }, [qc, stopCamera, user?.id, doorOnly]);

  // 한 장 찍기 — 0.3초 동안 화면 3개에서 특징값을 만들어 평균 하나만 보낸다(회원에게는 한 번 찰칵)
  const capture = useCallback(async () => {
    const fa = faRef.current;
    const v = videoRef.current;
    if (!fa || !v || v.readyState < 2 || takenRef.current) return;
    takenRef.current = true;
    setFlash(true);
    window.setTimeout(() => setFlash(false), 180);
    const frames: number[][] = [];
    let photoP: Promise<Blob | null> | null = null;
    try {
      for (let i = 0; i < FACE_BURST; i++) {
        if (i > 0) await new Promise((r) => window.setTimeout(r, FACE_BURST_GAP_MS));
        const det = await fa
          .detectSingleFace(v, new fa.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 }))
          .withFaceLandmarks()
          .withFaceDescriptor();
        if (det?.descriptor) frames.push(Array.from(det.descriptor));
        // 출입문 · 코치 확인 사진은 처음 잡힌 얼굴 화면 한 장
        if ((brojAgreeRef.current || coachAgreeRef.current) && !photoP && det?.detection?.box) photoP = grabPhoto(v, det.detection.box);
      }
    } catch {
      // 감지 도중 오류(그래픽 끊김 등) — 굳지 않게 다시 찍을 수 있는 상태로 (2026-12-03 검수)
      frames.length = 0;
    }
    const avg = frames.length >= Math.min(2, FACE_BURST) && shotsConsistent(frames) ? averageDescriptor(frames) : null;
    if (!avg) {
      // 얼굴이 흔들렸거나 다른 얼굴이 섞임 — 다시 맞추면 또 찍는다
      takenRef.current = false;
      stableRef.current = 0;
      shotStartRef.current = Date.now();
      setManual(false);
      setHint("혼자 화면에 나오게 하고 잠깐 멈춰 주세요");
      return;
    }
    void (async () => save([avg], photoP ? await photoP : null))();
  }, [save]);

  // 카메라 + 모델 + 인식 고리
  useEffect(() => {
    if (step !== "camera") return;
    let alive = true;
    let timer = 0;
    (async () => {
      try {
        // 카메라 약속을 따로 들고 있다가, 모델 받기가 실패해도 켜진 카메라를 끈다 (2026-12-03 검수 — 카메라가 켜진 채 남던 것)
        // 출입문 사진까지 보내면 조금 더 선명하게(브로제이 얼굴 인식용)
        const hi = brojAgreeRef.current || coachAgreeRef.current;
        const camP = navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: hi ? 1280 : 640 }, height: { ideal: hi ? 960 : 480 } }, audio: false });
        let fa: Awaited<ReturnType<typeof loadFaceApi>>;
        try {
          fa = await loadFaceApi();
        } catch (err) {
          camP.then((st) => st.getTracks().forEach((t) => t.stop())).catch(() => undefined);
          throw err;
        }
        const stream = await camP;
        if (!alive) { stream.getTracks().forEach((t) => t.stop()); return; }
        faRef.current = fa;
        streamRef.current = stream;
        const v = videoRef.current;
        if (v) { v.srcObject = stream; await v.play().catch(() => undefined); }
        setPrep(false);
        shotStartRef.current = Date.now();
      } catch (e) {
        if (!alive) return;
        const name = (e as { name?: string })?.name ?? null;
        setError(name && /Error$/.test(name) && name !== "Error" ? cameraErrorText(name) : "얼굴 인식을 준비하지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.");
        setStep("error");
        return;
      }
      const tick = async () => {
        if (!alive) return;
        const fa = faRef.current;
        const v = videoRef.current;
        if (fa && v && v.readyState >= 2 && !busyRef.current && !takenRef.current) {
          busyRef.current = true;
          try {
            const faces = await fa.detectAllFaces(v, new fa.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 })).withFaceLandmarks();
            if (!alive) return;
            const fc = frameCheck(faces.map((f) => f.detection.box), v.videoWidth, v.videoHeight);
            const lm = faces.length === 1 ? faces[0].landmarks : null;
            const yaw = lm ? yawOf(lm.getLeftEye(), lm.getRightEye(), lm.getNose()) : null;
            setFrameOk(fc === "ok");
            setHint(fc !== "ok" ? FRAME_HINT[fc] : poseHint("front", yaw));
            setManual(fc === "ok" && Date.now() - shotStartRef.current > FACE_MANUAL_AFTER_MS);
            stableRef.current = fc === "ok" && poseMatches("front", yaw) ? stableRef.current + 1 : 0;
            if (stableRef.current >= 2) await capture();
          } catch {
            /* 한 장면 건너뛰기 */
          } finally {
            busyRef.current = false;
          }
        }
        if (alive) timer = window.setTimeout(tick, 250);
      };
      void tick();
    })();
    return () => { alive = false; window.clearTimeout(timer); stopCamera(); };
  }, [step, capture, stopCamera]);

  const restart = () => {
    if (doorOnly) {
      brojAgreeRef.current = true;
      coachAgreeRef.current = false;
      versionRef.current = undefined;
    } else if (unified) {
      brojAgreeRef.current = photoAgree;
      coachAgreeRef.current = photoAgree;
      versionRef.current = MEMBER_PHOTO_VERSION;
    } else {
      brojAgreeRef.current = broj && brojAgree;
      coachAgreeRef.current = coachPhoto && coachAgree;
      versionRef.current = undefined;
    }
    setBrojResult("");
    setCoachResult("");
    setFaceErr("");
    takenRef.current = false;
    stableRef.current = 0;
    setError("");
    setPrep(true);
    setStep("camera");
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 sm:items-center" onClick={() => step !== "saving" && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="face-enroll-title"
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-2xl bg-card p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <p id="face-enroll-title" className="flex items-center gap-2 text-title font-black text-foreground">
            <ScanFace className="h-5 w-5 text-primary" aria-hidden /> {doorOnly ? "출입문 얼굴 사진 보내기" : unified && (photoFocus || brojFocus || coachFocus) ? "회원 확인 사진 남기기" : brojFocus ? "출입문 얼굴 사진 보내기" : coachFocus ? "코치님 확인 사진 남기기" : "얼굴 출석 등록"}
          </p>
          {step !== "saving" && (
            <button type="button" onClick={onClose} aria-label="닫기" className="rounded-full p-1.5 text-muted-foreground active:scale-95">
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {step === "consent" && doorOnly && (
          <div className="mt-3 space-y-3">
            <p className="text-body leading-relaxed text-foreground">
              {branchName ? `${branchName} ` : ""}출입문이 얼굴로 열려요. 정면 사진 한 장이면 끝나요. 첫날 바로 들어올 수 있게 미리 보내 두세요.
            </p>
            <div className="space-y-2 rounded-xl bg-primary/5 p-3.5 ring-1 ring-primary/20">
              <p className="flex items-center gap-1.5 text-label font-bold text-foreground">
                <DoorOpen className="h-4 w-4 text-primary" aria-hidden /> 출입문 얼굴 인식 사진 등록 동의
              </p>
              {BROJ_CONSENT_LINES.map((l) => (
                <p key={l.label} className="text-label leading-relaxed text-muted-foreground">
                  <b className="text-foreground">{l.label}</b> · {l.text}
                </p>
              ))}
            </div>
            <label className="flex items-start gap-2.5 rounded-xl border border-border px-3.5 py-3">
              <input type="checkbox" checked={brojAgree} onChange={(e) => setBrojAgree(e.target.checked)} className="mt-0.5 h-5 w-5 accent-primary" />
              <span className="text-body font-bold text-foreground">출입문(브로제이)에 이 사진을 등록해요</span>
            </label>
            <button
              type="button"
              disabled={!brojAgree}
              onClick={restart}
              className="w-full rounded-xl bg-primary py-3.5 text-body font-black text-primary-foreground transition-all active:scale-[0.99] disabled:opacity-40"
            >
              동의하고 촬영 시작
            </button>
          </div>
        )}

        {step === "consent" && !doorOnly && (
          <div className="mt-3 space-y-3">
            <p className="text-body leading-relaxed text-foreground">
              {broj
                ? `${branchName ? `${branchName} ` : ""}키오스크 출석과 출입문을 얼굴로 해요. 정면 사진 한 장이면 끝나요.`
                : `${branchName ? `${branchName} ` : ""}키오스크 앞에 서면 얼굴만으로 출석돼요. 정면 사진 한 장이면 끝나요.`}
            </p>
            {unified && (
              <div className="space-y-2.5 rounded-xl bg-primary/5 p-3.5 ring-2 ring-primary/30">
                <p className="flex items-center gap-1.5 text-body font-black text-foreground">
                  <UserRound className="h-5 w-5 text-primary" aria-hidden /> 회원 확인 사진
                  <span className="rounded-full bg-primary px-2 py-0.5 text-micro font-bold text-primary-foreground">추천</span>
                  <span className="text-label font-bold text-muted-foreground">(선택)</span>
                </p>
                <p className="text-label leading-relaxed text-foreground">사진 한 장으로 출입문이 얼굴로 열리고, 코치님이 회원님 얼굴을 알아봐요.</p>
                {MEMBER_PHOTO_LINES.map((l) => (
                  <p key={l.label} className="text-label leading-relaxed text-muted-foreground">
                    <b className="text-foreground">{l.label}</b> · {l.text}
                  </p>
                ))}
                <label className="flex items-start gap-2.5 rounded-xl border border-primary/40 bg-card px-3.5 py-3">
                  <input type="checkbox" checked={photoAgree} onChange={(e) => setPhotoAgree(e.target.checked)} className="mt-0.5 h-5 w-5 accent-primary" />
                  <span className="text-body font-bold text-foreground">회원 확인 사진으로 저장해요 (출입문 · 지도진 확인)</span>
                </label>
              </div>
            )}
            <div className="space-y-2 rounded-xl bg-muted/50 p-3.5">
              <p className="flex items-center gap-1.5 text-label font-bold text-foreground">
                <ShieldCheck className="h-4 w-4 text-primary" aria-hidden /> 생체정보 수집 · 이용 동의 (필수)
              </p>
              {FACE_CONSENT_LINES.map((l) => (
                <p key={l.label} className="text-label leading-relaxed text-muted-foreground">
                  <b className="text-foreground">{l.label}</b> · {l.text}
                </p>
              ))}
            </div>
            <label className="flex items-start gap-2.5 rounded-xl border border-border px-3.5 py-3">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-5 w-5 accent-primary" />
              <span className="text-body font-bold text-foreground">얼굴 특징값 수집 · 이용에 동의해요</span>
            </label>
            {broj && !unified && (
              <>
                <div className="space-y-2 rounded-xl bg-primary/5 p-3.5 ring-1 ring-primary/20">
                  <p className="flex items-center gap-1.5 text-label font-bold text-foreground">
                    <DoorOpen className="h-4 w-4 text-primary" aria-hidden /> 출입문 얼굴 인식 사진 등록 동의 (선택)
                  </p>
                  {BROJ_CONSENT_LINES.map((l) => (
                    <p key={l.label} className="text-label leading-relaxed text-muted-foreground">
                      <b className="text-foreground">{l.label}</b> · {l.text}
                    </p>
                  ))}
                </div>
                <label className="flex items-start gap-2.5 rounded-xl border border-border px-3.5 py-3">
                  <input type="checkbox" checked={brojAgree} onChange={(e) => setBrojAgree(e.target.checked)} className="mt-0.5 h-5 w-5 accent-primary" />
                  <span className="text-body font-bold text-foreground">출입문(브로제이)에도 같은 사진을 등록해요</span>
                </label>
              </>
            )}
            {coachPhoto && !unified && (
              <>
                <div className="space-y-2 rounded-xl bg-primary/5 p-3.5 ring-1 ring-primary/20">
                  <p className="flex items-center gap-1.5 text-label font-bold text-foreground">
                    <UserRound className="h-4 w-4 text-primary" aria-hidden /> 코치님 확인 사진 동의 (선택)
                  </p>
                  {COACH_PHOTO_SELF_LINES.map((l) => (
                    <p key={l.label} className="text-label leading-relaxed text-muted-foreground">
                      <b className="text-foreground">{l.label}</b> · {l.text}
                    </p>
                  ))}
                </div>
                <label className="flex items-start gap-2.5 rounded-xl border border-border px-3.5 py-3">
                  <input type="checkbox" checked={coachAgree} onChange={(e) => setCoachAgree(e.target.checked)} className="mt-0.5 h-5 w-5 accent-primary" />
                  <span className="text-body font-bold text-foreground">우리 지점 코치님 화면에도 이 사진을 둬요</span>
                </label>
              </>
            )}
            <button
              type="button"
              disabled={!agree}
              onClick={restart}
              className="w-full rounded-xl bg-primary py-3.5 text-body font-black text-primary-foreground transition-all active:scale-[0.99] disabled:opacity-40"
            >
              동의하고 촬영 시작
            </button>
          </div>
        )}

        {step === "camera" && (
          <div className="mt-3 space-y-3">
            <div className="relative mx-auto aspect-[3/4] w-full max-w-xs overflow-hidden rounded-2xl bg-black">
              <video ref={videoRef} playsInline muted autoPlay className="h-full w-full object-cover" style={{ transform: "scaleX(-1)" }} />
              <div
                aria-hidden
                className={cn(
                  "pointer-events-none absolute left-1/2 top-1/2 h-[68%] w-[62%] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-4 transition-colors",
                  frameOk ? "border-primary" : "border-white/70",
                )}
              />
              {flash && <div aria-hidden className="absolute inset-0 bg-white/70" />}
              {prep && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/60 text-white">
                  <Loader2 className="h-7 w-7 animate-spin" aria-hidden />
                  <p className="text-label font-bold">얼굴 인식 준비 중</p>
                  <p className="text-micro text-white/80">처음 한 번은 조금 걸려요</p>
                </div>
              )}
            </div>
            <div className="text-center" aria-live="polite">
              <p className="text-body font-black text-foreground">{FACE_GUIDE}</p>
              <p className="mt-1 min-h-[1.25rem] text-label text-muted-foreground">{prep ? "" : hint}</p>
            </div>
            {manual && (
              <button
                type="button"
                onClick={() => void capture()}
                className="w-full rounded-xl border border-border bg-background py-3 text-body font-bold text-foreground active:scale-[0.99]"
              >
                지금 찍기
              </button>
            )}
            <p className="text-center text-micro text-muted-foreground">
              {brojAgreeRef.current && coachAgreeRef.current
                ? "회원 확인 사진 1장을 출입문 등록과 지도진 확인용으로 저장해요. 얼굴 출석에는 특징값(숫자)만 써요."
                : brojAgreeRef.current
                  ? "출입문 등록용 정면 사진 1장만 체육관에 보내요. 브로제이에 등록하면 바로 지워요."
                  : coachAgreeRef.current
                    ? "코치님 확인용 정면 사진 1장만 남겨요. 얼굴 출석에는 특징값(숫자)만 써요."
                    : "사진은 저장하지 않아요. 얼굴 특징값(숫자)만 암호화해서 보내요."}
            </p>
          </div>
        )}

        {step === "saving" && (
          <div className="flex flex-col items-center gap-3 py-10">
            <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden />
            <p className="text-body font-bold text-foreground">등록하는 중이에요</p>
          </div>
        )}

        {step === "done" && (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <CheckCircle2 className="h-12 w-12 text-primary" aria-hidden />
            <p className="text-title font-black text-foreground">{doorOnly ? (brojResult === "sent" ? "보냈어요" : "보내지 못했어요") : faceErr ? "사진은 보냈어요" : "등록했어요"}</p>
            {faceErr && <p className="rounded-xl bg-muted px-3 py-2.5 text-label leading-relaxed text-foreground">얼굴 출석은 아직이에요. {faceErr} 그동안은 QR · 번호로 출석해 주세요.</p>}
            {!doorOnly && !faceErr && <p className="text-body leading-relaxed text-muted-foreground">다음 출석부터 키오스크 앞에서 얼굴만 보여 주세요.</p>}
            {unified && brojResult === "sent" && coachResult === "saved" && (
              <p className="rounded-xl bg-primary/5 px-3 py-2.5 text-label leading-relaxed text-foreground">
                회원 확인 사진도 저장했어요. 우리 지점 지도진만 보고, 체육관이 출입문에 등록하면 수강권 화면에 「출입문 등록 끝」으로 보여요.
              </p>
            )}
            {doorOnly && brojResult === "sent" && (
              <p className="rounded-xl bg-primary/5 px-3 py-2.5 text-label leading-relaxed text-foreground">
                체육관이 출입문에 등록하면 이 화면에 「출입문 등록 끝」으로 보여요. 얼굴 출석(키오스크)은 가입 확인이 끝난 뒤 수강권 화면에서 할 수 있어요.
              </p>
            )}
            {!doorOnly && brojResult === "sent" && !(unified && coachResult === "saved") && (
              <p className="rounded-xl bg-primary/5 px-3 py-2.5 text-label leading-relaxed text-foreground">
                출입문 사진도 보냈어요. 체육관이 출입문에 등록하면 수강권 화면에 「출입문 등록 끝」으로 보여요.
              </p>
            )}
            {brojResult !== "" && brojResult !== "sent" && (
              <p className="rounded-xl bg-muted px-3 py-2.5 text-label leading-relaxed text-foreground">{brojResult}</p>
            )}
            {coachResult === "saved" && !(unified && brojResult === "sent") && (
              <p className="rounded-xl bg-primary/5 px-3 py-2.5 text-label leading-relaxed text-foreground">
                코치님 확인 사진도 남겼어요. 우리 지점 코치님 화면에만 보이고, 수강권 화면에서 언제든 뺄 수 있어요.
              </p>
            )}
            {coachResult !== "" && coachResult !== "saved" && (
              <p className="rounded-xl bg-muted px-3 py-2.5 text-label leading-relaxed text-foreground">{coachResult}</p>
            )}
            <button type="button" onClick={onClose} className="mt-2 w-full rounded-xl bg-primary py-3.5 text-body font-black text-primary-foreground active:scale-[0.99]">
              확인
            </button>
          </div>
        )}

        {step === "error" && (
          <div className="space-y-3 py-6 text-center">
            <p className="text-body font-bold leading-relaxed text-foreground">{error}</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={onClose} className="rounded-xl border border-border py-3 text-body font-bold text-muted-foreground">
                닫기
              </button>
              <button type="button" onClick={restart} className="rounded-xl bg-primary py-3 text-body font-black text-primary-foreground">
                다시 하기
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default FaceEnrollSheet;
