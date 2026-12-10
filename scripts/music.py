"""LF09: the sound, made from the simulation's own events. No samples, no song.
Every bounce = the next note of a 64-note melody written for this video (Am-F-C-G, marimba partials + a mallet click,
so every hit is its own clear attack). Every broken ring = a bell chord + a glass crack + a short low thump.
The escape = a quick rising run into a big A-major chord with an impact, then a shimmer that sounds until the last frame.
Tails are ducked by the next hit, so 4-5 notes a second stay separate. A very quiet pad (no attacks) holds the chord.
The music grows with the rings: + a harmony voice from ring 5, + an octave sparkle on top from ring 10.
  python -X utf8 music.py <sim.json> <out.wav> [--melody melody.json] [--no-report] [--debug]
melody.json (optional) may override mel / roots / chords / final / run and any level in TUNE ("tune": {...}).
Run it from the LF09 folder; the report uses check.py's own onset detector."""
import json, sys
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, sosfiltfilt
from scipy.ndimage import minimum_filter1d, uniform_filter1d

SR = 48000
sim = json.load(open(sys.argv[1], encoding="utf8"))
out = sys.argv[2]
cfg = json.load(open(sys.argv[sys.argv.index("--melody") + 1], encoding="utf8")) if "--melody" in sys.argv else {}

# 64-note melody, 8 notes per chord: Am F C G, then a higher variation. Written for this video, not taken from a song.
MEL = cfg.get("mel", [
    69, 72, 76, 74, 72, 69, 72, 76,   77, 76, 72, 69, 72, 77, 76, 72,
    76, 79, 76, 72, 74, 76, 79, 84,   83, 79, 74, 79, 81, 79, 74, 71,
    81, 76, 72, 76, 81, 84, 83, 81,   77, 81, 84, 81, 77, 76, 77, 81,
    79, 76, 72, 76, 79, 84, 83, 79,   74, 79, 83, 86, 83, 79, 77, 74])
ROOTS = cfg.get("roots", [45, 41, 48, 43])                                   # A F C G (bass)
CHORDS = cfg.get("chords", [[57, 60, 64], [53, 57, 60], [55, 60, 64], [55, 59, 62]])
FINAL = cfg.get("final", [33, 45, 52, 57, 61, 64, 69, 71, 73, 76, 81, 85, 88])  # A major add9, A1 to E6
RUN = cfg.get("run", [57, 61, 64, 69, 73, 76, 81, 85, 88, 93])                 # the rising run into it
# levels (before the master normalise). click = the mallet attack of every bounce, the same for every note.
TUNE = {"note": 0.42, "click": 0.6, "click_lo": 1200, "click_hi": 7000, "click_tau": 0.006, "crack": 0.2, "bell": 0.13, "esc": 1.25,
        "impact": 0.85,
        "thump": 0.35, "pad": 0.012, "harm": 0.17, "spark": 0.09, "build": 0.22, "esc_peak": 0.95, **cfg.get("tune", {})}

hz = lambda m: 440.0 * 2 ** ((m - 69) / 12)
P = sim["P"]; FPS = P["FPS"]; CX = P.get("cx", P.get("W", 1080) / 2)
DUR = sim["frames"] / FPS
N = int(round(DUR * SR))                                       # exactly as long as the video
L = np.zeros(N); R = np.zeros(N)
rng = np.random.default_rng(7)
tt = lambda d: np.arange(int(SR * d)) / SR
sine = lambda f, t: np.sin(2 * np.pi * f * t)


def add(sig, t, pan=0.0, gain=1.0):
    i = int(round(t * SR))
    if i >= N or len(sig) == 0: return
    if i < 0: sig = sig[-i:]; i = 0
    j = min(N, i + len(sig)); s = sig[: j - i] * gain
    a = (np.clip(pan, -1, 1) + 1) * np.pi / 4                    # constant-power pan
    L[i:j] += s * np.cos(a); R[i:j] += s * np.sin(a)


def band(x, lo, hi, order=2): return sosfilt(butter(order, [lo, hi], btype="band", fs=SR, output="sos"), x)


