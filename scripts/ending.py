"""Does the payoff sit at the end? Motion in the last 15 % vs the median, and how close the last frame is to the first (loop)."""
import json, subprocess, sys
from pathlib import Path
import numpy as np
res = {}
for p in sorted(Path("refs/videos").glob("*.mp4"), key=lambda x: x.name):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(p), "-vf", "fps=10,scale=90:160,format=gray", "-f", "rawvideo", "-"], capture_output=True).stdout
    g = np.frombuffer(raw, np.uint8).reshape(-1, 160, 90).astype(np.float32)
    d = np.abs(np.diff(g, axis=0)).mean(axis=(1, 2)); n = len(d); k = max(3, int(n * 0.15))
    peak_at = int(np.argmax(d)) / n
    loop = float(np.abs(g[-1] - g[0]).mean())
    res[p.stem] = dict(end_vs_median=round(float(d[-k:].mean() / max(np.median(d), 0.05)), 2), peak_pos=round(peak_at, 2), last_first_diff=round(loop, 1))
json.dump(res, open("refs/ending.json", "w"), indent=1)
v = list(res.values())
print("end motion > 1.5x median:", sum(x["end_vs_median"] > 1.5 for x in v), "of", len(v))
print("biggest motion in last 25 %:", sum(x["peak_pos"] >= 0.75 for x in v))
print("last frame close to first (diff<20):", sum(x["last_first_diff"] < 20 for x in v))
print(res)
