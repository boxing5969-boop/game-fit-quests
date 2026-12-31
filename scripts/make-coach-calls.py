#!/usr/bin/env python3
"""콤보 구령 목소리 묶음 만들기 (2026-12-31 · lib/comboCall.ts · lib/coachVoice.ts · 문서 110)

  python3 scripts/make-coach-calls.py <받아 둔 mp3 폴더>

· 목소리 = 웰니스 월드 「연타 마루」와 같은 코치(일레븐랩스 eleven_v4). 원본은 일레븐랩스 작업대 「153 콤보 구령 목소리 (앱 · 웰니스)」에 있다.
· 한 파일에 여러 마디가 쉼을 두고 들어 있다 → 쉼에서 잘라 이름을 붙이고, 크기를 맞춰(-15.5dB) 파일 하나로 잇는다.
· 「쓱 · 쓰리」의 앞소리(ㅆ)는 작아서 체육관에서 안 들린다 → 바람 소리만 키운다(lift).
· 나온 것: public/voice/coach/calls-<지문>.mp3 (모노 48kbps) + src/data/coachCalls.ts (이름 → [시작, 길이, 말 시작]).
  웰니스 월드도 같은 mp3 와 표를 쓴다(153-world 소스 site/s/coach.mp3 · site/js/coach.js).
· 맨 앞 0.12초에 짧은 표시음 하나 — 기기마다 mp3 를 푸는 시작 자리가 조금씩 달라서, 앱이 이 표시로 어긋난 만큼을 잰다.
· 새 말을 더하려면: 일레븐랩스에서 받아 폴더에 두고 아래 PLAN 에 한 줄.
"""
import hashlib
import json
import os
import subprocess
import sys

import numpy as np

SR = 44100
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "voice", "coach")
DATA = os.path.join(ROOT, "src", "data", "coachCalls.ts")

# 받아 둔 파일(일레븐랩스 생성 번호)
A1, A2 = "bW7xP4qK76H80xGNpkmC", "o2Is9HJMHlM2aUScNrjb"  # 훅 바디 어퍼 더킹 위빙 가드
B1, B2 = "DyrCNgi5guPOy0S4dPhB", "Krjd7RDNesIWooQZ14AG"  # 앞으로 왼쪽 오른쪽 돌고 어이 카운터
C1, C2 = "qgW7GpI3RhYtvQ9lLy4j", "9jZmUgihrNGoi82Z2uUf"  # 콤보 (둘째 파일은 앞에 하나 더)
D1, D2 = "3OZCX62ucxRuYXtndbTB", "KUNPxIMgK59swmBIpljN"  # 콤보
E1, E2 = "pbqwcDLgNI2rDIyigWhF", "K9kwo63ydd6nJzOLehue"  # 콤보 · 대시
F1, F2 = "87szLnwGVIQX6M2dhf2t", "VUx9Xt48oXmK0IFjBFaI"  # 안내 · 한마디
G1, G2 = "DG3bFDuvoOSYDOXibJnE", "jdRWDTGaxuBkA5WboIE2"  # 잽 원 투 쓰리 빽 쓱 빡
H1, H2 = "deq3XU1WdApixQAIPwu0", "GNEcc4pXCV1EN0bSaIFN"  # 원투 · 한마디
I1, I2 = "2XDbr1SrpvQ8YOLATdy4", "DOQrKPWedYFnadVQFUpk"  # 번호 · 안내
J1, J2 = "lnGK7YtIFx5hWUO6uUaa", "m8u0pgTub0pu2rvZ1WTP"  # 훅이 또렷한 콤보 · 쓱 · 어이 · 빠른 카운터

