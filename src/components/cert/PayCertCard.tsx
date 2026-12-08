/**
 * 회사 제출용 결제 확인서 — 내정보 카드 한 장 + 시트 (2026-12-08 대표님 「다음가자」)
 *
 * 회사 복지포인트 · 자기계발비를 돌려받을 때 「얼마를 냈다」는 서류가 필요하다.
 * 기간을 고르고 → 찾아보기(미리 보기, 기록 안 남김) → 「이 내용으로 받기」(문서번호 발급)
 * → 종이 미리보기 + PDF 저장 · 메일로 보내기.
 *
 * 금액의 정본은 153OS 다 — Edge Function member-pay-cert 가 서버 키로 읽는다.
 * 같은 지점에 성함이 같은 회원이 있는 브로제이 지점은 발급을 막고 데스크로 안내한다(남의 결제가 섞이면 안 되는 서류).
 */
import { useState } from "react";
import { ChevronRight, FileText, Loader2, Search } from "lucide-react";
import { toast } from "sonner";

import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Switch } from "@/components/ui/switch";
import { issuePayCert, previewPayCert } from "@/services/payCertService";
import {
  CERT_NOTICE,
  employerThin,
  isCertFail,
  isCertOk,
  kstToday,
  periodError,
  periodPresets,
  periodText,
  whyText,
  won,
  type CertPeriod,
  type PayCertResult,
} from "@/lib/payCert";
import PayCertDoc, { PayCertActions } from "./PayCertDoc";
import { cn } from "@/lib/utils";

