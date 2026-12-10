// LF09 v2: ball-escape physics, deterministic. Precomputes every frame so the render is a pure function of time.
//   node sim.mjs [--seeds 300] [--out fix/sim_v2.json] [--set '{"g":2100}'] [--quiet]
// A ball falls inside N rotating rings. Each ring has a gap. Touching the wall = bounce (one melody note).
// Touching the wall where the gap is = the ring shatters and the ball moves on to the next ring.
//
// v1 kept the best of 300 random worlds and the pacing was luck (rings of 0.02 s and of 5.8 s).
// v2 does the same 300 worlds, but inside each one it also designs the level:
//   1. the ball is simulated inside ring k with the ring closed (gap ignored) for up to 4 s, and every wall
//      contact is listed. Until it meets the gap the ball's path does not depend on where the gap is,
//      so this list is exactly what would happen for ANY start angle of that ring.
//   2. for contact j, the start angles a0 that put the gap under the ball at that moment form one arc.
//      Minus the arcs of every earlier contact (those would have broken the ring sooner), what is left is the
//      set of a0 for which contact j is the FIRST one in the gap. We pick the contact that lands the break
//      closest to its slot in the schedule (and keeps every pacing rule), and set a0 in the middle of that arc.
//   3. the ball goes through, the next ring becomes the wall, repeat.
// After that the whole run is replayed from t = 0 as a plain physics simulation with those fixed start angles,
// and the replay must break every ring at the planned contact (it is checked). So every bounce, break and the
// escape in the output is a real wall contact of one fixed world; only the rings' start angles were chosen.
// Each seed = a different world (spin speeds, gap sizes, launch, tie-breaks). We score all of them, keep the best.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SEEDS = +arg("--seeds", 300);
const OUT = arg("--out", "fix/sim_v2.json");
const QUIET = process.argv.includes("--quiet");
const cfgFile = path.join(HERE, "sim_cfg.json");
const CFG = fs.existsSync(cfgFile) ? JSON.parse(fs.readFileSync(cfgFile, "utf8")) : {};
const P = {
  W: 1080, H: 1920, FPS: 60, SUB: 10,
  cx: 540, cy: 1000,
  n: 20, r0: 120, dr: 20, th: 10,           // rings: count, inner radius, spacing, stroke (dr - th = 10 px dark gap)
  gapA: 0.34, gapB: 42,                      // gap angle = gapA + gapB / r rad (~82 px on ring 1, ~210 px on ring 20)
  passM: 1.0,                                // the ball goes through only when all of it fits in the visible opening (gap minus round caps)
  wBase: 0.95, wStep: 0.025,                 // ring spin rad/s, alternating direction, +-10 % per seed
  ballR: 24, g: 2000,
  v0: 1100, vUp: 1.05, vSpr: 0.15,          // speed after a bounce: v0 * vUp^ring +-15 % (5 % faster with every broken ring: 1100 -> 2780 px/s)
  rest: 0.975, drag: 0.15, kick: 0.4,        // restitution, spin drag on a bounce, min share of speed leaving the wall (no skidding)
  tail: 2.4,                                 // seconds kept after the escape (the explosion plays there)
  tailBox: true,                             // after the escape the ball keeps flying and bounces off the screen edges (silent, no events)
  tLo: 57.5, tHi: 59.5, tAim: 58.5,          // escape window (s)
  first: 0.75, firstMin: 0.45, firstMax: 1.0, // the hook: first ring breaks by 1 s
  midA: 2.5, midB: 3.3, last3: 3.75,         // schedule: rings 2-17 ramp midA -> midB (scaled to land on tAim), last 3 slower
  jit: 0.16, jit3: 0.1,                      // per-seed jitter of each slot (+-16 % middle, +-0.1 s last 3) so it is not a metronome
  ringMax: 4.0, minGap: 0.35, silence: 0.5,  // hard pacing rules
  hpsAim: 5.4,                               // hits a second we aim for (top 3 refs: 4.4 / 5.5 / 4.2; floor 4.5)
  ...CFG,
  ...JSON.parse(arg("--set", "{}")),
};

