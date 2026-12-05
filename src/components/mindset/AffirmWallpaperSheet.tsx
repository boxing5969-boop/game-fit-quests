/**
 * 🖼 확언 잠금화면 배경 만들기 (2026-12-05 대표님 「예씨처럼」) — 누를 때만 받는 조각(AffirmSection 이 lazy 로 연다).
 *   배경(밤하늘 · 새벽 · 153 민트 · 라벤더 · 하늘 · 화이트 · 동물 6종(12/6) · 내 사진) 고르기 → 미리보기 → 저장(휴대폰은 공유 창 → 사진에 저장, 컴퓨터는 내려받기)
 *   → 휴대폰 배경화면(잠금화면)으로 설정하는 길 안내. 내 사진은 기기 안에서만 쓰고 서버로 보내지 않는다.
 */
import { useEffect, useRef, useState } from "react";
import { Download, ImagePlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useBackClose } from "@/hooks/useBackClose";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { WALLPAPER_BGS, renderAffirmWallpaper, type WallpaperBg } from "@/lib/affirmWallpaper";
import { animalDataUrl } from "@/lib/affirmAnimals";
import { shareOrSaveImage } from "@/lib/monthCardImage";
import { readAffirmTheme } from "@/lib/affirm153";

const isIos = () => typeof navigator !== "undefined" && /iPhone|iPad|iPod/i.test(navigator.userAgent);

const AffirmWallpaperSheet = ({ open, text, onClose }: { open: boolean; text: string; onClose: () => void }) => {
  useBackClose(open, onClose);
  // 잠금화면처럼 보기에서 고른 테마로 시작
  const [bg, setBg] = useState<WallpaperBg>(readAffirmTheme);
  const [photo, setPhoto] = useState<File | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setBusy(true);
    renderAffirmWallpaper({ text, bg, photo })
      .then((b) => alive && setBlob(b))
      .catch((e) => alive && toast.error((e as Error).message || "이미지를 만들지 못했어요"))
      .finally(() => alive && setBusy(false));
    return () => {
      alive = false;
    };
  }, [open, text, bg, photo]);

  useEffect(() => {
    if (!blob) return;
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);

  const save = async () => {
    if (!blob) return;
    setSaving(true);
    try {
      const r = await shareOrSaveImage(blob, "153-affirmation.png", "153 확언");
      if (r === "downloaded") toast.success("이미지를 저장했어요");
      else if (r === "shared") toast.success("「이미지 저장」을 눌러 사진에 넣어 주세요");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer open={open} onOpenChange={(v) => !v && onClose()}>
      <DrawerContent className="max-h-[94vh]">
        <DrawerHeader className="pb-1 text-left">
          <DrawerTitle className="text-heading font-black">잠금화면 배경 만들기</DrawerTitle>
          <DrawerDescription className="text-label">휴대폰을 켤 때마다 이 확언이 보여요</DrawerDescription>
        </DrawerHeader>
        <div className="space-y-4 overflow-y-auto px-4 pb-[calc(env(safe-area-inset-bottom)+16px)]">
          <div className="mx-auto flex aspect-[1080/2340] w-[46%] max-w-[220px] items-center justify-center overflow-hidden rounded-[22px] bg-secondary shadow-elev-1 ring-1 ring-border">
            {url && !busy ? <img src={url} alt="잠금화면 배경 미리보기" className="h-full w-full object-cover" /> : <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />}
          </div>

          <div className="flex flex-wrap justify-center gap-2" role="radiogroup" aria-label="배경">
            {WALLPAPER_BGS.map((b) => (
              <button
                key={b.key}
                type="button"
                role="radio"
                aria-checked={bg === b.key}
                onClick={() => setBg(b.key)}
                className={cn(
                  "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-label font-bold active:scale-95",
                  bg === b.key ? "border-primary bg-primary/10 text-primary" : "border-border bg-card text-muted-foreground",
                )}
              >
                <span className="flex h-4 w-4 items-center justify-center overflow-hidden rounded-full ring-1 ring-border" style={{ background: b.swatch }} aria-hidden>
                  {b.animal && <img src={animalDataUrl(b.animal)} alt="" className="h-4 w-4 object-contain" />}
                </span>
                {b.label}
              </button>
            ))}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              aria-label="배경 사진 고르기"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                if (!f.type.startsWith("image/")) return toast.error("사진 파일을 골라 주세요");
                setPhoto(f);
                setBg("photo");
              }}
            />
            <button
              type="button"
              role="radio"
              aria-checked={bg === "photo"}
              onClick={() => (photo ? setBg("photo") : fileRef.current?.click())}
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-label font-bold active:scale-95",
                bg === "photo" ? "border-primary bg-primary/10 text-primary" : "border-border bg-card text-muted-foreground",
              )}
            >
              <ImagePlus className="h-4 w-4" /> 내 사진
            </button>
            {photo && (
              <button type="button" onClick={() => fileRef.current?.click()} className="px-2 text-label font-bold text-muted-foreground underline underline-offset-2">
                사진 바꾸기
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={save}
            disabled={!blob || busy || saving}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-body font-extrabold text-primary-foreground active:scale-[0.98] disabled:opacity-50"
          >
            <Download className="h-4 w-4" /> {saving ? "저장하는 중…" : "이미지 저장"}
          </button>

          <div className="rounded-2xl bg-secondary/60 px-4 py-3 text-label leading-relaxed text-muted-foreground">
            <p className="font-bold text-foreground">잠금화면으로 쓰는 법</p>
            {isIos() ? (
              <p className="mt-1">사진 앱에서 저장한 이미지 → 공유 버튼 → 「배경화면으로 사용」 → 잠금화면에 추가</p>
            ) : (
              <p className="mt-1">갤러리에서 저장한 이미지 → ⋮ 더보기 → 「배경화면으로 설정」 → 잠금화면</p>
            )}
            <p className="mt-1">내 사진은 이 휴대폰 안에서만 쓰고 어디에도 올라가지 않아요.</p>
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  );
};

export default AffirmWallpaperSheet;
