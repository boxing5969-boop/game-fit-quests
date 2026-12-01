/**
 * 전체관리자 「키오스크 키」 칸 — 얼굴 출석 키오스크 키 보기 · 복사 · 새로 발급 (대표님 계정만 · 2026-11-30 대표님
 * 「이키도 마이복서153에서 관리자인 나만 발급할수있도록 설정해줘 간편하게 확인할수있게」)
 *
 * 서버 face-kiosk-admin 이 super_admin 을 다시 확인한다(이 칸은 SuperAdminDashboard 가 super_admin 에게만 보인다).
 * 키 값은 [키 보기] · [발급]을 누를 때만 받아 이 칸의 상태에만 둔다 — 캐시 · 저장 없음 · 1분(새 키는 5분) 뒤 지운다.
 */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Eye, EyeOff, KeyRound, RefreshCw, ScanFace } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { copyText } from "@/lib/appInvite";
import {
  KEY_SHOW_MS,
  branchShort,
  groupKey,
  keyMadeLabel,
  kioskKeyErrorText,
  kioskKeyInvokeError,
  kioskUrl,
  kioskUrlLabel,
  parseKeyBranches,
  type KioskKeyBranch,
} from "@/lib/faceKioskKeys";

type Shown = { branchId: string; key: string; madeAt: string | null; fresh: boolean; until: number };

async function callKioskAdmin(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.functions.invoke("face-kiosk-admin", { body });
  if (error) throw new Error(await kioskKeyInvokeError(error));
  return (data ?? {}) as Record<string, unknown>;
}