const PayCertCard = () => {
  const [open, setOpen] = useState(false);
  const presets = periodPresets();
  const [pick, setPick] = useState<string>(presets[0].key);
  const [from, setFrom] = useState(presets[0].from);
  const [to, setTo] = useState(presets[0].to);
  const [showBirth, setShowBirth] = useState(true);
  const [busy, setBusy] = useState<null | "find" | "issue">(null);
  const [result, setResult] = useState<PayCertResult | null>(null);

  const period: CertPeriod = { from, to };
  const rangeErr = periodError(from, to);
  const cert = result && isCertOk(result) ? result : null;
  const fail = result && isCertFail(result) ? whyText(result) : null;
  const issued = Boolean(cert?.doc?.doc_no);

  const choose = (key: string) => {
    setPick(key);
    setResult(null);
    const p = presets.find((x) => x.key === key);
    if (p) {
      setFrom(p.from);
      setTo(p.to);
    }
  };

  const find = async () => {
    if (rangeErr) {
      toast.error(rangeErr);
      return;
    }
    setBusy("find");
    setResult(null);
    try {
      setResult(await previewPayCert(period, showBirth));
    } catch (e) {
      toast.error((e as Error).message || "잠시 뒤 다시 해 주세요");
    } finally {
      setBusy(null);
    }
  };

  const issue = async () => {
    setBusy("issue");
    try {
      const r = await issuePayCert(period, showBirth);
      setResult(r);
      if (isCertFail(r)) toast.error(whyText(r).title);
    } catch (e) {
      toast.error((e as Error).message || "잠시 뒤 다시 해 주세요");
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 text-left shadow-elev-1 transition-transform active:scale-[0.99]"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <FileText className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-body font-bold text-foreground">회사 제출용 결제 확인서</span>
          <span className="block text-label text-muted-foreground">복지포인트 · 자기계발비 받을 때</span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
      </button>

      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent className="max-h-[94vh]">
          <DrawerHeader className="pb-2 text-left">
            <DrawerTitle className="text-heading">회사 제출용 결제 확인서</DrawerTitle>
            <DrawerDescription className="text-label">
              기간을 고르면 그 기간에 결제한 내역으로 한 장 만들어 드려요.
            </DrawerDescription>
          </DrawerHeader>

          <div className="space-y-4 overflow-y-auto px-4 pb-8">
            {/* 기간 */}
            <div>
              <p className="mb-2 text-label font-bold text-foreground">어느 기간이 필요하세요?</p>
              <div className="flex flex-wrap gap-2">
                {presets.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => choose(p.key)}
                    className={cn(
                      "h-11 rounded-xl border px-4 text-body font-bold active:scale-[0.98]",
                      pick === p.key ? "border-primary bg-primary/10 text-primary" : "border-border bg-card text-muted-foreground",
                    )}
                  >
                    {p.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setPick("custom");
                    setResult(null);
                  }}
                  className={cn(
                    "h-11 rounded-xl border px-4 text-body font-bold active:scale-[0.98]",
                    pick === "custom" ? "border-primary bg-primary/10 text-primary" : "border-border bg-card text-muted-foreground",
                  )}
                >
                  직접 고르기
                </button>
              </div>
              {pick === "custom" && (
                <div className="mt-2 flex items-center gap-2">
                  <input
                    type="date"
                    value={from}
                    max={kstToday()}
                    onChange={(e) => {
                      setFrom(e.target.value);
                      setResult(null);
                    }}
                    className="h-12 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-body text-foreground"
                  />
                  <span className="text-label text-muted-foreground">~</span>
                  <input
                    type="date"
                    value={to}
                    max={kstToday()}
                    onChange={(e) => {
                      setTo(e.target.value);
                      setResult(null);
                    }}
                    className="h-12 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-body text-foreground"
                  />
                </div>
              )}
              {rangeErr && <p className="mt-1.5 text-label text-destructive">{rangeErr}</p>}
            </div>

            {/* 생년월일 */}
            <label className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3.5">
              <span className="min-w-0">
                <span className="block text-body text-foreground">생년월일 넣기</span>
                <span className="block text-label text-muted-foreground">회사에서 보통 함께 요구해요</span>
              </span>
              <Switch
                checked={showBirth}
                onCheckedChange={(on) => {
                  setShowBirth(on);
                  setResult(null);
                }}
                aria-label="생년월일 넣기"
              />
            </label>

            {!issued && (
              <button
                type="button"
                onClick={find}
                disabled={busy !== null || Boolean(rangeErr)}
                className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-primary text-body font-bold text-primary-foreground active:scale-[0.98] disabled:opacity-50"
              >
                {busy === "find" ? <Loader2 className="h-5 w-5 animate-spin" /> : <Search className="h-5 w-5" />}
                {busy === "find" ? "찾는 중…" : "결제 내역 찾아보기"}
              </button>
            )}

            {/* 안 되는 까닭 */}
            {fail && (
              <div className="rounded-2xl border border-border bg-muted/40 px-4 py-4">
                <p className="text-body font-bold text-foreground">{fail.title}</p>
                <p className="mt-1 text-label leading-relaxed text-muted-foreground">{fail.body}</p>
              </div>
            )}

            {/* 찾았음 */}
            {cert && !issued && (
              <div className="space-y-3">
                <div className="rounded-2xl border border-border bg-card px-4 py-4">
                  <p className="text-label text-muted-foreground">{periodText(cert.period)}</p>
                  <p className="mt-1 text-title font-black text-foreground">{won(cert.total)}</p>
                  <p className="mt-0.5 text-label text-muted-foreground">
                    결제 {cert.rows.filter((r) => r.amount >= 0).length}건
                    {cert.rows.some((r) => r.amount < 0) ? ` · 환불 ${cert.rows.filter((r) => r.amount < 0).length}건 반영` : ""}
                  </p>
                </div>
                {employerThin(cert.employer) && (
                  <p className="text-label leading-relaxed text-muted-foreground">
                    이 지점은 발급기관 정보(대표자 · 주소)가 아직 다 채워지지 않았어요 — 회사에서 더 필요하다고 하면 데스크에 말씀해 주세요.
                  </p>
                )}
                <button
                  type="button"
                  onClick={issue}
                  disabled={busy !== null}
                  className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-primary text-body font-bold text-primary-foreground active:scale-[0.98] disabled:opacity-50"
                >
                  {busy === "issue" ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
                  {busy === "issue" ? "만드는 중…" : "이 내용으로 받기"}
                </button>
                <p className="text-micro leading-relaxed text-muted-foreground">{CERT_NOTICE}</p>
              </div>
            )}

            {/* 발급됨 — 종이 + 내려받기 */}
            {cert && issued && (
              <div className="space-y-3">
                <PayCertActions cert={cert} />
                <p className="text-label text-muted-foreground">문서번호 {cert.doc?.doc_no}</p>
                <PayCertDoc cert={cert} />
              </div>
            )}
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
};

export default PayCertCard;
