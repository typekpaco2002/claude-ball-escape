import { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, Audio, staticFile, useCurrentFrame, interpolate, Easing } from "remotion";
import sim from "../public/sim.json";
import { STYLE as S } from "./style";

// Everything on screen is computed from sim.json (positions per frame) and the time. Nothing is random at render time:
// rnd() is a fixed hash, so every render of a frame is identical.
type Ring = { r: number; w: number; a0: number; gap: number; breakT: number | null };
type Ev = { t: number; type: string; ring?: number };
const RINGS = sim.rings as Ring[];
const EVENTS = (sim.events as Ev[]).slice().sort((a, b) => a.t - b.t);
const BALL = sim.ball as [number, number][];
const P = sim.P as unknown as { cx: number; cy: number; th: number; ballR: number; n: number; FPS: number };
const N = RINGS.length;
const FPS = P.FPS || 60;
const ESC = (sim.escapeT as number | null) ?? Number.POSITIVE_INFINITY;
export const SIM_FRAMES = BALL.length;

const TAU = Math.PI * 2;
const CX = P.cx, CY = P.cy, TH = P.th, BR = P.ballR;
const ROUT = Math.max(...RINGS.map((r) => r.r)) + TH / 2;
const BOUNCES = EVENTS.filter((e) => e.type === "bounce");
const BREAKS = EVENTS.filter((e) => e.type === "break");
const ESC_FRAME = Math.min(BALL.length - 1, Math.round(ESC * FPS));
const ESC_POS = BALL[Math.max(0, ESC_FRAME)] ?? [CX, CY];

// layout: the title sits on top, the counter just under the outermost ring. Effects of ordinary breaks stay between.
export const TITLE_BOTTOM = S.titleY + S.titleSize * 2 * 1.04;
export const COUNTER_TOP = Math.min(1920 - 300, CY + ROUT + S.counterGap);
const CLIP_TOP = TITLE_BOTTOM + 16;
const CLIP_BOT = COUNTER_TOP - 8;

