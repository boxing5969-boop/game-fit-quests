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
2단계: 앱 「링 카메라」 카드(대표님 승인 12-01 「다음가자」) — 서버(ringcam_agent_sync)에 상태를 적고
  (1.8 · 12-09: 평소 30초마다 · 앱에서 링 카메라를 보는 동안만 4초마다 — 서버가 next_in 으로 알려 줌)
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
6단계(1.5 · 12-02 대표님 「사람이 없으면 녹화하지 말고 사람 있을 때」 → 「추천대로」): 녹화 프로그램이 링 가운데 움직임을
  2초마다 motion-*.log 에 적고, 도우미가 1분마다 읽어 움직임 있던 2분 조각 + 앞뒤 1개만 남기고 빈 조각을 지운다(presence_keep_only ·
  올릴 경기 앞뒤 · 기록 없는 조각은 남김) · 매일 녹화 켜기(record_schedule · 손으로 끄면 그날은 안 켬) · 디스크 바닥(disk_floor_gb).
  밤 셔터 자체는 녹화 프로그램(sparring_recorder.py)이 한다 — 해 진 뒤 30분 ~ 해 뜨기 30분 전 1/128초 · 게인 5.
7단계(1.6 · 12-02 대표님 「미트트레이닝도 소리 동의서 받고 소리 나오게」 「소리 일단 켜지게 해줘」): 녹화 조각에 카메라 마이크 소리
  (config audio · audio_device) · 앱 카드 상태에 audio · 마이크 시험 probe audio_test.py(list · rec · seg — 숫자만, 녹음 파일은 지움).
  회원 영상 소리는 서버 경기 목록 audio=true(소리 동의한 회원의 미트)만 match_upload.py 가 넣는다. 10초 영상 · 사진은 늘 소리 없음.
8단계(1.7 · 12-03 대표님 「해줘」 — 운동 중 폰 없이 「운동 끝나고 받기」 · 「스파링소리도 넣자 모두동의하면」): 2분 조각마다
  움직임 수(표본 · 기준 넘은 수 · 첫/마지막 움직임 초)를 서버에 올린다(ringcam_activity_push · 바뀐 조각만 1분마다 ·
  남아 있는 조각 목록 전체는 30분마다 — 지운 조각을 서버가 알게). 회원이 끝나고 앱에서 링에서 움직인 구간을 고르면 서버가
  경기를 만들고(started_via 'after' · 상태 done), 4단계 자동 올리기가 그 시간을 원본에서 잘라 「내 영상」에 넣는다.
  스파링 소리는 서버 경기 목록 audio=true(같이 나온 사람이 모두 소리 동의)일 때 4단계가 그대로 넣는다.
9단계(1.9 · 12-22 대표님 「링카메라 켜줘 … 앱에서도 킬수있게」): 앱 「녹화 켜기」 요청(kind record_on)을 가져가 녹화를 켠다.
  USB 를 다른 구멍에 꽂아 마이크 이름이 바뀌어도 찾고, 없으면 소리 없이라도 찍는다. 카메라가 빠져 있으면 3분마다 보다가 꽂히면 켠다.

