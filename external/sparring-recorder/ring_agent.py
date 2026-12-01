"""153 링 카메라 도우미 (ring agent) — 녹화 노트북에 창 없이 켜 두는 작은 프로그램 (2026-12-01).

1단계: 이 폴더의 requests/ 에 들어온 요청(json)을 차례로 처리한다.
  화면 클릭 없이 카메라 점검 · 시험을 돌리기 위해서다(다른 작업 창이 노트북 화면을 쓰는 중이어도 됨).
  요청 예: requests/20261201-142500.json  {"cmd": "snapshot", "args": {"width": 640, "blur": true}}
  허용 명령:
    ping       살아 있는지
    apply      camera_settings.json 을 카메라에 다시 넣기(녹화 시작 때와 같은 길)
    dump       카메라 지금 값(줌 · 초점 · 노출 …)
    snapshot   사진 한 장(기본 640px 흐리게). 녹화 중이면 녹화 파일의 마지막 장면에서 뗀다(녹화 안 끊김)
    clip       10초 영상(720p · 소리 없음). 녹화 중이면 녹화 파일의 마지막 10초에서 뗀다(녹화 안 끊김)
    probe      probe 폴더의 허용된 시험 스크립트 하나(PROBE_OK)
    autostart  {"on": true|false} 노트북을 켤 때 도우미도 켜기(시작 폴더 바로가기)
    restart    새 도우미를 띄우고 지금 도우미는 끈다(프로그램을 고친 뒤)
    sync       앱 연결을 바로 한 번
    record     {"on": true, "until": "23:30"} 녹화 켜기(창 없이 · 출력은 record.log) · {"on": false} 끄기(조각을 마무리하고)
  결과: requests/done/<요청 이름>.result.json (+ 사진 .jpg). 처리한 요청 파일도 requests/done/ 으로 옮긴다.
2단계: 앱 「링 카메라」 카드(대표님 승인 12-01 「다음가자」) — 4초마다 서버(ringcam_agent_sync)에 상태를 적고
  「지금 화면」 요청을 가져가 선명한 1280px 사진을 올린다(ringcam_agent_snapshot). 노트북에는 그 사진을 남기지 않는다.
  열쇠 = config.json 의 recorder_token(녹화 노트북 열쇠). 없으면 앱 연결은 쉰다.
  카메라를 윈도우 카메라 앱이 잡고 있으면 닫고 다시 찍는다(대표님 승인).
3단계(1.2 · 12-01 대표님 「추천대로 하자」): 앱 「10초 영상 보기」 요청도 가져가 720p mp4(소리 없음 · faststart)를
  Edge Function ring-clip 에 올린다(같은 열쇠). 서버 저장소에는 지점마다 최신 1개만 · 하루 뒤 지움. 노트북에는 남기지 않는다.
  카메라 앱을 닫았으면 camera_settings.json 을 다시 넣고 찍는다(카메라 앱이 초점 · 화이트밸런스를 자동으로 돌려놓아서).
4단계(1.3 · 12-01 대표님 ③ 「다음가자」): 1분마다 서버 경기 목록(sparvid_recorder_feed_v2)을 보고 촬영 동의 · 끝난 경기를
  match_upload.py 로 창 없이 낮은 우선순위로 넘긴다 → 자르기 · 720p · 포스터 → Edge sparvid-recorder → 회원 「내 영상」(30일).
  한 번에 한 경기 · 실패하면 10분 뒤 다시(3번까지) · 결과는 agent.log 와 앱 카드 상태(info.auto).
5단계(1.4 · 12-01 대표님 「밤셔터 만들어」): 녹화 켜기/끄기(record) · 앱 카드 상태에 낮/밤(info.light) · 원본 용량(raw_gb).
  밤 셔터 자체는 녹화 프로그램(sparring_recorder.py)이 한다 — 해 진 뒤 30분 ~ 해 뜨기 30분 전 1/128초 · 게인 5.

켜기: 5_agent.bat (창 없이 뜸 · 한 번에 하나만 — 127.0.0.1:47153 자리 잡기 · --wait 면 자리가 빌 때까지 2분 기다림)
끄기: 이 폴더에 agent_stop 파일을 만들면 몇 초 안에 꺼진다(또는 작업 관리자에서 pythonw).
살아 있는지: agent_status.json(10초마다 갱신) · 기록: agent.log
"""
from __future__ import annotations

import base64
import datetime as dt
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import sparring_recorder as sr  # noqa: E402
import match_upload as mu  # noqa: E402  1.3 경기 영상 자동 올리기

