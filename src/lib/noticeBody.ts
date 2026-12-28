/**
 * 📢 공지 본문 → 화면 조각 (2026-12-08 대표님 「공지사항에 링크 누르면 바로 시합신청 링크로 … 그냥 주소만 달랑 · 공지사항이 너무 빈약해」)
 *
 * 153OS 공지는 글(body)만 있다(그림 · 단추 칸 없음 · DB 그대로). 줄 모양을 읽어 화면에서 꾸민다.
 *   [제목]                  → 소제목
 *   · 이름: 값              → 정보 표(이름 굵게 · 값) — 이어진 줄은 한 표로
 *   · 글 / - 글            → 점 목록
 *   주소만 있는 줄          → 큰 단추(대회 = 「대회 신청하러 가기」 …) · 누르면 바로
 *   그림 주소만 있는 줄     → 그림(첫 그림은 맨 위 표지)
 *   153 건강과 행복. …      → 서명(흐리게)
 *   글 속 주소              → 누를 수 있는 글자
 * 대회 주소(/events/<이름>)가 있고 그림 줄이 없으면 그 대회 링크 미리보기 그림(/events/<이름>/og.jpg)을 표지로.
 */
import { APP_ORIGIN } from "@/lib/appInvite";

export type NoticeLink = {
  /** 우리 앱 주소면 경로(/events/nokonowin), 다른 사이트면 https 주소 */
  href: string;
  internal: boolean;
  /** 앱 화면 밖 정적 페이지(대회 · 진흥회 · 굿즈 …) — 같은 창으로 넘어간다 */
  page: boolean;
  label: string;
};

export type Inline = { t: "text"; text: string } | { t: "link"; text: string; link: NoticeLink };

export type NoticeBlock =
  | { k: "heading"; text: string }
  | { k: "facts"; rows: { label: string; value: Inline[] }[] }
  | { k: "bullets"; items: Inline[][] }
  | { k: "para"; lines: Inline[][] }
  | { k: "button"; link: NoticeLink }
  | { k: "image"; src: string }
  | { k: "sign"; text: string }
  | { k: "gap" };

export type ParsedNotice = {
  cover: { src: string; link: NoticeLink | null } | null;
  blocks: NoticeBlock[];
  /** 주소만 있는 첫 줄(단추) — 없으면 글 속 첫 링크 · 표지 · 위 단추가 여기로 */
  primary: NoticeLink | null;
};

