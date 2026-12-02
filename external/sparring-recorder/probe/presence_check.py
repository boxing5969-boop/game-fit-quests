"""153 ring - presence (keep only when someone is in the ring) day check (2026-12-02, Claude).
Reads today's motion-*.log files (raw folder) the same way ring_agent.parse_motion does and prints, per 2-minute
segment in a time window: samples, hits over presence_threshold, max YDIF, and whether the segment file still exists.
Numbers only. usage: presence_check.py [HHMM-from] [HHMM-to] [YYYYMMDD]  |  presence_check.py sizes"""
from __future__ import annotations

import datetime as dt
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))
import sparring_recorder as sr  # noqa: E402


def sizes() -> int:
    """원본 조각 — 날마다 개수 · GB, 오늘은 시간마다 개수 · GB(낮/밤 크기 차이)"""
    cfg = sr.load_config()
    raw = sr.dir_of(cfg, "raw_dir")
    days: dict[str, list[float]] = {}
    hours: dict[str, list[float]] = {}
    today = dt.datetime.now().strftime("%Y%m%d")
    for p in raw.glob("*.ts"):
        m = sr.SEG_RE.match(p.name)
        if not m:
            continue
        mb = p.stat().st_size / 1e6
        d = days.setdefault(m.group(1), [0, 0.0])
        d[0] += 1
        d[1] += mb
        if m.group(1) == today:
            h = hours.setdefault(m.group(2)[:2], [0, 0.0])
            h[0] += 1
            h[1] += mb
    print(json.dumps({"days": {k: [v[0], round(v[1] / 1000, 2)] for k, v in sorted(days.items())},
                      "today_hours": {k: [v[0], round(v[1] / 1000, 2)] for k, v in sorted(hours.items())}},
                     ensure_ascii=False))
    return 0


def main() -> int:
    if len(sys.argv) > 1 and sys.argv[1] == "sizes":
        return sizes()
    lo = sys.argv[1] if len(sys.argv) > 1 else "0000"
    hi = sys.argv[2] if len(sys.argv) > 2 else "2400"
    day = sys.argv[3] if len(sys.argv) > 3 else dt.datetime.now().strftime("%Y%m%d")
    cfg = sr.load_config()
    raw = sr.dir_of(cfg, "raw_dir")
    thr = float(cfg.get("presence_threshold", 3.0))
    need = int(cfg.get("presence_min_hits", 5))
    seg_min = int(cfg.get("segment_minutes") or 2)
    buckets: dict[str, list[float]] = {}
    for lp in sorted(raw.glob(f"motion-{day}-*.log")):
        m = sr.MOTION_RE.match(lp.name)
        if not m:
            continue
        anchor = dt.datetime.strptime(m.group(1) + m.group(2), "%Y%m%d%H%M%S") + dt.timedelta(seconds=1.5)
        first = pts = None
        for line in lp.read_text(encoding="utf-8", errors="replace").splitlines():
            if line.startswith("frame:"):
                mm = re.search(r"pts_time:([-\d.]+)", line)
                if mm:
                    pts = float(mm.group(1))
                    first = pts if first is None else first
            elif line.startswith("lavfi.signalstats.YDIF=") and pts is not None:
                try:
                    v = float(line.split("=", 1)[1])
                except ValueError:
                    continue
                w = anchor + dt.timedelta(seconds=pts - first)
                slot = w.replace(second=0, microsecond=0)
                slot -= dt.timedelta(minutes=slot.minute % seg_min)   # 조각은 짝수 분 경계(-segment_atclocktime)
                key = slot.strftime("%H%M")
                buckets.setdefault(key, []).append(v)
    files = {p.name[9:13]: p for p in raw.glob(f"{day}-*.ts") if sr.SEG_RE.match(p.name)}
    rows = []
    for key in sorted(buckets):
        if not (lo <= key < hi):
            continue
        vals = buckets[key]
        hits = sum(1 for v in vals if v > thr)
        active = hits >= min(need, max(1, round(len(vals) * 0.1)))
        rows.append(f"{key[:2]}:{key[2:]} n={len(vals):3d} hits={hits:3d} max={max(vals):5.1f} "
                    f"{'ACTIVE' if active else 'quiet '} {'file' if key in files else 'GONE'}")
    kept = sum(1 for k in files if lo <= k < hi)
    print(json.dumps({"day": day, "window": f"{lo}-{hi}", "threshold": thr, "min_hits": need,
                      "segments_with_motion_data": len(rows), "files_in_window": kept}, ensure_ascii=False))
    print("\n".join(rows))
    return 0


if __name__ == "__main__":
    sys.exit(main())
