"""153 링 카메라 도우미 (ring agent) — 녹화 노트북에 창 없이 켜 두는 작은 프로그램 (2026-12-01).

1단계 (지금): 이 폴더의 requests/ 에 들어온 요청(json)을 차례로 처리한다.
  화면 클릭 없이 카메라 점검 · 시험을 돌리기 위해서다(다른 작업 창이 노트북 화면을 쓰는 중이어도 됨).
  요청 예: requests/20261201-142500.json  {"cmd": "snapshot", "args": {"width": 640, "blur": true}}
  허용 명령:
    ping      살아 있는지
    apply     camera_settings.json 을 카메라에 다시 넣기(녹화 시작 때와 같은 길)
    dump      카메라 지금 값(줌 · 초점 · 노출 …)
    snapshot  사진 한 장(기본 640px 흐리게). 녹화 중이면 녹화 파일의 마지막 장면에서 뗀다(녹화 안 끊김)
    probe     probe 폴더의 허용된 시험 스크립트 하나(PROBE_OK)
  결과: requests/done/<요청 이름>.result.json (+ 사진 .jpg). 처리한 요청 파일도 requests/done/ 으로 옮긴다.
2단계 (앱 연결 · 대표님 승인 뒤): 앱 「링 카메라」 카드 — 상태 보내기 · 「지금 화면」 요청 처리.

켜기: 5_agent.bat (창 없이 뜸 · 한 번에 하나만 — 127.0.0.1:47153 자리 잡기)
끄기: 이 폴더에 agent_stop 파일을 만들면 몇 초 안에 꺼진다(또는 작업 관리자에서 pythonw).
살아 있는지: agent_status.json(10초마다 갱신) · 기록: agent.log
"""
from __future__ import annotations

import datetime as dt
import json
import os
import socket
import subprocess
import sys
import time
import traceback
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import sparring_recorder as sr  # noqa: E402

VERSION = "1.0 · 2026-12-01"
PORT = 47153
REQ = HERE / "requests"
DONE = REQ / "done"
STATUS = HERE / "agent_status.json"
LOGF = HERE / "agent.log"
STOP = HERE / "agent_stop"
PROBE_OK = {"cam_zoomfix.py", "cam_shutter.py", "cam_zoom.py", "cam_refresh.py", "cam_view.py", "cam_tune.py", "check_apply.py"}
WIN = sys.platform == "win32"
NO_WINDOW = 0x08000000 if WIN else 0  # CREATE_NO_WINDOW — 손자 프로세스(powershell · ffmpeg)도 숨은 콘솔을 물려받아 창이 번쩍이지 않음

STATE: dict = {"started": None, "busy": None, "last": None, "done": 0}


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
            "busy": STATE["busy"], "done": STATE["done"], "last": STATE["last"]}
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


def run(args: list[str], timeout: int, cwd: Path = HERE) -> subprocess.CompletedProcess:
    env = dict(os.environ, PYTHONUTF8="1", PYTHONIOENCODING="utf-8")
    return subprocess.run(args, cwd=str(cwd), capture_output=True, text=True, encoding="utf-8", errors="replace",
                          timeout=timeout, env=env, creationflags=NO_WINDOW)


def newest_raw(cfg: dict) -> Path | None:
    raw = Path(cfg.get("raw_dir") or "")
    if not str(raw) or not raw.exists():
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
    return (bool(f and time.time() - f.stat().st_mtime < 30), f)


def tail(s: str, n: int = 3000) -> str:
    s = s or ""
    return s if len(s) <= n else "…" + s[-n:]