def choke(sig, gap, floor, tau=0.03, tail=0.3):
    """Duck a sound once the next hit lands `gap` s after it: down to `floor` within ~tau, gone `tail` s later."""
    if gap is None: return sig
    i = int(gap * SR)
    if i >= len(sig): return sig
    t = np.arange(len(sig) - i) / SR
    env = (floor + (1 - floor) * np.exp(-t / tau)) * np.clip((tail - t) / 0.04, 0, 1)
    s = sig.copy(); s[i:] *= env
    return s[: i + int(tail * SR)]


# ---------- voices ----------
CLICKS = []
for _ in range(8):                                              # mallet clicks: short bright noise, the attack the ear (and the detector) hears
    c = band(rng.standard_normal(int(SR * 0.016)), TUNE["click_lo"], TUNE["click_hi"]) * np.exp(-tt(0.016) / TUNE["click_tau"])
    CLICKS.append(c / np.sqrt(np.mean(c[: int(SR * 0.004)] ** 2)) * 0.3)   # same energy for every variant


def marimba(m, d=0.8):
    t = tt(d); f = hz(m)
    tau = 0.30 * (523 / f) ** 0.4                               # higher notes ring shorter
    s = sine(f, t) * np.exp(-t / tau) + 0.32 * sine(f * 3.99, t) * np.exp(-t / 0.05) + 0.12 * sine(f * 2, t) * np.exp(-t / 0.1)
    if f * 9.9 < 15000: s += 0.10 * sine(f * 9.9, t) * np.exp(-t / 0.012)
    return s * np.minimum(1, t / 0.0006)


def soft(m, d=0.8, tau=0.25):                                   # harmony / sparkle voice: same partials, no click of its own
    t = tt(d); f = hz(m)
    s = sine(f, t) * np.exp(-t / tau) + 0.2 * sine(f * 3.99, t) * np.exp(-t / 0.04)
    return s * np.minimum(1, t / 0.002)


def bell(m, d=2.2, decay=1.0, att=0.0015):
    t = tt(d); f = hz(m)
    s = sum(a * sine(f * r, t) * np.exp(-t / (dd * decay)) for a, r, dd in
            [(1, 1, 1.2), (0.5, 2.0, 0.8), (0.3, 3.01, 0.5), (0.2, 4.2, 0.3), (0.1, 5.4, 0.2)] if f * r < 16000)
    return s * np.minimum(1, t / att)


def crack(d=0.5, big=1.0):
    """Glass: a bright noise crack plus shards that all start in the first 25 ms (so the break is one attack, not several)."""
    t = tt(d); n = len(t)
    x = band(rng.standard_normal(n), 1500, 8000) * np.exp(-t / (0.03 * big)) * np.minimum(1, t / 0.0005)
    x += 0.5 * band(rng.standard_normal(n), 300, 1500) * np.exp(-t / 0.018)
    for _ in range(7):
        t0 = rng.uniform(0, 0.025); f = rng.uniform(2800, 7500); u = np.clip(t - t0, 0, None)
        x += 0.22 * sine(f, u) * np.exp(-u / rng.uniform(0.05, 0.15)) * (t >= t0) * np.minimum(1, u / 0.0008)
    return x


def thump(f0=140.0, d=0.45, tau=0.11):                          # short, clean low end on a break (high enough for a phone speaker)
    t = tt(d); f = f0 * (0.5 + 0.5 * np.exp(-t / 0.05)); ph = 2 * np.pi * np.cumsum(f) / SR
    return (np.sin(ph) + 0.35 * np.sin(2 * ph)) * np.exp(-t / tau) * np.minimum(1, t / 0.001)


def pad_tone(ms, d, att=0.35, rel=0.35):
    """Sustained chord, static spectrum, slow in and out: it fills the gaps without making a single onset."""
    t = tt(d)
    s = sum(sine(hz(m), t) + 0.25 * sine(2 * hz(m), t) + 0.08 * sine(3 * hz(m), t) for m in ms)
    env = np.minimum(1, t / att) * np.clip((d - t) / rel, 0, 1)
    return s * env


# ---------- the score ----------
ev = sorted(sim["events"], key=lambda e: e["t"])
ball = sim["ball"]
hits = [e for e in ev if e["type"] in ("bounce", "break")]
t_esc = next((e["t"] for e in ev if e["type"] == "escape"), None)
times = np.array([e["t"] for e in hits])


