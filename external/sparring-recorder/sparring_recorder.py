#!/usr/bin/env python3
"""
153 링 녹화 노트북 — 스파링 영상 1차(유튜브) 녹화 · 자르기
2026-11-25 · 앱 문서 docs/features/64-스파링-영상.md

  하루 흐름
    1) python sparring_recorder.py record   링 옆 카메라를 15분 조각으로 계속 녹화(소리 없음 · 1080p 30fps)
    2) (코치) 앱 타이머 「스파링 기록」에서 두 명 고르고 시작 → 경기 번호 · 시각이 서버에 남는다
    3) python sparring_recorder.py cut      서버에서 오늘 경기 번호 · 시각을 받아 경기마다 파일로 자른다
                                            out/<날짜>/<경기 번호>.mp4 — 파일 이름 = 유튜브 제목(실명 없음)
                                            촬영 안 하는 경기(동의 없음 · 취소)는 자르지 않고 그 원본 조각을 지운다
    4) 코치가 out/<날짜> 파일을 유튜브 스튜디오에 15개씩 끌어다 놓기(업로드 기본값: 일부공개 · 아동용 아님 · 댓글 끔)

  원본 조각은 7일 뒤 지운다(clean · record 시작할 때 저절로).
  밤 셔터(2026-12-01 대표님 「밤셔터 만들어」): 낮은 자동 노출, 해 진 뒤 30분 ~ 해 뜨기 30분 전은 셔터 1/128초 · 게인 5
    고정(밤에 자동 노출은 셔터를 늘려 펀치가 번진다). 녹화 중 1분마다 낮/밤을 보고 바뀌면 넣는다 · 밤 값은 15분 조각마다
    다시 넣는다. 끄기 = config.json "night_shutter": false · 시험 = light_force.txt 에 day 또는 night · 확인 = light 명령.
  녹화 멈추기: 이 폴더에 record_stop 파일을 만들면 조각을 마무리하고 끝난다(도우미 record 명령이 쓴다).
  소리(2026-12-02): config "audio": true + "audio_device" 면 조각에 카메라 마이크 소리도 남긴다(같은 dshow 입력 · AAC 모노).
    회원 영상에 소리를 넣는 건 서버가 경기마다 정한다(audio — 소리 동의한 회원의 미트만). 10초 영상 · 사진은 늘 소리 없음.
  필요한 것: Python 3.9+ (표준 라이브러리만) · FFmpeg(ffmpeg · ffprobe)
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from email.utils import parsedate_to_datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
CONFIG_PATH = HERE / "config.json"
KST = dt.timezone(dt.timedelta(hours=9))
SEG_RE = re.compile(r"^(\d{8})-(\d{6})\.ts$")
CODE_RE = re.compile(r"^[a-z0-9]+-\d{6}-\d{2,}$")

DEFAULTS = {
    "supabase_url": "https://whnczhxyjmyywhlfbgsd.supabase.co",
    "publishable_key": "sb_publishable_FeW9OXw5ZzQ4jDGzpo2rvw_GILQCOeX",
    "recorder_token": "",
    "camera": "",
    "input_format": "mjpeg",
    "video_size": "1920x1080",
    "framerate": 30,
    "encoder": "auto",
    "quality": 23,
    "segment_minutes": 15,
    "raw_dir": "raw",
    "out_dir": "out",
    "keep_raw_days": 7,
    "keep_out_days": 14,
    "pad_before_sec": 5,
    "pad_after_sec": 10,
    # 밤 셔터(12-01 밤 시험: 1/128초는 게인 5면 자동과 같은 밝기 · 노이즈 +14% · 깜빡임 띠 없음 / 낮엔 자동이 이미 1/256초)
    "night_shutter": True,
    "night_exposure": -7,           # 카메라 노출 값(2의 거듭제곱 초) -7 = 1/128초
    "night_gain": 5,
    "night_after_sunset_min": 30,   # 해 진 뒤 이만큼 지나서 밤 값
    "night_before_sunrise_min": 30, # 해 뜨기 이만큼 전에 낮(자동)으로
    "site_lat": 37.5045,            # 해 뜨고 지는 시각 계산용(선릉역점 근처)
    "site_lon": 127.0490,
    # 사람 있을 때만 남기기 · 용량(2026-12-02 대표님 「추천대로」 — 「사람이 없으면 녹화하지 말고 사람 있을 때」)
    "motion_log": True,             # 녹화 중 링 가운데 움직임을 2초마다 motion-*.log 에(숫자만)
    "motion_roi": "crop=iw*0.8:ih*0.65:iw*0.1:ih*0.3",
    "denoise": "",                  # "vpp:25" = 그래픽 칩 노이즈 줄이기 · "hqdn3d" = CPU · 빈칸 = 안 함
    "presence_keep_only": False,    # True = 움직임 있던 조각 + 앞뒤 1개만 남기고 빈 조각은 도우미가 지움
    "presence_threshold": 3.0,      # 12-01 밤 원본: 빈 체육관 2.2 아래 · 사람 있으면 3 ~ 50
    "presence_min_hits": 5,         # 한 조각에서 넘은 순간이 5번(10초) 이상이면 사람 있음
    "disk_floor_gb": 20,            # 남은 디스크가 이 아래면 가장 오래된 원본부터 지움(도우미)
    "record_schedule": {"on": False, "start": "06:50", "end": "23:10"},   # 도우미가 매일 켜고 끔
    # 소리(2026-12-02 대표님 「미트트레이닝도 소리 동의서 받고 소리 나오게」 → 「소리 일단 켜지게 해줘」)
    #   녹화 조각에는 카메라 마이크 소리를 함께 남기고(AAC 모노), 회원 영상에는 서버가 audio=true 라고 준 경기만 소리를 넣는다
    #   (소리 동의한 회원의 미트 · 잡아 주는 코치님도 동의). 10초 영상 · 사진은 늘 소리 없음. 끄기 = "audio": false
    "audio": False,
    "audio_device": "",             # dshow 마이크 이름(또는 Alternative name @device_cm_…) — 도우미 probe audio_test.py list
    "audio_kbps": 96,
}
MOTION_RE = re.compile(r"^motion-(\d{8})-(\d{6})\.log$")
LIGHT_FORCE = HERE / "light_force.txt"   # 시험용: 첫 줄이 day 또는 night 면 시각과 상관없이 그 값
RECORD_STOP = HERE / "record_stop"       # 있으면 녹화를 마무리하고 끝낸다
RECORD_STATE = HERE / "record_state.json"   # 12-22 지금 녹화에 소리가 들어가는지
LIGHT_CHECK_SEC = 60                     # 녹화 중 낮/밤 확인 간격(초)


# ── 설정 ─────────────────────────────────────────────────────────────
def load_config() -> dict:
    cfg = dict(DEFAULTS)
    if CONFIG_PATH.exists():
        cfg.update(json.loads(CONFIG_PATH.read_text(encoding="utf-8")))
    return cfg


def save_config(cfg: dict) -> None:
    CONFIG_PATH.write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8")


def dir_of(cfg: dict, key: str) -> Path:
    p = Path(cfg[key])
    return p if p.is_absolute() else HERE / p


def need_ffmpeg() -> None:
    for tool in ("ffmpeg", "ffprobe"):
        if not shutil.which(tool):
            sys.exit(f"[멈춤] {tool} 을 찾지 못했어요. 윈도우: winget install Gyan.FFmpeg 후 새 창에서 다시 실행해 주세요.")


# ── 서버 (경기 번호 · 시각만) ──────────────────────────────────────────
def fetch_feed(cfg: dict, day: dt.date) -> tuple[dict, float]:
    """반환: (feed, 서버 시계 - 이 노트북 시계 초)"""
    if not cfg.get("recorder_token"):
        sys.exit("[멈춤] 열쇠가 없어요. 먼저 setup 을 해 주세요(앱 타이머 › 스파링 기록 › 링 녹화 노트북 연결).")
    url = cfg["supabase_url"].rstrip("/") + "/rest/v1/rpc/sparvid_recorder_feed"
    body = json.dumps({"_token": cfg["recorder_token"], "_date": day.isoformat()}).encode()
    req = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={"apikey": cfg["publishable_key"], "Content-Type": "application/json"},
    )
    sent = dt.datetime.now(dt.timezone.utc)
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            data = json.loads(r.read().decode("utf-8"))
            server = r.headers.get("Date")
    except urllib.error.HTTPError as e:
        msg = e.read().decode("utf-8", "replace")
        if "bad key" in msg:
            sys.exit("[멈춤] 열쇠가 맞지 않아요. 앱에서 새 열쇠를 만들어 setup 을 다시 해 주세요.")
        sys.exit(f"[멈춤] 서버 오류 {e.code}: {msg[:200]}")
    except urllib.error.URLError as e:
        sys.exit(f"[멈춤] 인터넷 연결을 확인해 주세요: {e.reason}")
    skew = 0.0
    if server:
        try:
            got = dt.datetime.now(dt.timezone.utc)
            mid = sent + (got - sent) / 2
            skew = (parsedate_to_datetime(server) - mid).total_seconds()
        except (TypeError, ValueError):
            skew = 0.0
    return data, skew


def load_feed_file(path: str) -> tuple[dict, float]:
    return json.loads(Path(path).read_text(encoding="utf-8")), 0.0


def parse_ts(s: str) -> dt.datetime:
    return dt.datetime.fromisoformat(s.replace("Z", "+00:00"))


# ── 원본 조각 ─────────────────────────────────────────────────────────
class Segment:
    def __init__(self, path: Path, start: dt.datetime, duration: float, t0: float = 0.0):
        self.path = path
        self.start = start  # 파일 이름의 벽시계 시각
        self.duration = duration
        self.t0 = t0  # 조각 안 첫 시각(MPEG-TS 는 보통 1.4초에서 시작) — 자르는 위치에 더한다

    @property
    def end(self) -> dt.datetime:
        return self.start + dt.timedelta(seconds=self.duration)


def probe(path: Path) -> tuple[float | None, float]:
    """(길이 초, 첫 시각 초)"""
    try:
        out = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration,start_time", "-of", "json", str(path)],
            capture_output=True,
            text=True,
            timeout=60,
        ).stdout
        fmt = json.loads(out or "{}").get("format", {})
        dur = float(fmt["duration"]) if fmt.get("duration") not in (None, "N/A") else None
        t0 = float(fmt["start_time"]) if fmt.get("start_time") not in (None, "N/A") else 0.0
        return dur, t0
    except (subprocess.SubprocessError, ValueError, KeyError):
        return None, 0.0


def list_segments(raw: Path, local_tz: dt.tzinfo) -> list[Segment]:
    segs: list[Segment] = []
    if not raw.exists():
        return segs
    files = sorted(p for p in raw.iterdir() if SEG_RE.match(p.name))
    for i, p in enumerate(files):
        m = SEG_RE.match(p.name)
        assert m
        start = dt.datetime.strptime(m.group(1) + m.group(2), "%Y%m%d%H%M%S").replace(tzinfo=local_tz)
        dur, t0 = probe(p)
        if dur is None and i + 1 < len(files):
            n = SEG_RE.match(files[i + 1].name)
            assert n
            nxt = dt.datetime.strptime(n.group(1) + n.group(2), "%Y%m%d%H%M%S").replace(tzinfo=local_tz)
            dur = (nxt - start).total_seconds()
        if dur is None or dur <= 0:
            continue
        segs.append(Segment(p, start, dur, t0))
    return segs


def overlapping(segs: list[Segment], a: dt.datetime, b: dt.datetime) -> list[Segment]:
    return [s for s in segs if s.start < b and s.end > a]


def windows(match: dict, cfg: dict, skew: float) -> tuple[dt.datetime, dt.datetime]:
    """서버 시각 → 이 노트북 시계로 (+ 앞뒤 여유)"""
    corr = dt.timedelta(seconds=skew)
    a = parse_ts(match["start"]) - corr - dt.timedelta(seconds=cfg["pad_before_sec"])
    b = parse_ts(match["end"]) - corr + dt.timedelta(seconds=cfg["pad_after_sec"])
    return a, b


def cut_one(parts: list[Segment], a: dt.datetime, b: dt.datetime, out: Path, audio: bool = False) -> bool:
    """audio=True 면 조각에 있는 소리도 함께(없으면 그냥 화면만) — 서버가 audio=true 라고 준 경기만(12-02)."""
    out.parent.mkdir(parents=True, exist_ok=True)
    lst = out.with_suffix(".txt")
    lines = []
    for s in parts:
        inpoint = max(0.0, (a - s.start).total_seconds())
        outpoint = min(s.duration, (b - s.start).total_seconds())
        if outpoint - inpoint < 0.5:
            continue
        lines.append(f"file '{s.path.as_posix()}'")
        if inpoint > 0:
            lines.append(f"inpoint {s.t0 + inpoint:.3f}")
        if outpoint < s.duration:
            lines.append(f"outpoint {s.t0 + outpoint:.3f}")
    if not lines:
        return False
    lst.write_text("\n".join(lines) + "\n", encoding="utf-8")
    tmp = out.with_name(out.stem + ".part.mp4")
    r = subprocess.run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lst),
         "-map", "0:v:0", *(["-map", "0:a:0?"] if audio else []), "-c", "copy", *([] if audio else ["-an"]),
         "-movflags", "+faststart", str(tmp)],
        capture_output=True,
        text=True,
    )
    lst.unlink(missing_ok=True)
    if r.returncode != 0 or not tmp.exists() or tmp.stat().st_size < 10_000:
        tmp.unlink(missing_ok=True)
        print(f"   ✗ ffmpeg: {r.stderr.strip()[:300]}")
        return False
    tmp.replace(out)
    return True


# ── 명령: cut ─────────────────────────────────────────────────────────
def cmd_cut(args: argparse.Namespace) -> int:
    cfg = load_config()
    need_ffmpeg()
    day = dt.date.fromisoformat(args.date) if args.date else dt.datetime.now(KST).date()
    feed, skew = load_feed_file(args.feed_file) if args.feed_file else fetch_feed(cfg, day)
    if abs(skew) > 2:
        print(f"[알림] 노트북 시계가 서버와 {skew:+.0f}초 달라요 — 자를 때 맞춰서 자릅니다(윈도우 설정 › 시간 › 지금 동기화 권장).")
    matches = feed.get("matches", [])
    code = feed.get("branch_code", "")
    local_tz = dt.datetime.now().astimezone().tzinfo or KST
    raw = dir_of(cfg, "raw_dir")
    out_dir = dir_of(cfg, "out_dir") / day.isoformat()
    segs = list_segments(raw, local_tz)
    now_utc = dt.datetime.now(dt.timezone.utc)

    print(f"■ {day} {code} 경기 {len(matches)}개 · 원본 조각 {len(segs)}개")
    film = [m for m in matches if m.get("film_ok")]
    nofilm = [m for m in matches if not m.get("film_ok")]
    done_codes: set[str] = set()
    missing: list[str] = []
    waiting: list[str] = []

    for m in film:
        c = m["code"]
        if not CODE_RE.match(c):
            print(f"   ? 이상한 경기 번호 {c} — 건너뜀")
            continue
        out = out_dir / f"{c}.mp4"
        a, b = windows(m, cfg, skew)
        if not m.get("ended") and parse_ts(m["end"]) > now_utc:
            waiting.append(c)
            continue
        if out.exists() and not args.force:
            done_codes.add(c)
            print(f"   = {c} 이미 있음")
            continue
        parts = overlapping(segs, a, b)
        if not parts:
            missing.append(c)
            print(f"   ✗ {c} 원본 없음 ({a.astimezone(local_tz):%H:%M:%S}~{b.astimezone(local_tz):%H:%M:%S})")
            continue
        if cut_one(parts, a, b, out):
            done_codes.add(c)
            print(f"   ✓ {c}  {(b - a).total_seconds() / 60:.1f}분")
        else:
            missing.append(c)

    # 촬영 안 하는 경기: 자른 파일이 있으면 지우고, 그 시간의 원본 조각도 지운다
    # 단 같은 조각에 아직 못 자른 촬영 경기가 걸쳐 있으면 남겨 두고 알린다(다음에 cut 하면 지움)
    removed = 0
    kept: list[str] = []
    for m in nofilm:
        stale = out_dir / f"{m['code']}.mp4"
        if stale.exists():
            stale.unlink()
            print(f"   - {m['code']} 촬영 안 함 · 잘라 둔 파일 지움")
        a, b = windows(m, cfg, skew)
        for s in overlapping(segs, a, b):
            if not s.path.exists():
                continue
            blockers = [
                f["code"] for f in film
                if f["code"] not in done_codes and overlapping([s], *windows(f, cfg, skew))
            ]
            if blockers:
                kept.append(s.path.name)
                continue
            if args.dry_run:
                print(f"   (지울 원본) {s.path.name}")
            else:
                s.path.unlink(missing_ok=True)
            removed += 1

    print(f"■ 자름 {len(done_codes)} · 원본 없음 {len(missing)} · 아직 진행 중 {len(waiting)} · 촬영 안 함 {len(nofilm)}(원본 조각 {removed}개 지움)")
    if kept:
        print(f"[알림] 촬영 경기를 아직 못 잘라서 남겨 둔 원본 {len(set(kept))}개 — 다시 cut 하면 지웁니다.")
    if done_codes:
        print(f"→ 유튜브 스튜디오에 올릴 폴더: {out_dir}")
        print("  만들기 › 동영상 업로드 › 파일을 15개씩 끌어다 놓기 (제목 = 파일 이름 그대로)")
        if args.open and platform.system() == "Windows":
            os.startfile(out_dir)  # type: ignore[attr-defined]
    return 0 if not missing else 2


# ── 명령: status ──────────────────────────────────────────────────────
def cmd_status(args: argparse.Namespace) -> int:
    cfg = load_config()
    day = dt.date.fromisoformat(args.date) if args.date else dt.datetime.now(KST).date()
    feed, skew = fetch_feed(cfg, day)
    print(f"■ {day} {feed.get('branch_code', '')} · 시계 차이 {skew:+.1f}초")
    for m in feed.get("matches", []):
        st = parse_ts(m["start"]).astimezone(KST)
        en = parse_ts(m["end"]).astimezone(KST)
        film = "촬영" if m.get("film_ok") else "촬영 안 함"
        print(f"  {m['code']}  {st:%H:%M:%S}~{en:%H:%M:%S}  {m['status']}  {film}")
    return 0


# ── 녹화 ─────────────────────────────────────────────────────────────
ENCODERS = {
    "h264_nvenc": ["-c:v", "h264_nvenc", "-preset", "p4", "-rc", "vbr", "-cq", "{q}", "-b:v", "0"],
    "h264_qsv": ["-c:v", "h264_qsv", "-global_quality", "{q}", "-look_ahead", "0"],
    "hevc_qsv": ["-c:v", "hevc_qsv", "-global_quality", "{q}"],   # 12-02 · 인텔 그래픽 칩 H.265
    "h264_amf": ["-c:v", "h264_amf", "-quality", "speed", "-rc", "cqp", "-qp_i", "{q}", "-qp_p", "{q}"],
    "libx264": ["-c:v", "libx264", "-preset", "veryfast", "-crf", "{q}", "-sc_threshold", "0"],
}
# 조각 이름은 상대 경로로만 준다 — ffmpeg 를 그 폴더(cwd)에서 돌린다.
# 윈도우의 strftime 은 폴더 이름에 한글이 있으면 빈 이름을 돌려줘 녹화가 바로 멈춘다(2026-11-26 선릉 노트북 · 「앱 자료」 폴더).
SEG_PATTERN = "%Y%m%d-%H%M%S.ts"


def pick_encoder(cfg: dict) -> str:
    if cfg.get("encoder") and cfg["encoder"] != "auto":
        return cfg["encoder"]
    for name in ("h264_nvenc", "h264_qsv", "h264_amf"):
        test = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=s=640x360:r=30",
                "-t", "0.5", *[a.replace("{q}", "23") for a in ENCODERS[name]], "-f", "null", "-"]
        try:
            if subprocess.run(test, capture_output=True, timeout=30).returncode == 0:
                return name
        except subprocess.SubprocessError:
            pass
    return "libx264"


def audio_on(cfg: dict) -> bool:
    """녹화 조각에 소리를 남기나(12-02) — 윈도우 · audio 켬 · 마이크 이름이 있을 때만"""
    return platform.system() == "Windows" and bool(cfg.get("audio")) and bool(str(cfg.get("audio_device") or "").strip())


def dshow_devices() -> dict:
    """윈도우에 지금 잡히는 카메라 · 마이크 이름 {"video": […], "audio": […]}. 못 읽으면 빈 목록."""
    out: dict = {"video": [], "audio": []}
    if platform.system() != "Windows":
        return out
    try:
        r = subprocess.run(["ffmpeg", "-hide_banner", "-list_devices", "true", "-f", "dshow", "-i", "dummy"], capture_output=True,
                           text=True, encoding="utf-8", errors="replace", timeout=30, creationflags=0x08000000)
    except (OSError, subprocess.SubprocessError):
        return out
    for m in re.finditer(r'"([^"]+)"\s*\((video|audio)\)', r.stderr or ""):
        out[m.group(2)].append(m.group(1))
    return out


def match_device(want: str, names: list[str]) -> str:
    """같은 이름이 있으면 그대로 · 없으면 윈도우가 붙인 번호를 떼고 찾는다. 없으면 빈 글.
    USB 를 다른 구멍에 꽂으면 「마이크(OBSBOT …)」가 「마이크(2- OBSBOT …)」로 바뀐다(2026-12-08 ~ 22 녹화가 이것 때문에 멈췄다)."""
    want = str(want or "").strip()
    if not want or want in names or want.startswith("@device"):
        return want
    plain = lambda x: re.sub(r"(^|\()\d+-\s*", r"\1", x).strip().lower()  # noqa: E731
    return next((n for n in names if plain(n) == plain(want)), "")


def resolve_devices(cfg: dict, devs: dict | None = None) -> tuple[dict, str]:
    """설정의 카메라 · 마이크 이름을 지금 잡히는 이름으로 바꾼 설정과 알림 글. 마이크가 없으면 소리 없이라도 찍는다(audio 끔).
    카메라가 없으면 camera 가 빈 글이 된다. 목록을 못 읽었으면 그대로 둔다."""
    devs = devs if devs is not None else dshow_devices()
    if not devs["video"] and not devs["audio"]:
        return cfg, ""
    c, note = dict(cfg), ""
    c["camera"] = match_device(cfg.get("camera") or "", devs["video"])
    if audio_on(cfg):
        mic = match_device(cfg["audio_device"], devs["audio"])
        if mic:
            c["audio_device"] = mic
        else:
            c["audio"] = False
            note = "마이크를 찾지 못해 소리 없이 찍어요"
    return c, note


def camera_input(cfg: dict, with_audio: bool = False) -> list[str]:
    """with_audio = 같은 dshow 입력에서 카메라 + 마이크(한 그래프 · 같은 시계라 소리와 화면이 맞는다). 녹화만 쓴다."""
    size, fps, fmt, cam = cfg["video_size"], str(cfg["framerate"]), cfg.get("input_format") or "", cfg["camera"]
    sysname = platform.system()
    if sysname == "Windows":
        a = ["-f", "dshow", "-rtbufsize", "512M", "-video_size", size, "-framerate", fps]
        if fmt:
            a += ["-vcodec", fmt]
        if with_audio and audio_on(cfg):
            # 소리 버퍼 기본 500ms 는 소리가 늦게 붙는다 → 50ms
            return a + ["-audio_buffer_size", "50", "-i", f"video={cam}:audio={str(cfg['audio_device']).strip()}"]
        return a + ["-i", f"video={cam}"]
    if sysname == "Darwin":
        return ["-f", "avfoundation", "-framerate", fps, "-video_size", size, "-i", f"{cam or '0'}:none"]
    a = ["-f", "v4l2", "-video_size", size, "-framerate", fps]
    if fmt:
        a += ["-input_format", fmt]
    return a + ["-i", cam or "/dev/video0"]


def camera_app_running() -> bool:
    """윈도우 카메라 앱(WindowsCamera.exe)이 떠 있나 — 떠 있으면 녹화 · 시험이 카메라를 못 잡는다."""
    if platform.system() != "Windows":
        return False
    try:
        r = subprocess.run(["tasklist", "/FI", "IMAGENAME eq WindowsCamera.exe", "/NH", "/FO", "CSV"],
                           capture_output=True, text=True, timeout=15, creationflags=0x08000000)
        return "windowscamera.exe" in (r.stdout or "").lower()
    except (OSError, subprocess.SubprocessError):
        return False


def close_camera_app(quiet: bool = False) -> bool:
    """윈도우 카메라 앱이 떠 있으면 닫는다(2026-12-01 대표님 승인 — 녹화 · 시험 · 앱 「지금 화면」 때). 닫았으면 True."""
    if not camera_app_running():
        return False
    try:
        subprocess.run(["taskkill", "/IM", "WindowsCamera.exe", "/F"], capture_output=True, text=True, timeout=15,
                       creationflags=0x08000000)
    except (OSError, subprocess.SubprocessError):
        return False
    time.sleep(1.5)
    if not quiet:
        print("■ 윈도우 카메라 앱이 카메라를 잡고 있어서 닫았어요.")
    return True


def apply_camera_settings(cfg: dict) -> None:
    """camera_settings.json 의 controls(줌 · 초점 · 화이트밸런스 · 깜빡임 …)를 녹화 전에 카메라에 다시 넣는다.
    웹캠은 뽑았다 꽂거나 노트북을 다시 켜면 기본값으로 돌아가기 때문(윈도우 · camera_ctl.ps1 · 2026-11-30)."""
    path, ctl = HERE / "camera_settings.json", HERE / "camera_ctl.ps1"
    if platform.system() != "Windows" or not path.exists() or not ctl.exists() or not cfg.get("camera"):
        return
    try:
        controls = [c for c in json.loads(path.read_text(encoding="utf-8")).get("controls", []) if c]
    except ValueError:
        print("[알림] camera_settings.json 을 읽지 못해 카메라 설정은 그대로 둡니다.")
        return
    if not controls:
        return
    try:
        r = subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(ctl), "set",
                            ";".join(controls), cfg["camera"]], capture_output=True, text=True, timeout=90)
        bad = [ln for ln in (r.stdout or "").splitlines() if ln.startswith("set ") and not ln.endswith("hr 0x0")]
        if r.returncode != 0 or bad:
            print(f"[알림] 카메라 설정 일부가 안 들어갔어요: {(bad or [r.stdout.strip()[:200]])[0]}")
        else:
            print(f"■ 카메라 설정 다시 넣음 ({len(controls)}개: {', '.join(c.split('=')[0].split(':')[1] for c in controls)})")
    except (subprocess.SubprocessError, OSError) as e:
        print(f"[알림] 카메라 설정을 넣지 못했어요: {e}")


# ── 밤 셔터(낮 자동 노출 · 밤 고정 셔터) ─────────────────────────────────
def sun_times(day: dt.date, lat: float, lon: float) -> tuple[dt.datetime, dt.datetime]:
    """그날 해 뜨는 · 지는 시각(한국 시각) — NOAA 간이식(오차 1~2분)."""
    import math
    n = day.timetuple().tm_yday
    g = 2 * math.pi / 365 * (n - 1)
    eqt = 229.18 * (0.000075 + 0.001868 * math.cos(g) - 0.032077 * math.sin(g)
                    - 0.014615 * math.cos(2 * g) - 0.040849 * math.sin(2 * g))
    decl = (0.006918 - 0.399912 * math.cos(g) + 0.070257 * math.sin(g) - 0.006758 * math.cos(2 * g)
            + 0.000907 * math.sin(2 * g) - 0.002697 * math.cos(3 * g) + 0.00148 * math.sin(3 * g))
    la = math.radians(lat)
    x = math.cos(math.radians(90.833)) / (math.cos(la) * math.cos(decl)) - math.tan(la) * math.tan(decl)
    ha = math.degrees(math.acos(max(-1.0, min(1.0, x))))
    base = dt.datetime(day.year, day.month, day.day, tzinfo=dt.timezone.utc)
    rise = base + dt.timedelta(minutes=720 - 4 * (lon + ha) - eqt)
    sset = base + dt.timedelta(minutes=720 - 4 * (lon - ha) - eqt)
    return rise.astimezone(KST), sset.astimezone(KST)


def light_force() -> str:
    try:
        v = LIGHT_FORCE.read_text(encoding="utf-8-sig").strip().split()[0].lower() if LIGHT_FORCE.exists() else ""
    except (OSError, IndexError):
        v = ""
    return v if v in ("day", "night") else ""


def light_info(cfg: dict, now: dt.datetime | None = None) -> dict:
    """지금 낮/밤 · 오늘 해 시각 · 다음에 바뀌는 시각. 밤 셔터를 껐으면 늘 day(자동 노출)."""
    now = (now or dt.datetime.now(KST)).astimezone(KST)
    lat, lon = float(cfg["site_lat"]), float(cfg["site_lon"])
    before, after = dt.timedelta(minutes=int(cfg["night_before_sunrise_min"])), dt.timedelta(minutes=int(cfg["night_after_sunset_min"]))
    rise, sset = sun_times(now.date(), lat, lon)
    day_from, night_from = rise - before, sset + after
    mode = "day" if day_from <= now < night_from else "night"
    nxt = night_from if mode == "day" else (day_from if now < day_from else sun_times(now.date() + dt.timedelta(days=1), lat, lon)[0] - before)
    force = light_force()
    on = bool(cfg.get("night_shutter"))
    if force:
        mode = force
    elif not on:
        mode = "day"
    return {"mode": mode, "on": on, "force": force or None, "sunrise": rise.strftime("%H:%M"), "sunset": sset.strftime("%H:%M"),
            "day_from": day_from.strftime("%H:%M"), "night_from": night_from.strftime("%H:%M"), "next": nxt.strftime("%m-%d %H:%M"),
            "night": f"셔터 {cfg['night_exposure']}(1/{2 ** -int(cfg['night_exposure'])}초) · 게인 {cfg['night_gain']}"}


def camera_set(cfg: dict, spec: str) -> tuple[bool, str]:
    """camera_ctl.ps1 set — 모든 줄이 hr 0x0 이면 True. 윈도우가 아니면 (True, '건너뜀')."""
    ctl = HERE / "camera_ctl.ps1"
    if platform.system() != "Windows" or not ctl.exists() or not cfg.get("camera"):
        return True, "건너뜀(윈도우 아님)"
    try:
        r = subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(ctl), "set", spec, cfg["camera"]],
                           capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=90, creationflags=0x08000000)
    except (subprocess.SubprocessError, OSError) as e:
        return False, f"{type(e).__name__}: {e}"
    lines = [ln.strip() for ln in (r.stdout or "").splitlines() if ln.startswith("set ")]
    bad = [ln for ln in lines if not ln.endswith("hr 0x0")]
    return (r.returncode == 0 and bool(lines) and not bad), " | ".join(lines) or (r.stderr or "").strip()[:200]


def light_spec(cfg: dict, mode: str, how: str) -> str:
    """how: start(녹화 전 — 카메라를 아무도 안 씀) · switch(녹화 중 바뀜) · keep(녹화 중 15분마다 다시).
    자동 노출일 때 카메라는 게인 바꾸기를 무시한다(12-01 밤 확인) → 게인 1은 노출이 수동일 때 넣고 자동으로 돌린다."""
    if mode == "night":
        return f"cc:Exposure=manual:{int(cfg['night_exposure'])};pa:Gain=manual:{int(cfg['night_gain'])}"
    if how == "start":
        return "cc:Exposure=manual:-5;pa:Gain=manual:1;cc:Exposure=auto"
    if how == "switch":
        return "pa:Gain=manual:1;cc:Exposure=auto"   # 밤(수동) → 낮: 밝게 번쩍이지 않게 게인부터
    return "cc:Exposure=auto"


def apply_light(cfg: dict, mode: str, how: str) -> bool:
    ok, out = camera_set(cfg, light_spec(cfg, mode, how))
    label = "밤 셔터" if mode == "night" else "낮(자동 노출)"
    print(f"[{dt.datetime.now(KST):%H:%M:%S}] {'■' if ok else '[알림]'} {label} {how} {'넣음' if ok else '실패'} — {out}", flush=True)
    return ok


def cmd_light(args: argparse.Namespace) -> int:
    cfg = load_config()
    i = light_info(cfg)
    print(f"지금 {'밤 셔터' if i['mode'] == 'night' else '낮(자동 노출)'}{' (시험 고정)' if i['force'] else ''}{'' if i['on'] else ' · 밤 셔터 꺼짐'}")
    print(f"오늘 해 뜸 {i['sunrise']} · 해 짐 {i['sunset']} → 낮 {i['day_from']} ~ 밤 {i['night_from']} · 다음 바뀜 {i['next']}")
    print(f"밤 값: {i['night']}")
    if args.apply:
        return 0 if apply_light(cfg, i["mode"], "switch" if i["mode"] == "day" else "keep") else 1
    return 0


def stop_ffmpeg(proc: subprocess.Popen) -> None:
    """ffmpeg 에 q 를 보내 조각을 마무리하게 한다. 안 끝나면 끈다."""
    if proc.poll() is not None:
        return
    try:
        if proc.stdin:
            proc.stdin.write(b"q\n")
            proc.stdin.flush()
        proc.wait(timeout=20)
        return
    except (OSError, ValueError, subprocess.TimeoutExpired):
        pass
    proc.terminate()
    try:
        proc.wait(timeout=10)
    except subprocess.TimeoutExpired:
        proc.kill()


def until_seconds(until: str | None) -> float | None:
    """--until HH:MM(한국 시각) → 지금부터 남은 초. 이미 지났으면 다음 날 그 시각."""
    if not until:
        return None
    h, m = (int(x) for x in until.split(":"))
    now = dt.datetime.now(KST)
    end = now.replace(hour=h, minute=m, second=0, microsecond=0)
    if end <= now:
        end += dt.timedelta(days=1)
    return (end - now).total_seconds()


def video_chain(cfg: dict, enc: str) -> tuple[list[str], str]:
    """(입력 앞 하드웨어 옵션, 녹화 줄기 필터). denoise: vpp:<0~100> = 그래픽 칩 · hqdn3d[:값] = CPU · 빈칸 = 안 함."""
    dn = str(cfg.get("denoise") or "").strip().lower()
    fmt = "nv12" if enc.endswith("_qsv") else "yuv420p"
    if dn.startswith("vpp") and enc.endswith("_qsv"):
        level = int(dn.split(":")[1]) if ":" in dn else 25
        return ["-init_hw_device", "qsv=hw", "-filter_hw_device", "hw"], f"format=nv12,hwupload=extra_hw_frames=64,vpp_qsv=denoise={level}"
    if dn.startswith("hqdn3d"):
        spec = dn.split(":", 1)[1] if ":" in dn else "1.5:1.5:6:6"
        return [], f"hqdn3d={spec},format={fmt}"
    return [], f"format={fmt}"


def record_args(cfg: dict, enc: str, seconds: float | None = None, motion_log: str | None = None) -> list[str]:
    """녹화 명령 — 조각을 쓸 폴더를 cwd 로 주고 돌린다(SEG_PATTERN 참고).
    motion_log 를 주면 같은 ffmpeg 가 링 가운데 움직임(2초마다 · 320px 흑백 · YDIF)을 그 파일에 바로바로 적는다."""
    q = str(cfg["quality"])
    hw, chain = video_chain(cfg, enc)
    aud = audio_on(cfg)
    cam = camera_input(cfg, with_audio=aud)
    if seconds:   # -t 는 입력 쪽에 — 출력이 둘(조각 · 움직임)이어도 카메라 읽기가 끝나면 같이 끝난다
        i = cam.index("-i")
        cam = cam[:i] + ["-t", str(seconds)] + cam[i:]
    a = ["ffmpeg", "-hide_banner", "-loglevel", "warning", *hw, *cam]
    if not aud:
        a += ["-an"]
    if motion_log:
        det = (f"fps=0.5,scale=320:-2,format=gray,{cfg.get('motion_roi') or DEFAULTS['motion_roi']},signalstats,"
               f"metadata=mode=print:key=lavfi.signalstats.YDIF:file={motion_log}:direct=1")
        a += ["-filter_complex", f"[0:v]split=2[r][d];[r]{chain}[rec];[d]{det}[det]", "-map", "[rec]"]
    else:
        a += ["-map", "0:v:0", "-vf", chain]
    if aud:   # 12-02 소리 — AAC 모노(조각 2분에 약 1.4MB 더)
        a += ["-map", "0:a:0?", "-c:a", "aac", "-b:a", f"{int(cfg.get('audio_kbps') or 96)}k", "-ac", "1"]
    a += [*[x.replace("{q}", q) for x in ENCODERS[enc]], "-g", str(int(cfg["framerate"]) * 2),
          "-f", "segment", "-segment_time", str(int(cfg["segment_minutes"]) * 60), "-segment_atclocktime", "1",
          "-segment_format", "mpegts", "-reset_timestamps", "1", "-strftime", "1", SEG_PATTERN]
    if motion_log:
        a += ["-map", "[det]", "-f", "null", "-"]
    return a


def cmd_record(args: argparse.Namespace) -> int:
    cfg = load_config()
    need_ffmpeg()
    if not cfg.get("camera") and platform.system() == "Windows":
        sys.exit("[멈춤] 카메라가 정해지지 않았어요. setup 을 먼저 해 주세요.")
    cfg, dev_note = resolve_devices(cfg)
    if not cfg.get("camera") and platform.system() == "Windows":
        sys.exit("[멈춤] 카메라가 노트북에 잡히지 않아요. USB 를 다시 꽂아 주세요.")
    if dev_note:
        print(f"[알림] {dev_note}", flush=True)
    raw = dir_of(cfg, "raw_dir")
    raw.mkdir(parents=True, exist_ok=True)
    clean(cfg, quiet=False)
    free_gb = shutil.disk_usage(raw).free / 1e9
    if free_gb < 20:
        print(f"[알림] 남은 디스크 {free_gb:.0f}GB — 하루 5시간이면 약 10GB를 써요.")
    enc = pick_encoder(cfg)
    close_camera_app()
    apply_camera_settings(cfg)
    light = light_info(cfg)
    apply_light(cfg, light["mode"], "start")
    print(f"  낮/밤: 해 뜸 {light['sunrise']} · 해 짐 {light['sunset']} → 밤 셔터 {light['night_from']} ~ {light['day_from']}"
          f"{'' if light['on'] else ' (꺼짐 — 늘 자동 노출)'}")
    seconds = args.seconds if args.seconds else until_seconds(getattr(args, "until", None))
    RECORD_STOP.unlink(missing_ok=True)   # 지난번 멈춤 요청이 남아 있으면 지운다
    end_txt = f" · {(dt.datetime.now(KST) + dt.timedelta(seconds=seconds)):%H:%M}까지" if seconds else ""
    print(f"■ 녹화 시작 — {cfg['video_size']} {cfg['framerate']}fps · {'소리 녹음(' + str(cfg['audio_device'])[:40] + ')' if audio_on(cfg) else '소리 없음'} · {enc} · {cfg['segment_minutes']}분 조각{end_txt} → {raw}", flush=True)
    print("  끝내려면 이 창에서 Ctrl+C 또는 이 폴더에 record_stop 파일 (조각은 그대로 남아요)", flush=True)
    mlog = f"motion-{dt.datetime.now(KST):%Y%m%d-%H%M%S}.log" if cfg.get("motion_log") else None
    if mlog:
        print(f"  움직임 기록: {mlog} (링 가운데 · 2초마다 · 숫자만){' · 빈 조각은 도우미가 지움' if cfg.get('presence_keep_only') else ''}", flush=True)
    rargs = record_args(cfg, enc, seconds, motion_log=mlog)
    if sys.stderr is None or not sys.stderr.isatty():
        rargs.insert(1, "-nostats")   # 도우미가 켠 녹화(record.log)에는 진행 줄을 쌓지 않는다
    proc = subprocess.Popen(rargs, cwd=raw, stdin=subprocess.PIPE)
    if audio_on(cfg):   # 마이크 때문에 바로 꺼지면 소리 없이 한 번 더 — 소리 하나로 하루 영상을 잃지 않게(12-22)
        try:
            quick = proc.wait(timeout=6)
        except subprocess.TimeoutExpired:
            quick = 0
        if quick:
            print("[알림] 소리와 함께는 시작되지 않아 소리 없이 다시 켜요", flush=True)
            cfg = dict(cfg, audio=False)
            rargs = record_args(cfg, enc, seconds, motion_log=mlog)
            if sys.stderr is None or not sys.stderr.isatty():
                rargs.insert(1, "-nostats")
            proc = subprocess.Popen(rargs, cwd=raw, stdin=subprocess.PIPE)
    try:   # 도우미가 앱 상태에 적는다 — 지금 녹화에 소리가 실제로 들어가는지
        RECORD_STATE.write_text(json.dumps({"audio": audio_on(cfg)}), encoding="utf-8")
    except OSError:
        pass
    mode, quarter, checked = light["mode"], None, time.time()
    try:
        while True:
            try:
                proc.wait(timeout=5)
                break
            except subprocess.TimeoutExpired:
                pass
            if RECORD_STOP.exists():
                print(f"[{dt.datetime.now(KST):%H:%M:%S}] ■ 멈춤 요청 — 조각을 마무리하고 끝내요.", flush=True)
                stop_ffmpeg(proc)
                RECORD_STOP.unlink(missing_ok=True)
                break
            if time.time() - checked < LIGHT_CHECK_SEC:
                continue
            checked = time.time()
            try:
                cur = load_config()
                new = light_info(cur)["mode"]
            except (ValueError, OSError, KeyError) as e:
                print(f"[알림] 낮/밤 확인 실패: {e}", flush=True)
                continue
            now = dt.datetime.now(KST)
            q = (now.hour, now.minute // 15)   # 조각 길이와 상관없이 15분마다
            if new != mode:
                apply_light(cur, new, "switch")
                mode, quarter = new, q
            elif new == "night" and q != quarter:
                if quarter is not None:          # 15분 조각마다 밤 값을 다시(카메라 앱 · 재연결로 풀렸을 때 대비)
                    apply_light(cur, "night", "keep")
                quarter = q
        code = proc.returncode if proc.returncode is not None else 0
        print(f"[{dt.datetime.now(KST):%H:%M:%S}] ■ 녹화 끝 (ffmpeg {code})", flush=True)
        return code
    except KeyboardInterrupt:
        stop_ffmpeg(proc)
        print("\n■ 녹화를 멈췄어요.")
        return 0


def cmd_test_camera(args: argparse.Namespace) -> int:
    cfg = load_config()
    need_ffmpeg()
    cfg, _ = resolve_devices(cfg)
    test_dir = HERE / "camera_test"
    test_dir.mkdir(exist_ok=True)
    enc = pick_encoder(cfg)
    close_camera_app()
    apply_camera_settings(cfg)
    print(f"■ 카메라 5초 시험 ({enc}) …")
    r = subprocess.run(record_args(cfg, enc, 5), cwd=test_dir)
    files = sorted(test_dir.glob("*.ts"))
    if r.returncode == 0 and files:
        print(f"✓ 됐어요: {files[-1]} — 열어서 화면이 링 전체를 담는지 보세요.")
        return 0
    print("✗ 녹화가 안 됐어요. setup 에서 카메라 이름 · input_format(mjpeg 를 빈칸으로)을 바꿔 보세요.")
    return 1


# ── 정리 ─────────────────────────────────────────────────────────────
def clean(cfg: dict, quiet: bool = True) -> None:
    today = dt.datetime.now().date()
    raw = dir_of(cfg, "raw_dir")
    n = 0
    if raw.exists():
        for p in raw.iterdir():
            m = SEG_RE.match(p.name) or MOTION_RE.match(p.name)
            if m and (today - dt.datetime.strptime(m.group(1), "%Y%m%d").date()).days >= int(cfg["keep_raw_days"]):
                p.unlink(missing_ok=True)
                n += 1
    out = dir_of(cfg, "out_dir")
    k = 0
    if out.exists():
        for d in out.iterdir():
            try:
                age = (today - dt.date.fromisoformat(d.name)).days
            except ValueError:
                continue
            if d.is_dir() and age >= int(cfg["keep_out_days"]):
                shutil.rmtree(d, ignore_errors=True)
                k += 1
    if not quiet or n or k:
        print(f"■ 정리: {cfg['keep_raw_days']}일 지난 원본 {n}개 · {cfg['keep_out_days']}일 지난 올리기 폴더 {k}개 지움")


def cmd_clean(args: argparse.Namespace) -> int:
    clean(load_config(), quiet=False)
    return 0


# ── 설정 ─────────────────────────────────────────────────────────────
def list_cameras() -> list[str]:
    if platform.system() != "Windows":
        return []
    r = subprocess.run(["ffmpeg", "-hide_banner", "-list_devices", "true", "-f", "dshow", "-i", "dummy"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    names = []
    for line in r.stderr.splitlines():
        m = re.search(r'"([^"]+)"\s*\(video\)', line)
        if m:
            names.append(m.group(1))
    return names


def cmd_setup(args: argparse.Namespace) -> int:
    cfg = load_config()
    need_ffmpeg()
    print("■ 153 링 녹화 노트북 설정")
    tok = input(f"  앱에서 만든 열쇠 (spk_…) [{'있음' if cfg.get('recorder_token') else '없음'}]: ").strip()
    if tok:
        if not tok.startswith("spk_"):
            print("  ✗ 열쇠는 spk_ 로 시작해요. 다시 해 주세요.")
            return 1
        cfg["recorder_token"] = tok
    cams = list_cameras()
    if cams:
        for i, c in enumerate(cams, 1):
            print(f"   {i}) {c}")
        pick = input(f"  카메라 번호 [{cfg.get('camera') or '없음'}]: ").strip()
        if pick.isdigit() and 1 <= int(pick) <= len(cams):
            cfg["camera"] = cams[int(pick) - 1]
    else:
        cam = input(f"  카메라 (윈도우 장치 이름 · 맥 번호 · 리눅스 /dev/video0) [{cfg.get('camera')}]: ").strip()
        if cam:
            cfg["camera"] = cam
    save_config(cfg)
    print(f"✓ 저장: {CONFIG_PATH}")
    if cfg.get("recorder_token"):
        feed, skew = fetch_feed(cfg, dt.datetime.now(KST).date())
        print(f"✓ 서버 연결됨 — 지점 {feed.get('branch_code')} · 오늘 경기 {len(feed.get('matches', []))}개 · 시계 차이 {skew:+.1f}초")
    return 0


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8")  # 윈도우 창에서 한글
        except (ValueError, OSError):
            pass
    ap = argparse.ArgumentParser(description="153 링 녹화 노트북 — 스파링 영상 녹화 · 자르기")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("setup", help="열쇠 · 카메라 정하기").set_defaults(fn=cmd_setup)
    p = sub.add_parser("record", help="계속 녹화(15분 조각)")
    p.add_argument("--seconds", type=float, default=None, help="시험용: 이 초만큼만")
    p.add_argument("--until", default=None, help="HH:MM (한국 시각)까지 녹화하고 끝내기")
    p.set_defaults(fn=cmd_record)
    p = sub.add_parser("light", help="낮/밤(밤 셔터) 보기 · --apply 면 지금 값 넣기")
    p.add_argument("--apply", action="store_true")
    p.set_defaults(fn=cmd_light)
    sub.add_parser("test-camera", help="카메라 5초 시험").set_defaults(fn=cmd_test_camera)
    p = sub.add_parser("cut", help="오늘 경기를 경기 번호 파일로 자르기")
    p.add_argument("--date", help="YYYY-MM-DD (기본: 오늘, 한국 시각)")
    p.add_argument("--force", action="store_true", help="이미 자른 경기도 다시")
    p.add_argument("--open", action="store_true", help="끝나면 올릴 폴더 열기(윈도우)")
    p.add_argument("--dry-run", action="store_true", help="원본은 지우지 않고 보여만")
    p.add_argument("--feed-file", help=argparse.SUPPRESS)
    p.set_defaults(fn=cmd_cut)
    p = sub.add_parser("status", help="오늘 경기 번호 · 시각 보기")
    p.add_argument("--date")
    p.set_defaults(fn=cmd_status)
    sub.add_parser("clean", help="오래된 원본 · 올리기 폴더 지우기").set_defaults(fn=cmd_clean)
    args = ap.parse_args(argv)
    return int(args.fn(args) or 0)


if __name__ == "__main__":
    sys.exit(main())