VERSION = "1.4 · 2026-12-01"
PORT = 47153
REQ = HERE / "requests"
DONE = REQ / "done"
STATUS = HERE / "agent_status.json"
LOGF = HERE / "agent.log"
RECLOG = HERE / "record.log"   # 1.4 도우미가 켠 녹화 프로그램의 출력
STOP = HERE / "agent_stop"
PROBE_OK = {"cam_zoomfix.py", "cam_shutter.py", "cam_zoom.py", "cam_refresh.py", "cam_view.py", "cam_tune.py", "check_apply.py"}
WIN = sys.platform == "win32"
NO_WINDOW = 0x08000000 if WIN else 0  # CREATE_NO_WINDOW — 손자 프로세스(powershell · ffmpeg)도 숨은 콘솔을 물려받아 창이 번쩍이지 않음
SYNC_EVERY = 4        # 앱 「지금 화면」 요청을 가져가는 간격(초)
DETAIL_EVERY = 30     # 디스크 · 카메라 앱 확인
DUMP_EVERY = 600      # 카메라 값(줌 · 초점 · 노출) 읽기 — 녹화 중엔 건너뜀
CLOUD_WIDTH = 1280    # 앱으로 보내는 사진 폭(선명)
CLIP_SECONDS = 10     # 앱 「10초 영상」 길이
CLIP_HEIGHT = 720     # 앱으로 보내는 영상 높이(휴대폰에서 부드럽게 · 10초 약 2~4MB)
AUTO_EVERY = 60       # 경기 영상 자동 올리기(1.3) — 서버 경기 목록을 보는 간격(초)
AUTO_LIMIT = 30 * 60  # 한 경기 자르기 · 720p · 올리기가 이보다 오래 걸리면 멈춘다

STATE: dict = {"started": None, "busy": None, "last": None, "done": 0, "restart": False}
AUTO: dict = {"proc": None, "code": None, "started": 0.0, "last": 0.0, "result": None, "uploaded": 0, "err": None}
CLOUD: dict = {"next": 0.0, "fails": 0, "err": None, "branch": None, "last_ok": None, "warned": False}
DETAIL: dict = {"at": 0.0, "data": {}}
CAMVALS: dict = {"at": 0.0, "data": {}}


def now() -> str:
    return dt.datetime.now(sr.KST).strftime("%Y-%m-%d %H:%M:%S")


def log(msg: str) -> None:
    try:
        if LOGF.exists() and LOGF.stat().st_size > 1_000_000:
            LOGF.write_text(LOGF.read_text(encoding="utf-8", errors="replace")[-300_000:], encoding="utf-8")
        with LOGF.open("a", encoding="utf-8") as f:
            f.write(f"{now()} {msg}\n")
    except OSError:
        pass


def write_status() -> None:
    data = {"agent": VERSION, "pid": os.getpid(), "started": STATE["started"], "now": now(),
            "busy": STATE["busy"], "done": STATE["done"], "last": STATE["last"],
            "cloud": {"branch": CLOUD["branch"], "last_ok": CLOUD["last_ok"], "error": CLOUD["err"]}}
    try:
        tmp = STATUS.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(tmp, STATUS)
    except OSError:
        pass


def console_python() -> str:
    """pythonw 로 떠 있어도 자식은 python.exe(콘솔용)로 — 숨은 콘솔을 손자에게 물려주려고."""
    exe = Path(sys.executable)
    if exe.name.lower() == "pythonw.exe" and exe.with_name("python.exe").exists():
        return str(exe.with_name("python.exe"))
    return sys.executable


def windowless_python() -> str:
    exe = Path(sys.executable)
    if exe.name.lower() == "python.exe" and exe.with_name("pythonw.exe").exists():
        return str(exe.with_name("pythonw.exe"))
    return sys.executable


def run(args: list[str], timeout: int, cwd: Path = HERE) -> subprocess.CompletedProcess:
    env = dict(os.environ, PYTHONUTF8="1", PYTHONIOENCODING="utf-8")
    return subprocess.run(args, cwd=str(cwd), capture_output=True, text=True, encoding="utf-8", errors="replace",
                          timeout=timeout, env=env, creationflags=NO_WINDOW)


def tail(s: str, n: int = 3000) -> str:
    s = s or ""
    return s if len(s) <= n else "…" + s[-n:]


# ── 카메라 · 녹화 상태 ────────────────────────────────────────────────
def newest_raw(cfg: dict) -> Path | None:
    raw = sr.dir_of(cfg, "raw_dir")
    if not raw.exists():
        return None
    best, best_t = None, 0.0
    for p in raw.rglob("*.ts"):
        try:
            t = p.stat().st_mtime
        except OSError:
            continue
        if t > best_t:
            best, best_t = p, t
    return best


def recording(cfg: dict) -> tuple[bool, Path | None]:
    f = newest_raw(cfg)
    try:
        return (bool(f and time.time() - f.stat().st_mtime < 30), f)
    except OSError:
        return (False, None)