def cmd_snapshot(cfg: dict, a: dict, out: Path) -> dict:
    width = max(160, min(1920, int(a.get("width", 640))))
    blur = bool(a.get("blur", True))
    vf = f"scale={width}:-2" + (",boxblur=4:1" if blur else "")
    rec, f = recording(cfg)
    if rec and f is not None:
        args = ["ffmpeg", "-hide_banner", "-y", "-sseof", "-3", "-i", str(f), "-frames:v", "1", "-vf", vf, "-q:v", "4", str(out)]
        src = f"녹화 파일 {f.name}"
    else:
        args = ["ffmpeg", "-hide_banner", "-y", "-f", "dshow", "-rtbufsize", "256M", "-video_size", cfg["video_size"],
                "-framerate", str(cfg["framerate"]), "-vcodec", cfg.get("input_format", "mjpeg"), "-t", "1.6",
                "-i", f"video={cfg['camera']}", "-vf", f"select='eq(n\\,60)',{vf}", "-frames:v", "1", "-q:v", "4", str(out)]
        src = "카메라"
    if out.exists():
        out.unlink()
    r = run(args, timeout=60)
    ok = out.exists() and out.stat().st_size > 0
    busy = "Could not run graph" in (r.stderr or "") or "I/O error" in (r.stderr or "")
    text = f"{src} · {width}px · {'흐리게' if blur else '선명'}"
    if not ok and busy:
        text += " · 카메라를 다른 프로그램이 쓰는 중(윈도우 카메라 앱이 열려 있나요?)"
    return {"ok": ok, "text": text, "file": out.name if ok else None, "log": "" if ok else tail(r.stderr, 1200)}


def handle(req: dict, rid: str) -> dict:
    cmd = str(req.get("cmd", "")).strip()
    a = req.get("args") or {}
    cfg = sr.load_config()
    py = console_python()
    if cmd == "ping":
        return {"ok": True, "text": f"도우미 {VERSION} · pid {os.getpid()} · 켜진 때 {STATE['started']}"}
    if cmd == "apply":
        r = run([py, "-c", "import sparring_recorder as sr; sr.apply_camera_settings(sr.load_config())"], timeout=120)
        return {"ok": r.returncode == 0, "text": tail(r.stdout.strip() or r.stderr.strip(), 2000)}
    if cmd == "dump":
        r = run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(HERE / "camera_ctl.ps1"), "dump"], timeout=90)
        return {"ok": r.returncode == 0, "text": tail(r.stdout, 4000)}
    if cmd == "snapshot":
        return cmd_snapshot(cfg, a, DONE / f"{rid}.jpg")
    if cmd == "probe":
        script = str(a.get("script", ""))
        if script not in PROBE_OK or not (HERE / "probe" / script).exists():
            return {"ok": False, "text": f"허용되지 않았거나 없는 시험: {script!r}"}
        rec, _ = recording(cfg)
        if rec and not a.get("force"):
            return {"ok": False, "text": "녹화 중이라 카메라 시험은 미뤘어요(force 로 강제 가능)."}
        timeout = max(30, min(1800, int(a.get("timeout", 900))))
        r = run([py, str(HERE / "probe" / script), *[str(x) for x in a.get("args", [])]], timeout=timeout, cwd=HERE / "probe")
        return {"ok": r.returncode == 0, "text": tail(r.stdout, 4000), "log": tail(r.stderr, 1500)}
    return {"ok": False, "text": f"모르는 명령: {cmd!r}"}


def process_requests() -> None:
    REQ.mkdir(exist_ok=True)
    DONE.mkdir(exist_ok=True)
    for p in sorted(REQ.glob("*.json")):
        if time.time() - p.stat().st_mtime < 1.5:      # 아직 쓰는 중일 수 있음
            continue
        rid = p.stem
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


def main() -> int:
    once = "--once" in sys.argv
    lock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        lock.bind(("127.0.0.1", PORT))
    except OSError:
        log("이미 켜져 있어서 이번 실행은 끝냄")
        return 0
    STATE["started"] = now()
    log(f"켜짐 {VERSION} · pid {os.getpid()} · {sys.executable}")
    last_status = 0.0
    while True:
        if STOP.exists():
            log("agent_stop 파일을 보고 꺼짐")
            try:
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
        if time.time() - last_status > 10:
            write_status()
            last_status = time.time()
        if once:
            return 0
        time.sleep(2)


if __name__ == "__main__":
    sys.exit(main())