const FaceKioskKeysPanel = () => {
  const qc = useQueryClient();
  const { data: branches, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["face-kiosk-keys"],
    queryFn: async () => parseKeyBranches(await callKioskAdmin({ action: "list" })),
    staleTime: 60_000,
  });
  const [shown, setShown] = useState<Shown | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<KioskKeyBranch | null>(null);

  // 보인 키는 정한 시간이 지나면 화면에서 지운다
  useEffect(() => {
    if (!shown) return;
    const t = window.setTimeout(() => setShown(null), Math.max(0, shown.until - Date.now()));
    return () => window.clearTimeout(t);
  }, [shown]);

  const copy = async (text: string, what: string) => {
    if (await copyText(text)) toast.success(`${what} 복사했어요`);
    else toast.error("복사하지 못했어요. 길게 눌러 직접 복사해 주세요");
  };

  const reveal = async (b: KioskKeyBranch) => {
    if (shown?.branchId === b.branch_id) {
      setShown(null);
      return;
    }
    setBusy(b.branch_id);
    try {
      const r = await callKioskAdmin({ action: "reveal", branch_id: b.branch_id });
      if (r.ok !== true || typeof r.key !== "string") {
        toast.error(kioskKeyErrorText(String(r.code ?? "")));
        return;
      }
      setShown({
        branchId: b.branch_id,
        key: r.key,
        madeAt: typeof r.key_updated_at === "string" ? r.key_updated_at : null,
        fresh: false,
        until: Date.now() + KEY_SHOW_MS,
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : kioskKeyErrorText(""));
    } finally {
      setBusy(null);
    }
  };

  const issue = async (b: KioskKeyBranch) => {
    setConfirm(null);
    setBusy(b.branch_id);
    try {
      const r = await callKioskAdmin({ action: "issue", branch_id: b.branch_id, confirm: true });
      if (r.ok !== true || typeof r.key !== "string") {
        toast.error(kioskKeyErrorText(String(r.code ?? "")));
        return;
      }
      setShown({
        branchId: b.branch_id,
        key: r.key,
        madeAt: typeof r.key_updated_at === "string" ? r.key_updated_at : null,
        fresh: true,
        until: Date.now() + KEY_SHOW_MS * 5,
      });
      toast.success(`${branchShort(b.name)} 새 키를 만들었어요. 그 지점 패드에 새 키를 넣어 주세요`);
      void qc.invalidateQueries({ queryKey: ["face-kiosk-keys"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : kioskKeyErrorText(""));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-border bg-card p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-base font-bold text-foreground">
            <KeyRound className="h-4 w-4 text-primary" /> 얼굴 출석 키오스크 키
          </h2>
          <button
            onClick={() => void refetch()}
            disabled={isFetching}
            className="flex items-center gap-1 rounded-full bg-secondary px-3 py-1.5 text-xs font-bold text-secondary-foreground active:scale-95 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} /> 새로고침
          </button>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          대표님 계정에서만 보여요. 패드에서 지점 주소를 열고 키를 한 번 넣으면 돼요(같은 지점 패드는 같은 키).
          키는 단톡방이나 캡처로 돌리지 마세요.
        </p>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
          앱으로 설치: 주소를 연 화면의 [앱으로 설치](안드로이드) 또는 사파리 공유 → 홈 화면에 추가(아이패드 · 아이폰) — 홈 화면에
          「153 얼굴출석」 아이콘이 생겨요.
        </p>
      </div>

      {isLoading ? (
        <p className="py-8 text-center text-sm text-muted-foreground">불러오는 중…</p>
      ) : error ? (
        <p className="py-8 text-center text-sm text-destructive">
          {error instanceof Error ? error.message : kioskKeyErrorText("")}
        </p>
      ) : !branches?.length ? (
        <p className="py-8 text-center text-sm text-muted-foreground">지점이 없어요</p>
      ) : (
        branches.map((b) => {
          const mine = shown?.branchId === b.branch_id ? shown : null;
          const made = keyMadeLabel(mine?.madeAt ?? b.key_updated_at);
          const isBusy = busy === b.branch_id;
          return (
            <div key={b.branch_id} className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-base font-bold text-foreground">
                  <ScanFace className="h-4 w-4 text-primary" /> {branchShort(b.name)}
                </p>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    b.has_key ? "bg-primary/10 text-primary" : "bg-secondary text-muted-foreground"
                  }`}
                >
                  {b.has_key ? "키 있음" : "키 없음"}
                </span>
              </div>
              {made && <p className="mt-1 text-xs text-muted-foreground">{made}</p>}

              {b.code && (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-secondary/60 px-3 py-2">
                  <span className="truncate text-sm text-foreground">{kioskUrlLabel(b.code)}</span>
                  <button
                    onClick={() => void copy(kioskUrl(b.code as string), "주소를")}
                    className="flex shrink-0 items-center gap-1 rounded-full bg-card px-2.5 py-1 text-xs font-bold text-foreground active:scale-95"
                  >
                    <Copy className="h-3.5 w-3.5" /> 주소 복사
                  </button>
                </div>
              )}

              {mine && (
                <div className={`mt-3 rounded-xl border p-3 ${mine.fresh ? "border-primary/40 bg-primary/5" : "border-border bg-background"}`}>
                  <p className="text-xs font-bold text-muted-foreground">
                    {mine.fresh ? "새 키 · 5분 뒤 가려져요" : "키 · 1분 뒤 가려져요"}
                  </p>
                  <p className="mt-1.5 break-all font-mono text-base font-bold tracking-wide text-foreground">{groupKey(mine.key)}</p>
                  <button
                    onClick={() => void copy(mine.key, "키를")}
                    className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary py-2.5 text-sm font-bold text-primary-foreground active:scale-95"
                  >
                    <Copy className="h-4 w-4" /> 키 복사
                  </button>
                  {mine.fresh && (
                    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                      옛 키를 넣어 둔 패드는 이제 멈추고 키 입력 화면이 나와요. 이 키를 다시 넣어 주세요.
                    </p>
                  )}
                </div>
              )}

              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  onClick={() => void reveal(b)}
                  disabled={isBusy || !b.has_key}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-secondary py-2.5 text-sm font-bold text-secondary-foreground active:scale-95 disabled:opacity-50"
                >
                  {mine ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />} {mine ? "가리기" : "키 보기"}
                </button>
                <button
                  onClick={() => setConfirm(b)}
                  disabled={isBusy}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-border bg-card py-2.5 text-sm font-bold text-foreground active:scale-95 disabled:opacity-50"
                >
                  <KeyRound className="h-4 w-4" /> {b.has_key ? "새로 발급" : "발급"}
                </button>
              </div>
            </div>
          );
        })
      )}

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm ? `${branchShort(confirm.name)} 키를 ${confirm.has_key ? "새로 만들까요?" : "만들까요?"}` : ""}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.has_key
                ? "지금 키를 넣어 둔 패드는 바로 멈추고 키 입력 화면이 나와요. 새 키를 그 지점 패드에 다시 넣어야 해요."
                : "이 지점 패드에 넣을 키를 만들어요."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>취소</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirm && void issue(confirm)}>
              {confirm?.has_key ? "새로 만들기" : "만들기"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default FaceKioskKeysPanel;