def camera_values() -> dict:
    try:
        r = run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(HERE / "camera_ctl.ps1"), "dump"], timeout=60)
    except (subprocess.SubprocessError, OSError) as e:
        return {"error": f"카메라 값을 못 읽었어요: {type(e).__name__}"}
    out: dict = {}
    for key, name in (("zoom", "cc Zoom"), ("focus", "cc Focus"), ("exposure", "cc Exposure"), ("wb", "pa WhiteBalance"), ("gain", "pa Gain")):
        m = re.search(rf"^{re.escape(name)}:.*\| now (.*)$", r.stdout or "", re.M)
        if m:
            out[key] = m.group(1).strip()
    if not out:
        out["error"] = tail((r.stdout or r.stderr or "").strip(), 120)
    return out


def status_payload(cfg: dict) -> dict:
    rec, f = recording(cfg)
    t = time.time()
    if t - DETAIL["at"] > DETAIL_EVERY:
        d: dict = {}
        try:
            base = sr.dir_of(cfg, "raw_dir")
            d["disk_free_gb"] = round(shutil.disk_usage(base if base.exists() else HERE).free / 1e9, 1)
            files = list(base.glob("*.ts")) if base.exists() else []
            d["raw_files"] = len(files)
            d["raw_gb"] = round(sum(x.stat().st_size for x in files) / 1e9, 1)
        except OSError:
            pass
        try:
            li = sr.light_info(cfg)
            d["light"] = {k: li[k] for k in ("mode", "on", "force", "sunrise", "sunset", "night_from", "day_from", "next")}
        except Exception as e:  # 상태 보내기는 멈추지 않는다
            d["light"] = {"error": repr(e)[:120]}
        d["camera_app_open"] = sr.camera_app_running()
        DETAIL.update(at=t, data=d)
    if not rec and t - CAMVALS["at"] > DUMP_EVERY:
        CAMVALS.update(at=t, data=camera_values())
    p = {"agent": VERSION, "recording": rec, **DETAIL["data"], "camera": CAMVALS["data"], "agent_started": STATE["started"], "pc_time": now()}
    if f is not None:
        try:
            p["segment"] = f.name
            p["segment_age_s"] = int(t - f.stat().st_mtime)
            p["segment_mb"] = round(f.stat().st_size / 1e6, 1)
        except OSError:
            pass
    if CLOUD["err"]:
        p["last_error"] = str(CLOUD["err"])[:200]
    p["auto"] = {"running": AUTO["code"], "uploaded_today": AUTO["uploaded"], "last": AUTO["result"], "error": AUTO["err"]}
    return p


def auto_tick(cfg: dict) -> None:
    """경기 영상 자동 올리기(1.3) — 1분마다 서버 목록 → 올릴 경기가 있으면 match_upload.py 를 창 없이 · 낮은 우선순위로"""
    p = AUTO["proc"]
    if p is not None:
        if p.poll() is None:
            if time.time() - AUTO["started"] > AUTO_LIMIT:
                p.kill()
                log(f"auto {AUTO['code']} 너무 오래 걸려 멈춤")
            return
        out = p.stdout.read() if p.stdout else ""
        lines = [x for x in (out or "").splitlines() if x.strip().startswith("{")]
        try:
            res = json.loads(lines[-1]) if lines else {"ok": False, "error": tail(out, 200)}
        except ValueError:
            res = {"ok": False, "error": tail(out, 200)}
        for r in res.get("results") or []:
            if r.get("status") == "uploaded":
                AUTO["uploaded"] += 1
        last = (res.get("results") or [{}])[-1] if res.get("results") else {"status": "error", "text": res.get("error")}
        AUTO.update(proc=None, result={"code": AUTO["code"], "status": last.get("status"), "text": last.get("text"), "at": now()})
        log(f"auto {AUTO['code']} {json.dumps(res, ensure_ascii=False)[:500]}")
        AUTO["code"] = None
        write_status()
    if time.time() - AUTO["last"] < AUTO_EVERY or not cfg.get("recorder_token"):
        return
    AUTO["last"] = time.time()
    today = dt.datetime.now(sr.KST)
    if AUTO.get("day") != today.date():
        AUTO.update(day=today.date(), uploaded=0)
    days = [today.date()] + ([today.date() - dt.timedelta(days=1)] if today.hour < 3 else [])
    st = mu.load_state(cfg)
    now_utc = dt.datetime.now(dt.timezone.utc)
    for day in days:
        try:
            feed = rpc(cfg, "sparvid_recorder_feed_v2", {"_token": cfg["recorder_token"], "_date": day.isoformat()})
            AUTO["err"] = None
        except Exception as e:  # 인터넷 · 서버 — 다음 1분에 다시
            AUTO["err"] = str(e)[:200]
            return
        todo = mu.ready_matches(feed or {}, st, now_utc, cfg)
        if not todo:
            continue
        code = todo[0]["code"]
        flags = NO_WINDOW | (0x00004000 if WIN else 0)  # BELOW_NORMAL_PRIORITY_CLASS — 녹화를 방해하지 않게
        AUTO.update(code=code, started=time.time())
        AUTO["proc"] = subprocess.Popen(
            [console_python(), str(HERE / "match_upload.py"), "--date", day.isoformat(), "--code", code],
            cwd=str(HERE), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8",
            errors="replace", creationflags=flags)
        log(f"auto {code} 시작 ({len(todo)}개 기다림)")
        write_status()
        return


