"""LF09 step 2: measure every reference short instead of eyeballing it.
  python measure.py refs/videos  ->  refs/measure.json, refs/sheets/<id>.jpg, refs/first_frames.jpg
Per video: length, fps, size; hard cuts and motion from every frame at 30 fps (grey 90x160);
colour from 2 fps (brightness, saturation, share of near-black pixels, top hues);
sound: note/hit onsets per second (spectral flux peaks), loudness; a 30-frame contact sheet (every ~2 s)."""
import json, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

SRC = Path(sys.argv[1]); OUT = SRC.parent
(OUT / "sheets").mkdir(exist_ok=True)


def ff(args, **kw):
    return subprocess.run(["ffmpeg", "-v", "error", *args], capture_output=True, **kw).stdout


def probe(p):
    j = json.loads(subprocess.run(["ffprobe", "-v", "error", "-print_format", "json", "-show_streams", "-show_format", str(p)], capture_output=True).stdout)
    v = next(s for s in j["streams"] if s["codec_type"] == "video")
    n, d = v["r_frame_rate"].split("/")
    return float(j["format"]["duration"]), float(n) / float(d), int(v["width"]), int(v["height"]), any(s["codec_type"] == "audio" for s in j["streams"])


def frames(p, fps, w, h, fmt="gray"):
    ch = 1 if fmt == "gray" else 3
    raw = ff(["-i", str(p), "-vf", f"fps={fps},scale={w}:{h}", "-pix_fmt", fmt, "-f", "rawvideo", "-"])
    return np.frombuffer(raw, np.uint8).reshape(-1, h, w, ch) if ch == 3 else np.frombuffer(raw, np.uint8).reshape(-1, h, w)


def rgb2hsv(a):
    a = a.astype(np.float32) / 255
    mx, mn = a.max(-1), a.min(-1)
    s = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    d = np.maximum(mx - mn, 1e-6)
    h = np.where(mx == r, (g - b) / d % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return h, s, mx


def onsets(p):
    sr = 22050
    raw = ff(["-i", str(p), "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"])
    x = np.frombuffer(raw, np.float32)
    if len(x) < sr: return 0.0, 0, -99.0
    hop, win = 512, 1024
    n = 1 + (len(x) - win) // hop
    idx = np.arange(win)[None, :] + hop * np.arange(n)[:, None]
    spec = np.abs(np.fft.rfft(x[idx] * np.hanning(win), axis=1))
    flux = np.maximum(np.diff(np.log1p(spec), axis=0), 0).sum(1)
    thr = np.median(flux) + 1.5 * np.std(flux)
    pk = [i for i in range(1, len(flux) - 1) if flux[i] > thr and flux[i] >= flux[i - 1] and flux[i] >= flux[i + 1]]
    keep, last = [], -99
    for i in pk:  # at least 60 ms apart
        if (i - last) * hop / sr >= 0.06: keep.append(i); last = i
    rms = 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-9)
    return len(keep) / (len(x) / sr), len(keep), round(float(rms), 1)


res = {}
vids = sorted(SRC.glob("*.mp4"))
firsts = []
for p in vids:
    vid = p.stem
    dur, fps, w, h, has_a = probe(p)
    g = frames(p, 30, 90, 160).astype(np.float32)
    d = np.abs(np.diff(g, axis=0)).mean(axis=(1, 2))
    cuts = [round((i + 1) / 30, 2) for i, x in enumerate(d) if x > 22]
    c = frames(p, 2, 180, 320, "rgb24")
    hh, ss, vv = rgb2hsv(c)
    sat = ss > 0.35
    hist = np.histogram(hh[sat & (vv > 0.25)], bins=12, range=(0, 360))[0]
    top = [int(i * 30) for i in np.argsort(hist)[::-1][:3] if hist[i] > 0]
    rate, n_on, rms = onsets(p) if has_a else (0, 0, -99)
    res[vid] = dict(dur=round(dur, 1), fps=round(fps, 2), size=f"{w}x{h}", cuts=len(cuts), cut_times=cuts[:12],
                    motion=round(float(d.mean()), 2), still_share=round(float((d < 0.35).mean()), 2),
                    bright=round(float(vv.mean()), 3), sat=round(float(ss.mean()), 3),
                    black_bg=round(float((vv < 0.12).mean()), 3), colourful=round(float(sat.mean()), 3), top_hues=top,
                    onsets_per_s=round(rate, 2), onsets=n_on, rms_db=rms)
    # contact sheet: 30 frames, 6x5, 144x256 each, time stamp
    k = 30; times = np.linspace(0.05, dur - 0.1, k)
    sheet = Image.new("RGB", (6 * 144, 5 * 256), "black"); dr = ImageDraw.Draw(sheet)
    for i, t in enumerate(times):
        raw = ff(["-ss", f"{t:.2f}", "-i", str(p), "-frames:v", "1", "-vf", "scale=144:256", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"])
        if len(raw) == 144 * 256 * 3:
            im = Image.frombytes("RGB", (144, 256), raw); sheet.paste(im, ((i % 6) * 144, (i // 6) * 256))
            if i == 0: firsts.append((vid, im))
        dr.text(((i % 6) * 144 + 4, (i // 6) * 256 + 4), f"{t:.0f}s", fill="yellow")
    sheet.save(OUT / "sheets" / f"{vid}.jpg", quality=80)
    print(vid, res[vid], flush=True)

# all first frames on one sheet: what the viewer sees at frame 0
if firsts:
    cols = 10; rows = (len(firsts) + cols - 1) // cols
    fs = Image.new("RGB", (cols * 144, rows * 256), "black")
    for i, (vid, im) in enumerate(firsts): fs.paste(im, ((i % cols) * 144, (i // cols) * 256))
    fs.save(OUT / "first_frames.jpg", quality=85)
json.dump(res, open(OUT / "measure.json", "w"), indent=1)
print("measured", len(res))
