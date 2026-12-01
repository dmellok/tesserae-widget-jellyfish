// Jellyfish — a deep-water bloom drawn like a natural-history plate, for Tesserae.
//
// The scene is deterministic: the seed option fixes its identity (which
// animals, how large, which lanes they keep, where the light comes from), and
// every jelly is a closed-form function of wall-clock time. Nothing is
// simulated and nothing is stored. A bell's pulse is a periodic function of
// time, the distance it has swum is that pulse's surge integrated by hand, and
// tentacles are not a rope simulation: each point of a tentacle sits where the
// animal's path was a little earlier, displaced by waves anchored in the water
// it left behind, so the follow-through is read straight off the path's past.
// Every refresh the same bloom has drifted a little further up.
//
// Live movement: when Tesserae shows the dashboard in a browser that stays
// open (live mode, ?live=1) the same bloom swims. The clock simply runs
// continuously and faster, and each frame redraws the animals from the same
// state function the still uses. Anywhere else the widget is a still.

// Scene-minutes that pass per real second while live. A still bloom moves in
// real time (a pulse every few minutes of wall clock), which suits a panel
// that repaints every few minutes and is far too slow to watch.
const LIVE_RATE = 0.6;
// One running clock for every bloom on the page, kept across re-renders so a
// data refresh (the host re-renders the widget) never makes the jellies jump.
let liveClock = null;
function liveMinutes(startMin) {
  if (!liveClock) liveClock = { m0: startMin, t0: performance.now() };
  return liveClock.m0 + ((performance.now() - liveClock.t0) / 1000) * LIVE_RATE;
}

const TAU = Math.PI * 2;
const HALF_PI = Math.PI / 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sm = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const rgbOf = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const hex2 = (n) => (n < 16 ? "0" : "") + Math.round(n).toString(16);
function mix(a, b, t) {
  const A = rgbOf(a), B = rgbOf(b);
  return "#" + hex2(lerp(A[0], B[0], t)) + hex2(lerp(A[1], B[1], t)) + hex2(lerp(A[2], B[2], t));
}

// Bell contraction over one pulse, 0 relaxed .. 1 squeezed: a quick squeeze,
// a held glide, a long soft relaxation.
function kOf(u) {
  u -= Math.floor(u);
  if (u < 0.24) return sm(u / 0.24);
  if (u < 0.36) return 1;
  return 1 - sm((u - 0.36) / 0.64);
}

// Each species is a bell profile (a surface of revolution seen from a little
// below): a cap of a sphere that opens to a0 when relaxed and closes past the
// vertical to a1 when squeezed, plus its margin and its canals.
const SPECIES = {
  moon: { hB: 0.46, a0: 1.2, a1: 1.64, sq: 0.19, st: 0.3, flare: 0.05, tilt: 0.27, nL: 16, sc: 0.028, droop: 0.02, nC: 16, P: 3.4 },
  nettle: { hB: 0.8, a0: 1.4, a1: 1.82, sq: 0.22, st: 0.16, flare: 0.07, tilt: 0.23, nL: 16, sc: 0.05, droop: 0.05, nC: 16, P: 4.0 },
  mane: { hB: 0.38, a0: 1.12, a1: 1.6, sq: 0.17, st: 0.3, flare: 0.06, tilt: 0.3, nL: 8, sc: 0.17, droop: 0.1, nC: 32, P: 4.8 },
  crystal: { hB: 0.78, a0: 1.42, a1: 1.86, sq: 0.24, st: 0.18, flare: 0.03, tilt: 0.22, nL: 0, sc: 0, droop: 0, nC: 28, P: 2.6 },
};
// How fast the squeeze travels down a tentacle, in bell radii per pulse.
const WAVE = 2.6;