def cmd_snapshot(cfg: dict, a: dict, out: Path) -> dict:
    width = max(160, min(1920, int(a.get("width", 640))))
    blur = bool(a.get("blur", True))
    q = max(2, min(10, int(a.get("q", 4))))
    vf = f"scale={width}:-2" + (",boxblur=4:1" if blur else "")
    note = ""
    for attempt in (1, 2):
        rec, f = recording(cfg)
        if rec and f is not None:
            args = ["ffmpeg", "-hide_banner", "-y", "-sseof", "-3", "-i", str(f), "-frames:v", "1", "-vf", vf, "-q:v", str(q), str(out)]
            src = "녹화 파일"
        else:
            args = ["ffmpeg", "-hide_banner", "-y", "-f", "dshow", "-rtbufsize", "256M", "-video_size", cfg["video_size"],
                    "-framerate", str(cfg["framerate"]), "-vcodec", cfg.get("input_format", "mjpeg"), "-t", "1.6",
                    "-i", f"video={cfg['camera']}", "-vf", f"select='eq(n\\,60)',{vf}", "-frames:v", "1", "-q:v", str(q), str(out)]
            src = "카메라"
        if out.exists():
            out.unlink()
        r = run(args, timeout=60)
        ok = out.exists() and out.stat().st_size > 0
        if ok:
            break
        busy = "Could not run graph" in (r.stderr or "") or "I/O error" in (r.stderr or "")
        if attempt == 1 and busy and src == "카메라":
            freed = free_camera()
            if freed:
                note = freed
                continue
        text = f"{src}에서 사진을 못 뗐어요"
        if busy:
            text += " · 카메라를 다른 프로그램이 쓰는 중이에요"
        return {"ok": False, "text": text, "log": tail(r.stderr, 1200)}
    text = f"{src} · {width}px · {'흐리게' if blur else '선명'}" + (f" · {note}" if note else "")
    return {"ok": True, "text": text, "file": out.name, "source": src, "note": note or None}


def free_camera() -> str:
    """윈도우 카메라 앱이 카메라를 잡고 있으면 닫고 camera_settings.json 을 다시 넣는다(1.2).
    카메라 앱은 열 때 초점 · 화이트밸런스를 자동으로 돌려놓기 때문(12-01 확인). 닫았으면 안내 글 · 아니면 빈 글."""
    if not sr.close_camera_app(quiet=True):
        return ""
    try:
        r = run([console_python(), "-c", "import sparring_recorder as sr; sr.apply_camera_settings(sr.load_config())"], timeout=120)
        return "카메라 앱을 닫고 설정을 다시 넣었어요" if r.returncode == 0 else "카메라 앱을 닫았어요"
    except (subprocess.SubprocessError, OSError):
        return "카메라 앱을 닫았어요"


def segment_started(f: Path) -> dt.datetime | None:
    """녹화 조각 이름(20261201-163000.ts) → 시작 시각(노트북 시계)"""
    try:
        return dt.datetime.strptime(f.stem, "%Y%m%d-%H%M%S")
    except ValueError:
        return None


def media_seconds(path: Path) -> float | None:
    try:
        r = run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(path)], timeout=30)
        return round(float((r.stdout or "").strip()), 1)
    except (subprocess.SubprocessError, OSError, ValueError):
        return None


def clip_size(cfg: dict, height: int) -> tuple[int, int]:
    """카메라 비율 그대로 높이만 줄인 크기(짝수) — 1920x1080 → 1280x720"""
    try:
        w, h = (int(x) for x in str(cfg.get("video_size", "1920x1080")).lower().split("x"))
        return (int(round(w * height / h / 2)) * 2, height)
    except (ValueError, ZeroDivisionError):
        return (1280, 720)