def pan_at(t, w=0.7):
    f = min(len(ball) - 1, max(0, int(round(t * FPS))))
    return float(np.clip((ball[f][0] - CX) / CX * w, -0.85, 0.85))


def next_gap(t, min_gap=0.07):
    """Time from t to the next hit that is at least min_gap later (hits closer than that merge into one sound anyway)."""
    k = np.searchsorted(times, t + min_gap)
    if t_esc is not None and (k >= len(times) or times[k] > t_esc - 0.2):
        return max(min_gap, t_esc - 0.2 - t) if t < t_esc - 0.2 else None
    return float(times[k] - t) if k < len(times) else None


note_i, broken = 0, 0
chord_t = []                                                    # (time, chord index) whenever the chord changes
for e in hits:
    t = e["t"]
    if t_esc is not None and e["type"] == "break" and abs(t - t_esc) < 1e-3:
        broken += 1; continue                                   # the last ring's break is part of the escape
    gap = next_gap(t)
    build = 1 - TUNE["build"] * (1 - min(1.0, t / (t_esc or DUR)))  # slow crescendo to the escape (not on the clicks)
    if e["type"] == "bounce":
        m = MEL[note_i % len(MEL)]; c = (note_i // 8) % 4
        if note_i % 8 == 0:
            chord_t.append((t, c))
            b = np.sin(2 * np.pi * hz(ROOTS[c]) * tt(1.6)) * np.exp(-tt(1.6) / 0.7) * np.minimum(1, tt(1.6) / 0.012)
            ng = next((x for x in times if x > t + 1.2), None)  # the bass rings until about the next chord
            add(choke(b, None if ng is None else ng - t, 0.0, 0.08, 0.15), t, 0, 0.22 * build)
        vel = (1.0 if note_i % 8 == 0 else 0.86) * rng.uniform(0.95, 1.05)
        pan = pan_at(t)
        add(choke(marimba(m), gap, 0.28), t, pan, TUNE["note"] * vel * build)
        add(CLICKS[note_i % 8], t, pan, TUNE["click"])
        if broken >= 5:                                         # harmony: the chord tone a third-ish below the melody
            ch = [x + 12 * o for x in CHORDS[c] for o in (0, 1, 2)]
            h = max([x for x in ch if x <= m - 3], default=m - 12)
            add(choke(soft(h), gap, 0.25), t, -pan * 0.6, TUNE["harm"] * build)
        if broken >= 10:                                        # octave sparkle on top
            add(choke(soft(m + 12, tau=0.12), gap, 0.2), t, pan * 0.8, TUNE["spark"] * build)
        note_i += 1
    else:                                                       # a ring breaks: bigger, brighter, a different sound
        c = (max(note_i - 1, 0) // 8) % 4; k = e.get("ring", broken)
        lift = 1 + 0.5 * k / max(1, P.get("n", 20) - 1)          # later rings break bigger
        for j, m in enumerate(sorted(CHORDS[c]) + [CHORDS[c][0] + 12]):
            add(choke(bell(m + 12, 1.6), gap, 0.45, 0.05, 0.6), t + 0.004 * j, (j - 1.5) * 0.35, TUNE["bell"] * lift)
        add(choke(crack(), gap, 0.3, 0.03, 0.25), t, pan_at(t), TUNE["crack"] * lift)
        add(thump(), t, 0, TUNE["thump"] * lift)
        broken += 1

# quiet pad on the chord (no attacks): from each chord change to the next, crossfaded
for i, (t, c) in enumerate(chord_t):
    t1 = chord_t[i + 1][0] if i + 1 < len(chord_t) else (t_esc if t_esc else DUR)
    if t_esc is not None and t >= t_esc: break
    d = min(t1, t_esc or DUR) - t + 0.35
    add(pad_tone([ROOTS[c] + 12] + CHORDS[c], d), t, 0, TUNE["pad"])

# ---------- the escape: run -> big chord + impact -> shimmer to the last frame ----------
if t_esc is not None:
    te = t_esc
    tail = DUR - te                                             # the chord and the shimmer must still sound at the last frame
    run_s = 0.16
    for j, m in enumerate(RUN):                                 # quick rising run into the chord (legato, crescendo)
        tj = te - run_s + run_s * j / len(RUN)
        add(soft(m, 0.35, 0.09), tj, -0.6 + 1.2 * j / (len(RUN) - 1), 0.10 + 0.22 * j / (len(RUN) - 1))
    # impact: noise burst + low boom + two glass layers + a mallet hit on the chord
    tn = tt(min(1.2, tail + 0.1))
    burst = rng.standard_normal((len(tn), 2))
    sos = butter(2, 9000, fs=SR, output="sos")
    burst = sosfilt(sos, burst, axis=0) * (np.exp(-tn / 0.07) + 0.12 * np.exp(-tn / 0.45))[:, None] * np.minimum(1, tn / 0.0008)[:, None]
    i0 = int(round(te * SR)); j0 = min(N, i0 + len(tn))
    k = TUNE["impact"]
    L[i0:j0] += 0.4 * k * burst[: j0 - i0, 0]; R[i0:j0] += 0.4 * k * burst[: j0 - i0, 1]
    add(thump(90, min(1.6, tail + 0.1), 0.45), te, 0, 0.6 * k)
    add(crack(0.7, 1.8), te, -0.4, 0.5 * k); add(crack(0.7, 1.8), te, 0.4, 0.5 * k)
    for j, m in enumerate(FINAL):
        if m >= 52: add(marimba(m, 0.8), te, (j / len(FINAL) - 0.5) * 1.2, 0.16)
    # the big chord: bells across five octaves, long decay so they still ring at the end
    dd = tail + 0.2
    for j, m in enumerate(FINAL):
        add(bell(m, dd, decay=2.6 if m < 60 else 2.0), te, (j / len(FINAL) - 0.5) * 1.4, (0.2 if m < 50 else 0.17) * TUNE["esc"])
    # shimmer: high chord tones with slow, offset tremolos (no attacks), rising in, holding to the last sample
    ts = tt(dd)
    env = np.minimum(1, ts / 0.25) * (0.75 + 0.25 * np.exp(-ts / 1.5))
    for j, m in enumerate([81, 85, 88, 93, 97, 100]):
        rate = 0.9 + 0.37 * j; ph = j * 1.3
        trem = 1 - 0.35 * (0.5 + 0.5 * np.sin(2 * np.pi * rate * ts + ph))
        s = (sine(hz(m), ts) + 0.3 * sine(2 * hz(m) * 1.001, ts)) * trem * env
        add(s, te + 0.02, (-1) ** j * 0.6, 0.045)
    add(pad_tone([45, 57, 61, 64, 69], dd, att=0.15, rel=0.02), te, 0, 0.05)  # the pad lands on A major too

# ---------- master: clean low end, gentle limiter, peak at -1.3 dBFS ----------
mix = np.stack([L, R], 1)
mix = sosfiltfilt(butter(2, 32, btype="high", fs=SR, output="sos"), mix, axis=0)  # nothing below ~30 Hz
pre = np.abs(mix[: int((t_esc - 0.25) * SR)]).max() if t_esc else 0   # look-ahead limiter: the escape may peak no higher than the
ceil = pre * TUNE["esc_peak"] if pre > 0 else np.percentile(np.abs(mix).max(1), 99.97)  # loudest hit before it; it wins on density
B = 48                                                          # 1 ms blocks: instant attack 5 ms ahead, 80 ms release
blk = np.abs(mix[: N // B * B]).max(1).reshape(-1, B).max(1)
gt = minimum_filter1d(np.minimum(1.0, ceil / np.maximum(blk, 1e-9)), 11)
gb = np.empty_like(gt); acc = 1.0; rel = 1 - np.exp(-1 / 80)
for i, v in enumerate(gt):
    acc = v if v < acc else acc + (1 - acc) * rel; gb[i] = acc
gb = uniform_filter1d(gb, 3)
g = np.ones(N); g[: len(gb) * B] = np.interp(np.arange(len(gb) * B), np.arange(len(gb)) * B + B / 2, gb)
mix = mix * g[:, None]
fade = int(0.006 * SR); mix[-fade:] *= np.linspace(1, 0.0, fade)[:, None] ** 0.5   # no click when the loop restarts
pk = float(np.abs(mix).max()); mix = mix / max(pk, 1e-9) * 0.86     # -1.3 dBFS sample peak, true peak under -1
gr_db = 20 * np.log10(np.maximum(g, 1e-9))
esc_zone = np.zeros(N, bool)
if t_esc is not None: esc_zone[int((t_esc - 0.2) * SR): int((t_esc + 1.0) * SR)] = True
sf.write(out, mix.astype(np.float32), SR, subtype="PCM_16")
if "--debug" in sys.argv and t_esc is not None:
    print("GR profile", [(d, round(float(gr_db[min(N - 1, int((t_esc + d) * SR))]), 1)) for d in (-0.1, 0, 0.01, 0.03, 0.06, 0.1, 0.2, 0.3, 0.5, 0.8, 1.2, 1.8, 2.3)])

info = {"sim": sys.argv[1], "seconds": round(N / SR, 3), "frames_over_fps": round(DUR, 3), "notes": note_i, "breaks": broken,
        "limiter_max_gr_db": round(float(gr_db.min()), 1),
        "limiter_max_gr_db_outside_escape": round(float(gr_db[~esc_zone].min()), 1),
        "limited_over_1db_s_outside_escape": round(float((gr_db[~esc_zone] < -1).sum() / SR), 3),
        "limited_over_1db_s_in_escape": round(float((gr_db[esc_zone] < -1).sum() / SR), 3), "peak_dbfs": round(float(20 * np.log10(np.abs(mix).max())), 2)}

if "--no-report" not in sys.argv:
    import check                                                # the same detector used on the 20 references
    sr = 22050; x = np.frombuffer(check.ff(["-i", out, "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"]), np.float32)
    hop, win = 512, 1024; n = 1 + (len(x) - win) // hop
    spec = np.abs(np.fft.rfft(x[np.arange(win)[None, :] + hop * np.arange(n)[:, None]] * np.hanning(win), axis=1))
    fl = np.maximum(np.diff(np.log1p(spec), axis=0), 0).sum(1); thr = np.median(fl) + 1.5 * np.std(fl)
    ons, last = [], -99
    for i in range(1, len(fl) - 1):
        if fl[i] > thr and fl[i] >= fl[i - 1] and fl[i] >= fl[i + 1] and (i - last) * hop / sr >= 0.06: ons.append(i); last = i
    ot = (np.array(ons) + 1) * hop / sr + win / sr / 2           # centre of the later window
    evt = np.array([e["t"] for e in ev if e["type"] in ("bounce", "break", "escape")])
    off = float(np.median([o - evt[np.argmin(np.abs(evt - o))] for o in ot])) if len(ot) else 0.0
    matched = sum(1 for o in ot if np.min(np.abs(evt - (o - off))) < 0.04)
    # events the detector cannot split at all (< 70 ms after the previous one)
    res, lt = 0, -9
    for te_ in np.array([e["t"] for e in hits]):
        if te_ - lt >= 0.0697: res += 1; lt = te_
    mono = mix.mean(1); rms = lambda a: 20 * np.log10(np.sqrt(np.mean(a ** 2)) + 1e-12)
    w1 = int(SR)
    roll = np.sqrt(uniform_filter1d(mono ** 2, w1))
    info.update({"onset_rate": round(check.onset_rate(out), 2), "events_per_s": round(len(hits) / DUR, 2),
                 "onsets": len(ons), "hits": len(hits), "onsets_on_a_hit": matched, "extra_onsets": len(ons) - matched,
                 "splittable_hits_max": res, "onset_vs_events_pct": round(100 * len(ons) / max(1, len(hits)), 1)})
    if t_esc is not None:
        a, b = int(t_esc * SR), int(min(DUR, t_esc + 1.0) * SR)
        p0 = int((t_esc - 0.25) * SR)                           # "rest" = everything up to 0.25 s before the escape
        info.update({"escape_rms_db": round(rms(mono[a:b]), 1), "escape_to_end_rms_db": round(rms(mono[a:]), 1),
                     "rest_rms_db": round(rms(mono[:p0]), 1),
                     "loudest_1s_before_escape_db": round(float(20 * np.log10(roll[w1 // 2: p0 - w1 // 2].max())), 1),
                     "last_100ms_rms_db": round(rms(mono[-int(0.1 * SR):]), 1)})
print(json.dumps(info))