const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const TAU = 2 * Math.PI;
const wrap = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const dt = 1 / (P.FPS * P.SUB);
const EPS = 0.004;                           // keep a0 at least this far (rad) from any arc edge, so the replay can't flip a contact

// schedule: target break time of every ring (cumulative), landing on tAim. Jittered per seed.
function schedule(R) {
  const mid = Array.from({ length: P.n - 4 }, (_, i) => (P.midA + ((P.midB - P.midA) * i) / Math.max(1, P.n - 5)) * (1 + P.jit * (2 * R() - 1)));
  const last = [0, 1, 2].map(() => P.last3 + P.jit3 * (2 * R() - 1));
  const k = (P.tAim - P.first - last.reduce((a, b) => a + b, 0)) / mid.reduce((a, b) => a + b, 0);
  const d = [P.first, ...mid.map((x) => x * k), ...last];
  let c = 0; return d.map((x) => (c += x));
}

const ringR = (i) => P.r0 + i * P.dr;
const wallOf = (ring) => ring.r - P.th / 2 - P.ballR;
const halfOpen = (ring) => ring.gap / 2 - (P.passM * P.ballR + P.th / 2) / ring.r;   // |offset from gap centre| below this = through

function world(seed) {
  const R = mulberry(seed * 7919 + 13);
  const rings = Array.from({ length: P.n }, (_, i) => {
    const r = ringR(i);
    return { r, w: (P.wBase + P.wStep * i) * (i % 2 ? -1 : 1) * (0.9 + 0.2 * R()), a0: 0, gap: (P.gapA + P.gapB / r) * (0.95 + 0.1 * R()), breakT: null };
  });
  const ang = Math.PI * (0.15 + 0.7 * R()), sp = 600 + 300 * R();
  const ball = { x: P.cx, y: P.cy, vx: Math.cos(ang) * sp * (R() < 0.5 ? -1 : 1), vy: -Math.sin(ang) * sp, t: 0, i: 0 };
  return { R, rings, ball };
}

// Physics shared by the planner and the replay, so both do exactly the same float ops.
// step(): gravity + motion for one substep. A wall contact = the ball reaches the wall moving outward;
// then the caller either lets it through the gap (nothing else happens) or calls bounce().
function step(b) {                                  // time from an integer step count, so t at a frame edge is exactly f / FPS
  b.vy += P.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.i++; b.t = b.i / (P.FPS * P.SUB);
}
function bounce(b, ring, k, nx, ny, vn, wall) {
  b.vx -= (1 + P.rest) * vn * nx; b.vy -= (1 + P.rest) * vn * ny;
  const tx = -ny, ty = nx, vw = ring.w * ring.r * P.drag;           // the spinning wall drags the ball along
  b.vx += tx * vw; b.vy += ty * vw;
  let sp = Math.hypot(b.vx, b.vy), u = -(b.vx * nx + b.vy * ny);
  if (u < P.kick * sp) { const add = P.kick * sp - u; b.vx -= nx * add; b.vy -= ny * add; sp = Math.hypot(b.vx, b.vy); }
  const vc = P.v0 * Math.pow(P.vUp, k), cl = Math.min(vc * (1 + P.vSpr), Math.max(vc * (1 - P.vSpr), sp));
  b.vx *= cl / sp; b.vy *= cl / sp;
  b.x = P.cx + nx * wall; b.y = P.cy + ny * wall;
}

// Simulate ring k as a closed wall until tEnd; list the contacts (state before the bounce).
let STEPS = 0;                                     // physics steps simulated in the search (for the stats line)
function contacts(b0, ring, k, tEnd) {
  const b = { ...b0 }, wall = wallOf(ring), out = [];
  while (b.t < tEnd) {
    step(b); STEPS++;
    const dx = b.x - P.cx, dy = b.y - P.cy, dist = Math.hypot(dx, dy);
    if (dist < wall) continue;
    const nx = dx / dist, ny = dy / dist, vn = b.vx * nx + b.vy * ny;
    if (vn > 0) {
      out.push({ t: b.t, beta: wrap(Math.atan2(dy, dx) - ring.w * b.t), snap: { ...b } });
      bounce(b, ring, k, nx, ny, vn, wall);
    } else { b.x = P.cx + nx * wall; b.y = P.cy + ny * wall; }
  }
  return out;
}