def cmd_clip(cfg: dict, a: dict, out: Path) -> dict:
    """10초 영상(1.2) — 녹화 중이면 녹화 파일의 마지막 10초(녹화 안 끊김) · 아니면 카메라 11초(앞 1초는 버림).
    720p H.264 · 소리 없음 · faststart(휴대폰에서 바로 재생)."""
    secs = max(3, min(30, int(a.get("seconds", CLIP_SECONDS))))
    width, height = clip_size(cfg, max(360, min(1080, int(a.get("height", CLIP_HEIGHT)))))
    enc = ["-vf", f"scale={width}:{height}", "-c:v", "libx264", "-preset", "veryfast", "-crf", "26",
           "-maxrate", "3M", "-bufsize", "6M", "-pix_fmt", "yuv420p", "-profile:v", "main", "-r", "30", "-g", "60",
           "-movflags", "+faststart", "-an"]
    note = ""
    for attempt in (1, 2):
        rec, f = recording(cfg)
        if rec and f is not None:
            st = segment_started(f)
            if st is not None:
                have = (dt.datetime.now() - st).total_seconds()
                if 0 <= have < secs + 3.5:  # 15분 조각이 막 바뀐 때 — 13초가 쌓일 때까지 기다린다
                    time.sleep(secs + 3.5 - have)
            # -sseof 만으로 자르면 첫 장면 시각이 1초 밀려 9초가 될 때가 있다(12-01 시험) → 3초 앞에서 열고 1초 버린 뒤 10초
            args = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-sseof", str(-(secs + 3)), "-i", str(f),
                    "-ss", "1", "-t", str(secs), *enc, str(out)]
            src = "녹화 파일"
        else:
            args = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *sr.camera_input(cfg),
                    "-ss", "1", "-t", str(secs), *enc, str(out)]
            src = "카메라"
        if out.exists():
            out.unlink()
        r = run(args, timeout=secs + 90)
        if out.exists() and out.stat().st_size > 1000:
            break
        busy = "Could not run graph" in (r.stderr or "") or "I/O error" in (r.stderr or "")
        if attempt == 1 and busy and src == "카메라":
            freed = free_camera()
            if freed:
                note = freed
                continue
        text = f"{src}에서 영상을 만들지 못했어요"
        if busy:
            text += " · 카메라를 다른 프로그램이 쓰는 중이에요"
        return {"ok": False, "text": text, "log": tail(r.stderr, 1200)}
    size = out.stat().st_size
    dur = media_seconds(out) or float(secs)
    text = f"{src} · {dur}초 · {width}×{height} · {round(size / 1e6, 1)}MB" + (f" · {note}" if note else "")
    return {"ok": True, "text": text, "file": out.name, "source": src, "seconds": dur, "width": width, "height": height,
            "bytes": size, "note": note or None}


