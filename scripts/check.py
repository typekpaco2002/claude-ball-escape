"""Check one of OUR shorts against the rule book with the same measurements as the 20 references.
  python check.py bounce/out/v1.mp4 [--refs]   (--refs: also print the same numbers for the references)"""
import json, subprocess, sys
from pathlib import Path
import numpy as np

def ff(a): return subprocess.run(["ffmpeg", "-v", "error", *a], capture_output=True).stdout
def dur(p): return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)], capture_output=True, text=True).stdout)
def gray(p): return np.frombuffer(ff(["-i", str(p), "-vf", "fps=30,scale=90:160,format=gray", "-f", "rawvideo", "-"]), np.uint8).reshape(-1, 160, 90).astype(np.float32)
def rgb(p): return np.frombuffer(ff(["-i", str(p), "-vf", "fps=2,scale=180:320", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"]), np.uint8).reshape(-1, 320, 180, 3)

def hsv(a):
    a = a.astype(np.float32) / 255; mx, mn = a.max(-1), a.min(-1); d = np.maximum(mx - mn, 1e-6)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    h = np.where(mx == r, (g - b) / d % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return h, np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0), mx

def onset_rate(p):
    sr = 22050; x = np.frombuffer(ff(["-i", str(p), "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"]), np.float32)
    if len(x) < sr: return 0.0
    hop, win = 512, 1024; n = 1 + (len(x) - win) // hop
    spec = np.abs(np.fft.rfft(x[np.arange(win)[None, :] + hop * np.arange(n)[:, None]] * np.hanning(win), axis=1))
    fl = np.maximum(np.diff(np.log1p(spec), axis=0), 0).sum(1); thr = np.median(fl) + 1.5 * np.std(fl)
    keep, last = 0, -99
    for i in range(1, len(fl) - 1):
        if fl[i] > thr and fl[i] >= fl[i - 1] and fl[i] >= fl[i + 1] and (i - last) * hop / sr >= 0.06: keep += 1; last = i
    return keep / (len(x) / sr)

def measure(p):
    g = gray(p); d = np.abs(np.diff(g, axis=0)).mean(axis=(1, 2)); n = len(d)
    cuts = sum(1 for i in range(n) if d[i] > 18 and d[i] > 4 * max(np.median(np.r_[d[max(0, i - 6):max(0, i - 1)], d[i + 2:i + 7]]) if n > 8 else 0, 1.0))
    k = max(3, int(n * 0.15)); end_ratio = float(d[-k:].mean() / max(np.median(d), 0.05)); peak = int(np.argmax(d)) / n
    tail = 0
    for x in d[::-1]:
        if x < 0.35: tail += 1
        else: break
    h, s, v = hsv(rgb(p)); sat = (s > 0.35) & (v > 0.25)
    hist = np.histogram(h[sat], bins=12, range=(0, 360))[0]; share = hist / max(hist.sum(), 1)
    h0, s0, v0 = hsv(rgb(p)[:1])
    return dict(dur=round(dur(p), 1), cuts=cuts, black_bg=round(float((v < 0.12).mean()), 2), hue_bins=int((share >= 0.04).sum()),
                hits_per_s=round(onset_rate(p), 2), payoff_peak=round(peak, 2), end_vs_median=round(end_ratio, 2),
                dead_tail_s=round(tail / 30, 2), frame0_colour=round(float(((s0 > 0.35) & (v0 > 0.25)).mean()), 3))

RULES = [("dur", "55-70 s like the top 3 (62.6/69.2/61.9)", lambda x: 55 <= x <= 70), ("cuts", "0 (one shot)", lambda x: x == 0),
         ("black_bg", ">= 0.6 dark", lambda x: x >= 0.6), ("hue_bins", ">= 6 of 12 hue bins (rainbow)", lambda x: x >= 6),
         ("hits_per_s", ">= 4 (top 3: 4.4/5.5/4.2)", lambda x: x >= 4), ("payoff_peak", "biggest motion in last 25 %", lambda x: x >= 0.75),
         ("end_vs_median", "end moves >= 1.5x the rest", lambda x: x >= 1.5), ("dead_tail_s", "<= 0.5 s still at the end", lambda x: x <= 0.5),
         ("frame0_colour", "setup visible at frame 0", lambda x: x >= 0.02)]

def main():
  if "--refs" in sys.argv:
      rs = {p.stem: measure(p) for p in sorted(Path("refs/videos").glob("*.mp4"))}
      json.dump(rs, open("refs/check_refs.json", "w"), indent=1)
      for key, _, ok in RULES:
          vals = [r[key] for r in rs.values()]; print(f"refs {key:14} median {np.median(vals):6.2f}  pass {sum(ok(x) for x in vals)}/20")
  p = Path(sys.argv[1]); m = measure(p); fails = 0
  print(f"\n{p}")
  for key, rule, ok in RULES:
      good = ok(m[key]); fails += not good
      print(f"  {'OK  ' if good else 'FAIL'} {key:14} {m[key]!s:7}  rule: {rule}")
  print(f"  {len(RULES) - fails}/{len(RULES)} rules pass")
  json.dump(m, open(p.with_suffix(".check.json"), "w"), indent=1)


if __name__ == "__main__":
    main()