const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (a: number, b: number, x: number) => { const k = clamp01((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const hue = (i: number, t: number) => (((S.hue0 + (i * S.hueSpan) / Math.max(1, N - 1) + S.hueDrift * t) % 360) + 360) % 360;
const hsl = (h: number, l: number, a = 1) => `hsla(${h.toFixed(1)}, ${S.sat}%, ${l.toFixed(1)}%, ${a.toFixed(3)})`;
const standing = (rg: Ring, t: number) => rg.breakT === null || rg.breakT > t;
const curRing = (t: number) => { const i = RINGS.findIndex((r) => standing(r, t)); return i < 0 ? N : i; };
const lastIdx = (arr: Ev[], t: number) => { let lo = 0, hi = arr.length - 1, k = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (arr[m].t <= t) { k = m; lo = m + 1; } else hi = m - 1; } return k; };
// alpha factor for things that drift into the title or counter band
const band = (y: number) => { const e = Math.min(y - CLIP_TOP, CLIP_BOT - y); return e >= 50 ? 1 : e <= 0 ? S.hudDim : S.hudDim + (1 - S.hudDim) * (e / 50); };
// tile layout of a ring: n tiles over the closed part, each with a dark slit
const tiles = (rg: Ring) => {
  const open = TAU - rg.gap, nt = Math.max(6, Math.round((open * rg.r) / S.tileLen)), step = open / nt;
  return { nt, step, slit: Math.min(step * 0.45, S.tileGap / rg.r) };
};
// a point moving with linear drag k and gravity g, after time u
const drag = (x0: number, y0: number, vx: number, vy: number, k: number, g: number, u: number): [number, number, number, number] => {
  const e = Math.exp(-k * u), f = (1 - e) / k;
  return [x0 + vx * f, y0 + vy * f + (g / k) * (u - f), vx * e, vy * e + (g / k) * (1 - e)];
};

const drawRings = (ctx: CanvasRenderingContext2D, t: number, cur: number, flash: number[]) => {
  const te = t - ESC;
  for (let i = N - 1; i >= cur; i--) {
    const rg = RINGS[i], isCur = i === cur, fl = flash[i];
    const gc = rg.a0 + rg.w * t, h = hue(i, t);
    // the last ring heats up to white just before the escape
    const heat = i === N - 1 ? smooth(-S.preGlow, 0, te) : 0;
    const L = isCur ? S.lightCur + fl * 26 + heat * 30 : S.lightRest;
    const alpha = isCur ? 1 : Math.max(S.restAlphaMin, S.restAlpha - S.restAlphaStep * (i - cur - 1));
    const lw = TH * (isCur ? S.curThick : 1) + fl * 3 + heat * 6;
    const { nt, step, slit } = tiles(rg);
    ctx.beginPath();
    for (let s = 0; s < nt; s++) {
      const a = gc + rg.gap / 2 + s * step + slit / 2, b = a + step - slit;
      ctx.moveTo(CX + Math.cos(a) * rg.r, CY + Math.sin(a) * rg.r);
      ctx.arc(CX, CY, rg.r, a, b);
    }
    ctx.lineCap = "butt"; ctx.lineWidth = lw; ctx.strokeStyle = hsl(h, L, alpha);
    if (isCur) { ctx.shadowColor = hsl(h, 60, 1); ctx.shadowBlur = S.curGlow + fl * 30 + heat * 40; }
    ctx.stroke(); ctx.shadowBlur = 0;
    if (isCur) { ctx.lineWidth = Math.max(2, lw * S.curCore); ctx.strokeStyle = `rgba(255,255,255,${(0.28 + 0.6 * fl + 0.6 * heat).toFixed(3)})`; ctx.stroke(); }
    // bright ticks on both edges of the gap, so every opening reads
    ctx.lineWidth = S.gapTickW; ctx.lineCap = "round";
    ctx.strokeStyle = `rgba(255,255,255,${isCur ? S.gapTickCur : S.gapTickRest})`;
    ctx.beginPath();
    for (const a of [gc + rg.gap / 2, gc - rg.gap / 2]) {
      const r1 = rg.r - lw / 2 - 3, r2 = rg.r + lw / 2 + 3;
      ctx.moveTo(CX + Math.cos(a) * r1, CY + Math.sin(a) * r1); ctx.lineTo(CX + Math.cos(a) * r2, CY + Math.sin(a) * r2);
    }
    ctx.stroke();
  }
};

// the last few rings: every hit lights the inside of the ring, more with every ring that is gone (tension before the payoff)
const drawImpact = (ctx: CanvasRenderingContext2D, t: number, left: number) => {
  const I = S.impact * clamp01((S.impactFrom - left) / Math.max(1, S.impactFrom - 1));
  if (I <= 0 || left <= 0) return;
  for (let j = lastIdx(BOUNCES, t); j >= 0 && t - BOUNCES[j].t < S.impactLife; j--) {
    const e = BOUNCES[j], age = t - e.t, i = Math.min(N - 1, e.ring ?? 0);
    const [px, py] = BALL[Math.min(BALL.length - 1, Math.round(e.t * FPS))];
    const a = I * Math.pow(1 - age / S.impactLife, 1.6), rr = S.impactR * (0.7 + 0.3 * (age / S.impactLife));
    const g = ctx.createRadialGradient(px, py, 0, px, py, rr);
    g.addColorStop(0, hsl(hue(i, t), 60, a)); g.addColorStop(1, hsl(hue(i, t), 60, 0));
    ctx.fillStyle = g; ctx.fillRect(px - rr, py - rr, rr * 2, rr * 2);
  }
};

const drawShards = (ctx: CanvasRenderingContext2D, t: number, finalOnly: boolean) => {
  for (const e of BREAKS) {
    if (e.t > t) break;
    const i = e.ring ?? 0, age = t - e.t, big = e.t >= ESC - 1e-6;
    if (big !== finalOnly) continue;
    if (!big && age > S.shardLife) continue;
    const rg = RINGS[i], gc = rg.a0 + rg.w * e.t, { nt, step, slit } = tiles(rg), h = hue(i, t);
    const len = Math.max(4, (step - slit) * rg.r);
    // ordinary break: a white ring pops outward once
    if (!big && age < S.breakWave) {
      const k = age / S.breakWave;
      ctx.strokeStyle = `rgba(255,255,255,${(0.7 * (1 - k)).toFixed(3)})`; ctx.lineWidth = 6 * (1 - k) + 1;
      ctx.beginPath(); ctx.arc(CX, CY, rg.r + k * S.breakWavePx, 0, TAU); ctx.stroke();
    }
    ctx.fillStyle = hsl(h, big ? 66 : 62, 1);
    for (let s = 0; s < nt; s++) {
      const a = gc + rg.gap / 2 + (s + 0.5) * step, seed = i * 131 + s;
      const sp = (big ? S.escShardSpeed : S.shardSpeed) * (0.55 + 0.9 * rnd(seed));
      const vt = rg.w * rg.r * 0.6;
      const vx = Math.cos(a) * sp - Math.sin(a) * vt, vy = Math.sin(a) * sp + Math.cos(a) * vt;
      const [x, y] = big
        ? drag(CX + Math.cos(a) * rg.r, CY + Math.sin(a) * rg.r, vx, vy, 0.9, S.shardG * 0.6, age)
        : [CX + Math.cos(a) * rg.r + vx * age, CY + Math.sin(a) * rg.r + vy * age + 0.5 * S.shardG * age * age];
      const d = Math.hypot(x - CX, y - CY);
      let al = big ? band(y) * (0.55 + 0.45 * Math.cos(age * 6 + s)) : (1 - age / S.shardLife) * (1 - smooth(ROUT - 10, ROUT + S.shardFadePx, d));
      al *= big ? 1 : band(y);
      if (al <= 0.01 || x < -60 || x > 1140 || y < -60 || y > 1980) continue;
      ctx.save(); ctx.globalAlpha = al; ctx.translate(x, y); ctx.rotate(a + Math.PI / 2 + (rnd(seed + 7) - 0.5) * 9 * age);
      ctx.fillRect(-len / 2, -TH / 2, len, TH); ctx.restore();
    }
  }
};

const drawSparks = (ctx: CanvasRenderingContext2D, t: number) => {
  const life = S.sparkLife;
  for (let j = lastIdx(BOUNCES, t); j >= 0 && t - BOUNCES[j].t < life; j--) {
    const e = BOUNCES[j], age = t - e.t, i = Math.min(N - 1, e.ring ?? 0);
    const [px, py] = BALL[Math.min(BALL.length - 1, Math.round(e.t * FPS))];
    const nx = CX - px, ny = CY - py, base = Math.atan2(ny, nx);
    ctx.fillStyle = hsl(hue(i, t), 72, 1 - age / life);
    for (let k = 0; k < S.sparks; k++) {
      const a = base + (rnd(j * 13 + k) - 0.5) * 1.8, sp = S.sparkSpeed * (0.4 + 0.6 * rnd(j * 17 + k + 3));
      const dd = sp * age * (1 - age / (2 * life));
      ctx.beginPath(); ctx.arc(px + Math.cos(a) * dd, py + Math.sin(a) * dd, 3.5 * (1 - age / life) + 1, 0, TAU); ctx.fill();
    }
  }
};

// the payoff: hundreds of rainbow particles, aftershocks, shockwaves and light rays, moving until the last frame
type Burst = { t0: number; n: number; seed: number; x: (k: number) => number; y: (k: number) => number; dir: (k: number) => number; speed: (k: number) => number };
const lastR = RINGS[N - 1]?.r ?? ROUT;
const BURSTS: Burst[] = [
  // the last ring turns to dust: 55 % of the particles start on it, most fly out, some fall in
  { t0: 0, n: Math.round(S.burstN * 0.55), seed: 1, x: (k) => CX + Math.cos(rnd(k * 3 + 1) * TAU) * lastR, y: (k) => CY + Math.sin(rnd(k * 3 + 1) * TAU) * lastR,
    dir: (k) => rnd(k * 3 + 1) * TAU + (rnd(k * 5 + 2) < 0.3 ? Math.PI : 0) + (rnd(k * 7 + 3) - 0.5) * 0.5, speed: (k) => 160 + Math.pow(rnd(k * 11 + 4), 1.6) * S.burstSpeed },
  // the rest bursts from the point where the ball got out
  { t0: 0, n: Math.round(S.burstN * 0.45), seed: 2, x: () => ESC_POS[0], y: () => ESC_POS[1],
    dir: (k) => rnd(k * 3 + 5) * TAU, speed: (k) => 120 + Math.pow(rnd(k * 11 + 6), 1.3) * S.burstSpeed },
  // aftershocks inside the ring area keep the screen moving to the end
  ...S.aftershocks.map((t0, m) => {
    const ox = CX + (rnd(m * 41 + 9) - 0.5) * ROUT * 1.0, oy = CY + (rnd(m * 43 + 8) - 0.5) * ROUT * 1.0;
    return { t0, n: S.aftershockN, seed: 10 + m, x: () => ox, y: () => oy, dir: (k: number) => rnd(k * 3 + 7 + m) * TAU, speed: (k: number) => 140 + Math.pow(rnd(k * 11 + 8 + m), 1.2) * S.burstSpeed * 0.55 } as Burst;
  }),
];

const drawEscape = (ctx: CanvasRenderingContext2D, t: number) => {
  const te = t - ESC;
  if (te < 0) return;
  // light rays turning behind everything
  if (S.rays > 0 && te > 0.05) {
    const g = ctx.createConicGradient(te * S.raySpin, CX, CY), a = S.rays * smooth(0.05, 0.5, te), R = S.rayN * 2;
    for (let k = 0; k < R; k++) {
      const c = k % 2 ? "rgba(0,0,0,0)" : hsl(hue((k * 7) % N, t), 60, a);
      g.addColorStop(k / R, c); g.addColorStop((k + 0.98) / R, c);
    }
    ctx.fillStyle = g; ctx.fillRect(-100, -100, 1280, 2120);
  }
  // shockwaves
  for (let w = 0; w < S.waves; w++) {
    const u = te - w * 0.09; if (u < 0 || u > S.waveLife) continue;
    const k = u / S.waveLife, r = ROUT * 0.5 + Easing.out(Easing.cubic)(k) * 1500, fi = smooth(0, 0.1, u);
    ctx.strokeStyle = w === 0 ? `rgba(255,255,255,${(0.95 * (1 - k) * fi).toFixed(3)})` : hsl(hue(w * 6, t), 65, 0.9 * (1 - k) * fi);
    ctx.lineWidth = 30 * (1 - k) + 2; ctx.beginPath(); ctx.arc(CX, CY, r, 0, TAU); ctx.stroke();
  }
  ctx.globalCompositeOperation = "lighter"; ctx.lineCap = "round";
  // white starburst + bloom where the ball broke out
  if (te < S.starLife) {
    const k = te / S.starLife, [ox, oy] = ESC_POS;
    const bl = ctx.createRadialGradient(ox, oy, 0, ox, oy, 380 * (0.6 + k));
    bl.addColorStop(0, `rgba(255,255,255,${(0.9 * (1 - k) * smooth(0, 0.12, te)).toFixed(3)})`); bl.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = bl; ctx.fillRect(ox - 800, oy - 800, 1600, 1600);
    for (let s = 0; s < S.starRays; s++) {
      const a = rnd(s * 19 + 77) * TAU, sn = Math.sin(a);
      // a ray stops before it reaches the title or the counter band
      const room = sn < -0.01 ? (oy - CLIP_TOP) / -sn : sn > 0.01 ? (CLIP_BOT - oy) / sn : 2000;
      const l = Math.min(Math.max(0, room), (260 + rnd(s * 23 + 5) * 900)) * Easing.out(Easing.cubic)(Math.min(1, k * 2.2));
      ctx.strokeStyle = s % 3 ? `rgba(255,255,255,${(0.85 * (1 - k)).toFixed(3)})` : hsl(hue(s % N, t), 70, 0.9 * (1 - k));
      ctx.lineWidth = (3 + rnd(s * 29 + 1) * 7) * (1 - k * 0.6);
      ctx.beginPath(); ctx.moveTo(ox + Math.cos(a) * l * 0.25, oy + Math.sin(a) * l * 0.25); ctx.lineTo(ox + Math.cos(a) * l, oy + Math.sin(a) * l); ctx.stroke();
    }
  }
  // particles (additive); every aftershock pops with a small bloom of its own
  for (const b of BURSTS) {
    const u = te - b.t0; if (u < 0) continue;
    if (b.t0 > 0 && u < S.popLife) {
      const k = u / S.popLife, ox = b.x(0), oy = b.y(0), rr = S.popR * (0.5 + 0.5 * k);
      const bl = ctx.createRadialGradient(ox, oy, 0, ox, oy, rr);
      bl.addColorStop(0, hsl(hue(b.seed * 5, t), 85, S.popA * smooth(0, 0.05, u) * (1 - k))); bl.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = bl; ctx.fillRect(ox - rr, oy - rr, rr * 2, rr * 2);
    }
    for (let k = 0; k < b.n; k++) {
      const id = b.seed * 10007 + k, a = b.dir(k), sp = b.speed(k);
      const [x, y, vx, vy] = drag(b.x(k), b.y(k), Math.cos(a) * sp, Math.sin(a) * sp, S.burstDrag, S.burstG, u);
      if (x < -40 || x > 1120 || y < -40 || y > 1960) continue;
      const sz = S.partMin + rnd(id + 1) * (S.partMax - S.partMin), tw = 1 - S.twinkle * (0.5 + 0.5 * Math.sin(t * (18 + rnd(id + 2) * 22) + rnd(id + 3) * TAU));
      const al = tw * band(y) * smooth(0, 0.1, u) * (1 - 0.3 * smooth(1.2, 2.6, u));
      ctx.strokeStyle = hsl(hue(Math.floor(rnd(id + 4) * N), t), 58 + rnd(id + 5) * 18, al); ctx.lineWidth = sz;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - vx * S.streak - 0.3, y - vy * S.streak); ctx.stroke();
    }
  }
  ctx.globalCompositeOperation = "source-over";
};

// trail = one tapered polygon (no beads), faded from the tail to the head with a gradient
const trailPath = (ctx: CanvasRenderingContext2D, pts: [number, number][], w0: number, w1: number) => {
  const n = pts.length, L: [number, number][] = [], R: [number, number][] = [];
  for (let k = 0; k < n; k++) {
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(n - 1, k + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1]; const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
    const w = w0 + ((w1 - w0) * k) / Math.max(1, n - 1);
    L.push([pts[k][0] - dy * w, pts[k][1] + dx * w]); R.push([pts[k][0] + dy * w, pts[k][1] - dx * w]);
  }
  ctx.beginPath(); ctx.moveTo(L[0][0], L[0][1]);
  for (let k = 1; k < n; k++) ctx.lineTo(L[k][0], L[k][1]);
  for (let k = n - 1; k >= 0; k--) ctx.lineTo(R[k][0], R[k][1]);
  ctx.closePath();
};

const drawBall = (ctx: CanvasRenderingContext2D, t: number, f: number, cur: number) => {
  const idx = Math.min(f, BALL.length - 1), esc = t >= ESC;
  const n = esc ? S.escTrail : S.trail;
  const pts = BALL.slice(Math.max(0, idx - n), idx + 1);
  if (pts.length >= 2) {
    const [tx, ty] = pts[0], [hx, hy] = pts[pts.length - 1];
    trailPath(ctx, pts, BR * 0.15, BR * 0.92);
    if (Math.hypot(hx - tx, hy - ty) > BR * 2) {
      const g = ctx.createLinearGradient(tx, ty, hx, hy);
      if (esc) { for (let k = 0; k <= 6; k++) g.addColorStop(k / 6, hsl(hue(Math.floor((k / 6) * (N - 1)), t), 64, 0.95 * Math.pow(k / 6, 0.7))); }
      else { const h = hue(Math.min(cur, N - 1), t); g.addColorStop(0, hsl(h, 70, 0)); g.addColorStop(0.6, hsl(h, 72, 0.5)); g.addColorStop(1, hsl(h, 82, 0.9)); }
      ctx.fillStyle = g;
    } else ctx.fillStyle = hsl(hue(Math.min(cur, N - 1), t), 72, 0.45);
    ctx.fill();
  }
  const [bx, by] = BALL[idx];
  ctx.shadowColor = esc ? "rgba(255,255,255,1)" : hsl(hue(Math.min(cur, N - 1), t), 70, 1);
  ctx.shadowBlur = S.ballGlow * (esc ? 1.6 : 1);
  ctx.fillStyle = S.ball; ctx.beginPath(); ctx.arc(bx, by, BR, 0, TAU); ctx.fill();
  ctx.shadowBlur = 0;
};

const draw = (ctx: CanvasRenderingContext2D, t: number, f: number) => {
  const te = t - ESC, cur = curRing(t);
  ctx.save();
  const bg = ctx.createRadialGradient(CX, CY, 50, CX, CY, 1300);
  bg.addColorStop(0, S.bgIn); bg.addColorStop(1, S.bgOut);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 1080, 1920);
  // shake: small on every break, huge at the escape, then a wobble that lasts to the end
  let sx = 0, sy = 0;
  const lb = BREAKS[lastIdx(BREAKS, t)];
  if (lb && t - lb.t < S.breakShake) { const k = 1 - (t - lb.t) / S.breakShake; sx += (rnd(f) - 0.5) * 2 * S.breakShakePx * k; sy += (rnd(f + 99) - 0.5) * 2 * S.breakShakePx * k; }
  if (te >= 0) {
    const amp = S.escShakePx * Math.exp(-te / S.escShakeDecay) * smooth(0, 0.1, te), w = S.tailWobblePx * smooth(0, 0.6, te);
    sx += (rnd(f * 3 + 1) - 0.5) * 2 * amp + Math.sin(te * 9.0) * w; sy += (rnd(f * 3 + 2) - 0.5) * 2 * amp + Math.cos(te * 7.3) * w;
  }
  ctx.translate(sx, sy);
  // bounce flashes per ring
  const flash = new Array(N).fill(0);
  for (let j = lastIdx(BOUNCES, t); j >= 0 && t - BOUNCES[j].t < S.hitFlash; j--) { const r = BOUNCES[j].ring; if (r !== undefined && r < N) flash[r] = Math.max(flash[r], 1 - (t - BOUNCES[j].t) / S.hitFlash); }
  // everything of the ordinary game stays between the title and the counter
  ctx.save(); ctx.beginPath(); ctx.rect(-100, CLIP_TOP, 1280, CLIP_BOT - CLIP_TOP); ctx.clip();
  ctx.save(); ctx.beginPath(); ctx.arc(CX, CY, ROUT - TH / 2, 0, TAU); ctx.clip(); drawImpact(ctx, t, N - cur); ctx.restore();
  drawRings(ctx, t, cur, flash);
  drawShards(ctx, t, false);
  ctx.globalCompositeOperation = "lighter"; drawSparks(ctx, t); ctx.globalCompositeOperation = "source-over";
  ctx.restore();
  // the payoff may fill the screen
  drawEscape(ctx, t);
  drawShards(ctx, t, true);
  drawBall(ctx, t, f, cur);
  ctx.restore();
  // white flash at the escape: it swells while the ball slips through the last gap, peaks just after, then fades
  if (te >= S.flashFrom) {
    const a = S.flashPeak * (te < S.flashUp ? smooth(S.flashFrom, S.flashUp, te) : Math.exp(-(te - S.flashUp) / S.flashDecay));
    if (a > 0.003) { ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`; ctx.fillRect(0, 0, 1080, 1920); }
  }
};

const shadow = "0 0 14px rgba(0,0,0,.95), 0 5px 0 rgba(0,0,0,.85), 0 0 3px rgba(0,0,0,1)";

const Hud: React.FC<{ t: number }> = ({ t }) => {
  const left = RINGS.filter((r) => standing(r, t)).length;
  const cur = Math.min(curRing(t), N - 1);
  const lb = BREAKS[lastIdx(BREAKS, t)];
  const pop = lb ? Math.pow(Math.max(0, 1 - (t - lb.t) / 0.4), 2) : 0;
  const te = t - ESC, esc = te >= 0;
  const h = hue(cur, t);
  const numCol = esc ? "#ffffff" : `hsl(${h.toFixed(1)}, 95%, ${(64 + pop * 30).toFixed(1)}%)`;
  const glowH = esc ? hue(Math.floor(te * 12) % N, t) : h;
  const scale = esc ? 1 + 0.5 * Math.exp(-te / 0.25) + 0.06 * Math.sin(te * 11) : 1 + 0.55 * pop;
  const ts = te - S.slamAt;
  const slam = interpolate(ts, [0, 0.14, 0.24], [3.0, 0.9, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.quad) });
  const winScale = slam * (1 + 0.06 * Math.sin(Math.max(0, ts - 0.24) * 11));
  const winOp = interpolate(ts, [0, 0.12], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const gradShift = (te * 240) % 360;
  const rainbow = `linear-gradient(90deg, ${Array.from({ length: 7 }, (_, k) => `hsl(${((k * 60 + gradShift) % 360).toFixed(0)}, 95%, 62%)`).join(", ")})`;
  return (
    <AbsoluteFill style={{ fontFamily: "Inter Tight", color: "white", alignItems: "center" }}>
      <div style={{ position: "absolute", top: S.titleY, width: 960, textAlign: "center", fontWeight: 900, fontSize: S.titleSize, lineHeight: 1.04, letterSpacing: -1, textTransform: "uppercase", textShadow: shadow }}>
        {S.title.replace("{n}", String(N))}
      </div>
      <div style={{ position: "absolute", top: COUNTER_TOP, display: "flex", alignItems: "center", gap: 26, textShadow: shadow }}>
        <span style={{ fontWeight: 800, fontSize: S.counterLabelSize, letterSpacing: 2, opacity: 0.92 }}>{S.counterLabel}</span>
        <span style={{ display: "inline-block", minWidth: S.counterSize * 1.25, textAlign: "center", fontWeight: 900, fontSize: S.counterSize, lineHeight: 1, fontVariantNumeric: "tabular-nums",
          color: numCol, transform: `scale(${scale.toFixed(4)})`, textShadow: `${shadow}, 0 0 ${(26 + pop * 40).toFixed(0)}px hsla(${glowH.toFixed(1)}, 95%, 60%, .95)` }}>
          {left}
        </span>
      </div>
      {esc && ts >= 0 ? (
        <div style={{ position: "absolute", top: CY - S.winSize * 0.62, width: 1080, textAlign: "center", opacity: winOp, transform: `scale(${winScale.toFixed(4)}) rotate(-5deg)`,
          filter: "drop-shadow(0 0 2px rgba(255,255,255,1)) drop-shadow(0 0 1px rgba(255,255,255,1)) drop-shadow(0 8px 0 rgba(0,0,0,.92)) drop-shadow(0 0 26px rgba(0,0,0,.9))" }}>
          <span style={{ fontWeight: 900, fontSize: S.winSize, lineHeight: 1.1, letterSpacing: -2, backgroundImage: rainbow, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>
            {S.winText}
          </span>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

export const Bounce: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => { const c = ref.current?.getContext("2d"); if (c) draw(c, t, frame); }, [t, frame]);
  return (
    <AbsoluteFill style={{ background: "black" }}>
      <canvas ref={ref} width={1080} height={1920} style={{ width: 1080, height: 1920 }} />
      <Hud t={t} />
      <Audio src={staticFile("music.wav")} />
    </AbsoluteFill>
  );
};