# ── 앱 연결(서버 함수 · 녹화 노트북 열쇠) ─────────────────────────────────
def rpc(cfg: dict, name: str, body: dict, timeout: int = 25):
    url = cfg["supabase_url"].rstrip("/") + "/rest/v1/rpc/" + name
    req = urllib.request.Request(url, data=json.dumps(body, ensure_ascii=False).encode("utf-8"), method="POST",
                                 headers={"apikey": cfg["publishable_key"], "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read().decode("utf-8")
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        msg = e.read().decode("utf-8", "replace")
        try:
            msg = json.loads(msg).get("message", msg)
        except (ValueError, AttributeError):
            pass
        raise RuntimeError(f"서버 {e.code}: {str(msg)[:200]}") from None
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        raise RuntimeError(f"연결 안 됨: {getattr(e, 'reason', e)}") from None


def handle_cloud_request(cfg: dict, req: dict) -> None:
    rid = req.get("id")
    tok = cfg["recorder_token"]
    out = DONE / f"cloud-{rid}.jpg"
    t0 = time.time()
    STATE["busy"] = f"app-{rid}"
    write_status()
    try:
        res = cmd_snapshot(cfg, {"width": CLOUD_WIDTH, "blur": False, "q": 5}, out)
        if res.get("ok"):
            b64 = base64.b64encode(out.read_bytes()).decode("ascii")
            rpc(cfg, "ringcam_agent_snapshot", {"_token": tok, "_request_id": rid, "_ok": True, "_jpeg_b64": b64,
                                                "_source": res.get("source"), "_width": CLOUD_WIDTH, "_note": res.get("note")}, timeout=60)
        else:
            rpc(cfg, "ringcam_agent_snapshot", {"_token": tok, "_request_id": rid, "_ok": False, "_note": str(res.get("text"))[:280]})
        log(f"app-{rid} snapshot ok={res.get('ok')} {round(time.time() - t0, 1)}s · {res.get('text')}")
    except Exception as e:
        log(f"app-{rid} snapshot 오류 {e!r}")
    finally:
        try:
            if out.exists():
                out.unlink()          # 선명한 사진은 노트북에 남기지 않는다
        except OSError:
            pass
        STATE.update(busy=None, last={"id": f"app-{rid}", "cmd": "app snapshot", "at": now()})
        write_status()


def upload_clip(cfg: dict, rid, res: dict, path: Path) -> dict:
    """10초 영상 → Edge Function ring-clip (열쇠는 머리글 x-recorder-token · 몸통 = mp4)"""
    q = urllib.parse.urlencode({"request_id": rid, "seconds": res.get("seconds") or CLIP_SECONDS, "source": res.get("source") or "",
                                "width": res.get("width") or "", "height": res.get("height") or ""})
    url = cfg["supabase_url"].rstrip("/") + "/functions/v1/ring-clip?" + q
    req = urllib.request.Request(url, data=path.read_bytes(), method="POST",
                                 headers={"apikey": cfg["publishable_key"], "x-recorder-token": cfg["recorder_token"],
                                          "Content-Type": "video/mp4"})
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            raw = r.read().decode("utf-8")
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        msg = e.read().decode("utf-8", "replace")
        try:
            body = json.loads(msg)
            msg = body.get("message") or body.get("code") or msg
        except (ValueError, AttributeError):
            pass
        raise RuntimeError(f"올리기 {e.code}: {str(msg)[:200]}") from None
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        raise RuntimeError(f"올리기 연결 안 됨: {getattr(e, 'reason', e)}") from None


def handle_cloud_clip(cfg: dict, req: dict) -> None:
    rid = req.get("id")
    tok = cfg["recorder_token"]
    out = DONE / f"cloud-{rid}.mp4"
    t0 = time.time()
    STATE["busy"] = f"app-clip-{rid}"
    write_status()
    fail_note = ""
    try:
        res = cmd_clip(cfg, {"seconds": CLIP_SECONDS, "height": CLIP_HEIGHT}, out)
        if res.get("ok"):
            up = upload_clip(cfg, rid, res, out)
            if not up.get("ok"):
                fail_note = "영상을 올리지 못했어요 · 잠시 뒤 다시 눌러 주세요"
            log(f"app-{rid} clip ok={bool(up.get('ok'))} {round(time.time() - t0, 1)}s · {res.get('text')} · {up.get('path') or up}")
        else:
            fail_note = str(res.get("text"))[:280]
            log(f"app-{rid} clip ok=False {round(time.time() - t0, 1)}s · {res.get('text')} · {tail(str(res.get('log')), 300)}")
    except Exception as e:
        fail_note = "영상을 올리지 못했어요 · 잠시 뒤 다시 눌러 주세요"
        log(f"app-{rid} clip 오류 {e!r}")
    finally:
        if fail_note:
            try:
                rpc(cfg, "ringcam_agent_snapshot", {"_token": tok, "_request_id": rid, "_ok": False, "_note": fail_note})
            except Exception as e:
                log(f"app-{rid} clip 실패 알리기 오류 {e!r}")
        try:
            if out.exists():
                out.unlink()          # 영상은 노트북에 남기지 않는다(서버에 지점마다 최신 1개 · 하루 뒤 지움)
        except OSError:
            pass
        STATE.update(busy=None, last={"id": f"app-{rid}", "cmd": "app clip", "at": now()})
        write_status()


def cloud_tick(cfg: dict, force: bool = False) -> None:
    if not cfg.get("recorder_token"):
        if not CLOUD["warned"]:
            log("녹화 노트북 열쇠(recorder_token)가 없어 앱 연결은 쉼")
            CLOUD["warned"] = True
        return
    t = time.time()
    if not force and t < CLOUD["next"]:
        return
    try:
        r = rpc(cfg, "ringcam_agent_sync", {"_token": cfg["recorder_token"], "_status": status_payload(cfg)}) or {}
        if CLOUD["fails"] or CLOUD["err"]:
            log(f"앱 연결 다시 됨 · {r.get('branch')}")
        CLOUD.update(fails=0, err=None, branch=r.get("branch"), last_ok=now(), next=time.time() + SYNC_EVERY)
        for q in r.get("requests") or []:
            if q.get("kind") == "snapshot":
                handle_cloud_request(cfg, q)
            elif q.get("kind") == "clip":
                handle_cloud_clip(cfg, q)
    except Exception as e:
        CLOUD["fails"] += 1
        CLOUD["err"] = str(e)[:200]
        CLOUD["next"] = time.time() + min(120, SYNC_EVERY * 2 ** min(CLOUD["fails"], 5))
        if CLOUD["fails"] in (1, 5) or CLOUD["fails"] % 30 == 0:
            log(f"앱 연결 실패 {CLOUD['fails']}번째 · {e}")


# ── 자동 켜기 · 다시 켜기 ─────────────────────────────────────────────
def startup_link() -> Path:
    return Path(os.environ.get("APPDATA", "")) / "Microsoft" / "Windows" / "Start Menu" / "Programs" / "Startup" / "153 링 카메라 도우미.lnk"


def cmd_autostart(on: bool) -> dict:
    if not WIN:
        return {"ok": False, "text": "윈도우에서만 돼요"}
    lnk = startup_link()
    if not on:
        if lnk.exists():
            lnk.unlink()
        return {"ok": not lnk.exists(), "text": "자동 켜기를 껐어요"}
    ps = DONE / "_make_startup_link.ps1"
    script = (
        "$ws = New-Object -ComObject WScript.Shell\n"
        f"$s = $ws.CreateShortcut('{lnk}')\n"
        f"$s.TargetPath = '{windowless_python()}'\n"
        f"$s.Arguments = '\"{HERE / 'ring_agent.py'}\" --wait'\n"
        f"$s.WorkingDirectory = '{HERE}'\n"
        "$s.Description = '153 ring camera helper (sparring recorder laptop)'\n"
        "$s.Save()\n"
    )
    ps.write_text(script, encoding="utf-8-sig")
    r = run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(ps)], timeout=60)
    ok = lnk.exists()
    return {"ok": ok, "text": f"자동 켜기 {'켰어요' if ok else '실패'} · {lnk}", "log": tail(r.stderr, 800)}