# 이름: [(파일, 몇 번째 마디)] — 여러 벌이면 돌아가며 쓴다. 쉼이 짧아 안 잘리는 마디는 (시작, 끝) 초로,
# 쉼을 두고 말한 콤보는 [마디, 마디 …] 로 적으면 JOIN 초만 띄워 붙이고 TEMPO 배로 조금 빠르게 한다
Bit = int | tuple[float, float]
PLAN: dict[str, list[tuple[str, Bit | list[Bit]]]] = {
    # 한 마디
    "jab": [(G1, 1), (G1, 2), (G2, 1)],
    "one": [(G1, 4), (G1, 5), (G2, 4)],
    "cross": [(G1, 7), (G1, 8), (G2, 8)],
    "three": [(G1, 10), (G1, 11), (G2, 10)],
    "back": [(G1, 13), (G1, 14), (G2, 14)],
    "slip": [(J1, 13), (J1, 14), (J2, 12), (J2, 13)],
    "ppak": [(G1, 19), (G1, 20), (G2, 20)],
    "hook": [(A2, 0), (A2, 2), (A2, 1)],
    "body": [(A2, 4), (A2, 5), (A2, 6)],
    "upper": [(A2, 7), (A2, 8), (A1, 8)],
    "duck": [(A2, 11), (A2, 12), (A1, 12)],
    "weave": [(A2, 13), (A2, 14), (A1, 14)],
    "guardup": [(A2, 16), (A2, 17), (A1, 17)],
    "forward": [(B1, 0), (B1, 1), (B2, 2)],
    "left": [(B1, 3), (B1, 4), (B2, 4)],
    "right": [(B1, 6), (B1, 7), (B2, 7)],
    "pivot": [(B1, 9), (B2, 10)],
    "counter": [(J1, 20), (J1, 21), (J2, 19)],
    "ui": [(J1, 17), (J1, 18), (J2, 16)],
    # 통째로 부르는 콤보
    "jj": [(C1, 0), (C2, 1)],
    "jjt": [(C1, 1), (C2, 2)],
    "jtjt": [(C1, 2), (C2, 3)],
    "jtsx": [(C1, 3), (C2, 4)],
    "jth": [(C1, 4), (C2, 5)],
    "jh": [(C1, 5), (C2, 6)],
    "tht": [(C1, 6), (C2, 7)],
    "jtht": [(C1, 7), (C2, 8)],
    "jjth": [(C1, 8), (C2, 9)],
    "jv": [(C1, 9), (C2, 10)],
    "jtu": [(C1, 10), (C2, 11)],
    "jthd": [(C1, 11), (C2, 12)],
    "tjthdd": [(C1, 12), (C2, 13)],
    "jtbh": [(C1, 13), (C2, 14)],
    "jthtjt": [(D2, 0), (J1, [2, 3, 4]), (J2, [2, 3, 4])],
    "jtdht": [(D1, 1), (D2, 1)],
    "jtuht": [(D1, 2), (D2, 2)],
    "jthdht": [(D2, 3), (J1, [5, 6, 7, 8]), (J2, [5, 6, (6.49, 6.8), (6.97, 7.27)])],
    "wht": [(D1, 4), (D2, 4)],
    "fj": [(D1, 5), (D2, 5)],
    "fjt": [(D1, 6), (D2, 6)],
    "jtq": [(D1, 7), (D2, 7)],
    "jqj": [(D1, 8), (D2, 8)],
    "jtkq": [(D1, 9), (D2, 9)],
    "jthq": [(D2, 10), (J1, [9, 10]), (J2, [8, 9])],
    "jtd": [(D1, 11), (D2, 11)],
    "dh": [(D1, 12), (D2, 12)],
    "st": [(D1, 13), (D2, 13)],
    "pjt": [(E1, 0), (J1, [11, 4])],
    "qx": [(E1, 1), (J1, [10, 20])],
    "sthq": [(E1, 2), (J1, [13, 8, 7, 10])],
    "jthdh": [(E1, 3), (E2, 3)],
    "qth": [(E1, 4), (E2, 4)],
    "pjth": [(E1, 5), (J1, [11, 12]), (J2, [10, 11])],
    "wh": [(E1, 6), (E2, 6)],
    "qt": [(J1, [10, 8]), (J2, [9, 3])],
    "thh": [(E1, 8), (E2, 8)],
    "onetwo": [(H1, 0), (H1, 1), (H2, 1)],
    "onetwothree": [(H1, 2), (H1, 3), (H2, 3)],
    "jabback": [(H1, 4), (H1, 5), (H2, 5)],
    "jtstjt": [(H1, 6), (H2, 6)],
    "dw": [(H1, 7), (H2, 7)],
    "dxh": [(H1, 8), (H2, 8)],
    # 안내 · 한마디
    "again": [(H1, 9), (H1, 10), (H2, 10)],
    "next": [(F1, 0), (F1, 1)],
    "slowly": [(F1, 12)],
    "atonce": [(F1, 13)],
    "dash": [(E1, 10), (E1, 11)],
    "faster": [(E1, 12), (E2, 12)],
    "more": [(H1, 13)],
    "dontstop": [(E1, 14), (E2, (15.48, 16.33))],
    "end": [(H1, 12), (H2, 12)],
    "tensec": [(H1, 11), (H2, 11)],
    "last30": [(F1, 3)],
    "lastround": [(F1, 2), (F2, 2)],
    "lastlap": [(I1, 8), (I2, 8)],
    "handsup": [(F1, 6), (H1, 14)],
    "chin": [(H1, 15), (H2, 15)],
    "relax": [(F1, 7), (F2, 7)],
    "heel": [(F1, 9), (F2, 9)],
    "good": [(F1, 10), (F2, 10)],
    "yes": [(F1, 11), (F2, 11)],
    "breathe": [(H1, 16), (H2, 16)],
    "water": [(I1, 14), (I2, 14)],
    "letsgo": [(I1, 15), (I2, 15)],
    "well": [(F1, 14), (F2, 14)],
    "ready": [(I1, 0)],
    "n1": [(I1, 1), (I2, 1)],
    "n2": [(I1, 2), (I2, 2)],
    "n3": [(I1, 3), (I2, 3)],
    "n4": [(I1, 4), (I2, 4)],
    "n5": [(I1, 5), (I2, 5)],
    "lv10": [(I1, 6), (I2, 6)],
    "lv20": [(I1, 7), (I2, 7)],
    "mbag": [(I1, 9), (I2, 9)],
    "mshadow": [(I1, 10), (I2, 10)],
    "mdodge": [(I1, 11), (I2, 11)],
    "mmine": [(I2, 12)],
}