// Free part of the arc [-h, h] (relative to beta_j) after removing earlier arcs; returns the widest piece.
function freeArc(cs, j, h) {
  const bj = cs[j].beta, cut = [];
  for (let i = 0; i < j; i++) {
    const d = wrap(cs[i].beta - bj);
    if (Math.abs(d) < 2 * h + 2 * EPS) cut.push([d - h - EPS, d + h + EPS]);
  }
  cut.sort((a, b) => a[0] - b[0]);
  let best = null, lo = -h + EPS;
  const take = (a, b) => { if (b - a > 0 && (!best || b - a > best[1] - best[0])) best = [a, b]; };
  for (const [a, b] of cut) { if (a > lo) take(lo, Math.min(a, h - EPS)); lo = Math.max(lo, b); if (lo >= h - EPS) break; }
  take(lo, h - EPS);
  return best;                                    // [a, b] offsets from beta_j, or null
}

function plan(seed) {
  const { R, rings, ball } = world(seed);
  const SCHED = schedule(R);
  let b = ball, lastHit = 0, worstSil = 0, ok = true;
  const events = [];
  for (let k = 0; k < P.n; k++) {
    const ring = rings[k], t0 = b.t, h = halfOpen(ring);
    const cs = contacts(b, ring, k, t0 + (k === 0 ? P.firstMax : P.ringMax));
    let pick = null, sil = 0, prev = lastHit;
    for (let j = 0; j < cs.length; j++) {
      sil = Math.max(sil, cs[j].t - prev); prev = cs[j].t;
      const d = cs[j].t - t0;
      if (d < (k === 0 ? P.firstMin : P.minGap)) continue;
      const arc = freeArc(cs, j, h);
      if (!arc) continue;
      // cost: distance from the schedule slot; a silence over the limit is a near-veto; tiny jitter breaks ties per seed
      const cost = Math.abs(cs[j].t - SCHED[k]) + 50 * Math.max(0, sil - P.silence) + 0.02 * R();
      if (!pick || cost < pick.cost) pick = { j, arc, cost, sil };
    }
    if (!pick) { ok = false; break; }
    const { j, arc } = pick, c = cs[j];
    ring.a0 = wrap(c.beta + arc[0] + (arc[1] - arc[0]) * (0.35 + 0.3 * R()));
    for (let i = 0; i < j; i++) events.push({ t: cs[i].t, type: "bounce", ring: k });
    events.push({ t: c.t, type: "break", ring: k });
    ring.breakT = c.t; worstSil = Math.max(worstSil, pick.sil); lastHit = c.t;
    b = { ...c.snap };
  }
  return { seed, rings, events, ok, escapeT: ok ? rings[P.n - 1].breakT : null, worstSil };
}

// After the escape: the screen frame is the only wall left (keeps the ball in the picture during the explosion).
function screenEdges(b) {
  const lo = P.ballR, hx = P.W - P.ballR, hy = P.H - P.ballR;
  if (b.x < lo && b.vx < 0) { b.x = lo; b.vx = -b.vx * P.rest; }
  if (b.x > hx && b.vx > 0) { b.x = hx; b.vx = -b.vx * P.rest; }
  if (b.y < lo && b.vy < 0) { b.y = lo; b.vy = -b.vy * P.rest; }
  if (b.y > hy && b.vy > 0) { b.y = hy; b.vy = -b.vy * P.rest; }
}

