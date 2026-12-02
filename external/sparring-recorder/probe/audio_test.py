"""153 ring - microphone check (2026-12-02, Claude · 대표님 「소리 일단 켜지게 해줘」).
Numbers only. Any test recording is deleted right away.

  python audio_test.py list                 dshow devices (video + audio) with alternative names
  python audio_test.py rec 4 "<device>"     record N seconds from that microphone only -> level (mean / max dB) -> delete
  python audio_test.py seg                  newest raw segments: streams, start times, audio level of the newest one
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))
import sparring_recorder as sr  # noqa: E402

NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0


def run(args: list[str], timeout: int = 60) -> subprocess.CompletedProcess:
    return subprocess.run(args, capture_output=True, text=True, encoding="utf-8", errors="replace",
                          timeout=timeout, creationflags=NO_WINDOW)


def cmd_list() -> int:
    r = run(["ffmpeg", "-hide_banner", "-list_devices", "true", "-f", "dshow", "-i", "dummy"])
    devs, cur = [], None
    for line in (r.stderr or "").splitlines():
        m = re.search(r'"(.+)" \((video|audio|none)\)', line)
        if m:
            cur = {"name": m.group(1), "kind": m.group(2)}
            devs.append(cur)
            continue
        m = re.search(r'Alternative name "(.+)"', line)
        if m and cur is not None:
            cur["alt"] = m.group(1)
    print(json.dumps({"devices": devs}, ensure_ascii=False, indent=1))
    return 0 if devs else 1


def levels(path: Path) -> dict:
    r = run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-map", "0:a:0", "-af", "volumedetect", "-f", "null", "-"],
            timeout=120)
    out = {}
    for k in ("mean_volume", "max_volume"):
        m = re.search(k + r": (-?[\d.]+) dB", r.stderr or "")
        if m:
            out[k] = float(m.group(1))
    if not out:
        out["error"] = (r.stderr or "")[-300:]
    return out


def cmd_rec(seconds: float, device: str) -> int:
    tmp = Path(tempfile.gettempdir()) / "153ring_audio_test.wav"
    try:
        r = run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "dshow", "-audio_buffer_size", "50",
                 "-i", f"audio={device}", "-t", str(seconds), "-ac", "1", str(tmp)], timeout=int(seconds) + 40)
        if r.returncode != 0 or not tmp.exists():
            print(json.dumps({"ok": False, "error": (r.stderr or "")[-400:]}, ensure_ascii=False))
            return 1
        probe = run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_name,sample_rate,channels:format=duration",
                     "-of", "json", str(tmp)])
        print(json.dumps({"ok": True, "probe": json.loads(probe.stdout or "{}"), "level": levels(tmp)}, ensure_ascii=False))
        return 0
    finally:
        tmp.unlink(missing_ok=True)


def cmd_seg() -> int:
    cfg = sr.load_config()
    raw = sr.dir_of(cfg, "raw_dir")
    files = sorted(p for p in raw.glob("*.ts") if sr.SEG_RE.match(p.name))[-3:]
    rows = []
    for f in files:
        p = run(["ffprobe", "-v", "error", "-show_entries", "stream=index,codec_type,codec_name,start_time,sample_rate,channels"
                 ":format=duration,start_time", "-of", "json", str(f)])
        rows.append({"file": f.name, "mb": round(f.stat().st_size / 1e6, 1), "probe": json.loads(p.stdout or "{}")})
    out = {"audio_on": sr.audio_on(cfg), "device": cfg.get("audio_device"), "segments": rows}
    # 녹화 중인 마지막 조각은 아직 쓰는 중 — 그 앞 조각(다 쓴 것)의 소리 크기
    done = files[-2] if len(files) >= 2 else (files[-1] if files else None)
    if done is not None:
        out["level_" + done.name] = levels(done)
    print(json.dumps(out, ensure_ascii=False, indent=1))
    return 0


def main() -> int:
    a = sys.argv[1:]
    if not a or a[0] == "list":
        return cmd_list()
    if a[0] == "rec" and len(a) >= 3:
        return cmd_rec(max(1.0, min(15.0, float(a[1]))), a[2])
    if a[0] == "seg":
        return cmd_seg()
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main())