JOIN = 0.07
TEMPO = 1.12


def load(path: str) -> np.ndarray:
    b = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True
    ).stdout
    return np.frombuffer(b, np.float32).copy()


def tempo(y: np.ndarray, k: float) -> np.ndarray:
    """높이는 그대로, 빠르기만"""
    b = subprocess.run(
        ["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-filter:a", f"atempo={k}", "-f", "f32le", "-"],
        input=y.astype(np.float32).tobytes(),
        capture_output=True,
        check=True,
    ).stdout
    return np.frombuffer(b, np.float32).copy()


def pieces(x: np.ndarray, gap: float = 0.22, thr: float = -38, shortest: float = 0.08) -> list[tuple[float, float]]:
    """쉼에서 자르기 — gap 초 넘게 조용하면 다음 마디"""
    n = int(0.01 * SR)
    e = np.array([np.sqrt(np.mean(x[i : i + n] ** 2) + 1e-12) for i in range(0, len(x) - n, n)])
    on = 20 * np.log10(e / e.max()) > thr
    out, i = [], 0
    while i < len(on):
        if not on[i]:
            i += 1
            continue
        j = i
        while j < len(on):
            if on[j]:
                j += 1
                continue
            k = j
            while k < len(on) and not on[k]:
                k += 1
            if (k - j) * 0.01 >= gap or k >= len(on):
                break
            j = k
        if (j - i) * 0.01 >= shortest:
            out.append((i * 0.01, j * 0.01))
        i = j
    return out


def cut(x: np.ndarray, a: float, b: float, pre: float = 0.012, post: float = 0.05) -> np.ndarray:
    y = x[max(0, int((a - pre) * SR)) : int((b + post) * SR)].copy()
    n = int(0.006 * SR)
    y[:n] *= np.linspace(0, 1, n)
    n = int(0.03 * SR)
    y[-n:] *= np.linspace(1, 0, n)
    return y


def level(y: np.ndarray, rms: float = -15.5, peak: float = 0.93) -> np.ndarray:
    act = np.abs(y) > 0.02
    e = np.sqrt(np.mean(y[act] ** 2)) if act.any() else 1.0
    y = y * (10 ** (rms / 20) / e)
    return np.tanh(y / peak * 0.95) * peak


