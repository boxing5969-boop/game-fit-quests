#!/usr/bin/env python3
"""
153 링 녹화 노트북 — 경기 영상 자동 올리기 (2026-12-01 대표님 ③ 「회원님 미트 · 스파링 다시 보기」 「다음가자」)
앱 문서 docs/features/64-스파링-영상.md 「노트북 자동 올리기」

  링 카메라 도우미(ring_agent.py 1.3)가 1분마다 서버 경기 목록을 보고, 올릴 경기가 있으면 이 파일을 창 없이 부른다.
  손으로도 된다:  python match_upload.py --code sunreung-261201-03   (--date 2026-12-01 · --dry-run)

  한 경기 흐름
    1) sparvid_recorder_feed_v2(열쇠) — 촬영 동의 · 끝남 · 아직 안 올림 · 끝난 지 60초 지남
    2) 원본 조각(raw/*.ts)에서 그 시간만 자른다(앞 5초 · 뒤 10초 여유 = config pad_*). sparring_recorder.cut_one 그대로
    3) 720p 30fps H.264 · faststart · 50MB 아래가 되게 비트레이트 상한 + 포스터 jpg(640px)
       소리는 서버 경기 목록의 audio=true(소리 동의한 회원의 미트 · 12-02)만 AAC 96k 모노 · 그 밖은 소리 없음
    4) Edge Function sparvid-recorder begin → 서명된 주소로 PUT(영상 · 포스터) → done (회원 알림은 서버가)
    5) 노트북 사본(자른 파일 · 720p · 포스터)은 지운다. 원본 조각은 7일 정리 규칙 그대로.
  상태는 out/upload_state.json(경기마다 uploaded · missing · failed · skip · 시도 횟수)
  결과는 마지막 줄 JSON 한 줄(도우미가 로그에 남긴다).
  필요한 것: Python 3.9+ (표준 라이브러리만) · FFmpeg
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import subprocess
import sys
import time
import urllib.error
import urllib.request
from email.utils import parsedate_to_datetime
from pathlib import Path

import sparring_recorder as sr

MAX_BYTES = 45 * 1024 * 1024   # 저장소 한도 50MB 보다 조금 아래
CLIP_HEIGHT = 720
CLIP_FPS = 30
SETTLE_SEC = 60                 # 경기가 끝나고(여유 포함) 이만큼 지나야 자른다 — 녹화 조각에 다 쌓이게
RETRY_MIN = 10                  # 원본 없음 · 실패면 이 분 뒤 다시
MAX_TRIES = 3
AUDIO_KBPS = 96                 # 12-02 소리 허락된 경기(서버 feed audio=true)만


def state_path(cfg: dict) -> Path:
    return sr.dir_of(cfg, "out_dir") / "upload_state.json"


def load_state(cfg: dict) -> dict:
    try:
        return json.loads(state_path(cfg).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def save_state(cfg: dict, st: dict) -> None:
    p = state_path(cfg)
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(st, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(p)


def post_json(url: str, body: dict, headers: dict, timeout: float = 30) -> tuple[int, dict, str | None]:
    req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json", **headers})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read().decode("utf-8")
            return r.status, (json.loads(raw) if raw else {}), r.headers.get("Date")
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
        try:
            return e.code, json.loads(raw), None
        except ValueError:
            return e.code, {"message": raw[:200]}, None


def feed_v2(cfg: dict, day: dt.date) -> tuple[dict, float]:
    """(경기 목록, 서버 시계 - 노트북 시계 초)"""
    sent = dt.datetime.now(dt.timezone.utc)
    code, data, date_hdr = post_json(
        cfg["supabase_url"].rstrip("/") + "/rest/v1/rpc/sparvid_recorder_feed_v2",
        {"_token": cfg["recorder_token"], "_date": day.isoformat()},
        {"apikey": cfg["publishable_key"]}, timeout=20)
    if code != 200:
        raise RuntimeError(f"경기 목록 {code}: {str(data.get('message') or data)[:160]}")
    skew = 0.0
    if date_hdr:
        try:
            got = dt.datetime.now(dt.timezone.utc)
            skew = (parsedate_to_datetime(date_hdr) - (sent + (got - sent) / 2)).total_seconds()
        except (TypeError, ValueError):
            skew = 0.0
    return data, skew


def ready_matches(feed: dict, st: dict, now_utc: dt.datetime, cfg: dict) -> list[dict]:
    """올릴 차례인 경기 — 촬영 동의 · 끝남 · 안 올림 · 끝난 지 SETTLE_SEC · 실패면 RETRY_MIN 뒤 · MAX_TRIES 까지"""
    out = []
    for m in feed.get("matches", []):
        c = m.get("code", "")
        if not sr.CODE_RE.match(c) or not m.get("film_ok") or m.get("uploaded") or m.get("status") != "done":
            continue
        end = sr.parse_ts(m["end"]) + dt.timedelta(seconds=float(cfg.get("pad_after_sec", 10)) + SETTLE_SEC)
        if end > now_utc:
            continue
        s = st.get(c) or {}
        if s.get("status") in ("uploaded", "skip"):
            continue
        if s.get("tries", 0) >= MAX_TRIES:
            continue
        last = s.get("at")
        if last and s.get("status") in ("missing", "failed"):
            try:
                if now_utc - dt.datetime.fromisoformat(last) < dt.timedelta(minutes=RETRY_MIN):
                    continue
            except ValueError:
                pass
        out.append(m)
    return out


def segments_near(raw: Path, a: dt.datetime, b: dt.datetime, local_tz: dt.tzinfo) -> list[sr.Segment]:
    """그 시간 근처 조각만 열어 본다(조각마다 ffprobe 를 돌리면 1분마다 수백 번이 된다)"""
    if not raw.exists():
        return []
    seg_len = dt.timedelta(minutes=20)
    files = []
    for p in sorted(raw.iterdir()):
        m = sr.SEG_RE.match(p.name)
        if not m:
            continue
        start = dt.datetime.strptime(m.group(1) + m.group(2), "%Y%m%d%H%M%S").replace(tzinfo=local_tz)
        if a - seg_len <= start < b:
            files.append((p, start))
    segs = []
    for i, (p, start) in enumerate(files):
        dur, t0 = sr.probe(p)
        if dur is None and i + 1 < len(files):
            dur = (files[i + 1][1] - start).total_seconds()
        if dur and dur > 0:
            segs.append(sr.Segment(p, start, dur, t0))
    return sr.overlapping(segs, a, b)


def media_seconds(path: Path) -> float | None:
    d, _ = sr.probe(path)
    return d


def has_audio(path: Path) -> bool:
    try:
        out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index",
                              "-of", "csv=p=0", str(path)], capture_output=True, text=True, timeout=60).stdout
        return bool(out.strip())
    except subprocess.SubprocessError:
        return False


def transcode(src: Path, dst: Path, poster: Path, duration: float, audio: bool = False) -> tuple[bool, str]:
    """720p30 · 50MB 아래 · 포스터 — 크기가 넘으면 비트레이트를 낮춰 한 번 더.
    audio=True(서버가 소리 허락한 경기 · 12-02) 면 소리를 AAC 96k 모노로 — 그만큼 화면 비트레이트를 줄인다."""
    snd = audio and has_audio(src)
    rate = min(3000, int(MAX_BYTES * 8 / 1000 / max(duration, 1) * 0.9) - (AUDIO_KBPS if snd else 0))     # kbps
    for attempt in (1, 2):
        aud = ["-c:a", "aac", "-b:a", f"{AUDIO_KBPS}k", "-ac", "1", "-ar", "48000"] if snd else ["-an"]
        args = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src),
                "-vf", f"scale=-2:{CLIP_HEIGHT}", "-r", str(CLIP_FPS), "-c:v", "libx264", "-preset", "veryfast",
                "-crf", "26", "-maxrate", f"{rate}k", "-bufsize", f"{rate * 2}k", "-pix_fmt", "yuv420p",
                "-profile:v", "main", "-g", str(CLIP_FPS * 2), "-movflags", "+faststart", *aud, "-threads", "4", str(dst)]
        r = subprocess.run(args, capture_output=True, text=True, timeout=max(600, int(duration * 4)))
        if r.returncode != 0 or not dst.exists():
            return False, (r.stderr or "")[-300:]
        if dst.stat().st_size <= MAX_BYTES:
            break
        rate = int(rate * 0.7)
    else:
        return False, f"크기가 너무 커요 {dst.stat().st_size / 1e6:.1f}MB"
    at = max(1.0, duration * 0.4)
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-ss", f"{at:.1f}", "-i", str(dst),
                    "-frames:v", "1", "-vf", "scale=640:-2", "-q:v", "4", str(poster)],
                   capture_output=True, text=True, timeout=60)
    return True, ""


def put_signed(cfg: dict, bucket: str, path: str, token: str, file: Path, ctype: str) -> None:
    url = f"{cfg['supabase_url'].rstrip('/')}/storage/v1/object/upload/sign/{bucket}/{path}?token={token}"
    req = urllib.request.Request(url, data=file.read_bytes(), method="PUT",
                                 headers={"Content-Type": ctype, "x-upsert": "true", "apikey": cfg["publishable_key"]})
    try:
        with urllib.request.urlopen(req, timeout=600) as r:
            r.read()
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"저장소 {e.code}: {e.read().decode('utf-8', 'replace')[:160]}") from None


def edge(cfg: dict, body: dict) -> tuple[int, dict]:
    code, data, _ = post_json(cfg["supabase_url"].rstrip("/") + "/functions/v1/sparvid-recorder", body,
                              {"apikey": cfg["publishable_key"], "x-recorder-token": cfg["recorder_token"]}, timeout=60)
    return code, data


def process(cfg: dict, m: dict, skew: float, day: dt.date, dry: bool) -> dict:
    c = m["code"]
    local_tz = dt.datetime.now().astimezone().tzinfo or sr.KST
    a, b = sr.windows(m, cfg, skew)
    parts = segments_near(sr.dir_of(cfg, "raw_dir"), a, b, local_tz)
    if not parts:
        return {"status": "missing", "text": f"원본 없음 {a.astimezone(local_tz):%H:%M:%S}~{b.astimezone(local_tz):%H:%M:%S}"}
    work = sr.dir_of(cfg, "out_dir") / day.isoformat()
    cut = work / f"{c}.mp4"
    small = work / f"{c}.720.mp4"
    poster = work / f"{c}.jpg"
    want_audio = bool(m.get("audio"))   # 서버가 정함 — 소리 동의한 회원의 미트(잡아 주는 코치님도 동의)
    try:
        if not sr.cut_one(parts, a, b, cut, audio=want_audio):
            return {"status": "failed", "text": "자르지 못했어요"}
        dur = media_seconds(cut) or (b - a).total_seconds()
        ok, err = transcode(cut, small, poster, dur, audio=want_audio)
        if not ok:
            return {"status": "failed", "text": f"720p 만들기 실패 {err}"}
        size = small.stat().st_size
        dur = media_seconds(small) or dur
        snd = "소리 있음" if want_audio and has_audio(small) else ("소리 없음(원본에 소리 없음)" if want_audio else "소리 없음")
        if dry:
            return {"status": "dry", "text": f"{dur:.0f}초 · {size / 1e6:.1f}MB · {snd} (올리지 않음)"}
        code, bg = edge(cfg, {"action": "begin", "code": c})
        if code != 200 or not bg.get("ok"):
            kind = bg.get("code")
            # 이미 올렸거나 · 동의가 바뀌었거나 · 경기가 없으면 다시 하지 않는다
            st = "skip" if kind in ("ALREADY", "NO_CONSENT", "NO_MATCH") else "failed"
            return {"status": st, "text": f"올리기 준비 {code} {kind}"}
        put_signed(cfg, bg["bucket"], bg["path"], bg["video_token"], small, "video/mp4")
        if poster.exists() and poster.stat().st_size > 1000:
            put_signed(cfg, bg["bucket"], bg["poster"], bg["poster_token"], poster, "image/jpeg")
        code, dn = edge(cfg, {"action": "done", "code": c, "duration": round(dur, 1)})
        if code != 200 or not dn.get("ok"):
            kind = dn.get("code")
            st = "skip" if kind in ("ALREADY", "NO_CONSENT") else "failed"
            return {"status": st, "text": f"올린 뒤 등록 {code} {kind}"}
        return {"status": "uploaded", "text": f"{m.get('kind')} · {dur:.0f}초 · {size / 1e6:.1f}MB · {snd}", "video_id": dn.get("video_id")}
    finally:
        if not dry:
            for f in (cut, small, poster):
                f.unlink(missing_ok=True)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="경기 영상 자동 올리기")
    ap.add_argument("--date", help="YYYY-MM-DD (기본 오늘)")
    ap.add_argument("--code", help="이 경기만")
    ap.add_argument("--dry-run", action="store_true", help="자르고 720p 까지만(올리지 않음 · 파일은 out 에 남김)")
    ap.add_argument("--max", type=int, default=2, help="한 번에 올릴 경기 수(기본 2)")
    args = ap.parse_args(argv)
    cfg = sr.load_config()
    if not cfg.get("recorder_token"):
        print(json.dumps({"ok": False, "error": "열쇠 없음"}, ensure_ascii=False))
        return 1
    day = dt.date.fromisoformat(args.date) if args.date else dt.datetime.now(sr.KST).date()
    t0 = time.time()
    try:
        feed, skew = feed_v2(cfg, day)
    except Exception as e:  # 인터넷 · 서버 오류
        print(json.dumps({"ok": False, "error": str(e)[:200]}, ensure_ascii=False))
        return 1
    st = load_state(cfg)
    now_utc = dt.datetime.now(dt.timezone.utc) + dt.timedelta(seconds=skew)
    todo = ready_matches(feed, st, now_utc, cfg)
    if args.code:
        todo = [m for m in feed.get("matches", []) if m.get("code") == args.code and m.get("film_ok")]
    results = []
    for m in todo[: max(1, args.max)]:
        c = m["code"]
        try:
            res = process(cfg, m, skew, day, args.dry_run)
        except Exception as e:  # 한 경기가 막혀도 다음 경기는
            res = {"status": "failed", "text": f"오류 {e!s}"[:200]}
        prev = st.get(c) or {}
        if res["status"] != "dry":
            st[c] = {"status": res["status"], "tries": prev.get("tries", 0) + (0 if res["status"] == "uploaded" else 1),
                     "at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "text": res.get("text")}
            save_state(cfg, st)
        results.append({"code": c, **res})
    print(json.dumps({"ok": True, "day": day.isoformat(), "checked": len(feed.get("matches", [])), "todo": len(todo),
                      "results": results, "seconds": round(time.time() - t0, 1)}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
