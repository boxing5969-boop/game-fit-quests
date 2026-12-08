/**
 * 📢 공지 한 글의 본문 (2026-12-08 대표님 「링크 누르면 바로 시합신청 링크로 … 그냥 주소만 달랑 · 공지사항이 너무 빈약해」)
 *   줄 읽기 = lib/noticeBody.ts — 표지 그림 · 소제목 · 정보 표 · 점 목록 · 큰 단추 · 서명 · 글 속 링크
 *   우리 앱 화면 주소 = 앱 안에서 이동 · 정적 페이지(대회 · 진흥회 · 굿즈 …) = 같은 창(leaveApp) · 다른 사이트 = 새 창
 */
import type { MouseEvent, ReactNode } from "react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, ExternalLink } from "lucide-react";
import { leaveApp } from "@/lib/docCache";
import { pageHref, type Inline, type NoticeLink, type ParsedNotice } from "@/lib/noticeBody";
import { cn } from "@/lib/utils";

function useOpenLink() {
  const navigate = useNavigate();
  return (link: NoticeLink, e?: MouseEvent) => {
    if (!link.internal) return; // <a target=_blank> 가 연다
    e?.preventDefault();
    if (link.page) void leaveApp(pageHref(link));
    else navigate(link.href);
  };
}

function LinkText({ link, children, className, label }: { link: NoticeLink; children: ReactNode; className?: string; label?: string }) {
  const open = useOpenLink();
  return (
    <a
      aria-label={label}
      href={link.internal ? pageHref(link) : link.href}
      target={link.internal ? undefined : "_blank"}
      rel={link.internal ? undefined : "noopener noreferrer"}
      onClick={(e) => open(link, e)}
      className={className}
    >
      {children}
    </a>
  );
}

function Line({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) =>
        p.t === "text" ? (
          <span key={i}>{p.text}</span>
        ) : (
          <LinkText key={i} link={p.link} className="break-all font-bold text-primary underline underline-offset-2">
            {p.link.internal ? p.link.label : p.text}
          </LinkText>
        ),
      )}
    </>
  );
}

export function NoticeCta({ link, size = "lg" }: { link: NoticeLink; size?: "lg" | "sm" }) {
  return (
    <LinkText
      link={link}
      className={cn(
        "flex w-full items-center justify-center gap-1.5 rounded-2xl bg-primary font-bold text-primary-foreground shadow-elev-1 transition-transform active:scale-[0.99]",
        size === "lg" ? "h-14 text-body" : "h-11 text-label",
      )}
    >
      {link.label}
      {link.internal ? <ArrowRight className="h-5 w-5" aria-hidden /> : <ExternalLink className="h-4 w-4" aria-hidden />}
    </LinkText>
  );
}

export function NoticeCover({ cover }: { cover: NonNullable<ParsedNotice["cover"]> }) {
  const [broken, setBroken] = useState(false);
  if (broken) return null;
  const img = (
    <img
      src={cover.src}
      alt=""
      loading="lazy"
      onError={() => setBroken(true)}
      // 그림 모양 그대로(정사각 증명사진도 얼굴이 잘리지 않게) · 너무 길면 높이만 줄여 가운데
      className="max-h-64 w-full rounded-xl bg-secondary object-contain"
    />
  );
  return cover.link ? (
    <LinkText link={cover.link} className="mb-4 block" label={cover.link.label}>
      {img}
    </LinkText>
  ) : (
    <div className="mb-4">{img}</div>
  );
}

export default function NoticeBody({ parsed }: { parsed: ParsedNotice }) {
  return (
    <div className="text-body leading-relaxed text-foreground" data-testid="notice-body">
      {parsed.blocks.map((b, i) => {
        switch (b.k) {
          case "gap":
            return <div key={i} className="h-3" aria-hidden />;
          case "heading":
            return (
              <h3 key={i} className="mb-2 break-keep text-body font-bold leading-snug text-foreground">
                {b.text}
              </h3>
            );
          case "facts":
            return (
              <dl key={i} className="divide-y divide-border/70 rounded-xl bg-secondary/60 px-4">
                {b.rows.map((r, j) => (
                  <div key={j} className="flex gap-3 py-2.5">
                    <dt className="w-14 shrink-0 break-keep text-label font-bold leading-relaxed text-muted-foreground">{r.label}</dt>
                    <dd className="min-w-0 flex-1 break-words">
                      <Line parts={r.value} />
                    </dd>
                  </div>
                ))}
              </dl>
            );
          case "bullets":
            return (
              <ul key={i} className="space-y-1.5">
                {b.items.map((parts, j) => (
                  <li key={j} className="flex gap-2 break-words">
                    <span className="mt-[0.65em] h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
                    <span className="min-w-0">
                      <Line parts={parts} />
                    </span>
                  </li>
                ))}
              </ul>
            );
          case "para":
            return (
              <p key={i} className="break-words">
                {b.lines.map((parts, j) => (
                  <span key={j} className="block">
                    <Line parts={parts} />
                  </span>
                ))}
              </p>
            );
          case "button":
            return (
              <div key={i} className="my-3">
                <NoticeCta link={b.link} />
              </div>
            );
          case "image":
            return <img key={i} src={b.src} alt="" loading="lazy" className="my-2 w-full rounded-xl bg-secondary" />;
          case "sign":
            return (
              <p key={i} className="mt-2 text-label font-bold text-muted-foreground">
                {b.text}
              </p>
            );
          default:
            return null;
        }
      })}
    </div>
  );
}
