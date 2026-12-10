// v2 look. Every number here is one knob; sizes of rings and ball come from sim.json, never from here.
export const STYLE = {
  // HUD
  title: "Can the ball escape {n} rings?",
  titleY: 170, titleSize: 88,
  counterLabel: "RINGS LEFT", counterGap: 30, counterSize: 150, counterLabelSize: 52,
  winText: "ESCAPED!", winSize: 150,
  bgIn: "#121019", bgOut: "#040406",

  // rainbow: ring i gets hue0 + i * hueSpan / (n - 1), and the whole wheel turns hueDrift degrees a second
  hue0: 0, hueSpan: 330, hueDrift: 5, sat: 92,

  // rings are made of tiles with dark slits; the current ring is lit, the ones after it are dimmer
  tileLen: 80, tileGap: 7,
  lightCur: 62, lightRest: 52,
  restAlpha: 0.92, restAlphaStep: 0.022, restAlphaMin: 0.5,
  curThick: 1.3, curGlow: 26, curCore: 0.3,
  gapTickCur: 0.95, gapTickRest: 0.4, gapTickW: 4,

  // bounces
  hitFlash: 0.22, sparks: 7, sparkLife: 0.3, sparkSpeed: 420,

  // ball (radius = sim.P.ballR)
  ball: "#ffffff", ballGlow: 34, trail: 12, escTrail: 44,

  // ring breaks (kept inside the ring area, out of the HUD)
  shardSpeed: 380, shardG: 1100, shardLife: 1.0, shardFadePx: 80,
  breakShake: 0.16, breakShakePx: 9, breakWave: 0.32, breakWavePx: 70,

  // tension: with impactFrom rings or fewer left, every hit lights the inside of the ring
  impact: 0.6, impactFrom: 4, impactLife: 0.26, impactR: 560,

  // escape payoff
  preGlow: 0.45,                         // last ring heats up just before the escape
  flashPeak: 0.88, flashFrom: -0.2, flashUp: 0.14, flashDecay: 0.36, slamAt: 0.12,
  escShakePx: 46, escShakeDecay: 0.55, tailWobblePx: 9,
  escShardSpeed: 1300,
  burstN: 760, burstSpeed: 1650, burstDrag: 0.55, burstG: 520,
  aftershocks: [0.4, 0.7, 1.0, 1.3, 1.6, 1.9, 2.2], aftershockN: 140,
  popLife: 0.3, popR: 360, popA: 0.65, twinkle: 0.6,
  partMin: 3, partMax: 10.5, streak: 0.04,
  starLife: 0.6, starRays: 56,
  waves: 3, waveLife: 0.9,
  rays: 0.1, rayN: 14, raySpin: 2.2,
  hudDim: 0.28,                          // particles inside the title / counter bands are drawn at this alpha
};