// Plain forward physics with fixed rings: this is what goes into the json.
function replay(seed, a0s) {
  const { rings, ball: b } = world(seed);
  rings.forEach((r, i) => { r.a0 = a0s[i]; });
  const ball = [], events = [];
  let k = 0, escapeT = null;
  for (let f = 0; ; f++) {
    ball.push([+b.x.toFixed(1), +b.y.toFixed(1)]);                    // ball[f] = position at t = f / FPS (what the renderer and music.py assume)
    if (escapeT !== null && ball.length >= Math.round((escapeT + P.tail) * P.FPS)) break;
    if (b.t > P.tHi + 30) break;                                       // safety
    for (let s = 0; s < P.SUB; s++) {
      step(b);
      if (k >= P.n) { if (P.tailBox) screenEdges(b); continue; }
      const ring = rings[k], wall = wallOf(ring);
      const dx = b.x - P.cx, dy = b.y - P.cy, dist = Math.hypot(dx, dy);
      if (dist < wall) continue;
      const nx = dx / dist, ny = dy / dist, vn = b.vx * nx + b.vy * ny;
      if (vn > 0) {
        const off = Math.abs(wrap(Math.atan2(dy, dx) - (ring.a0 + ring.w * b.t)));
        if (off < halfOpen(ring)) {                                   // through the gap: the ring breaks
          ring.breakT = b.t; events.push({ t: b.t, type: "break", ring: k }); k++;
          if (k === P.n) { escapeT = b.t; events.push({ t: b.t, type: "escape" }); }
        } else { bounce(b, ring, k, nx, ny, vn, wall); events.push({ t: b.t, type: "bounce", ring: k }); }
      } else { b.x = P.cx + nx * wall; b.y = P.cy + ny * wall; }
    }
  }
  return { rings, ball, events, escapeT };
}

function metrics(events, escapeT) {
  const hitEv = events.filter((e) => e.type !== "escape"), hits = hitEv.map((e) => e.t);
  const br = events.filter((e) => e.type === "break").map((e) => e.t);
  const per = br.map((x, i) => x - (i ? br[i - 1] : 0));
  let sil = 0, prev = 0, tiny = 0;                    // tiny: two contacts < 0.05 s apart that are not "break, then the next ring"
  hitEv.forEach((e, i) => { const g = e.t - prev; sil = Math.max(sil, g); if (g < 0.05 && !(i && hitEv[i - 1].type === "break")) tiny++; prev = e.t; });
  const t15 = br[14], outer = hitEv.filter((e) => e.t > t15).length / (escapeT - t15);
  const mid = per.slice(5, 14), last3 = per.slice(-3);
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const dur = escapeT + P.tail;
  return { hps: hits.length / dur, hits: hits.length, sil, tiny, per, first: per[0], worst: Math.max(...per),
    minSp: Math.min(...per.slice(1)), mid: avg(mid), last3: avg(last3), escapeT, outer };
}

function score(m) {
  if (m.escapeT === null) return -1e9;
  let sc = 0;
  sc -= Math.max(0, P.tLo - m.escapeT) * 40 + Math.max(0, m.escapeT - P.tHi) * 40;   // hard window
  sc -= Math.abs(m.escapeT - P.tAim) * 2;                                            // centre of the window
  sc -= Math.max(0, m.sil - P.silence) * 200;                                        // no silence over 0.5 s
  sc -= Math.max(0, 4.5 - m.hps) * 50;                                               // >= 4.5 hits a second
  sc -= Math.max(0, m.worst - P.ringMax) * 50 + Math.max(0, P.minGap - m.minSp) * 50 + Math.max(0, m.first - P.firstMax) * 50;
  sc -= Math.max(0, m.mid - m.last3 + 0.2) * 20;                                     // the last 3 take longer than the middle
  sc -= Math.abs(m.hps - P.hpsAim) * 1.0;                                            // near the top-3 pace, not a buzz
  sc -= m.sil * 4;                                                                   // shorter worst silence is better
  sc -= m.tiny * 0.3;                                                                // double clicks (< 0.05 s) sound like a buzz
  return sc;
}

const passAll = (m) => m.escapeT >= P.tLo && m.escapeT <= P.tHi && m.hps >= 4.5 && m.sil <= P.silence && m.worst <= P.ringMax
  && m.minSp >= P.minGap && m.first <= P.firstMax && m.last3 > m.mid;
