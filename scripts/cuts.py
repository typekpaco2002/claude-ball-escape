"""Real cuts only: a frame jump that is a spike against its neighbours (fast motion is not a cut)."""
import json, subprocess
from pathlib import Path
import numpy as np
out = {}
for p in sorted(Path("refs/videos").glob("*.mp4")):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(p), "-vf", "fps=30,scale=90:160,format=gray", "-f", "rawvideo", "-"], capture_output=True).stdout
    g = np.frombuffer(raw, np.uint8).reshape(-1, 160, 90).astype(np.float32)
    d = np.abs(np.diff(g, axis=0)).mean(axis=(1, 2))
    cuts = []
    for i in range(len(d)):
        nb = np.r_[d[max(0, i - 6):max(0, i - 1)], d[i + 2:i + 7]]
        if d[i] > 18 and d[i] > 4 * max(np.median(nb) if len(nb) else 0, 1.0):
            cuts.append(round((i + 1) / 30, 2))
    out[p.stem] = cuts
json.dump(out, open("refs/cuts.json", "w"), indent=1)
n = [len(v) for v in out.values()]
print("cuts per short:", sorted(n), "median", float(np.median(n)), "zero cuts:", sum(x == 0 for x in n))
for k, v in out.items():
    if v: print(k, v[:8])