켜기: 5_agent.bat (창 없이 뜸 · 한 번에 하나만 — 127.0.0.1:47153 자리 잡기 · --wait 면 자리가 빌 때까지 2분 기다림)
끄기: 이 폴더에 agent_stop 파일을 만들면 몇 초 안에 꺼진다(또는 작업 관리자에서 pythonw).
살아 있는지: agent_status.json(10초마다 갱신) · 기록: agent.log
"""
from __future__ import annotations

import base64
import bisect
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

VERSION = "1.9.0 · 2026-12-22"
PORT = 47153
REQ = HERE / "requests"
DONE = REQ / "done"
STATUS = HERE / "agent_status.json"
LOGF = HERE / "agent.log"
RECLOG = HERE / "record.log"   # 1.4 도우미가 켠 녹화 프로그램의 출력
STOP = HERE / "agent_stop"
PROBE_OK = {"cam_zoomfix.py", "cam_shutter.py", "cam_zoom.py", "cam_refresh.py", "cam_view.py", "cam_tune.py", "check_apply.py",
            "motion_scan.py", "enc_test.py", "cut_test.py",   # 12-01 밤: 원본 움직임 수치 · H.265 · 자르기 시험(숫자만)
            "audio_test.py",   # 12-02 마이크 이름 · 소리 크기 · 조각 소리 확인(숫자만)
            "presence_check.py"}   # 12-02 사람 있을 때만 남기기 — 2분 조각마다 움직임 수 · 남음/지움(숫자만)
WIN = sys.platform == "win32"
NO_WINDOW = 0x08000000 if WIN else 0  # CREATE_NO_WINDOW — 손자 프로세스(powershell · ffmpeg)도 숨은 콘솔을 물려받아 창이 번쩍이지 않음
SYNC_EVERY = 4        # 앱 연결이 실패했을 때 다시 해 보는 간격의 시작(4초 → 최대 2분)
SYNC_IDLE = 30        # 1.8 평소 앱 연결 간격(초) — 서버가 next_in 을 주면 그 값(2026-12-09 DB 느려짐 대책 · 문서 85)
SYNC_FAST = 4         # 1.8 앱에서 링 카메라를 보는 중 · 요청을 막 처리했을 때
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


DEVS: dict = {"at": 0.0, "camera": None, "mic": None}
DEVS_EVERY = 60       # 1.9 카메라 · 마이크가 꽂혀 있는지 — 녹화 중엔 안 본다


def check_devices(cfg: dict, force: bool = False) -> dict:
    """지금 카메라 · 마이크가 잡히는지(1.9). 목록을 못 읽으면 None(모름)."""
    if force or time.time() - DEVS["at"] > DEVS_EVERY:
        d = sr.dshow_devices()
        if d["video"] or d["audio"]:
            DEVS.update(camera=bool(sr.match_device(cfg.get("camera") or "", d["video"])),
                        mic=bool(sr.match_device(cfg.get("audio_device") or "", d["audio"])))
        else:
            DEVS.update(camera=None, mic=None)
        DEVS["at"] = time.time()
    return DEVS


def record_audio(cfg: dict, rec: bool) -> bool:
    """녹화 중이면 그 녹화에 소리가 실제로 들어가는지 · 아니면 설정값."""
    if rec and sr.audio_on(cfg):
        try:
            return bool(json.loads(sr.RECORD_STATE.read_text(encoding="utf-8")).get("audio", True))
        except (OSError, ValueError, AttributeError):
            return True
    return sr.audio_on(cfg)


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
    if not rec:
        was = DEVS["camera"]
        check_devices(cfg)
        if DEVS["camera"] and not was:
            CAMVALS["at"] = 0.0      # 카메라가 막 꽂혔으면 값을 바로 다시 읽는다(옛 오류가 앱에 10분 남지 않게)
    if not rec and t - CAMVALS["at"] > DUMP_EVERY:
        CAMVALS.update(at=t, data=camera_values())
    p = {"agent": VERSION, "recording": rec, **DETAIL["data"], "camera": CAMVALS["data"], "agent_started": STATE["started"], "pc_time": now(),
         "audio": record_audio(cfg, rec),
         "devices": {"camera": True if rec else DEVS["camera"], "mic": DEVS["mic"]}}   # 1.6 녹화 조각에 소리를 남기는 중인지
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
    la = PRES.get("last_motion_at")
    p["presence"] = {"on": bool(cfg.get("presence_keep_only")), "kept": PRES["kept"], "deleted": PRES["deleted"],
                     "deleted_min": round(PRES["deleted_min"], 1), "deleted_gb": round(PRES["deleted_gb"], 2),
                     "last_motion": PRES["last_motion"], "error": PRES["err"],
                     "active_now": bool(la and (dt.datetime.now() - la).total_seconds() < 90)}
    sc = cfg.get("record_schedule") or {}
    p["schedule"] = {"on": bool(sc.get("on")), "start": sc.get("start"), "end": sc.get("end"),
                     "paused_today": SCHED["paused_day"] == dt.date.today().isoformat(), "last": SCHED["result"]}
    p["disk_guard"] = {"floor_gb": cfg.get("disk_floor_gb"), "deleted": DISK["deleted"]}
    p["activity"] = {"pushed": ACT["pushed"], "last_ok": ACT["last_ok"], "error": ACT["err"], "known": len(ACT["sent"])}   # 1.7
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
            feeds = AUTO.setdefault("feeds", {})   # 1.5: 빈 조각 지우기 · 디스크 바닥이 올릴 경기 앞뒤를 지키는 데 쓴다
            feeds[day.isoformat()] = feed or {}
            for k in sorted(feeds)[:-2]:
                feeds.pop(k, None)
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


# ── 사람 있을 때만 남기기 · 매일 자동 녹화 · 디스크 바닥 (1.5 · 2026-12-02 대표님 「추천대로」) ─────────
PRES_EVERY = 60     # 움직임 기록을 읽고 빈 조각을 정리하는 간격(초)
SCHED_EVERY = 60
DISK_EVERY = 600
PRES: dict = {"last": 0.0, "day": "", "kept": 0, "deleted": 0, "deleted_min": 0.0, "deleted_gb": 0.0,
              "last_motion": None, "last_motion_at": None, "err": None}
SCHED: dict = {"last": 0.0, "day": "", "tries": 0, "last_try": 0.0, "paused_day": "", "result": None}
DISK: dict = {"last": 0.0, "deleted": 0, "err": None}


def pres_path(cfg: dict) -> Path:
    return sr.dir_of(cfg, "out_dir") / "presence_state.json"


def load_pres(cfg: dict) -> dict:
    try:
        st = json.loads(pres_path(cfg).read_text(encoding="utf-8"))
        if all(k in st for k in ("logs", "segs", "done")):
            return st
    except (OSError, ValueError):
        pass
    return {"logs": {}, "segs": {}, "done": {}}


def save_pres(cfg: dict, st: dict) -> None:
    p = pres_path(cfg)
    try:
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".tmp")
        tmp.write_text(json.dumps(st, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, p)
    except OSError:
        pass


def seg_list(raw: Path) -> list[tuple[dt.datetime, Path]]:
    out = []
    for p in raw.glob("*.ts"):
        m = sr.SEG_RE.match(p.name)
        if m:
            out.append((dt.datetime.strptime(m.group(1) + m.group(2), "%Y%m%d%H%M%S"), p))
    return sorted(out)


def protected_windows() -> list[tuple[dt.datetime, dt.datetime]]:
    """올릴 경기(촬영 동의 · 아직 안 올림 · 진행 중이거나 끝남)의 앞뒤 2분 — 노트북 시각(시간대 없음)."""
    wins = []
    for feed in (AUTO.get("feeds") or {}).values():
        for m in (feed or {}).get("matches", []):
            if not m.get("film_ok") or m.get("uploaded") or m.get("status") not in ("live", "done"):
                continue
            try:
                s = sr.parse_ts(m["start"]).astimezone(sr.KST).replace(tzinfo=None)
                e = (sr.parse_ts(m["end"]).astimezone(sr.KST).replace(tzinfo=None) if m.get("end")
                     else dt.datetime.now() + dt.timedelta(hours=1))
            except (KeyError, ValueError, TypeError):
                continue
            wins.append((s - dt.timedelta(minutes=2), e + dt.timedelta(minutes=2)))
    return wins


def parse_motion(cfg: dict, raw: Path, st: dict, segs: list) -> None:
    """motion-*.log 의 새 줄 → 조각마다 [표본 수, 기준을 넘은 수, 첫 움직임 초, 마지막 움직임 초](1.7 — 앞 두 칸만 있던
    옛 기록은 None 으로 늘림). 시각 = 로그 이름 시각 + 1.5초 + (pts - 첫 pts)."""
    thr = float(cfg.get("presence_threshold", 3.0))
    starts = [s for s, _ in segs]
    names = [p.name for _, p in segs]
    for lp in sorted(raw.glob("motion-*.log")):
        m = sr.MOTION_RE.match(lp.name)
        if not m:
            continue
        info = st["logs"].setdefault(lp.name, {"pos": 0, "first": None, "pts": None})
        try:
            size = lp.stat().st_size
            if size <= info["pos"]:
                continue
            with lp.open("rb") as fh:
                fh.seek(info["pos"])
                chunk = fh.read(size - info["pos"])
        except OSError:
            continue
        cut = chunk.rfind(b"\n")
        if cut < 0:
            continue
        info["pos"] += cut + 1
        anchor = dt.datetime.strptime(m.group(1) + m.group(2), "%Y%m%d%H%M%S") + dt.timedelta(seconds=1.5)
        for line in chunk[:cut + 1].decode("utf-8", errors="replace").splitlines():
            if line.startswith("frame:"):
                mm = re.search(r"pts_time:([-\d.]+)", line)
                if mm:
                    info["pts"] = float(mm.group(1))
                    if info["first"] is None:
                        info["first"] = info["pts"]
            elif line.startswith("lavfi.signalstats.YDIF=") and info["pts"] is not None:
                try:
                    v = float(line.split("=", 1)[1])
                except ValueError:
                    continue
                w = anchor + dt.timedelta(seconds=info["pts"] - info["first"])
                i = bisect.bisect_right(starts, w) - 1
                if i < 0:
                    continue
                c = st["segs"].setdefault(names[i], [0, 0, None, None])
                if len(c) < 4:
                    c.extend([None] * (4 - len(c)))
                c[0] += 1
                if v > thr:
                    c[1] += 1
                    off = max(0, int((w - starts[i]).total_seconds()))   # 1.7 조각 안 몇 초째 — 받기 구간 앞뒤를 다듬는 데
                    if c[2] is None or off < c[2]:
                        c[2] = off
                    if c[3] is None or off > c[3]:
                        c[3] = off
                    PRES["last_motion_at"] = w
                    PRES["last_motion"] = w.strftime("%H:%M:%S")


def presence_tick(cfg: dict) -> None:
    """사람(움직임) 있던 조각과 그 앞뒤 1개만 남기고 빈 조각을 지운다. 쓰는 중인 조각 · 다음 조각이 아직 쓰는 중인 조각 ·
    움직임 기록이 없는 조각(옛 녹화 · 기록 실패) · 올릴 경기 앞뒤는 남긴다."""
    if not cfg.get("presence_keep_only") or time.time() - PRES["last"] < PRES_EVERY:
        return
    PRES["last"] = time.time()
    PRES["err"] = None
    raw = sr.dir_of(cfg, "raw_dir")
    if not raw.exists():
        return
    today = dt.date.today().isoformat()
    if PRES["day"] != today:
        PRES.update(day=today, kept=0, deleted=0, deleted_min=0.0, deleted_gb=0.0)
    st = load_pres(cfg)
    segs = seg_list(raw)
    parse_motion(cfg, raw, st, segs)
    rec, _ = recording(cfg)
    need = int(cfg.get("presence_min_hits", 5))

    def active(name: str):
        c = st["segs"].get(name)
        if not c or c[0] == 0:
            return None
        return c[1] >= min(need, max(1, round(c[0] * 0.1)))

    wins = protected_windows()
    seg_len = dt.timedelta(minutes=int(cfg.get("segment_minutes") or 2))
    n = len(segs)
    for i, (start, p) in enumerate(segs):
        if p.name in st["done"]:
            continue
        if rec and i >= n - 2:          # 쓰는 중이거나 다음 조각이 아직 쓰는 중 — 앞뒤를 알 때까지 기다림
            break
        try:
            if time.time() - p.stat().st_mtime < 30:
                break
        except OSError:
            continue
        a = active(p.name)
        if a is None:
            st["done"][p.name] = "keep:nodata"
            continue
        near = bool(i > 0 and active(segs[i - 1][1].name)) or bool(i + 1 < n and active(segs[i + 1][1].name))
        end = segs[i + 1][0] if i + 1 < n and segs[i + 1][0] - start <= seg_len * 2 else start + seg_len
        prot = any(s < end and start < e for s, e in wins)
        if a or near or prot:
            st["done"][p.name] = "keep" if (a or near) else "keep:match"
            PRES["kept"] += 1
            continue
        try:
            size = p.stat().st_size
            p.unlink()
        except OSError as e:
            PRES["err"] = str(e)[:120]
            continue
        mins = (end - start).total_seconds() / 60
        st["done"][p.name] = "deleted"
        PRES["deleted"] += 1
        PRES["deleted_min"] += mins
        PRES["deleted_gb"] += size / 1e9
        log(f"presence 빈 조각 지움 {p.name} · {mins:.1f}분 · {size / 1e6:.0f}MB")
    alive = {p.name for _, p in segs if p.exists()}
    st["done"] = {k: v for k, v in st["done"].items() if k in alive}
    st["segs"] = {k: v for k, v in st["segs"].items() if k in alive}
    st["logs"] = {k: v for k, v in st["logs"].items() if (raw / k).exists()}
    save_pres(cfg, st)


ACT_EVERY = 60            # 1.7 움직임 조각을 서버로 올리는 간격(초)
ACT_FULL_EVERY = 30 * 60  # 남아 있는 조각 목록 전체(지운 조각 알리기)
ACT_DAYS = 3              # 회원이 받을 수 있는 날(오늘 · 어제 · 그제) — 서버 _sparvid_after_from 과 같게
ACT_CHUNK = 400
ACT: dict = {"last": 0.0, "full": 0.0, "sent": {}, "pushed": 0, "last_ok": None, "err": None}


def seg_epoch(start: dt.datetime) -> int:
    """노트북 시각(조각 이름 · 시간대 없음 = 한국 시각) → 유닉스 초"""
    return int(start.replace(tzinfo=sr.KST).timestamp())


def activity_tick(cfg: dict) -> None:
    """1.7 「운동 끝나고 받기」 — 끝난 2분 조각마다 움직임 수를 서버에 올린다(ringcam_activity_push).
    바뀐 조각만 1분마다 · 남아 있는 조각 목록 전체는 30분마다(또는 지워진 조각이 보이면 바로) — 서버가 지운 조각을 「원본 없음」으로.
    움직임 기록이 없는 조각(옛 녹화 · 기록 실패)은 목록에만 넣고 움직임은 올리지 않는다(회원 목록에 안 나옴)."""
    if not cfg.get("recorder_token") or time.time() - ACT["last"] < ACT_EVERY:
        return
    ACT["last"] = time.time()
    raw = sr.dir_of(cfg, "raw_dir")
    if not raw.exists():
        return
    st = load_pres(cfg)
    segs = seg_list(raw)
    if not cfg.get("presence_keep_only"):        # 빈 조각 지우기를 껐으면 움직임은 여기서 읽는다
        parse_motion(cfg, raw, st, segs)
        save_pres(cfg, st)
    rec, _ = recording(cfg)
    need = int(cfg.get("presence_min_hits", 5))
    seg_len = dt.timedelta(minutes=int(cfg.get("segment_minutes") or 2))
    since = dt.datetime.combine(dt.date.today() - dt.timedelta(days=ACT_DAYS - 1), dt.time())
    # 보낸 조각이 지워졌으면 남은 목록만 · 30분마다 모든 조각을 다시 보내고(서버 present=true) 남은 목록도
    resend = time.time() - ACT["full"] > ACT_FULL_EVERY
    full = resend or any(not (raw / k).exists() for k in ACT["sent"])
    if resend:
        ACT["sent"] = {}
    n = len(segs)
    cur: dict = {}
    present: list[int] = []
    rows: list[dict] = []
    for i, (start, p) in enumerate(segs):
        if start < since:
            continue
        ep = seg_epoch(start)
        present.append(ep)                      # 노트북에 있는 조각은 모두 목록에(쓰는 중인 조각도)
        if rec and i >= n - 1:                  # 쓰는 중인 조각의 움직임은 끝난 뒤에
            continue
        try:
            if time.time() - p.stat().st_mtime < 20:
                continue
        except OSError:
            continue
        c = st["segs"].get(p.name)
        if not c or not c[0]:
            continue
        # 다음 조각이 바로 이어지면 그 시작까지(녹화를 켠 첫 조각은 짧다) · 사이 조각이 지워졌으면 2분
        end = segs[i + 1][0] if i + 1 < n and segs[i + 1][0] - start <= seg_len + dt.timedelta(seconds=30) else start + seg_len
        dur = max(1, min(1200, int(round((end - start).total_seconds()))))
        hits = int(c[1])
        act = hits >= min(need, max(1, round(c[0] * 0.1)))     # presence_tick 과 같은 기준
        f = c[2] if len(c) > 2 and c[2] is not None else None
        l = c[3] if len(c) > 3 and c[3] is not None else None
        key = [dur, int(c[0]), hits, act, f, l]
        cur[p.name] = key
        if ACT["sent"].get(p.name) != key:
            rows.append({"t": ep, "d": dur, "n": int(c[0]), "h": hits, "a": act,
                         "f": None if f is None else int(f), "l": None if l is None else int(l), "_name": p.name})
    if not rows and not full:
        return
    tok = cfg["recorder_token"]
    try:
        chunks = [rows[i:i + ACT_CHUNK] for i in range(0, len(rows), ACT_CHUNK)] or [[]]
        for j, part in enumerate(chunks):
            body = {"_token": tok, "_segs": [{k: v for k, v in r.items() if k != "_name"} for r in part]}
            if full and j == len(chunks) - 1:
                body.update(_present=present, _since=seg_epoch(since))
            res = rpc(cfg, "ringcam_activity_push", body, timeout=40) or {}
            for r in part:
                ACT["sent"][r["_name"]] = cur[r["_name"]]
            ACT["pushed"] += int(res.get("saved") or 0)
        if resend:
            ACT["full"] = time.time()
        if full:
            ACT["sent"] = {k: v for k, v in ACT["sent"].items() if k in cur}
        ACT.update(last_ok=now(), err=None)
    except Exception as e:  # 인터넷 · 서버 — 다음 1분에 다시(보낸 조각만 기억)
        if ACT["err"] is None:
            log(f"activity 올리기 실패 · {e}")
        ACT["err"] = str(e)[:200]


NO_CAMERA = "카메라가 노트북에 안 잡혀요 · 카메라 USB를 다시 꽂아 주세요"


def schedule_tick(cfg: dict) -> None:
    """매일 녹화 켜기(1.5): start ~ end 사이인데 녹화가 꺼져 있으면 end 까지 켠다(끊겼으면 다시 · 하루 6번까지).
    그날 손으로 끄면(record off) 그날은 다시 켜지 않는다."""
    sc = cfg.get("record_schedule") or {}
    if not sc.get("on") or time.time() - SCHED["last"] < SCHED_EVERY:
        return
    SCHED["last"] = time.time()
    now_l = dt.datetime.now()
    today = now_l.date().isoformat()
    if SCHED["day"] != today:
        SCHED.update(day=today, tries=0)
    if SCHED["paused_day"] == today:
        return
    try:
        start = dt.datetime.strptime(sc.get("start", "06:50"), "%H:%M").time()
        end = dt.datetime.strptime(sc.get("end", "23:10"), "%H:%M").time()
    except ValueError:
        return
    if not (start <= now_l.time() < end):
        return
    # 여섯 번 안 되면 포기하지 않고 30분마다 다시(1.9 — 전엔 07:06 에 그만둬 낮에 USB 를 꽂아도 그날은 안 켜졌다)
    if recording(cfg)[0] or time.time() - SCHED["last_try"] < (180 if SCHED["tries"] < 6 else 1800):
        return
    SCHED["last_try"] = time.time()
    if check_devices(cfg, force=True)["camera"] is False:   # 카메라가 빠져 있으면 횟수를 쓰지 않고 3분 뒤 다시 본다
        SCHED["tries"] = 0
        if (SCHED["result"] or {}).get("text") != NO_CAMERA:
            log(f"schedule {NO_CAMERA}")
        SCHED["result"] = {"at": now(), "ok": False, "text": NO_CAMERA}
        return
    SCHED["tries"] += 1
    r = cmd_record_ctl(cfg, {"on": True, "until": sc.get("end", "23:10")}, by="schedule")
    SCHED["result"] = {"at": now(), "ok": r.get("ok"), "text": r.get("text")}
    log(f"schedule 녹화 켜기 ok={r.get('ok')} · {r.get('text')}")


def disk_tick(cfg: dict) -> None:
    """남은 디스크가 disk_floor_gb 아래면 가장 오래된 원본부터 지운다(쓰는 중 · 올릴 경기 앞뒤는 남김) — 바닥 + 5GB 까지."""
    if time.time() - DISK["last"] < DISK_EVERY:
        return
    DISK["last"] = time.time()
    raw = sr.dir_of(cfg, "raw_dir")
    floor = float(cfg.get("disk_floor_gb") or 20)
    try:
        free = shutil.disk_usage(raw).free / 1e9
    except OSError:
        return
    if free >= floor:
        return
    segs = seg_list(raw)
    wins = protected_windows()
    seg_len = dt.timedelta(minutes=int(cfg.get("segment_minutes") or 2))
    gone = 0
    for start, p in segs[:-1]:
        if any(s < start + seg_len and start < e for s, e in wins):
            continue
        try:
            size = p.stat().st_size
            p.unlink()
        except OSError:
            continue
        gone += 1
        free += size / 1e9
        if free >= floor + 5:
            break
    DISK["deleted"] += gone
    log(f"disk 남은 디스크가 {floor:.0f}GB 아래라 오래된 원본 {gone}개 지움 → {free:.1f}GB")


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


def record_until(cfg: dict) -> str:
    """앱에서 켠 녹화를 언제 끝낼까 — 매일 녹화 시간 안이면 그 끝(23:10) · 밖이면 2시간 뒤."""
    sc = cfg.get("record_schedule") or {}
    start, end, n = str(sc.get("start") or "06:50"), str(sc.get("end") or "23:10"), dt.datetime.now(sr.KST)
    if start.zfill(5) <= n.strftime("%H:%M") < end.zfill(5):
        return end
    return (n + dt.timedelta(hours=2)).strftime("%H:%M")


def handle_cloud_record(cfg: dict, req: dict) -> None:
    """앱 「녹화 켜기」(1.9)"""
    rid = req.get("id")
    STATE["busy"] = f"app-rec-{rid}"
    write_status()
    try:
        res = cmd_record_ctl(cfg, {"on": True, "until": record_until(cfg)})
        ok = bool(res.get("ok"))
        note = str(res.get("text")) if ok or res.get("text") == NO_CAMERA else "노트북에서 녹화가 시작되지 않았어요 · 1분 뒤 다시 눌러 주세요"
        log(f"app-{rid} record_on ok={ok} · {res.get('text')}")
    except Exception as e:
        ok, note = False, "노트북에서 녹화를 켜지 못했어요 · 1분 뒤 다시 눌러 주세요"
        log(f"app-{rid} record_on 오류 {e!r}")
    try:
        rpc(cfg, "ringcam_agent_done", {"_token": cfg["recorder_token"], "_request_id": rid, "_ok": ok, "_note": note[:280]})
    except Exception as e:
        log(f"app-{rid} record_on 알리기 오류 {e!r}")
    STATE.update(busy=None, last={"id": f"app-{rid}", "cmd": "app record_on", "ok": ok, "at": now()})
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
        # 1.8: 다음 연락은 서버가 정한다(next_in · 앱에서 보는 중이면 4초 · 평소 30초). 옛 서버면 30초.
        try:
            wait = max(2, min(60, int(r["next_in"]))) if r.get("next_in") is not None else SYNC_IDLE
        except (TypeError, ValueError):
            wait = SYNC_IDLE
        if r.get("requests"):
            wait = min(wait, SYNC_FAST)   # 요청을 처리한 뒤엔 곧 다시 — 이어서 누른 요청을 바로 가져가게
        CLOUD.update(fails=0, err=None, branch=r.get("branch"), last_ok=now(), next=time.time() + wait)
        for q in r.get("requests") or []:
            if q.get("kind") == "snapshot":
                handle_cloud_request(cfg, q)
            elif q.get("kind") == "clip":
                handle_cloud_clip(cfg, q)
            elif q.get("kind") == "record_on":
                handle_cloud_record(cfg, q)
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


def cmd_record_ctl(cfg: dict, a: dict, by: str = "manual") -> dict:
    """녹화 켜기/끄기(1.4). 켜기 = sparring_recorder.py record 를 창 없이(숨은 콘솔 · ffmpeg 창도 안 뜸) · 출력은 record.log.
    끄기 = record_stop 파일 → 녹화 프로그램이 ffmpeg 에 q 를 보내 조각을 마무리하고 끝낸다.
    1.5: 손으로 끄면 그날은 매일 녹화(schedule)가 다시 켜지 않는다 · 손으로 켜면 그 멈춤을 푼다."""
    rec, f = recording(cfg)
    if by == "manual":
        SCHED["paused_day"] = "" if a.get("on", True) else dt.date.today().isoformat()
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
    if by != "schedule" and check_devices(cfg, force=True)["camera"] is False:
        return {"ok": False, "text": NO_CAMERA}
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
        try:
            c = sr.load_config()
        except Exception:
            c = None
        if c is not None:
            for tick in (presence_tick, schedule_tick, disk_tick, activity_tick):   # 1.5 · 1.7 움직임 조각 올리기
                try:
                    tick(c)
                except Exception as e:
                    log(f"{tick.__name__} 오류 {e!r}")
        if time.time() - last_status > 10:
            write_status()
            last_status = time.time()
        if once:
            return 0
        time.sleep(1)


if __name__ == "__main__":
    sys.exit(main())