def cmd_record_ctl(cfg: dict, a: dict) -> dict:
    """녹화 켜기/끄기(1.4). 켜기 = sparring_recorder.py record 를 창 없이(숨은 콘솔 · ffmpeg 창도 안 뜸) · 출력은 record.log.
    끄기 = record_stop 파일 → 녹화 프로그램이 ffmpeg 에 q 를 보내 조각을 마무리하고 끝낸다."""
    rec, f = recording(cfg)
    if not a.get("on", True):
        if not rec:
            return {"ok": True, "text": "녹화가 이미 꺼져 있어요"}
        sr.RECORD_STOP.write_text(now(), encoding="utf-8")
        for _ in range(40):
            time.sleep(1)
            if not sr.RECORD_STOP.exists():
                break
        done = not sr.RECORD_STOP.exists()
        return {"ok": done, "text": "녹화를 멈췄어요(조각 마무리)" if done else "멈춤 요청을 넣었는데 아직 녹화 중이에요", "log": tail(read_tail(RECLOG), 1200)}
    if rec:
        return {"ok": True, "text": f"이미 녹화 중이에요 · {f.name if f else ''}"}
    until = str(a.get("until") or "").strip()
    if until and not re.fullmatch(r"\d{1,2}:\d{2}", until):
        return {"ok": False, "text": f"until 은 HH:MM 이어야 해요: {until!r}"}
    try:
        if RECLOG.exists() and RECLOG.stat().st_size > 2_000_000:
            RECLOG.write_text(RECLOG.read_text(encoding="utf-8", errors="replace")[-300_000:], encoding="utf-8")
    except OSError:
        pass
    args = [console_python(), str(HERE / "sparring_recorder.py"), "record"] + (["--until", until] if until else [])
    env = dict(os.environ, PYTHONUTF8="1", PYTHONIOENCODING="utf-8")
    with RECLOG.open("a", encoding="utf-8") as lf:
        lf.write(f"\n===== {now()} 녹화 켜기 · 도우미 {VERSION}{' · ' + until + '까지' if until else ''}\n")
        lf.flush()
        subprocess.Popen(args, cwd=str(HERE), stdout=lf, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, env=env,
                         creationflags=NO_WINDOW | (0x00000200 if WIN else 0), close_fds=True)
    for _ in range(30):
        time.sleep(1)
        rec, f = recording(cfg)
        if rec:
            break
    return {"ok": rec, "text": f"녹화를 켰어요 · {f.name}" if rec and f else "녹화가 아직 시작되지 않았어요 — record.log 를 보세요",
            "log": tail(read_tail(RECLOG), 1500)}


def read_tail(p: Path, n: int = 4000) -> str:
    try:
        return p.read_text(encoding="utf-8", errors="replace")[-n:] if p.exists() else ""
    except OSError:
        return ""


def cmd_restart() -> dict:
    flags = (0x00000008 | 0x00000200) if WIN else 0   # DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP
    subprocess.Popen([windowless_python(), str(HERE / "ring_agent.py"), "--wait"], cwd=str(HERE), creationflags=flags, close_fds=True)
    STATE["restart"] = True
    return {"ok": True, "text": "새 도우미를 띄웠어요 · 지금 도우미는 곧 꺼져요"}


# ── 요청 처리 ────────────────────────────────────────────────────────
def handle(req: dict, rid: str) -> dict:
    cmd = str(req.get("cmd", "")).strip()
    a = req.get("args") or {}
    cfg = sr.load_config()
    py = console_python()
    if cmd == "ping":
        return {"ok": True, "text": f"도우미 {VERSION} · pid {os.getpid()} · 켜진 때 {STATE['started']} · 앱 {CLOUD['branch'] or '연결 전'}"}
    if cmd == "apply":
        r = run([py, "-c", "import sparring_recorder as sr; sr.apply_camera_settings(sr.load_config())"], timeout=120)
        return {"ok": r.returncode == 0, "text": tail(r.stdout.strip() or r.stderr.strip(), 2000)}
    if cmd == "dump":
        r = run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(HERE / "camera_ctl.ps1"), "dump"], timeout=90)
        return {"ok": r.returncode == 0, "text": tail(r.stdout, 4000)}
    if cmd == "snapshot":
        return cmd_snapshot(cfg, a, DONE / f"{rid}.jpg")
    if cmd == "clip":
        return cmd_clip(cfg, a, DONE / f"{rid}.mp4")
    if cmd == "probe":
        script = str(a.get("script", ""))
        if script not in PROBE_OK or not (HERE / "probe" / script).exists():
            return {"ok": False, "text": f"허용되지 않았거나 없는 시험: {script!r}"}
        rec, _ = recording(cfg)
        if rec and not a.get("force"):
            return {"ok": False, "text": "녹화 중이라 카메라 시험은 미뤘어요(force 로 강제 가능)."}
        closed = sr.close_camera_app(quiet=True)
        timeout = max(30, min(1800, int(a.get("timeout", 900))))
        r = run([py, str(HERE / "probe" / script), *[str(x) for x in a.get("args", [])]], timeout=timeout, cwd=HERE / "probe")
        return {"ok": r.returncode == 0, "text": ("(카메라 앱을 닫았어요)\n" if closed else "") + tail(r.stdout, 4000), "log": tail(r.stderr, 1500)}
    if cmd == "autostart":
        return cmd_autostart(bool(a.get("on", True)))
    if cmd == "record":
        return cmd_record_ctl(cfg, a)
    if cmd == "restart":
        return cmd_restart()
    if cmd == "sync":
        cloud_tick(cfg, force=True)
        return {"ok": CLOUD["err"] is None, "text": f"앱 연결 {CLOUD['branch'] or '-'} · 마지막 성공 {CLOUD['last_ok']} · 오류 {CLOUD['err']}"}
    return {"ok": False, "text": f"모르는 명령: {cmd!r}"}