export default function (shadow, ctx) {
  const o = (ctx.cell && ctx.cell.options) || {};
  const data = ctx.data || {};
  const sizeTok = (ctx.cell && ctx.cell.size) || "lg";

  // ---------- time (server clock if present, else browser) ----------
  const nowMin = typeof data.now_min === "number" ? data.now_min : Date.now() / 60000;
  const hour = typeof data.hour === "number" ? data.hour : new Date().getHours();

  const SPEEDS = { calm: 0.5, gentle: 1, lively: 1.7 };
  const speed = SPEEDS[o.motion] || SPEEDS.gentle;
  // ctx.live is the host's flag; the window flag covers hosts that have live
  // mode but do not pass it to widgets yet.
  const reducedMotion =
    typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const live =
    !reducedMotion &&
    typeof requestAnimationFrame === "function" &&
    (ctx.live === true || (typeof window !== "undefined" && !!window.__TESSERAE_LIVE));
  // Scene time in seconds of live swimming: at the gentle pace one unit is a
  // second on a live display, or 0.6 of a wall-clock minute on a still panel.
  const secOf = (minutes) => (minutes * speed) / LIVE_RATE;

  // ---------- palettes ----------
  // Each scheme is a whole picture: water stops (surface to deep), the flat
  // water used when gradients are off, light shafts, marine snow, the line the
  // animals are drawn in and a [bell, accent] pair per species. `paper`
  // schemes are dark line on a light ground; `mono` schemes never use
  // gradients or translucency. `shafts: false` leaves the light as a glow only.
  const PALETTES = {
    abyss: {
      water: ["#17538a", "#0b2f5e", "#041530"], flat: "#0b2f5e",
      ray: ["#cfeaff", 0.17], snow: "#e4f3ff", line: "#eaf6ff", fish: "#04142e", glow: 0.2,
      sp: { moon: ["#bcdcff", "#f5a9d6"], nettle: ["#ffc590", "#ff7b54"], mane: ["#ff9c80", "#ffd791"], crystal: ["#a8f5e8", "#7af0ff"] },
    },
    lagoon: {
      water: ["#2ca7a3", "#127078", "#06363f"], flat: "#127078",
      ray: ["#e6fff6", 0.17], snow: "#effffb", line: "#f2fffb", fish: "#04303a", glow: 0.18,
      sp: { moon: ["#d8fff6", "#ffb3c7"], nettle: ["#ffd9a0", "#ff8a5c"], mane: ["#ffb199", "#ffe08a"], crystal: ["#c9fff0", "#aaf7ff"] },
    },
    biolume: {
      water: ["#0b1222", "#05070f", "#010205"], flat: "#05070f",
      ray: ["#7fd8ff", 0.06], snow: "#9fe9ff", line: "#c4f8ff", fish: "#16223a", glow: 0.4,
      sp: { moon: ["#4fe8ff", "#ff5fd2"], nettle: ["#ff5fd2", "#ffa6f1"], mane: ["#b07cff", "#4fe8ff"], crystal: ["#6dffc0", "#4fe8ff"] },
    },
    coral: {
      water: ["#f39078", "#d9566a", "#6e2350"], flat: "#d9566a",
      ray: ["#fff3dc", 0.2], snow: "#fff6ea", line: "#fffaf0", fish: "#6a1f45", glow: 0.16,
      sp: { moon: ["#fff3e0", "#8fe6dc"], nettle: ["#ffe9b0", "#a82a4c"], mane: ["#fff0d8", "#ffd166"], crystal: ["#e8fff8", "#8fe6dc"] },
    },
    aquarium: {
      water: ["#2d86ea", "#1a4fc4", "#0a1e7a"], flat: "#1a4fc4",
      ray: ["#d6ecff", 0.15], snow: "#eaf4ff", line: "#ffffff", fish: "#07155c", glow: 0.26,
      sp: { moon: ["#e6f0ff", "#ff9ed8"], nettle: ["#ffb347", "#ff6a3d"], mane: ["#ff8a5c", "#ffd27a"], crystal: ["#c8f4ff", "#ffffff"] },
    },
    plate: {
      water: ["#f5eddb", "#f0e6cf", "#e7dabb"], flat: "#f1e7d0", paper: true,
      ray: ["#6b5a48", 0.5], snow: "#5a4a3c", line: "#33291f", fish: "#4a3c30", glow: 0,
      sp: { moon: ["#7fa9c4", "#c0607c"], nettle: ["#dc9350", "#a03a2a"], mane: ["#b9483a", "#cf9a35"], crystal: ["#74b3a2", "#3f7f93"] },
    },
    ink: {
      water: ["#ffffff"], flat: "#ffffff", paper: true, mono: true, hatch: true,
      ray: ["#000000", 1], snow: "#000000", line: "#000000", fish: "#000000", glow: 0,
      sp: { moon: ["#ffffff", "#000000"], nettle: ["#ffffff", "#000000"], mane: ["#ffffff", "#ffffff"], crystal: ["#ffffff", "#000000"] },
    },
    negative: {
      water: ["#000000"], flat: "#000000", mono: true, hatch: true,
      ray: ["#ffffff", 1], snow: "#ffffff", line: "#ffffff", fish: "#ffffff", glow: 0,
      sp: { moon: ["#000000", "#ffffff"], nettle: ["#000000", "#ffffff"], mane: ["#000000", "#000000"], crystal: ["#000000", "#ffffff"] },
    },
    gray: {
      water: ["#727272", "#4c4c4c", "#242424"], flat: "#4c4c4c", shafts: false,
      ray: ["#ffffff", 0.14], snow: "#f0f0f0", line: "#f6f6f6", fish: "#1a1a1a", glow: 0.18,
      sp: { moon: ["#e8e8e8", "#bdbdbd"], nettle: ["#d6d6d6", "#fafafa"], mane: ["#c4c4c4", "#f0f0f0"], crystal: ["#f0f0f0", "#ffffff"] },
    },
    bwry: {
      water: ["#ffffff"], flat: "#ffffff", paper: true, mono: true,
      ray: ["#ffd400", 1], snow: "#000000", line: "#000000", fish: "#000000", glow: 0,
      sp: { moon: ["#ffffff", "#d40000"], nettle: ["#ffd400", "#d40000"], mane: ["#d40000", "#ffd400"], crystal: ["#ffffff", "#ffd400"] },
    },
  };
  const pal = PALETTES[o.palette] || PALETTES.abyss;
  const mono = !!pal.mono;
  const paper = !!pal.paper;
  const soft = o.gradients !== false && !mono; // gradients + translucency allowed
  const showSnow = o.snow !== false;
  const showRays = o.rays !== false;
  // daylight reaching down: full by day, dimmer at night
  const day = 0.6 + 0.4 * clamp(Math.sin(((hour - 6) / 12) * Math.PI), 0, 1);

  // A colour at an opacity: real translucency when allowed, the same tone
  // mixed into the flat water when not, and the plain colour on mono panels.
  const tones = new Map();
  function S(hex, a) {
    if (mono) return hex;
    const q = Math.round(clamp(a, 0, 1) * 50);
    const key = hex + q;
    let v = tones.get(key);
    if (!v) {
      if (soft) {
        const c = rgbOf(hex);
        v = `rgba(${c[0]},${c[1]},${c[2]},${q / 50})`;
      } else v = mix(pal.flat, hex, Math.pow(q / 50, 0.62)); // thin lines need the extra weight
      tones.set(key, v);
    }
    return v;
  }

  // ---------- seeded PRNG ----------
  function fnv(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }
  function mulberry(a) {
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const seed = fnv(String(o.seed || "medusae"));
  // one number in [0,1) from two integers, for things that change per lap
  function hash2(a, b) {
    let h = (seed ^ Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca6b)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
  }

  // ---------- markup ----------
  shadow.innerHTML =
    `<style>.w{position:relative;box-sizing:border-box;width:100%;height:100%;` +
    `overflow:hidden;background:${pal.flat};line-height:0;}` +
    `.w canvas{position:absolute;left:0;top:0;width:100%;height:100%;display:block;}</style>` +
    `<div class="w"><canvas class="bg"></canvas><canvas class="fx"></canvas></div>`;
  const host = shadow.querySelector(".w");
  const cBg = host.querySelector(".bg"), cFx = host.querySelector(".fx");
  const gBg = cBg.getContext("2d"), gFx = cFx.getContext("2d");
  let W = 0, H = 0, U = 1, dpr = 1, fxs = 1;
  let roster = [], snow = null, schools = [], drifters = [], bloomX = 0.5;

  // ---------- the bloom ----------
  const COUNTS = { few: 6, some: 11, many: 18 };
  const SPECIES_MODES = { mixed: 0, moon: 1, nettle: 2, mane: 3 };
  const speciesMode = SPECIES_MODES[o.species] !== undefined ? o.species : "mixed";

  function pick(rnd, table) {
    let total = 0;
    for (const e of table) total += e[1];
    let x = rnd() * total;
    for (const e of table) { x -= e[1]; if (x <= 0) return e[0]; }
    return table[0][0];
  }

  // One animal. role 0 = near (large, fully drawn), 1 = middle water,
  // 2 = far (small and faint). Everything here is fixed by the seed; only
  // sizes follow the cell.
  function makeJelly(id, role, name, R, lane, laneJ, rnd) {
    const sp = SPECIES[name];
    const lod = R >= 44 ? 2 : R >= 15 ? 1 : 0;
    const depth = role === 0 ? 1 : role === 1 ? 0.62 + 0.22 * rnd() : 0.36 + 0.16 * rnd();
    const tint = pal.sp[name];
    const J = {
      id, role, name, sp, R, lod, lane, laneJ,
      da: depth,
      P: sp.P * (0.8 + 0.4 * rnd()) * (role === 0 ? 1.1 : role === 1 ? 0.9 : 0.75),
      ph0: rnd(),
      surge: 0.8 + 0.1 * rnd(),
      sl: (rnd() - 0.5) * (role === 0 ? 0.14 : role === 1 ? 0.5 : 0.7),
      M1: role === 0 ? 0.45 + 0.5 * rnd() : 0.5 + 0.7 * rnd(), L1: 1.4 + 0.9 * rnd(), p1: rnd() * TAU,
      M2: 0.06 + 0.08 * rnd(), L2: 0.45 + 0.35 * rnd(), p2: rnd() * TAU,
      rot0: rnd() * TAU, rotW: (rnd() < 0.5 ? -1 : 1) * (0.02 + 0.03 * rnd()),
      tent: [], arms: [], fringe: null, stip: null,
      cFill: tint[0], cAcc: tint[1],
      cLine: mono ? pal.line : paper ? mix(pal.line, tint[1], 0.3) : mix(pal.line, tint[0], 0.4),
      cTent: mono ? pal.line : paper ? mix(pal.line, tint[1], 0.55) : mix(pal.line, tint[1], 0.45),
    };

    // tentacles: where on the margin, how long, and each one's own waves
    let nT = 0, lenA = 1, lenB = 2;
    if (name === "nettle") { nT = [7, 10, 22][lod]; lenA = 2.2; lenB = 3.8; }
    else if (name === "mane") { nT = [6, 16, 40][lod]; lenA = 1.6; lenB = 3.4; }
    else if (name === "crystal") { nT = [6, 14, 30][lod]; lenA = 0.9; lenB = 2.1; }
    // a lion's mane hangs its tentacles in eight locks, one under each lobe;
    // the strands of a lock share their waves, so it moves as one
    const locks = [];
    for (let c = 0; c < 8; c++) {
      locks.push({ rr: 0.7 + 0.24 * rnd(), fan: 0.25 + 0.75 * rnd(), A1: 0.12 + 0.2 * rnd(), l1: 0.5 + 0.6 * rnd(), f1: rnd() * TAU, len: rnd() });
    }
    for (let j = 0; j < nT; j++) {
      let th;
      if (name === "mane") th = ((j % 8) + 0.5) * (TAU / 8) + (rnd() - 0.5) * 0.17;
      else if (sp.nL) th = ((j % sp.nL) + (j >= sp.nL ? 0.5 : 0)) * (TAU / sp.nL) + (rnd() - 0.5) * 0.05;
      else th = ((j + rnd() * 0.6) / nT) * TAU;
      const r = rnd();
      J.tent.push({
        th, len: lerp(lenA, lenB, r * r * 0.6 + r * 0.4),
        lap: sp.nL && name !== "mane" ? Math.abs(Math.sin((sp.nL * th) / 2)) : 0,
        rr: name === "mane" ? 0.3 + 0.6 * rnd() : 1,
        fan: 0.2 + 0.8 * rnd(),
        A1: 0.12 + 0.22 * rnd(), l1: 0.5 + 0.6 * rnd(), f1: rnd() * TAU,
        A2: 0.03 + 0.07 * rnd(), l2: 0.17 + 0.14 * rnd(), f2: rnd() * TAU,
        tipA: 0.08 + 0.3 * rnd() * rnd(), cz: (rnd() < 0.5 ? -1 : 1) * (3 + 5 * rnd()), f3: rnd() * TAU,
      });
      if (name === "mane") {
        const T = J.tent[j], K = locks[j % 8];
        T.rr = K.rr * (0.94 + 0.12 * rnd());
        T.fan = clamp(K.fan + (rnd() - 0.5) * 0.14, 0.1, 1);
        T.A1 = K.A1 * (0.85 + 0.3 * rnd()); T.l1 = K.l1 * (0.94 + 0.12 * rnd()); T.f1 = K.f1 + (rnd() - 0.5) * 0.5;
        T.A2 *= 0.6;
        T.len = lerp(lenA, lenB, K.len) * (0.7 + 0.3 * rnd());
      }
    }
    // oral arms: frilled ribbons hung from the mouth
    let nA = 0, aA = 1, aB = 2, wa = 0.2;
    if (name === "moon") { nA = [3, 4, 4][lod]; aA = 1.0; aB = 1.7; wa = 0.2; }
    else if (name === "nettle") { nA = [2, 4, 4][lod]; aA = 2.0; aB = 3.2; wa = 0.17; }
    else if (name === "mane") { nA = [2, 5, 7][lod]; aA = 1.2; aB = 2.3; wa = 0.24; }
    for (let j = 0; j < nA; j++) {
      const len = lerp(aA, aB, rnd());
      const fine = lod === 2 ? 0.03 : 0.07;
      J.arms.push({
        th: ((j + 0.3 * rnd()) / nA) * TAU + 0.6, len, wa: wa * (0.8 + 0.4 * rnd()),
        ra: 0.14 + 0.08 * rnd(),
        n: lod === 0 ? 8 : Math.min(120, Math.ceil(len / fine)),
        B1: 0.12 + 0.16 * rnd(), l1: 0.4 + 0.35 * rnd(), f1: rnd() * TAU,
        B2: 0.03 + 0.04 * rnd(), l2: 0.14 + 0.08 * rnd(), f2: rnd() * TAU,
        ruf: (lod === 2 ? 0.06 : 0.1) * (0.85 + 0.3 * rnd()), fr: rnd() * TAU,
      });
    }
    // moon jellies carry a fringe of short hairs instead of long tentacles
    if (name === "moon") {
      const n = lod === 2 ? 76 : lod === 1 ? 30 : 11;
      J.fringe = new Float32Array(n);
      for (let j = 0; j < n; j++) J.fringe[j] = 0.13 + 0.12 * rnd();
    }
    // stipple: dots fixed on the bell's surface, crowded toward the shaded side
    if (lod > 0) {
      const n = mono ? (lod === 2 ? 780 : 64) : lod === 2 ? (paper ? 300 : 170) : paper ? 60 : 30;
      const st = new Float32Array(n * 2);
      for (let j = 0; j < n; j++) {
        const a = rnd(), b = rnd();
        if (mono && j % 3 === 0) {
          // a belt of tone above the margin, so the dome turns under
          st[j * 2] = 1 - 0.3 * b * b;
          st[j * 2 + 1] = Math.PI * (0.04 + 0.92 * a);
        } else {
          st[j * 2] = 1 - 0.8 * Math.pow(b, 1.4);
          st[j * 2 + 1] = Math.PI * (0.03 + 0.9 * Math.pow(a, 2.1));
        }
      }
      J.stip = st;
    }
    let far = 0;
    for (const T of J.tent) far = Math.max(far, T.len);
    for (const A of J.arms) far = Math.max(far, A.len);
    if (J.fringe) far = Math.max(far, 0.4);
    // near animals keep a shorter train, so their lap is short and they are
    // in the cell for more of it
    if (role === 0 && far > 3.1) {
      const cut = 3.1 / far;
      for (const T of J.tent) T.len *= cut;
      for (const A of J.arms) A.len *= cut;
      far = 3.1;
    }
    J.reach = far;
    return J;
  }

  function buildRoster() {
    const rnd = mulberry(seed ^ 0x1e11);
    const aspect = W / H;
    const small = sizeTok === "xs" || sizeTok === "sm" || U < 260;
    // wide cells hold a bigger bloom, small ones a thinner one
    let total = COUNTS[o.count] || COUNTS.some;
    total = Math.round(total * clamp(aspect / 1.5, 0.75, 1.7) * (small ? 0.6 : 1));
    let nHero = total >= 16 ? 5 : total >= 8 ? 4 : 3;
    if (U < 170) nHero = 1;
    else if (small) nHero = Math.min(nHero, 3);
    const nMid = Math.max(1, Math.round((total - nHero) * 0.5));
    const nFar = Math.max(1, total - nHero - nMid);

    // The width is cut into lanes. Near animals take one each, except for a
    // run of lanes left as calmer open water; the light comes down over it.
    const calmW = nHero >= 3 && aspect >= 1.2 ? 2 : 1;
    const slots = nHero + calmW;
    const calm0 = Math.floor(rnd() * (slots - calmW + 1));
    const heroSlots = [];
    for (let i = 0; i < slots; i++) if (i < calm0 || i >= calm0 + calmW) heroSlots.push(i);
    bloomX = 1 - (calm0 + calmW / 2) / slots;

    const heroPool = ["nettle", "moon", "mane"];
    for (let i = heroPool.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const tmp = heroPool[i]; heroPool[i] = heroPool[j]; heroPool[j] = tmp;
    }
    const order = (n) => {
      const a = [];
      for (let i = 0; i < n; i++) a.push(i);
      for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
      }
      return a;
    };
    const fixed = speciesMode === "mixed" ? null : speciesMode;
    const out = [];
    let id = 0;
    const groups = [
      { role: 0, n: nHero }, { role: 1, n: nMid }, { role: 2, n: nFar },
    ];
    for (const grp of groups) {
      const laps = order(grp.n), lanes = order(grp.n);
      const base = rnd();
      const members = [];
      for (let i = 0; i < grp.n; i++) {
        const jr = mulberry((seed ^ Math.imul(id + 1, 0x9e3779b1)) >>> 0);
        let name, R, lane, laneJ;
        if (grp.role === 0) {
          name = fixed || heroPool[i % 3];
          R = U * (i === 0 ? 0.125 + 0.02 * jr() : i === 1 ? 0.104 + 0.016 * jr() : 0.08 + 0.02 * jr());
          lane = W * (0.06 + (0.88 * (heroSlots[lanes[i] % heroSlots.length] + 0.3 + 0.4 * jr())) / slots);
          // near animals keep clear of the cell's sides
          const edge = Math.min(W * 0.5, R * 2.3);
          lane = clamp(lane, edge, W - edge);
          laneJ = W * 0.025;
        } else if (grp.role === 1) {
          name = fixed || pick(jr, [["moon", 3], ["nettle", 3], ["crystal", 3], ["mane", 1.5]]);
          R = U * (0.042 + 0.036 * jr());
          // middle-water animals are spread over the whole width
          lane = W * (0.05 + (0.9 * (lanes[i] + 0.15 + 0.7 * jr())) / grp.n);
          laneJ = W * Math.min(0.12, 0.4 / grp.n);
        } else {
          name = fixed || pick(jr, [["moon", 3], ["crystal", 3], ["nettle", 2]]);
          R = U * (0.017 + 0.016 * jr());
          lane = W * ((lanes[i] + jr()) / grp.n);
          laneJ = W * 0.2;
        }
        lane = clamp(lane, W * 0.04, W * 0.96);
        const J = makeJelly(id, grp.role, name, R, lane, laneJ, jr);
        // the lap: enter below the cell, leave once the last tentacle tip is
        // above it, so the wrap is never seen
        J.lapR = (H + R * (2.6 + 0.4) + J.reach * 1.12 * R) / R;
        // where on the lap the bell sits mid-cell; the lap is slowest there
        J.x1 = (H / (2 * R) + 2.2) / J.lapR - 0.5;
        J.ease = 0.42;
        J.off = (laps[i] + 0.5 + (jr() - 0.5) * (grp.role === 0 ? 0.1 : 0.6)) / grp.n + base;
        if (grp.role === 0) J.off -= J.x1; // near animals reach mid-cell in turn, evenly
        members.push(J);
        id++;
      }
      // animals of one depth share a lap time, so their spacing up the water
      // column holds for good (their lanes and pulses still differ)
      let lapT = 0;
      for (const J of members) lapT += (J.lapR * J.P) / 0.8;
      lapT /= members.length || 1;
      for (const J of members) { J.v = 1 / lapT; out.push(J); }
    }
    out.sort((a, b) => a.R - b.R);
    roster = out;
  }

  // ---------- state: where an animal is at scene time t ----------
  // The surge of each pulse is a sinusoid pair with zero mean, so the distance
  // swum is its integral in closed form: steady drift plus a periodic kick.
  const st = { u: 0, k: 0, D: 0, lap: 0, lane: 0, t: 0 };
  function pose(J, t) {
    const up = t / J.P + J.ph0, u = up - Math.floor(up);
    const w = TAU * (u - 0.22);
    // progress round the lap, then eased so the animal lingers while its bell
    // is in the cell and hurries through the part of the lap spent out of sight
    const x = J.v * (t + J.surge * J.P * ((Math.sin(w) + 0.15 * Math.sin(2 * w)) / TAU)) + J.off;
    const xn = Math.floor(x), xf = x - xn;
    const D = (xn + xf + (J.ease * Math.sin(TAU * (xf - J.x1))) / TAU) * J.lapR;
    st.u = u; st.k = kOf(u); st.D = D; st.t = t;
    st.lap = Math.floor(D / J.lapR);
    st.lane = clamp(J.lane + (hash2(J.id, st.lap) - 0.5) * 2 * J.laneJ, W * 0.03, W * 0.97);
    return st;
  }
  // the path through the water, by distance swum q (bell radii)
  const pathX = (J, s, q) => {
    const loc = q - s.lap * J.lapR;
    return s.lane + J.R * (J.sl * (loc - J.lapR / 2) + J.M1 * Math.sin(q / J.L1 + J.p1) + J.M2 * Math.sin(q / J.L2 + J.p2));
  };
  const pathY = (J, s, q) => H + 2.6 * J.R - (q - s.lap * J.lapR) * J.R;
  const slope = (J, q) => J.sl + (J.M1 / J.L1) * Math.cos(q / J.L1 + J.p1) + (J.M2 / J.L2) * Math.cos(q / J.L2 + J.p2);
  const rimRad = (J, k) => {
    const am = lerp(J.sp.a0, J.sp.a1, k);
    return ((J.R * (1 - J.sp.sq * k) * Math.sin(am)) / Math.sin(Math.min(am, HALF_PI))) * (1 + J.sp.flare * (1 - k));
  };

  // bell profile at tau (0 apex .. 1 margin) under contraction k
  let pr_ = 0, pz_ = 0;
  function profAt(J, tau, k) {
    const s = J.sp, am = lerp(s.a0, s.a1, k), a = tau * am;
    const edge = tau > 0.75 ? sm((tau - 0.75) / 0.25) : 0;
    pr_ = ((J.R * (1 - s.sq * k) * Math.sin(a)) / Math.sin(Math.min(am, HALF_PI))) * (1 + s.flare * (1 - k) * edge);
    pz_ = (J.R * s.hB * (1 + s.st * k) * (1 - Math.cos(a))) / (1 - Math.cos(am));
  }

  // scratch buffers
  const NB = 160;
  const PR = new Float64Array(40), PZ = new Float64Array(40);
  const TX = new Float64Array(NB), TY = new Float64Array(NB), NX = new Float64Array(NB), NY = new Float64Array(NB);
  const TR = new Float64Array(NB), TW = new Float64Array(NB), TE = new Float64Array(NB), TQ = new Float64Array(NB);
  const QX = new Float64Array(NB), QY = new Float64Array(NB), TB = new Float64Array(NB);
  const AX = new Float64Array(NB), AY = new Float64Array(NB), EX = new Float64Array(NB), EY = new Float64Array(NB);
  const FX = new Float64Array(NB), FY = new Float64Array(NB), RH = new Float64Array(NB);

  function curve(p, X, Y, n) {
    p.moveTo(X[0], Y[0]);
    for (let i = 1; i < n; i++) p.quadraticCurveTo(X[i], Y[i], (X[i] + X[i + 1]) / 2, (Y[i] + Y[i + 1]) / 2);
    p.lineTo(X[n], Y[n]);
  }

  // The wake behind the margin: for each step back along the path, where the
  // water is, which way is sideways, and how squeezed the bell was when that
  // part of the tentacle left it.
  function wake(J, s, n, ds) {
    for (let i = 0; i <= n; i++) {
      const sR = i * ds;
      const ud = s.u - sR / WAVE;
      const env = 1 - Math.exp(-sR / 0.7);
      const q = s.D - sR - 0.07 * env * Math.sin(TAU * ud - 0.6);
      TB[i] = env * Math.exp(-sR / 3) * Math.sin(TAU * ud - 1.2); // the pulse, billowing down the tentacles
      const m = slope(J, q), inv = 1 / Math.hypot(1, m);
      TX[i] = pathX(J, s, q); TY[i] = pathY(J, s, q);
      NX[i] = inv; NY[i] = m * inv;
      TR[i] = rimRad(J, kOf(ud)); TW[i] = Math.exp(-sR / 1.3); TE[i] = env; TQ[i] = q;
    }
  }

  function tentacles(J, s, ds, front, thin, thick, stout) {
    const t = s.t, R = J.R, tilt = J.sp.tilt, rot = J.rot0 + J.rotW * t;
    for (const T of J.tent) {
      const th = T.th + rot, sth = Math.sin(th), cth = Math.cos(th);
      if ((sth >= 0 && T.rr >= 1) !== front) continue;
      const n = Math.max(2, Math.round(T.len / ds));
      const root = (1 + J.sp.sc * T.lap) * T.rr;
      for (let i = 0; i <= n; i++) {
        const gg = i / n, w0 = TW[i], q = TQ[i];
        const L =
          TR[i] * root * cth * (w0 + (1 - w0) * T.fan) + R * 0.09 * cth * TB[i] +
          R * TE[i] * (T.A1 * Math.sin(q / T.l1 + T.f1 + 0.22 * t) + T.A2 * Math.sin(q / T.l2 + T.f2 - 0.31 * t)) +
          R * T.tipA * gg * gg * Math.sin(T.f3 + T.cz * gg * gg + 0.5 * t);
        const V = TR[i] * T.rr * sth * tilt * (w0 + (1 - w0) * 0.4) + J.sp.droop * R * T.lap * w0;
        QX[i] = TX[i] + NX[i] * L - NY[i] * V;
        QY[i] = TY[i] + NY[i] * L + NX[i] * V;
      }
      curve(thin, QX, QY, n);
      curve(thick, QX, QY, Math.max(2, Math.round(n * (mono ? 0.5 : 0.3))));
      if (stout) curve(stout, QX, QY, Math.max(2, Math.round(n * 0.2)));
    }
  }

  // An oral arm: a centre line trailed like a tentacle, then given width and
  // two frilled edges that ripple down it.
  function arm(g, J, s, A, hk, lw, da) {
    const t = s.t, R = J.R, tilt = J.sp.tilt;
    const th = A.th + J.rot0 + J.rotW * t, sth = Math.sin(th), cth = Math.cos(th);
    const sIn = 0.45 * hk, n = A.n, ds = (A.len + sIn) / n;
    for (let i = 0; i <= n; i++) {
      const sR = -sIn + i * ds, sp = Math.max(0, sR);
      const ud = s.u - sp / WAVE, kd = kOf(ud);
      const env = 1 - Math.exp(-sp / 0.9);
      const q = s.D - sR - 0.05 * env * Math.sin(TAU * ud - 0.6);
      const m = slope(J, q), inv = 1 / Math.hypot(1, m);
      const w0 = sR <= 0 ? 1 : Math.exp(-sR / 1.3);
      const L =
        A.ra * R * cth * (0.45 + 0.55 * w0) * (1 - 0.3 * kd) +
        R * env * (A.B1 * Math.sin(q / A.l1 + A.f1 + 0.2 * t) + A.B2 * Math.sin(q / A.l2 + A.f2 - 0.27 * t));
      const V = A.ra * R * sth * tilt * w0;
      AX[i] = pathX(J, s, q) + inv * L - m * inv * V;
      AY[i] = pathY(J, s, q) + m * inv * L + inv * V;
      RH[i] = sR / A.ruf + A.fr - 0.5 * t;
    }
    if (J.lod === 0) {
      g.beginPath();
      curve(g, AX, AY, n);
      g.lineWidth = Math.max(mono ? 0.8 : 0.7, lw * 1.2);
      g.strokeStyle = S(mono ? J.cLine : J.cFill, 0.6 * da);
      g.stroke();
      return;
    }
    const wide = A.wa * R;
    for (let i = 0; i <= n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n, i + 1);
      let nx = -(AY[b] - AY[a]), ny = AX[b] - AX[a];
      const d = Math.hypot(nx, ny) || 1;
      nx /= d; ny /= d;
      const gg = i / n;
      const w = wide * (0.25 + 0.75 * Math.sin(Math.PI * Math.min(1, gg * 1.5 + 0.1))) * Math.pow(1 - gg, 0.55);
      const e1 = w * (0.62 + 0.38 * Math.sin(RH[i])), e2 = w * (0.62 + 0.38 * Math.sin(1.27 * RH[i] + 2.1));
      EX[i] = AX[i] + nx * e1; EY[i] = AY[i] + ny * e1;
      FX[i] = AX[i] - nx * e2; FY[i] = AY[i] - ny * e2;
    }
    g.beginPath();
    g.moveTo(EX[0], EY[0]);
    for (let i = 1; i <= n; i++) g.lineTo(EX[i], EY[i]);
    for (let i = n; i >= 0; i--) g.lineTo(FX[i], FY[i]);
    g.closePath();
    const armTint = J.name === "mane" ? J.cAcc : J.cFill;
    if (mono) { g.fillStyle = armTint; g.fill(); }
    else if (paper) {
      g.fillStyle = S(pal.flat, 0.78 * da); g.fill();
      g.fillStyle = S(armTint, 0.3 * da); g.fill();
    } else { g.fillStyle = S(armTint, 0.2 * da); g.fill(); }
    // frilled edges, the vein, and pleats at each ruffle's crest
    g.beginPath();
    curve(g, EX, EY, n);
    curve(g, FX, FY, n);
    g.lineWidth = mono ? Math.max(1, lw * 0.5) : Math.max(0.6, lw * 0.5);
    g.strokeStyle = S(J.cLine, 0.7 * da);
    g.stroke();
    g.beginPath();
    const pleat = mono ? -0.5 : 0.3;
    if (mono) curve(g, AX, AY, n); // the arm's vein
    for (let i = 2; i < n - 1; i++) {
      const c = Math.sin(RH[i]);
      if (c > pleat && c >= Math.sin(RH[i - 1]) && c > Math.sin(RH[i + 1])) {
        g.moveTo(EX[i], EY[i]);
        g.lineTo(lerp(EX[i], AX[i], mono ? 1 : 0.75), lerp(EY[i], AY[i], mono ? 1 : 0.75));
      }
      const c2 = Math.sin(1.27 * RH[i] + 2.1);
      if (c2 > pleat && c2 >= Math.sin(1.27 * RH[i - 1] + 2.1) && c2 > Math.sin(1.27 * RH[i + 1] + 2.1)) {
        g.moveTo(FX[i], FY[i]);
        g.lineTo(lerp(FX[i], AX[i], mono ? 1 : 0.75), lerp(FY[i], AY[i], mono ? 1 : 0.75));
      }
    }
    g.lineWidth = mono ? Math.max(0.9, lw * 0.3) : Math.max(0.5, lw * 0.36);
    g.strokeStyle = S(J.cLine, 0.5 * da);
    g.stroke();
  }

  // ---------- one animal ----------
  function drawJelly(g, J, t) {
    const s = pose(J, t);
    const R = J.R, sp = J.sp, k = s.k, da = J.da;
    const cx0 = pathX(J, s, s.D), cy0 = pathY(J, s, s.D);
    // nothing of it in the cell (below, or its last tip gone over the top)
    if (cy0 - R * 2.7 > H || cy0 + (J.reach * 1.12 + 0.5) * R < 0) return;
    const sideways = R * (J.M1 + 1.6 + J.reach * 0.3);
    if (cx0 + sideways < -R * 2 || cx0 - sideways > W + R * 2) return;

    const lod = J.lod, tilt = sp.tilt;
    const rot = J.rot0 + J.rotW * t;
    // line panels get an engraver's weight that grows with the animal
    const lw = mono ? clamp(R / 42, lod ? 1.3 : 1, 4.2) : clamp(R / 70, 0.7, 2.3);
    const hair = mono ? Math.max(lod ? 1 : 0.8, lw * 0.3) : Math.max(0.5, lw * 0.42);

    // bell frame at the margin's centre: c across, b back along the path
    const m = slope(J, s.D), inv = 1 / Math.hypot(1, m);
    const ccx = inv, ccy = m * inv, bbx = -m * inv, bby = inv;

    const NT = lod === 2 ? 26 : lod === 1 ? 14 : 8;
    for (let i = 0; i <= NT; i++) { profAt(J, i / NT, k); PR[i] = pr_; PZ[i] = pz_; }
    const rimR = PR[NT], rimZ = PZ[NT];
    // lappets of the margin; they flatten into the outline at either side
    const lap = (th) => (sp.nL ? Math.abs(Math.sin((sp.nL * (th - rot)) / 2)) * sm(Math.abs(Math.sin(th)) * 1.7) : 0);

    // tentacles, back ones first
    const ds = lod === 2 ? 0.14 : lod === 1 ? 0.24 : 0.42;
    let backThin = null, backThick = null, frontThin = null, frontThick = null, backStout = null, frontStout = null;
    if (J.tent.length) {
      wake(J, s, Math.min(NB - 2, Math.ceil(J.reach / ds) + 1), ds);
      backThin = new Path2D(); backThick = new Path2D(); frontThin = new Path2D(); frontThick = new Path2D();
      if (mono) { backStout = new Path2D(); frontStout = new Path2D(); }
      tentacles(J, s, ds, false, backThin, backThick, backStout);
      tentacles(J, s, ds, true, frontThin, frontThick, frontStout);
    }
    const strokeTent = (thin, thick, a, stout) => {
      if (stout) {
        // line panels: a tentacle is heavy at the root and tapers to a hair
        g.strokeStyle = J.cTent;
        g.lineWidth = hair; g.stroke(thin);
        g.lineWidth = hair * 1.7; g.stroke(thick);
        g.lineWidth = hair * 2.5; g.stroke(stout);
        return;
      }
      g.lineWidth = hair;
      g.strokeStyle = S(J.cTent, 0.62 * a * da);
      g.stroke(thin);
      g.lineWidth = hair * (mono ? 1.5 : 1.9);
      g.strokeStyle = S(J.cTent, 0.5 * a * da);
      g.stroke(thick);
    };
    g.lineCap = "round";
    g.lineJoin = "round";

    // glow around a luminous animal
    if (soft && pal.glow > 0 && lod > 0) {
      const gx = cx0 - bbx * rimZ * 0.5, gy = cy0 - bby * rimZ * 0.5, gr = R * 2.1;
      const c = rgbOf(J.cFill);
      const gl = g.createRadialGradient(gx, gy, R * 0.2, gx, gy, gr);
      gl.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${pal.glow * da})`);
      gl.addColorStop(0.45, `rgba(${c[0]},${c[1]},${c[2]},${pal.glow * da * 0.35})`);
      gl.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
      g.fillStyle = gl;
      g.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
    }

    if (backThin) strokeTent(backThin, backThick, 0.7, backStout);
    const hk = rimZ / R;
    for (const A of J.arms) arm(g, J, s, A, hk, lw, da);

    // ---- the bell, drawn in its own frame (apex up the path) ----
    const ax = cx0 - bbx * rimZ, ay = cy0 - bby * rimZ;
    g.setTransform(fxs * ccx, fxs * ccy, fxs * bbx, fxs * bby, fxs * ax, fxs * ay);

    const NR = lod === 2 ? 72 : lod === 1 ? 32 : 12;
    const dome = () => {
      g.beginPath();
      g.moveTo(-PR[NT], PZ[NT]);
      for (let i = NT - 1; i >= 0; i--) g.lineTo(-PR[i], PZ[i]);
      for (let i = 1; i <= NT; i++) g.lineTo(PR[i], PZ[i]);
    };
    const frontRim = () => {
      for (let j = 0; j <= NR; j++) {
        const th = (Math.PI * j) / NR, lp = lap(th), rr = rimR * (1 + sp.sc * lp);
        g.lineTo(rr * Math.cos(th), rimZ + rr * Math.sin(th) * tilt + sp.droop * R * lp);
      }
    };
    dome(); frontRim(); g.closePath();
    if (mono) { g.fillStyle = J.cFill; g.fill(); }
    else if (soft) {
      if (paper) { g.fillStyle = S(pal.flat, 0.84 * da); g.fill(); }
      const c = rgbOf(J.cFill), far = Math.max(rimR, rimZ) * 1.12;
      const gr = g.createRadialGradient(0, rimZ, R * 0.15, 0, rimZ * 0.9, far);
      const a0 = paper ? 0.1 : 0.1, a1 = paper ? 0.26 : 0.27, a2 = paper ? 0.56 : 0.62;
      gr.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${a0 * da})`);
      gr.addColorStop(0.62, `rgba(${c[0]},${c[1]},${c[2]},${a1 * da})`);
      gr.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},${a2 * da})`);
      g.fillStyle = gr; g.fill();
    } else { g.fillStyle = S(J.cFill, (paper ? 0.4 : 0.34) * da); g.fill(); }

    const point = (i, th) => { pr_ = PR[i] * Math.cos(th); pz_ = PZ[i] + PR[i] * Math.sin(th) * tilt; };
    const meridian = (th, i0, i1) => {
      point(i0, th); g.moveTo(pr_, pz_);
      for (let i = i0 + 1; i <= i1; i++) { point(i, th); g.lineTo(pr_, pz_); }
    };
    const i0 = Math.max(1, Math.round(NT * 0.2)), iM = Math.round(NT * 0.5);

    // the inner bell (the animal has thickness) and the far side of the margin
    if (lod > 0) {
      g.beginPath();
      const kI = 0.83, zI = 0.8;
      g.moveTo(-PR[NT] * kI, rimZ);
      for (let i = NT - 1; i >= 0; i--) g.lineTo(-PR[i] * kI, rimZ - (rimZ - PZ[i]) * zI);
      for (let i = 1; i <= NT; i++) g.lineTo(PR[i] * kI, rimZ - (rimZ - PZ[i]) * zI);
      if (soft && !paper) { g.fillStyle = S(J.cFill, 0.1 * da); g.fill(); }
      g.lineWidth = Math.max(mono ? 0.8 : 0.5, lw * 0.4);
      g.strokeStyle = S(J.cLine, 0.42 * da);
      g.stroke();
    }
    g.beginPath();
    for (let j = 0; j <= NR; j++) {
      const th = Math.PI + (Math.PI * j) / NR, rr = rimR * (1 + sp.sc * lap(th));
      const x = rr * Math.cos(th), y = rimZ + rr * Math.sin(th) * tilt;
      if (j) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.lineWidth = Math.max(mono ? 0.8 : 0.5, lw * 0.45);
    g.strokeStyle = S(J.cLine, 0.45 * da);
    g.stroke();

    // species markings
    if (J.name === "nettle" && lod > 0) {
      // radiating stripes, one down the middle of every lappet
      const half = (0.26 * TAU) / sp.nL;
      for (let pass = 0; pass < 2; pass++) {
        const wantFront = pass === 1;
        if (mono && !wantFront) continue;
        g.beginPath();
        for (let j = 0; j < sp.nL; j++) {
          const thc = rot + ((j + 0.5) * TAU) / sp.nL;
          if (Math.sin(thc) >= 0 !== wantFront) continue;
          if (pal.hatch) {
            if (lod === 2) meridian(thc - half * 0.7, i0 + 1, NT);
            meridian(thc, i0, NT);
            if (lod === 2) meridian(thc + half * 0.7, i0 + 1, NT);
          } else {
            const wd = (i) => half * sm((i / NT - 0.16) / 0.5);
            point(i0, thc - wd(i0)); g.moveTo(pr_, pz_);
            for (let i = i0 + 1; i <= NT; i++) { point(i, thc - wd(i)); g.lineTo(pr_, pz_); }
            for (let i = NT; i >= i0; i--) { point(i, thc + wd(i)); g.lineTo(pr_, pz_); }
            g.closePath();
          }
        }
        if (pal.hatch) {
          g.lineWidth = Math.max(0.8, lw * 0.4);
          g.strokeStyle = J.cLine;
          g.stroke();
        } else {
          g.fillStyle = S(J.cAcc, (wantFront ? (paper ? 0.6 : 0.5) : 0.2) * da);
          g.fill();
        }
      }
    }
    if (J.name === "mane" && lod > 0) {
      // the dense heart of the bell
      g.beginPath();
      const ih = Math.round(NT * 0.5);
      for (let j = 0; j <= 48; j++) {
        const th = (mono ? Math.PI : TAU) * (j / 48), wob = 1 + 0.09 * Math.cos(8 * (th - rot));
        const x = PR[ih] * wob * Math.cos(th), y = PZ[ih] + PR[ih] * wob * Math.sin(th) * tilt;
        if (j) g.lineTo(x, y); else g.moveTo(x, y);
      }
      if (mono) {
        g.lineWidth = Math.max(0.8, lw * 0.45);
        g.strokeStyle = J.cLine;
        g.stroke();
      } else {
        g.fillStyle = S(J.cAcc, 0.34 * da);
        g.fill();
      }
    }

    // radial canals: strong on the near face, faint through the bell
    for (let pass = 0; pass < 2; pass++) {
      const wantFront = pass === 1;
      if (!wantFront && (mono || lod === 0)) continue;
      g.beginPath();
      const nC = lod === 0 ? Math.min(8, sp.nC) : sp.nC;
      for (let j = 0; j < nC; j++) {
        const th = rot + (j * TAU) / nC;
        if (Math.sin(th) >= 0 !== wantFront) continue;
        if (J.name === "nettle" && pal.hatch) continue;
        meridian(th, J.name === "mane" ? Math.round(NT * (j % 2 ? 0.84 : 0.7)) : i0, NT);
      }
      g.lineWidth = Math.max(mono ? 0.8 : 0.5, lw * (J.name === "crystal" ? 0.34 : 0.42));
      g.strokeStyle = S(J.cLine, (wantFront ? 0.6 : 0.24) * da);
      g.stroke();
    }
    // stomach ring where the canals meet
    if (lod > 0) {
      g.beginPath();
      for (let j = 0; j <= 14; j++) {
        const th = (Math.PI * j) / 14;
        point(i0, th);
        if (j) g.lineTo(pr_, pz_); else g.moveTo(pr_, pz_);
      }
      g.lineWidth = Math.max(mono ? 0.8 : 0.5, lw * 0.45);
      g.strokeStyle = S(J.cLine, 0.55 * da);
      g.stroke();
    }

    if (J.name === "moon" && lod > 0) {
      // four horseshoe gonads seen through the bell
      const loops = pal.hatch && lod === 2 ? 2 : 1;
      for (let pass = 0; pass < 2; pass++) {
        g.beginPath();
        for (let j = 0; j < 4; j++) {
          const thc = rot + Math.PI / 4 + (j * TAU) / 4;
          if (Math.sin(thc) >= 0 !== (pass === 1)) continue;
          for (let l = 0; l < loops; l++) {
            const sc = l ? 0.6 : 1;
            for (let q = 0; q <= 16; q++) {
              const a = 0.75 + ((TAU - 1.5) * q) / 16;
              profAt(J, 0.42 - 0.16 * sc * Math.cos(a), k);
              const th = thc + 0.52 * sc * Math.sin(a);
              const x = pr_ * Math.cos(th), y = pz_ + pr_ * Math.sin(th) * tilt;
              if (q) g.lineTo(x, y); else g.moveTo(x, y);
            }
          }
        }
        g.lineWidth = pal.hatch ? Math.max(0.9, lw * 0.55) : Math.max(1, lw * 1.9);
        g.strokeStyle = S(J.cAcc, (pass ? 0.8 : 0.42) * da);
        g.stroke();
      }
    }
    if (J.name === "crystal" && lod > 0) {
      // a ring canal and a light at the foot of every radial canal
      g.beginPath();
      const dot = Math.max(0.9, lw * 0.9);
      for (let j = 0; j < sp.nC; j++) {
        const th = rot + (j * TAU) / sp.nC;
        point(NT, th);
        g.moveTo(pr_ + dot, pz_);
        g.arc(pr_, pz_, dot, 0, TAU);
      }
      g.fillStyle = S(J.cAcc, 0.9 * da);
      g.fill();
    }

    // stipple and contour hatching on the shaded side
    if (J.stip) {
      const stp = J.stip, n = stp.length / 2;
      const d = mono ? clamp(R / 80, 1.1, 2.1) : clamp(R / 120, 0.8, 1.4);
      g.beginPath();
      for (let j = 0; j < n; j++) {
        const f = stp[j * 2] * NT, i = Math.min(NT - 1, Math.floor(f)), fr = f - i;
        const r = lerp(PR[i], PR[i + 1], fr), z = lerp(PZ[i], PZ[i + 1], fr);
        const th = paper ? stp[j * 2 + 1] : Math.PI - stp[j * 2 + 1];
        g.rect(r * Math.cos(th) * 0.985 - d / 2, z + r * Math.sin(th) * tilt - d / 2, d, d);
      }
      g.fillStyle = S(J.cLine, (paper ? 0.75 : 0.55) * da);
      g.fill();
      g.beginPath();
      const rows = mono ? (lod === 2 ? 15 : 4) : lod === 2 ? 9 : 4;
      for (let r = 0; r < rows; r++) {
        const tau = (mono ? 0.4 : 0.5) + ((mono ? 0.57 : 0.47) * (r + 0.5)) / rows, i = Math.round(tau * NT);
        const span = Math.PI * (mono ? 0.07 + 0.3 * (tau - 0.35) : 0.05 + 0.2 * (tau - 0.4)) * (0.7 + 0.6 * hash2(J.id + 50, r));
        for (let q = 0; q <= 5; q++) {
          const a = 0.03 * Math.PI + (span * q) / 5;
          point(i, paper ? a : Math.PI - a);
          if (q) g.lineTo(pr_, pz_); else g.moveTo(pr_, pz_);
        }
      }
      g.lineWidth = mono ? Math.max(0.9, lw * 0.3) : Math.max(0.5, lw * 0.36);
      g.strokeStyle = S(J.cLine, (paper ? 0.7 : 0.4) * da);
      g.stroke();
    }

    // outline: the dome and the scalloped near margin
    dome();
    g.lineWidth = lw;
    g.strokeStyle = S(J.cLine, 0.95 * da);
    g.stroke();
    g.beginPath();
    for (let j = 0; j <= NR; j++) {
      const th = (Math.PI * j) / NR, lp = lap(th), rr = rimR * (1 + sp.sc * lp);
      const x = rr * Math.cos(th), y = rimZ + rr * Math.sin(th) * tilt + sp.droop * R * lp;
      if (j) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.lineWidth = lw * 0.9;
    g.stroke();

    // marginal fringe of a moon jelly, flicked by the pulse
    if (J.fringe) {
      const n = J.fringe.length, flick = kOf(s.u - 0.1) - k;
      g.beginPath();
      for (let j = 0; j < n; j++) {
        const th = rot + (j * TAU) / n, cs = Math.cos(th), sn = Math.sin(th);
        const lp = lap(th), rr = rimR * (1 + sp.sc * lp);
        const x = rr * cs, y = rimZ + rr * sn * tilt + sp.droop * R * lp;
        const len = R * J.fringe[j] * (1 + 0.25 * k);
        const sway = R * 0.045 * Math.sin(1.3 * t + j * 1.7) + cs * R * 0.1 * flick;
        g.moveTo(x, y);
        g.quadraticCurveTo(x + sway * 0.2, y + len * 0.6, x + sway - cs * len * 0.12, y + len);
      }
      g.lineWidth = hair;
      g.strokeStyle = S(J.cTent, 0.6 * da);
      g.stroke();
    }

    g.setTransform(fxs, 0, 0, fxs, 0, 0);
    if (frontThin) strokeTent(frontThin, frontThick, 1, frontStout);
  }

  // ---------- marine snow, plankton and small fish ----------
  function buildWater() {
    const rnd = mulberry(seed ^ 0x5a0f);
    // line panels get a few deliberate flecks, not a haze
    const n = mono ? Math.round(clamp((W * H) / 52000, 6, 48)) : Math.min(520, Math.round((W * H) / 6200));
    snow = { n, x: new Float32Array(n), y: new Float32Array(n), v: new Float32Array(n), r: new Float32Array(n), p: new Float32Array(n), z: new Uint8Array(n) };
    for (let i = 0; i < n; i++) {
      const z = rnd();
      snow.x[i] = rnd() * W; snow.y[i] = rnd() * (H + 24);
      snow.z[i] = z < 0.55 ? 0 : z < 0.88 ? 1 : 2;
      snow.v[i] = (1.6 + 2.2 * snow.z[i] + 2 * rnd()) * (U / 800);
      snow.r[i] = (mono ? 1 + 0.45 * snow.z[i] + 0.4 * rnd() : 0.55 + 0.5 * snow.z[i] + 0.5 * rnd()) * clamp(U / 800, 0.7, 1.3);
      snow.p[i] = rnd() * TAU;
    }
    schools = [];
    const nSchools = U < 200 ? 0 : W / H > 1.9 ? 2 : 1;
    for (let k = 0; k < nSchools; k++) {
      const n2 = 6 + Math.floor(rnd() * 6), fish = [];
      for (let i = 0; i < n2; i++) {
        fish.push({ ox: (rnd() + rnd() - 1) * U * 0.11, oy: (rnd() + rnd() - 1) * U * 0.04, len: U * (0.012 + 0.008 * rnd()), p: rnd() * TAU });
      }
      schools.push({ k, dir: rnd() < 0.5 ? -1 : 1, v: U * (0.022 + 0.014 * rnd()), x0: rnd() * 4000, fish });
    }
    drifters = [];
    const nD = U < 200 ? 0 : mono ? Math.round(clamp((W * H) / 600000, 1, 4)) : Math.round(clamp((W * H) / (paper ? 260000 : 130000), 3, 14));
    for (let i = 0; i < nD; i++) {
      drifters.push({ x: rnd() * W, y: rnd() * H, p: rnd() * TAU, q: rnd() * TAU, r: clamp(U / 800, 0.7, 1.3) * (0.9 + 0.7 * rnd()), a: rnd() * TAU });
    }
  }

  function drawSnow(g, t, front) {
    if (!snow || !showSnow) return;
    for (let z = front ? 2 : 0; z <= (front ? 2 : 1); z++) {
      g.beginPath();
      for (let i = 0; i < snow.n; i++) {
        if (snow.z[i] !== z) continue;
        const raw = snow.y[i] + snow.v[i] * t;
        const y = raw - Math.floor(raw / (H + 24)) * (H + 24) - 12;
        const x = snow.x[i] + (3 + 4 * z) * Math.sin(t * 0.21 + snow.p[i]);
        const r = snow.r[i];
        if (r < 1) g.rect(x - r, y - r, r * 2, r * 2);
        else { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); }
      }
      g.fillStyle = S(pal.snow, paper ? 0.4 + 0.2 * z : 0.22 + 0.2 * z);
      g.fill();
    }
  }

  function drawDrifters(g, t) {
    if (!drifters.length || !showSnow) return;
    // copepods: a grain of a body and two long antennae, hanging and twitching
    g.beginPath();
    const body = new Path2D();
    for (const d of drifters) {
      const x = d.x + 14 * Math.sin(0.13 * t + d.p) + 5 * Math.sin(0.47 * t + d.q);
      const y = d.y + 11 * Math.sin(0.11 * t + d.q) + 4 * Math.sin(0.39 * t + d.p);
      const a = d.a + 0.5 * Math.sin(0.17 * t + d.p), r = d.r;
      const ux = Math.cos(a), uy = Math.sin(a);
      body.moveTo(x + ux * r * 1.5, y + uy * r * 1.5);
      body.ellipse(x, y, r * 1.5, r * 0.7, a, 0, TAU);
      const sweep = 0.9 + 0.25 * Math.sin(0.8 * t + d.q);
      for (const sgn of [-1, 1]) {
        const bx = Math.cos(a + sgn * sweep), by = Math.sin(a + sgn * sweep);
        g.moveTo(x + ux * r, y + uy * r);
        g.lineTo(x + ux * r + bx * r * 3.4, y + uy * r + by * r * 3.4);
      }
      g.moveTo(x - ux * r * 1.4, y - uy * r * 1.4);
      g.lineTo(x - ux * r * 3, y - uy * r * 3);
    }
    g.lineWidth = mono ? 0.8 : 0.6;
    g.strokeStyle = S(pal.snow, paper ? 0.6 : 0.4);
    g.stroke();
    g.fillStyle = S(pal.snow, paper ? 0.6 : 0.4);
    g.fill(body);
  }

  function drawFish(g, t) {
    for (const sc of schools) {
      const reach = U * 0.3, lapW = W + reach * 2;
      const raw = sc.x0 + sc.v * t, lapN = Math.floor(raw / lapW), loc = raw - lapN * lapW;
      const cx = sc.dir > 0 ? loc - reach : W + reach - loc;
      const cy = H * (0.14 + 0.55 * hash2(900 + sc.k, lapN));
      g.beginPath();
      for (const f of sc.fish) {
        const x = cx + f.ox + U * 0.012 * Math.sin(0.5 * t + f.p);
        const bob = Math.sin(loc / (U * 0.13) + f.p * 0.3);
        const y = cy + f.oy + U * 0.02 * bob + U * 0.006 * Math.sin(0.8 * t + f.p);
        const L = f.len, d = sc.dir, wag = Math.sin(7 * t + f.p) * L * 0.1;
        const tip = Math.cos(loc / (U * 0.13) + f.p * 0.3) * 0.15 * L;
        // a slender body and a forked tail, nose first
        g.moveTo(x + d * L * 0.5, y + tip * 0.5);
        g.quadraticCurveTo(x + d * L * 0.1, y - L * 0.15, x - d * L * 0.3, y - tip * 0.3 + wag * 0.4);
        g.lineTo(x - d * L * 0.52, y - L * 0.13 - tip * 0.5 + wag);
        g.lineTo(x - d * L * 0.43, y - tip * 0.4 + wag * 0.8);
        g.lineTo(x - d * L * 0.52, y + L * 0.13 - tip * 0.5 + wag);
        g.lineTo(x - d * L * 0.3, y - tip * 0.3 + wag * 0.4);
        g.quadraticCurveTo(x + d * L * 0.1, y + L * 0.15, x + d * L * 0.5, y + tip * 0.5);
      }
      g.fillStyle = S(pal.fish, paper ? 0.7 : 0.5);
      g.fill();
    }
  }

  // ---------- the scene at time t ----------
  function drawScene(t) {
    const g = gFx;
    g.setTransform(fxs, 0, 0, fxs, 0, 0);
    g.clearRect(0, 0, W, H);
    drawSnow(g, t, false);
    let extras = false;
    for (const J of roster) {
      if (!extras && J.role < 2) { extras = true; drawFish(g, t); drawDrifters(g, t); }
      drawJelly(g, J, t);
      g.setTransform(fxs, 0, 0, fxs, 0, 0);
    }
    drawSnow(g, t, true);
  }

  // ---------- the still water behind everything ----------
  function drawBackdrop(g) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const rnd = mulberry(seed ^ 0xbac0);
    if (soft) {
      const gr = g.createLinearGradient(0, 0, 0, H);
      const n = pal.water.length;
      pal.water.forEach((c, i) => gr.addColorStop(n === 1 ? 0 : Math.pow(i / (n - 1), 0.85), c));
      g.fillStyle = gr;
    } else g.fillStyle = pal.flat;
    g.fillRect(0, 0, W, H);

    // light comes down from above the open water
    const lx = W * clamp(1 - bloomX + (rnd() - 0.5) * 0.2, 0.15, 0.85), ly = -H * (0.5 + 0.3 * rnd());
    const fanBase = (rnd() - 0.5) * 0.25;
    if (soft && !paper) {
      const c = rgbOf(pal.ray[0]), rad = Math.hypot(W, H) * 0.75;
      const gl = g.createRadialGradient(lx, -H * 0.1, 0, lx, -H * 0.1, rad);
      gl.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${pal.ray[1] * 1.5 * day})`);
      gl.addColorStop(0.5, `rgba(${c[0]},${c[1]},${c[2]},${pal.ray[1] * 0.4 * day})`);
      gl.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
      g.fillStyle = gl;
      g.fillRect(0, 0, W, H);
    }
    if (showRays && pal.shafts !== false) {
      const n = Math.round(mono ? clamp(W / 650, 2, 4) : paper ? clamp(W / 300, 3, 8) : clamp(W / 190, 4, 11));
      for (let i = 0; i < n; i++) {
        const x0 = W * ((i + 0.15 + 0.7 * rnd()) / n);
        const ang = Math.atan2(x0 - lx, -ly) * 0.75 + fanBase;
        const dx = Math.sin(ang), dy = Math.cos(ang);
        const len = (H * (mono ? 0.1 + 0.13 * rnd() : paper ? 0.35 + 0.5 * rnd() : 0.4 + 0.6 * rnd())) / dy;
        const w0 = U * (0.012 + 0.04 * rnd()), w1 = w0 * (1.5 + rnd());
        const a = pal.ray[1] * (0.45 + 0.55 * rnd());
        const x1 = x0 + dx * len, y1 = dy * len;
        if (mono) {
          // line panels: a very few clean fine rules slanting down from the surface
          const rules = 2 + Math.floor(rnd() * 2), gap = U * 0.012;
          g.beginPath();
          for (let l = 0; l < rules; l++) {
            const off = (l - (rules - 1) / 2) * gap, cut = len * (0.55 + 0.45 * rnd());
            g.moveTo(x0 + dy * off, -dx * off);
            g.lineTo(x0 + dx * cut + dy * off * 1.4, dy * cut - dx * off * 1.4);
          }
          g.lineWidth = 1;
          g.strokeStyle = pal.ray[0];
          g.stroke();
        } else if (paper) {
          // an engraver's light: a band of stipple, dense under the surface
          // and thinning to nothing as it goes down
          const dots = Math.round((len * (w0 + w1)) / 230);
          const d = clamp(U / 800, 0.9, 1.3);
          g.beginPath();
          for (let l = 0; l < dots; l++) {
            const f = Math.pow(rnd(), 1.7), off = (rnd() + rnd() + rnd()) / 1.5 - 1;
            const wd = lerp(w0, w1, f) * off * 1.2;
            g.rect(x0 + dx * len * f + dy * wd, dy * len * f - dx * wd, d, d);
          }
          g.fillStyle = S(pal.ray[0], 0.6);
          g.fill();
        } else {
          if (soft) {
            // a shaft is a stack of ever narrower beams, so its edges are soft
            const c = rgbOf(pal.ray[0]), layers = 6;
            const gr = g.createLinearGradient(x0, 0, x1, y1);
            gr.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${(a * day * 1.5) / layers})`);
            gr.addColorStop(0.5, `rgba(${c[0]},${c[1]},${c[2]},${(a * 0.45 * day * 1.5) / layers})`);
            gr.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
            g.fillStyle = gr;
            for (let l = 0; l < layers; l++) {
              const f = 1.25 - l / layers;
              g.beginPath();
              g.moveTo(x0 - w0 * f, 0);
              g.lineTo(x0 + w0 * f, 0);
              g.lineTo(x1 + w1 * f, y1);
              g.lineTo(x1 - w1 * f, y1);
              g.closePath();
              g.fill();
            }
          } else {
            g.beginPath();
            g.moveTo(x0 - w0, 0);
            g.lineTo(x0 + w0, 0);
            g.lineTo(x1, y1);
            g.closePath();
            g.fillStyle = S(pal.ray[0], a * 0.16);
            g.fill();
          }
        }
      }
    }
    if (paper && !mono) {
      // the deep, as an engraver shades it: stipple thickening toward the bottom
      const n = Math.round((W * H) / 1100);
      const d = clamp(U / 800, 0.9, 1.3);
      g.beginPath();
      for (let i = 0; i < n; i++) {
        const r = rnd(), x = rnd() * W, y = H * (1 - 0.55 * r * r);
        g.rect(x, y, d, d);
      }
      g.fillStyle = S(pal.line, 0.5);
      g.fill();
    }
  }

  // ---------- layout ----------
  let lastT = secOf(live ? liveMinutes(nowMin) : nowMin);
  function layout() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return false;
    W = w; H = h;
    U = Math.min(H, W * 0.95);
    dpr = clamp((typeof devicePixelRatio === "number" && devicePixelRatio) || 1, 1, 2);
    // the moving layer is repainted every frame, so while live its backing
    // store is capped; a still gets the full resolution
    fxs = live ? Math.min(dpr, Math.max(0.75, Math.sqrt(3.2e6 / (W * H)))) : dpr;
    cBg.width = Math.round(W * dpr); cBg.height = Math.round(H * dpr);
    cFx.width = Math.round(W * fxs); cFx.height = Math.round(H * fxs);
    buildRoster();
    buildWater();
    drawBackdrop(gBg);
    drawScene(lastT);
    return true;
  }
  layout();
  if (typeof ResizeObserver === "function") {
    const ro = new ResizeObserver(() => {
      if (!host.isConnected) { ro.disconnect(); return; }
      if (host.clientWidth !== W || host.clientHeight !== H) layout();
    });
    ro.observe(host);
  }

  if (!live) return;

  // ---------- live movement ----------
  // Only the moving layer is redrawn, about twenty times a second; the water,
  // its light and its depth stay as painted. The loop ends by itself when the
  // host re-renders the widget (this markup is replaced and a new render
  // starts its own loop on the shared clock).
  let lastDraw = 0;
  function frame(now) {
    if (!host.isConnected) return;
    if (W && now - lastDraw >= 48) {
      lastDraw = now;
      lastT = secOf(liveMinutes(nowMin));
      drawScene(lastT);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
