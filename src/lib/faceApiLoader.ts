/**
 * face-api 0.22.2 불러오기 — 얼굴 출석 등록 창(회원 앱)용 (2026-12-01).
 *   키오스크(src/pages/FaceKioskPage.tsx)와 같은 파일 · 같은 버전 · 같은 모델 3개(얼굴 찾기 · 68점 · 특징값).
 *   버전이 다르면 등록한 특징값과 키오스크가 만든 값이 안 맞는다 → 0.22.2 그대로(키오스크 주석과 같은 이유).
 *   사이트 사본(/vendor/face-api)을 먼저 쓰고, 없으면 같은 0.22.2 CDN 원본.
 */

const CDN = "https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@0.22.2";
const LOCAL = "/vendor/face-api";
const SCRIPT = "dist/face-api.min.js";

export interface FacePt { x: number; y: number }
export interface FaceBoxLike { x: number; y: number; width: number; height: number }
export interface FaceLandmarksLike {
  getLeftEye(): FacePt[];
  getRightEye(): FacePt[];
  getNose(): FacePt[];
}
export interface FaceWithLandmarks {
  detection: { box: FaceBoxLike; score: number };
  landmarks: FaceLandmarksLike;
}
export interface FaceWithDescriptor extends FaceWithLandmarks {
  descriptor: Float32Array;
}
type Net = { loadFromUri(uri: string): Promise<void>; isLoaded?: boolean };
type Input = HTMLVideoElement | HTMLCanvasElement;
export interface FaceApiLite {
  nets: { tinyFaceDetector: Net; faceLandmark68Net: Net; faceRecognitionNet: Net };
  TinyFaceDetectorOptions: new (o: { inputSize: number; scoreThreshold: number }) => unknown;
  detectAllFaces(input: Input, options: unknown): { withFaceLandmarks(): Promise<FaceWithLandmarks[]> };
  detectSingleFace(input: Input, options: unknown): {
    withFaceLandmarks(): { withFaceDescriptor(): Promise<FaceWithDescriptor | undefined> };
  };
}

const win = () => window as unknown as { faceapi?: FaceApiLite };

let loading: Promise<FaceApiLite> | null = null;

async function localOk(): Promise<boolean> {
  try {
    const r = await fetch(`${LOCAL}/weights/tiny_face_detector_model-weights_manifest.json`);
    return r.ok && (await r.text()).trimStart().startsWith("[");
  } catch {
    return false;
  }
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      s.remove();
      reject(new Error("face-api 스크립트를 받지 못했어요"));
    };
    document.head.appendChild(s);
  });
}

/** 한 번만 받는다(창을 다시 열어도 그대로). 실패하면 다음에 다시 시도할 수 있게 비운다. */
export function loadFaceApi(): Promise<FaceApiLite> {
  if (loading) return loading;
  loading = (async () => {
    const base = (await localOk()) ? LOCAL : CDN;
    if (!win().faceapi) {
      try {
        await loadScript(`${base}/${SCRIPT}?v=0.22.2`);
      } catch (e) {
        if (base === CDN) throw e;
        await loadScript(`${CDN}/${SCRIPT}`);
      }
    }
    const fa = win().faceapi;
    if (!fa) throw new Error("face-api 를 쓸 수 없어요");
    await Promise.all([
      fa.nets.tinyFaceDetector.isLoaded ? Promise.resolve() : fa.nets.tinyFaceDetector.loadFromUri(`${base}/weights`),
      fa.nets.faceLandmark68Net.isLoaded ? Promise.resolve() : fa.nets.faceLandmark68Net.loadFromUri(`${base}/weights`),
      fa.nets.faceRecognitionNet.isLoaded ? Promise.resolve() : fa.nets.faceRecognitionNet.loadFromUri(`${base}/weights`),
    ]);
    return fa;
  })();
  loading.catch(() => {
    loading = null;
  });
  return loading;
}