if (process.argv.includes("--no-design")) {
  // control run for the stats: the same 300 worlds with random ring start angles (v1-style luck), no file written
  const t1 = Date.now(); let esc = 0, win = 0, all = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const R = mulberry(seed * 104729 + 7), run = replay(seed, Array.from({ length: P.n }, () => R() * TAU));
    if (run.escapeT === null) continue;
    esc++; const m = metrics(run.events.filter((e) => e.t <= run.escapeT), run.escapeT);
    if (run.escapeT >= P.tLo && run.escapeT <= P.tHi) win++;
    if (passAll(m)) all++;
  }
  console.log(JSON.stringify({ mode: "no-design (random start angles)", seeds: SEEDS, escaped: esc, in_window: win, pass_all_rules: all, ms: Date.now() - t1 }));
  process.exit(0);
}
const t0 = Date.now();
let best = null, inWin = 0, valid = 0, allOk = 0;
const rows = []; // --dump-seeds <file>: one row per version, for the video's 300-cell grid
for (let seed = 1; seed <= SEEDS; seed++) {
  const p = plan(seed);
  if (!p.ok) { rows.push({ s: seed, esc: null, sc: -1e9, ok: false }); continue; }
  valid++;
  const m = metrics(p.events, p.escapeT), sc = score(m);
  rows.push({ s: seed, esc: +p.escapeT.toFixed(2), sc: +sc.toFixed(2), ok: passAll(m) });
  if (p.escapeT >= P.tLo && p.escapeT <= P.tHi) inWin++;
  if (passAll(m)) allOk++;
  if (!best || sc > best.sc) best = { p, m, sc };
}
const ms = Date.now() - t0;
if (!best) { console.error("no valid seed"); process.exit(1); }

// replay the winner from t = 0 and check it does exactly what was planned
const run = replay(best.p.seed, best.p.rings.map((r) => r.a0));
const plannedBr = best.p.events.filter((e) => e.type === "break").map((e) => e.t);
const realBr = run.events.filter((e) => e.type === "break").map((e) => e.t);
const same = plannedBr.length === realBr.length && plannedBr.every((t, i) => Math.abs(t - realBr[i]) < 1e-9)
  && best.p.events.length + 1 === run.events.length;
if (!same) { console.error("replay diverged from the plan", { plannedBr, realBr }); process.exit(1); }

const m = metrics(run.events, run.escapeT);
const out = { P, seed: best.p.seed, escapeT: run.escapeT, frames: run.ball.length, ball: run.ball,
  rings: run.rings.map((r) => ({ r: r.r, w: r.w, a0: r.a0, gap: r.gap, breakT: r.breakT })),
  events: run.events.map((e) => ({ ...e, t: +e.t.toFixed(4) })) };
fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out));
if (arg("--dump-seeds", "")) fs.writeFileSync(arg("--dump-seeds", ""), JSON.stringify({ ms, seed: best.p.seed, rows }));
const r2 = (x) => +x.toFixed(2);
console.log(JSON.stringify({ seeds: SEEDS, valid, in_window: inWin, pass_all_rules: allOk, ms, total_ms: Date.now() - t0, sim_minutes: Math.round(STEPS * dt / 60),
  seed: best.p.seed, score: r2(best.sc),
  escape_s: r2(run.escapeT), video_s: r2(run.ball.length / P.FPS), frames: run.ball.length, hits: m.hits, hits_per_s: r2(m.hps),
  longest_silence_s: +m.sil.toFixed(3), first_ring_s: r2(m.first), longest_ring_s: r2(m.worst), min_break_spacing_s: r2(m.minSp),
  mid_avg_s: r2(m.mid), last3_avg_s: r2(m.last3), outer5_hits_per_s: r2(m.outer), double_clicks: m.tiny, replay_matches_plan: same,
  ...(QUIET ? {} : { ring_times: m.per.map(r2) }) }));