// 아이폰 옛 사파리(16.4 전)는 정규식 뒤돌아보기를 못 읽는다 — 쓰지 않는다
const URL_RE = /(https?:\/\/[^\s<>"'）)]+|\bmyboxer153\.com\/[^\s<>"'）)]*)/g;
const IMG_RE = /\.(?:webp|jpe?g|png|gif)(?:\?[^\s]*)?$/i;
/** public/ 정적 페이지(_redirects) — 앱 라우터가 아니라 같은 창으로 넘어간다 */
const PAGE_PREFIXES = ["/events/", "/kwsa", "/goods/", "/watch/", "/rankup", "/privacy", "/support", "/account-delete"];

function isStaticPage(bare: string): boolean {
  return PAGE_PREFIXES.some((p) =>
    p.endsWith("/") ? bare.startsWith(p) || bare === p.slice(0, -1) : bare === p || bare.startsWith(`${p}/`),
  );
}

const ORIGIN_RE = new RegExp(`^(?:https?://)?(?:www\\.)?${APP_ORIGIN.replace(/^https?:\/\//, "").replace(/\./g, "\\.")}`, "i");

function trimUrl(raw: string): string {
  // 문장 끝 마침표 · 쉼표는 주소에서 뺀다
  return raw.replace(/[.,;:!?]+$/, "");
}

export function linkLabel(path: string, internal: boolean, href: string): string {
  if (!internal) {
    try {
      return `${new URL(href).hostname.replace(/^www\./, "")} 열기`;
    } catch {
      return "링크 열기";
    }
  }
  if (path.startsWith("/events/")) return "대회 신청하러 가기";
  if (path.startsWith("/kwsa")) return "진흥회 안내 보기";
  if (path.startsWith("/goods/")) return "굿즈 보러 가기";
  if (path.startsWith("/market")) return "153 마켓 열기";
  if (path.startsWith("/membership")) return "수강권 보기";
  if (path.startsWith("/notices")) return "공지사항 보기";
  if (path.startsWith("/privacy")) return "개인정보 처리방침 보기";
  return "바로 가기";
}

export function toNoticeLink(raw: string): NoticeLink {
  const url = trimUrl(raw);
  if (ORIGIN_RE.test(url)) {
    let path = url.replace(ORIGIN_RE, "") || "/";
    if (!path.startsWith("/")) path = `/${path}`;
    const bare = path.split(/[?#]/)[0];
    const page = isStaticPage(bare);
    return { href: path, internal: true, page, label: linkLabel(bare, true, url) };
  }
  const href = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  return { href, internal: false, page: false, label: linkLabel("", false, href) };
}

export function inlineParts(line: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of line.matchAll(URL_RE)) {
    const raw = m[0];
    const url = trimUrl(raw);
    const at = m.index ?? 0;
    if (at > last) out.push({ t: "text", text: line.slice(last, at) });
    out.push({ t: "link", text: url, link: toNoticeLink(url) });
    last = at + url.length;
  }
  if (last < line.length) out.push({ t: "text", text: line.slice(last) });
  return out.length ? out : [{ t: "text", text: line }];
}

/** 줄 전체가 주소 하나뿐이면 그 주소 */
function onlyUrl(line: string): string | null {
  const s = line.trim();
  if (!s || /\s/.test(s)) return null;
  const m = s.match(URL_RE);
  return m && trimUrl(m[0]) === trimUrl(s) ? trimUrl(s) : null;
}

/** 그림 줄 — 주소가 그림 파일이거나 /notices/… 그림 경로 */
function imageSrc(line: string): string | null {
  const s = line.trim();
  // 옛 공지에 적힌 /notices/… 그림 — /notices/* 는 화면 주소라 그림이 안 온다. 폴더를 /notice-img/ 로 옮겼다 (2026-12-28)
  if (/^\/[\w\-./]+$/.test(s) && IMG_RE.test(s)) return s.replace(/^\/notices\//, "/notice-img/");
  const u = onlyUrl(s);
  if (!u || !IMG_RE.test(u)) return null;
  return toNoticeLink(u).href;
}

const FACT_RE = /^[·•∙・\-*]\s*([^:：]{1,10})\s*[:：]\s*(.+)$/;
const BULLET_RE = /^[·•∙・\-*]\s+(.+)$/;
const HEADING_RE = /^\[([^\]]{1,60})\]$/;
const SIGN_RE = /^153\s*건강과\s*행복/;

export function eventCover(link: NoticeLink | null): string | null {
  if (!link?.internal) return null;
  const m = link.href.split(/[?#]/)[0].match(/^\/events\/([a-z0-9-]{3,40})\/?$/);
  return m ? `/events/${m[1]}/og.jpg` : null;
}

export function parseNoticeBody(body: string): ParsedNotice {
  const lines = String(body ?? "").replace(/\r/g, "").split("\n");
  const blocks: NoticeBlock[] = [];
  const images: string[] = [];
  let firstButton: NoticeLink | null = null;
  let firstInline: NoticeLink | null = null;

  const push = (b: NoticeBlock) => {
    const prev = blocks[blocks.length - 1];
    if (b.k === "facts" && prev?.k === "facts") prev.rows.push(...b.rows);
    else if (b.k === "bullets" && prev?.k === "bullets") prev.items.push(...b.items);
    else if (b.k === "para" && prev?.k === "para") prev.lines.push(...b.lines);
    else if (b.k === "gap" && (!prev || prev.k === "gap")) return;
    else blocks.push(b);
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      push({ k: "gap" });
      continue;
    }
    const img = imageSrc(line);
    if (img) {
      images.push(img);
      blocks.push({ k: "image", src: img });
      continue;
    }
    const url = onlyUrl(line);
    if (url) {
      const link = toNoticeLink(url);
      firstButton = firstButton ?? link;
      push({ k: "button", link });
      continue;
    }
    const h = line.match(HEADING_RE);
    if (h) {
      push({ k: "heading", text: h[1].trim() });
      continue;
    }
    if (SIGN_RE.test(line)) {
      push({ k: "sign", text: line });
      continue;
    }
    const f = line.match(FACT_RE);
    if (f && !/https?:\/\/$/.test(f[1])) {
      push({ k: "facts", rows: [{ label: f[1].trim(), value: inlineParts(f[2].trim()) }] });
      continue;
    }
    const b = line.match(BULLET_RE);
    if (b) {
      push({ k: "bullets", items: [inlineParts(b[1].trim())] });
      continue;
    }
    const parts = inlineParts(line);
    for (const p of parts) if (p.t === "link") firstInline = firstInline ?? p.link;
    push({ k: "para", lines: [parts] });
  }
  const primary = firstButton ?? firstInline;
  while (blocks.length && blocks[blocks.length - 1].k === "gap") blocks.pop();
  while (blocks.length && blocks[0].k === "gap") blocks.shift();

  // 표지 = 첫 그림 줄(본문에서는 빼고) · 없으면 대회 링크 미리보기 그림
  let cover: ParsedNotice["cover"] = null;
  if (images.length) {
    const i = blocks.findIndex((b) => b.k === "image");
    if (i >= 0) blocks.splice(i, 1);
    cover = { src: images[0], link: primary };
  } else {
    const ev = eventCover(primary);
    if (ev) cover = { src: ev, link: primary };
  }
  return { cover, blocks, primary };
}

/** 정적 페이지로 넘어갈 주소 — 앱에서 온 것을 표시(대회 신청 기록 'app' · 앱 팝업 끄기) */
export function pageHref(link: NoticeLink): string {
  if (!link.internal) return link.href;
  if (!link.href.startsWith("/events/")) return link.href;
  if (/[?&]from=/.test(link.href)) return link.href;
  return `${link.href}${link.href.includes("?") ? "&" : "?"}from=app`;
}