def lift(y: np.ndarray, floor: float = -44, want: float = -13, most: float = 12) -> np.ndarray:
    """바람 소리(ㅆ · ㅊ)만 키우기 — 10ms 마다 높은 소리가 대부분인데 작으면 want 까지(많아야 most dB)"""
    n = int(0.01 * SR)
    m = len(y) // n
    if m < 3:
        return y
    f = np.fft.rfftfreq(n, 1 / SR)
    p = np.abs(np.fft.rfft(y[: m * n].reshape(m, n) * np.hanning(n), axis=1)) ** 2
    tot = p.sum(1) + 1e-12
    db = 10 * np.log10(tot / tot.max())
    air = p[:, f > 3200].sum(1) / tot
    g = np.where((air > 0.55) & (db > floor), np.clip(want - db, 0, most), 0.0)
    at = (np.arange(m) + 0.5) * n
    return y * 10 ** (np.interp(np.arange(len(y)), at, g) / 20)


def onset(y: np.ndarray, drop: float = 26) -> float:
    n = 220
    e = np.array([np.sqrt(np.mean(y[i : i + n] ** 2)) for i in range(0, len(y) - n, n)])
    db = 20 * np.log10(e + 1e-7)
    return int(np.argmax(db > db.max() - drop)) * n / SR


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    raw = sys.argv[1]
    files: dict[str, tuple[np.ndarray, list[tuple[float, float]]]] = {}
    gaps = {H1: 0.14, H2: 0.18}  # 나머지는 0.22 — 콤보 안의 쉼표 자리에서는 끊기지 않는다
    sil = np.zeros(int(0.045 * SR), np.float32)
    mark = np.zeros(int(0.12 * SR), np.float32)
    mark[int(0.03 * SR)], mark[int(0.03 * SR) + 1] = 0.9, -0.9
    buf, table, at = [mark], {}, len(mark)
    for name, takes in PLAN.items():
        for n, (f, i) in enumerate(takes, 1):
            if f not in files:
                x = load(os.path.join(raw, f"{f}.mp3"))
                files[f] = (x, pieces(x, gaps.get(f, 0.22)))
            x, seg = files[f]
            bits = [cut(x, *(seg[k] if isinstance(k, int) else k)) for k in (i if isinstance(i, list) else [i])]
            y = bits[0]
            for b in bits[1:]:
                y = np.concatenate([y, np.zeros(max(0, int((JOIN - 0.062) * SR)), np.float32), b])  # 0.062 = 자를 때 앞뒤로 남긴 몫
            if len(bits) > 1:
                y = tempo(y, TEMPO)
            y = level(lift(y)).astype(np.float32)
            table[f"{name}.{n}"] = [round(at / SR, 3), round(len(y) / SR, 3), round(onset(y), 3)]
            buf += [y, sil]
            at += len(y) + len(sil)
    x = np.concatenate(buf)
    os.makedirs(OUT, exist_ok=True)
    tmp = os.path.join(OUT, "tmp.mp3")
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-ar", "32000", "-b:a", "48k", "-codec:a", "libmp3lame", tmp],
        input=x.astype(np.float32).tobytes(),
        check=True,
    )
    h = hashlib.sha1(open(tmp, "rb").read()).hexdigest()[:8]
    for old in os.listdir(OUT):
        if old.startswith("calls-"):
            os.remove(os.path.join(OUT, old))
    os.rename(tmp, os.path.join(OUT, f"calls-{h}.mp3"))
    lines = [
        "// 콤보 구령 목소리 표 — 이름.벌 → [파일에서 시작(초), 길이(초), 말이 시작되는 때(초)]",
        "// 손으로 고치지 않는다: scripts/make-coach-calls.py 가 만든다 (lib/coachVoice.ts 설명 · 문서 110)",
        f'export const COACH_FILE = "/voice/coach/calls-{h}.mp3";',
        "export const COACH_CALLS: Readonly<Record<string, readonly [number, number, number]>> = {",
    ]
    lines += [f'  "{k}": [{v[0]}, {v[1]}, {v[2]}],' for k, v in table.items()]
    lines.append("};")
    with open(DATA, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    np.save("/tmp/coach_calls.npy", x)
    print(len(PLAN), "말", len(table), "조각", round(at / SR, 1), "초", os.path.getsize(os.path.join(OUT, f"calls-{h}.mp3")) // 1024, "KB", h)
    return 0


if __name__ == "__main__":
    sys.exit(main())