def process_requests() -> None:
    REQ.mkdir(exist_ok=True)
    DONE.mkdir(exist_ok=True)
    for p in sorted(REQ.glob("*.json")):
        try:
            if time.time() - p.stat().st_mtime < 1.5:      # 아직 쓰는 중일 수 있음
                continue
        except OSError:
            continue
        rid = p.stem
        bad = ""
        try:
            req = json.loads(p.read_text(encoding="utf-8-sig"))
        except (ValueError, OSError) as e:
            req, bad = None, repr(e)
        STATE["busy"] = rid
        write_status()
        t0 = time.time()
        if req is None:
            res = {"ok": False, "text": f"요청을 읽지 못함: {bad}"}
        else:
            try:
                res = handle(req, rid)
            except subprocess.TimeoutExpired:
                res = {"ok": False, "text": "시간 초과"}
            except Exception as e:  # 도우미는 멈추지 않는다
                res = {"ok": False, "text": f"오류 {e!r}", "log": tail(traceback.format_exc(), 1500)}
        res.update({"id": rid, "cmd": (req or {}).get("cmd"), "started": dt.datetime.fromtimestamp(t0, sr.KST).strftime("%H:%M:%S"),
                    "seconds": round(time.time() - t0, 1), "agent": VERSION})
        (DONE / f"{rid}.result.json").write_text(json.dumps(res, ensure_ascii=False, indent=2), encoding="utf-8")
        try:
            os.replace(p, DONE / p.name)
        except OSError:
            pass
        STATE.update(busy=None, last={"id": rid, "cmd": res.get("cmd"), "ok": res.get("ok"), "at": now()}, done=STATE["done"] + 1)
        log(f"{rid} {res.get('cmd')} ok={res.get('ok')} {res.get('seconds')}s · {str(res.get('text', ''))[:160]!r}")
        write_status()
        if STATE["restart"]:
            return


def take_port(wait: bool) -> socket.socket | None:
    deadline = time.time() + (120 if wait else 0)
    while True:
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        try:
            s.bind(("127.0.0.1", PORT))
            return s
        except OSError:
            s.close()
            if time.time() >= deadline:
                return None
            time.sleep(2)


def main() -> int:
    once = "--once" in sys.argv
    lock = take_port("--wait" in sys.argv)
    if lock is None:
        log("이미 켜져 있어서 이번 실행은 끝냄")
        return 0
    STATE["started"] = now()
    log(f"켜짐 {VERSION} · pid {os.getpid()} · {sys.executable}")
    last_status = 0.0
    while True:
        if STOP.exists():
            log("agent_stop 파일을 보고 꺼짐")
            try:
                DONE.mkdir(parents=True, exist_ok=True)
                os.replace(STOP, DONE / f"agent_stop.{dt.datetime.now(sr.KST).strftime('%Y%m%d-%H%M%S')}")
            except OSError:
                pass
            STATE["busy"] = "stopped"
            write_status()
            return 0
        try:
            process_requests()
        except Exception as e:
            log(f"요청 처리 오류 {e!r}")
        if STATE["restart"]:
            log("새 도우미에게 넘기고 꺼짐")
            STATE["busy"] = "restarted"
            write_status()
            lock.close()
            return 0
        try:
            cloud_tick(sr.load_config())
        except Exception as e:
            log(f"앱 연결 처리 오류 {e!r}")
        try:
            auto_tick(sr.load_config())
        except Exception as e:
            AUTO.update(proc=None, code=None)
            log(f"경기 영상 자동 올리기 오류 {e!r}")
        if time.time() - last_status > 10:
            write_status()
            last_status = time.time()
        if once:
            return 0
        time.sleep(1)


if __name__ == "__main__":
    sys.exit(main())
