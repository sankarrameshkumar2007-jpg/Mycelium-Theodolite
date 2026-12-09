(() => {
  "use strict";

  const CANVAS_W = 960;
  const CANVAS_H = 600;
  const CAVE_PAD = 28;
  const FLOOR_Y = 540;
  const RAIL_Y = 536;
  const MUZZLE_OFFSET_Y = -16;
  const BARREL_LEN = 34;
  const FIRE_COOLDOWN = 0.28;
  const HAZARD_PENALTY_TIME = 4.0;
  const HAZARD_PENALTY_SCORE = 50;
  const MAX_BOUNCES = 8;

  // DOM References
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const hudEl = document.getElementById("hud");
  const hudLevelEl = document.getElementById("hud-level");
  const hudLevelNameEl = document.getElementById("hud-level-name");
  const hudTargetsEl = document.getElementById("hud-targets");
  const hudScoreEl = document.getElementById("hud-score");
  const hudTimerEl = document.getElementById("hud-timer");
  const hudTimerBoxEl = document.getElementById("hud-timer-box");

  const screens = {
    menu: document.getElementById("screen-menu"),
    levels: document.getElementById("screen-levels"),
    pause: document.getElementById("screen-pause"),
    win: document.getElementById("screen-win"),
    lose: document.getElementById("screen-lose"),
    victory: document.getElementById("screen-victory"),
  };

  const levelGridEl = document.getElementById("level-grid");
  const pauseLevelInfoEl = document.getElementById("pause-level-info");
  const winTitleEl = document.getElementById("win-title");
  const winLevelScoreEl = document.getElementById("win-level-score");
  const winTimeBonusEl = document.getElementById("win-time-bonus");
  const winTotalScoreEl = document.getElementById("win-total-score");
  const loseTargetsEl = document.getElementById("lose-targets");
  const loseScoreEl = document.getElementById("lose-score");
  const victoryScoreEl = document.getElementById("victory-score");
  const btnSoundEl = document.getElementById("btn-sound");

  // Synthesized Web Audio SFX (fails gracefully if blocked)
  const SoundFX = {
    ctx: null,
    muted: false,
    ensure() {
      if (this.muted) return null;
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => { });
      }
      return this.ctx;
    },
    tone(freq, endFreq, dur, type = "sine", gainVal = 0.12, delay = 0) {
      const ac = this.ensure();
      if (!ac || ac.state !== "running") return;
      try {
        const now = ac.currentTime + delay;
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
        gain.gain.setValueAtTime(gainVal, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(now);
        osc.stop(now + dur + 0.02);
      } catch (_) {
        // Ignore audio errors
      }
    },
    shoot() {
      this.tone(760, 260, 0.14, "triangle", 0.11);
    },
    bounce() {
      this.tone(980, 1320, 0.09, "sine", 0.08);
    },
    split() {
      this.tone(660, 1180, 0.14, "sine", 0.09);
      this.tone(880, 1480, 0.16, "triangle", 0.07, 0.03);
    },
    target() {
      this.tone(523.25, 783.99, 0.18, "sine", 0.14);
      this.tone(783.99, 1046.5, 0.24, "triangle", 0.1, 0.05);
    },
    hazard() {
      this.tone(190, 75, 0.25, "sawtooth", 0.12);
    },
    win() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        this.tone(f, f * 1.02, 0.22, "triangle", 0.11, idx * 0.08);
      });
    },
    lose() {
      [330, 277, 220, 165].forEach((f, idx) => {
        this.tone(f, f * 0.94, 0.22, "sawtooth", 0.08, idx * 0.11);
      });
    },
  };

  // Level Definitions (5 fully verified playable levels)
  const LEVELS = [
    {
      id: 1,
      name: "Whispering Grotto",
      subtitle: "Learn aiming, sliding & your first angled crystal bumper.",
      timeLimit: 60,
      palette: { top: "#061024", bot: "#091b2e", glow: "#4af2c8", accent: "#22d3ee" },
      railMin: 120,
      railMax: 840,
      startX: 480,
      walls: [
        { x: 680, y: 300, w: 252, h: 32 },
      ],
      bumpers: [
        { x: 610, y: 210, angleDeg: -45, len: 78 },
      ],
      prisms: [],
      targets: [
        { x: 220, y: 170, r: 24 },
        { x: 480, y: 115, r: 24 },
        { x: 805, y: 210, r: 24 },
      ],
      hazards: [
        { x1: 155, y1: 270, x2: 350, y2: 270, speed: 1.15, phase: 0, r: 20 },
      ],
    },
    {
      id: 2,
      name: "Twin Spore Lanes",
      subtitle: "Navigate split cavern lanes around a towering mycelium pillar.",
      timeLimit: 65,
      palette: { top: "#070d22", bot: "#0c1e34", glow: "#34d399", accent: "#38bdf8" },
      railMin: 120,
      railMax: 840,
      startX: 480,
      walls: [
        { x: 458, y: 170, w: 44, h: 245 },
        { x: 28, y: 255, w: 210, h: 30 },
        { x: 722, y: 255, w: 210, h: 30 },
      ],
      bumpers: [
        { x: 340, y: 160, angleDeg: 45, len: 78 },
        { x: 620, y: 160, angleDeg: -45, len: 78 },
      ],
      prisms: [],
      targets: [
        { x: 135, y: 160, r: 24 },
        { x: 825, y: 160, r: 24 },
        { x: 480, y: 95, r: 24 },
      ],
      hazards: [
        { x1: 230, y1: 335, x2: 420, y2: 335, speed: 1.35, phase: 0, r: 20 },
        { x1: 540, y1: 335, x2: 730, y2: 335, speed: 1.35, phase: Math.PI, r: 20 },
      ],
    },
    {
      id: 3,
      name: "Prism Bifurcation",
      subtitle: "Strike the Mycelium Prism to split one beam into twin lanes.",
      timeLimit: 70,
      palette: { top: "#0b0c24", bot: "#111a38", glow: "#a78bfa", accent: "#22d3ee" },
      railMin: 125,
      railMax: 835,
      startX: 480,
      walls: [
        { x: 462, y: 78, w: 36, h: 192 },
        { x: 28, y: 245, w: 195, h: 30 },
        { x: 737, y: 245, w: 195, h: 30 },
      ],
      bumpers: [
        { x: 295, y: 140, angleDeg: 45, len: 76 },
        { x: 665, y: 140, angleDeg: -45, len: 76 },
      ],
      prisms: [
        { x: 480, y: 340, r: 22, splitDeg: 38 },
      ],
      targets: [
        { x: 345, y: 167, r: 24 },
        { x: 615, y: 167, r: 24 },
        { x: 130, y: 140, r: 24 },
        { x: 830, y: 140, r: 24 },
      ],
      hazards: [
        { x1: 370, y1: 430, x2: 590, y2: 430, speed: 1.45, phase: 0, r: 20 },
        { x1: 265, y1: 295, x2: 265, y2: 405, speed: 1.5, phase: 0.7, r: 19 },
        { x1: 695, y1: 295, x2: 695, y2: 405, speed: 1.5, phase: 2.3, r: 19 },
      ],
    },
    {
      id: 4,
      name: "Ricochet Labyrinth",
      subtitle: "Master double-bounce bank shots into shielded fungal vaults.",
      timeLimit: 75,
      palette: { top: "#0d0924", bot: "#18143b", glow: "#f472b6", accent: "#4af2c8" },
      railMin: 120,
      railMax: 840,
      startX: 480,
      walls: [
        { x: 215, y: 205, w: 32, h: 155 },
        { x: 75, y: 330, w: 172, h: 30 },
        { x: 713, y: 205, w: 32, h: 155 },
        { x: 713, y: 330, w: 172, h: 30 },
        { x: 430, y: 105, w: 100, h: 28 },
      ],
      bumpers: [
        { x: 355, y: 105, angleDeg: 45, len: 74 },
        { x: 145, y: 105, angleDeg: -45, len: 74 },
        { x: 605, y: 105, angleDeg: -45, len: 74 },
        { x: 815, y: 105, angleDeg: 45, len: 74 },
      ],
      prisms: [
        { x: 480, y: 280, r: 22, splitDeg: 38 },
      ],
      targets: [
        { x: 145, y: 280, r: 24 },
        { x: 815, y: 280, r: 24 },
        { x: 400, y: 178, r: 23 },
        { x: 560, y: 178, r: 23 },
      ],
      hazards: [
        { x1: 295, y1: 225, x2: 415, y2: 225, speed: 1.55, phase: 0, r: 19 },
        { x1: 545, y1: 225, x2: 665, y2: 225, speed: 1.55, phase: 2.1, r: 19 },
        { x1: 390, y1: 395, x2: 570, y2: 395, speed: 1.7, phase: 1.0, r: 20 },
        { x1: 250, y1: 55, x2: 250, y2: 155, speed: 1.8, phase: 0.4, r: 18 },
      ],
    },
    {
      id: 5,
      name: "Heart of the Mycelium",
      subtitle: "The radiant core! Combine split lanes, dual banks & ceiling ricochets.",
      timeLimit: 85,
      palette: { top: "#070d20", bot: "#1b1138", glow: "#4af2c8", accent: "#f472b6" },
      railMin: 110,
      railMax: 850,
      startX: 480,
      walls: [
        { x: 175, y: 195, w: 28, h: 150 },
        { x: 50, y: 315, w: 153, h: 30 },
        { x: 757, y: 195, w: 28, h: 150 },
        { x: 757, y: 315, w: 153, h: 30 },
        { x: 420, y: 200, w: 120, h: 28 },
      ],
      bumpers: [
        { x: 295, y: 125, angleDeg: 45, len: 70 },
        { x: 115, y: 125, angleDeg: -45, len: 70 },
        { x: 665, y: 125, angleDeg: -45, len: 70 },
        { x: 845, y: 125, angleDeg: 45, len: 70 },
        { x: 235, y: 65, angleDeg: -45, len: 68 },
        { x: 725, y: 65, angleDeg: 45, len: 68 },
      ],
      prisms: [
        { x: 480, y: 345, r: 22, splitDeg: 38 },
      ],
      targets: [
        { x: 115, y: 270, r: 23 },
        { x: 845, y: 270, r: 23 },
        { x: 365, y: 198, r: 23 },
        { x: 595, y: 198, r: 23 },
        { x: 480, y: 65, r: 23 },
      ],
      hazards: [
        { x1: 215, y1: 415, x2: 350, y2: 415, speed: 1.65, phase: 0, r: 19 },
        { x1: 610, y1: 415, x2: 745, y2: 415, speed: 1.65, phase: Math.PI, r: 19 },
        { x1: 385, y1: 450, x2: 575, y2: 450, speed: 1.85, phase: 0.9, r: 20 },
        { x1: 355, y1: 45, x2: 355, y2: 135, speed: 1.8, phase: 0.2, r: 18 },
        { x1: 605, y1: 45, x2: 605, y2: 135, speed: 1.8, phase: 2.0, r: 18 },
      ],
    },
  ];

  // Persistent Progress State (session + localStorage)
  const progress = {
    cleared: new Set(),
    bestScores: {},
  };
  try {
    const saved = JSON.parse(localStorage.getItem("g0704_mycelium_progress") || "null");
    if (saved) {
      if (Array.isArray(saved.cleared)) saved.cleared.forEach((id) => progress.cleared.add(id));
      if (saved.bestScores && typeof saved.bestScores === "object") progress.bestScores = saved.bestScores;
    }
  } catch (_) { }

  function saveProgress() {
    try {
      localStorage.setItem(
        "g0704_mycelium_progress",
        JSON.stringify({
          cleared: Array.from(progress.cleared),
          bestScores: progress.bestScores,
        })
      );
    } catch (_) { }
  }

  // Runtime Game State
  const state = {
    mode: "menu", // menu | levels | playing | paused | win | lose | victory
    levelIndex: 0,
    totalScore: 0,
    levelStartScore: 0,
    levelScore: 0,
    timeLeft: 60,
    elapsed: 0,
    shakeTime: 0,
    player: {
      x: 480,
      y: RAIL_Y,
      aimAngle: -Math.PI / 2,
      fireCooldown: 0,
      recoil: 0,
    },
    mouse: {
      x: 480,
      y: 260,
      inside: false,
    },
    keys: new Set(),
    targets: [],
    hazards: [],
    walls: [],
    bumpers: [],
    prisms: [],
    beams: [],
    particles: [],
    floatingTexts: [],
    ambientMotes: [],
    bgMushrooms: [],
    myceliumVeins: [],
  };

  // Seeded PRNG for deterministic decorative cave scenery per level
  function makeRng(seed) {
    let s = seed * 9301 + 49297;
    return () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  }

  function buildScenery(level) {
    const rng = makeRng(level.id * 137);
    state.ambientMotes = [];
    for (let i = 0; i < 42; i++) {
      state.ambientMotes.push({
        x: CAVE_PAD + rng() * (CANVAS_W - CAVE_PAD * 2),
        y: CAVE_PAD + rng() * (CANVAS_H - 90),
        r: 1.2 + rng() * 2.4,
        speedY: -8 - rng() * 14,
        drift: rng() * Math.PI * 2,
        hue: rng() > 0.5 ? level.palette.glow : level.palette.accent,
      });
    }

    state.bgMushrooms = [];
    for (let i = 0; i < 14; i++) {
      const side = i < 10 ? "floor" : i % 2 === 0 ? "left" : "right";
      const x =
        side === "floor"
          ? 45 + rng() * (CANVAS_W - 90)
          : side === "left"
            ? 28 + rng() * 25
            : CANVAS_W - 28 - rng() * 25;
      const y = side === "floor" ? FLOOR_Y + 6 + rng() * 24 : 110 + rng() * 340;
      state.bgMushrooms.push({
        x,
        y,
        capW: 16 + rng() * 28,
        capH: 10 + rng() * 16,
        stemH: 14 + rng() * 26,
        tilt: (rng() - 0.5) * 0.35,
        color: rng() > 0.45 ? level.palette.glow : level.palette.accent,
        phase: rng() * Math.PI * 2,
      });
    }

    state.myceliumVeins = [];
    for (let i = 0; i < 18; i++) {
      const sx = 35 + rng() * (CANVAS_W - 70);
      const sy = rng() > 0.5 ? CANVAS_H - 18 : 30;
      const pts = [{ x: sx, y: sy }];
      let cx = sx;
      let cy = sy;
      const dirY = sy > 300 ? -1 : 1;
      for (let s = 0; s < 5; s++) {
        cx += (rng() - 0.5) * 90;
        cy += dirY * (24 + rng() * 44);
        pts.push({ x: cx, y: cy });
      }
      state.myceliumVeins.push({
        pts,
        color: rng() > 0.5 ? level.palette.glow : level.palette.accent,
        phase: rng() * Math.PI * 2,
      });
    }
  }

  function loadLevel(index, keepTotalScore = false) {
    index = Math.max(0, Math.min(LEVELS.length - 1, index));
    const level = LEVELS[index];
    state.levelIndex = index;
    if (!keepTotalScore) {
      state.totalScore = 0;
      state.levelStartScore = 0;
    } else {
      state.levelStartScore = state.totalScore;
    }
    state.levelScore = 0;
    state.timeLeft = level.timeLimit;
    state.elapsed = 0;
    state.shakeTime = 0;

    state.player.x = level.startX;
    state.player.y = RAIL_Y;
    state.player.aimAngle = -Math.PI / 2;
    state.player.fireCooldown = 0;
    state.player.recoil = 0;

    state.walls = level.walls.map((w) => ({ ...w }));
    state.bumpers = level.bumpers.map((b) => {
      const rad = (b.angleDeg * Math.PI) / 180;
      const half = b.len / 2;
      return {
        ...b,
        x1: b.x - Math.cos(rad) * half,
        y1: b.y - Math.sin(rad) * half,
        x2: b.x + Math.cos(rad) * half,
        y2: b.y + Math.sin(rad) * half,
        hitFlash: 0,
      };
    });
    state.prisms = level.prisms.map((p, idx) => ({
      ...p,
      id: idx,
      hitFlash: 0,
    }));
    state.targets = level.targets.map((t, idx) => ({
      ...t,
      id: idx,
      lit: false,
      pulse: idx * 0.9,
      hitAnim: 0,
    }));
    state.hazards = level.hazards.map((h) => ({
      ...h,
      x: (h.x1 + h.x2) / 2,
      y: (h.y1 + h.y2) / 2,
      hitFlash: 0,
    }));

    state.beams = [];
    state.particles = [];
    state.floatingTexts = [];
    buildScenery(level);
    updateHud();
  }

  // Overlay Management
  function showScreen(name) {
    Object.entries(screens).forEach(([key, el]) => {
      el.classList.toggle("active", key === name);
    });
    const showHud = name === null || name === "pause";
    hudEl.classList.toggle("hidden", !showHud);
  }

  function startLevel(index, keepTotalScore = false) {
    loadLevel(index, keepTotalScore);
    state.mode = "playing";
    showScreen(null);
  }

  function restartCurrentLevel() {
    state.totalScore = state.levelStartScore;
    loadLevel(state.levelIndex, true);
    state.mode = "playing";
    showScreen(null);
  }
  function renderLevelGrid() {
    levelGridEl.innerHTML = "";
    LEVELS.forEach((lvl, idx) => {
      const card = document.createElement("button");
      card.type = "button";
      const isCleared = progress.cleared.has(lvl.id);
      const best = progress.bestScores[lvl.id];
      card.className = "level-card" + (isCleared ? " cleared" : "");
      card.innerHTML = `
        <div class="level-card-top">
          <span class="level-num">Level ${lvl.id}</span>
          <span class="level-status">${isCleared ? "★ Cleared" : "Ready"}</span>
        </div>
        <div class="level-name">${lvl.name}</div>
        <div class="level-meta">${lvl.targets.length} Targets · ${lvl.timeLimit}s${best ? ` · Best ${best}` : ""}</div>
      `;
      card.addEventListener("click", () => {
        startLevel(idx, false);
      });
      levelGridEl.appendChild(card);
    });
  }

  function updateHud() {
    const level = LEVELS[state.levelIndex];
    const litCount = state.targets.filter((t) => t.lit).length;
    hudLevelEl.textContent = `Level ${level.id} / ${LEVELS.length}`;
    hudLevelNameEl.textContent = level.name;
    hudTargetsEl.textContent = `${litCount} / ${state.targets.length}`;
    hudScoreEl.textContent = `${state.totalScore + state.levelScore}`;
    hudTimerEl.textContent = `${Math.max(0, state.timeLeft).toFixed(1)}s`;

    hudTimerBoxEl.classList.toggle("warning", state.timeLeft <= 15 && state.timeLeft > 7);
    hudTimerBoxEl.classList.toggle("critical", state.timeLeft <= 7);
  }

  // Geometry & Ray Intersection Helpers
  function raySegmentHit(ox, oy, dx, dy, x1, y1, x2, y2) {
    const sx = x2 - x1;
    const sy = y2 - y1;
    const denom = dx * sy - dy * sx;
    if (Math.abs(denom) < 1e-7) return null;
    const qx = x1 - ox;
    const qy = y1 - oy;
    const t = (qx * sy - qy * sx) / denom;
    const u = (qx * dy - qy * dx) / denom;
    if (t > 0.5 && u >= -0.02 && u <= 1.02) {
      return {
        t,
        x: ox + dx * t,
        y: oy + dy * t,
        sx,
        sy,
      };
    }
    return null;
  }

  function rayCircleHit(ox, oy, dx, dy, cx, cy, r) {
    const fx = ox - cx;
    const fy = oy - cy;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - r * r;
    const disc = b * b - 4 * c;
    if (disc < 0) return null;
    const sqrtD = Math.sqrt(disc);
    const t1 = (-b - sqrtD) / 2;
    const t2 = (-b + sqrtD) / 2;
    const t = t1 > 0.5 ? t1 : t2 > 0.5 ? t2 : -1;
    if (t <= 0.5) return null;
    return {
      t,
      x: ox + dx * t,
      y: oy + dy * t,
    };
  }

  function getWallSegments() {
    const segs = [
      // Outer cavern bounds
      { x1: CAVE_PAD, y1: CAVE_PAD, x2: CANVAS_W - CAVE_PAD, y2: CAVE_PAD },
      { x1: CANVAS_W - CAVE_PAD, y1: CAVE_PAD, x2: CANVAS_W - CAVE_PAD, y2: FLOOR_Y + 12 },
      { x1: CANVAS_W - CAVE_PAD, y1: FLOOR_Y + 12, x2: CAVE_PAD, y2: FLOOR_Y + 12 },
      { x1: CAVE_PAD, y1: FLOOR_Y + 12, x2: CAVE_PAD, y2: CAVE_PAD },
    ];
    for (const w of state.walls) {
      segs.push(
        { x1: w.x, y1: w.y, x2: w.x + w.w, y2: w.y },
        { x1: w.x + w.w, y1: w.y, x2: w.x + w.w, y2: w.y + w.h },
        { x1: w.x + w.w, y1: w.y + w.h, x2: w.x, y2: w.y + w.h },
        { x1: w.x, y1: w.y + w.h, x2: w.x, y2: w.y }
      );
    }
    return segs;
  }


  function findClosestHit(ox, oy, dx, dy, ignorePrismId = -1) {
    let best = null;
    const MIN_HIT_DISTANCE = 0.5;

    const consider = (hit) => {
      if (!hit || !Number.isFinite(hit.t)) return;
      if (hit.t < MIN_HIT_DISTANCE) return;

      if (!best || hit.t < best.t) {
        best = hit;
      }
    };

    // Walls and borders
    for (const s of getWallSegments()) {
      const h = raySegmentHit(
        ox, oy, dx, dy,
        s.x1, s.y1, s.x2, s.y2
      );

      if (h) consider({ ...h, kind: "wall" });
    }

    // Angled reflectors
    for (const b of state.bumpers) {
      const h = raySegmentHit(
        ox, oy, dx, dy,
        b.x1, b.y1, b.x2, b.y2
      );

      if (h) consider({ ...h, kind: "bumper", obj: b });
    }

    // Beam-splitting prisms
    for (const p of state.prisms) {
      if (p.id === ignorePrismId) continue;

      const h = rayCircleHit(ox, oy, dx, dy, p.x, p.y, p.r);

      if (h) consider({ ...h, kind: "prism", obj: p });
    }

    // Unlit targets
    for (const tgt of state.targets) {
      if (tgt.lit) continue;

      const h = rayCircleHit(ox, oy, dx, dy, tgt.x, tgt.y, tgt.r);

      if (h) consider({ ...h, kind: "target", obj: tgt });
    }

    // Moving spore hazards
    for (const haz of state.hazards) {
      const h = rayCircleHit(ox, oy, dx, dy, haz.x, haz.y, haz.r);

      if (h) consider({ ...h, kind: "hazard", obj: haz });
    }

    return best;
  }



  function spawnParticles(x, y, color, count = 14, speed = 150) {
    const MAX_PARTICLES = 250;
    const available = Math.max(0, MAX_PARTICLES - state.particles.length);
    const particleCount = Math.min(count, available);

    for (let i = 0; i < particleCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);

      state.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 1.8 + Math.random() * 2.8,
        life: 0.4 + Math.random() * 0.35,
        maxLife: 0.75,
        color,
      });
    }
  }


  function spawnFloatingText(x, y, text, color) {
    const MAX_FLOATING_TEXTS = 12;

    if (state.floatingTexts.length >= MAX_FLOATING_TEXTS) {
      state.floatingTexts.shift();
    }

    state.floatingTexts.push({
      x,
      y,
      text,
      color,
      life: 1.15,
      maxLife: 1.15,
    });
  }
  function fireLaser() {
    if (state.mode !== "playing" || state.player.fireCooldown > 0) return;

    state.player.fireCooldown = FIRE_COOLDOWN;
    state.player.recoil = 6;
    SoundFX.shoot();

    const pivotX = state.player.x;
    const pivotY = state.player.y + MUZZLE_OFFSET_Y;
    const dirX = Math.cos(state.player.aimAngle);
    const dirY = Math.sin(state.player.aimAngle);
    const muzzleX = pivotX + dirX * BARREL_LEN;
    const muzzleY = pivotY + dirY * BARREL_LEN;

    const segments = [];
    const queue = [{ ox: muzzleX, oy: muzzleY, dx: dirX, dy: dirY, bounces: 0, ignorePrismId: -1 }];
    let targetsHitThisShot = 0;
    let bounced = false;
    let splitTriggered = false;
    let hazardTriggered = false;

    while (queue.length > 0 && segments.length < 28) {
      const ray = queue.shift();
      const hit = findClosestHit(ray.ox, ray.oy, ray.dx, ray.dy, ray.ignorePrismId);
      if (!hit) continue;

      let segColor = "#4af2c8";
      if (hit.kind === "hazard") segColor = "#fb7185";
      else if (hit.kind === "prism") segColor = "#a78bfa";

      segments.push({
        x1: ray.ox,
        y1: ray.oy,
        x2: hit.x,
        y2: hit.y,
        color: segColor,
      });

      if (hit.kind === "bumper") {
        bounced = true;
        hit.obj.hitFlash = 1.0;
        spawnParticles(hit.x, hit.y, "#38bdf8", 10, 120);
        if (ray.bounces < MAX_BOUNCES) {
          const segLen = Math.hypot(hit.sx, hit.sy) || 1;
          let nx = -hit.sy / segLen;
          let ny = hit.sx / segLen;
          if (ray.dx * nx + ray.dy * ny > 0) {
            nx = -nx;
            ny = -ny;
          }
          const dot = ray.dx * nx + ray.dy * ny;
          const rx = ray.dx - 2 * dot * nx;
          const ry = ray.dy - 2 * dot * ny;
          const rLen = Math.hypot(rx, ry) || 1;
          queue.push({
            ox: hit.x + (rx / rLen) * 1.5,
            oy: hit.y + (ry / rLen) * 1.5,
            dx: rx / rLen,
            dy: ry / rLen,
            bounces: ray.bounces + 1,
            ignorePrismId: -1,
          });
        }
      } else if (hit.kind === "prism") {
        splitTriggered = true;
        hit.obj.hitFlash = 1.0;
        spawnParticles(hit.obj.x, hit.obj.y, "#a78bfa", 16, 150);
        const baseAngle = Math.atan2(ray.dy, ray.dx);
        const offsetRad = (hit.obj.splitDeg * Math.PI) / 180;
        [-offsetRad, offsetRad].forEach((delta) => {
          const ang = baseAngle + delta;
          const ndx = Math.cos(ang);
          const ndy = Math.sin(ang);
          queue.push({
            ox: hit.obj.x + ndx * (hit.obj.r + 3),
            oy: hit.obj.y + ndy * (hit.obj.r + 3),
            dx: ndx,
            dy: ndy,
            bounces: ray.bounces + 1,
            ignorePrismId: hit.obj.id,
          });
        });
      } else if (hit.kind === "target") {
        if (!hit.obj.lit) {
          hit.obj.lit = true;
          hit.obj.hitAnim = 1.0;
          targetsHitThisShot += 1;
          const bounceBonus = ray.bounces * 50;
          const pts = 150 + bounceBonus;
          state.levelScore += pts;
          spawnParticles(hit.obj.x, hit.obj.y, "#4af2c8", 24, 190);
          spawnFloatingText(
            hit.obj.x,
            hit.obj.y - 26,
            bounceBonus > 0 ? `+${pts} (Ricochet!)` : `+${pts}`,
            "#4af2c8"
          );
        }
      } else if (hit.kind === "hazard") {
        hazardTriggered = true;
        hit.obj.hitFlash = 1.0;
        state.timeLeft = Math.max(0, state.timeLeft - HAZARD_PENALTY_TIME);
        state.levelScore = Math.max(0, state.levelScore - HAZARD_PENALTY_SCORE);
        state.shakeTime = 0.22;
        spawnParticles(hit.x, hit.y, "#fb7185", 20, 175);
        spawnFloatingText(hit.x, hit.y - 22, `SPORE INTERCEPT! -${HAZARD_PENALTY_TIME}s`, "#fb7185");
      } else if (hit.kind === "wall") {
        spawnParticles(hit.x, hit.y, "#67e8f9", 6, 80);
      }
    }

    if (targetsHitThisShot >= 2) {
      const comboBonus = (targetsHitThisShot - 1) * 100;
      state.levelScore += comboBonus;
      spawnFloatingText(CANVAS_W / 2, 70, `SPLIT COMBO! +${comboBonus}`, "#fbbf24");
    }

    if (targetsHitThisShot > 0) SoundFX.target();
    else if (hazardTriggered) SoundFX.hazard();
    else if (splitTriggered) SoundFX.split();
    else if (bounced) SoundFX.bounce();

    if (segments.length > 0) {
      state.beams.push({
        segments,
        life: 0.38,
        maxLife: 0.38,
      });
    }

    updateHud();
    checkWinLose();
  }

  function checkWinLose() {
    if (state.mode !== "playing") return;

    const allLit = state.targets.length > 0 && state.targets.every((t) => t.lit);
    if (allLit) {
      const timeBonus = Math.round(state.timeLeft * 10);
      const levelTotal = state.levelScore + timeBonus;
      state.totalScore += levelTotal;

      const lvl = LEVELS[state.levelIndex];
      progress.cleared.add(lvl.id);
      if (!progress.bestScores[lvl.id] || levelTotal > progress.bestScores[lvl.id]) {
        progress.bestScores[lvl.id] = levelTotal;
      }
      saveProgress();
      SoundFX.win();

      if (state.levelIndex === LEVELS.length - 1) {
        state.mode = "victory";
        victoryScoreEl.textContent = `${state.totalScore}`;
        showScreen("victory");
      } else {
        state.mode = "win";
        winTitleEl.textContent = `${lvl.name} Cleared!`;
        winLevelScoreEl.textContent = `${state.levelScore}`;
        winTimeBonusEl.textContent = `+${timeBonus}`;
        winTotalScoreEl.textContent = `${state.totalScore}`;
        showScreen("win");
      }
      return;
    }

    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      state.mode = "lose";
      SoundFX.lose();
      const litCount = state.targets.filter((t) => t.lit).length;
      loseTargetsEl.textContent = `${litCount} / ${state.targets.length}`;
      loseScoreEl.textContent = `${state.totalScore + state.levelScore}`;
      showScreen("lose");
    }
  }

  // Update Loop
  function update(dt) {
    state.elapsed += dt;

    // Ambient motes float gently even on menu
    for (const m of state.ambientMotes) {
      m.y += m.speedY * dt;
      m.x += Math.sin(state.elapsed * 1.1 + m.drift) * 9 * dt;
      if (m.y < CAVE_PAD) {
        m.y = FLOOR_Y;
      }
    }

    if (state.mode !== "playing") return;

    const level = LEVELS[state.levelIndex];
    state.timeLeft = Math.max(0, state.timeLeft - dt);
    if (state.shakeTime > 0) state.shakeTime = Math.max(0, state.shakeTime - dt);
    if (state.player.fireCooldown > 0) state.player.fireCooldown = Math.max(0, state.player.fireCooldown - dt);
    if (state.player.recoil > 0) state.player.recoil = Math.max(0, state.player.recoil - 28 * dt);

    // Keyboard movement along rail
    let moveDir = 0;
    if (state.keys.has("ArrowLeft") || state.keys.has("KeyA")) moveDir -= 1;
    if (state.keys.has("ArrowRight") || state.keys.has("KeyD")) moveDir += 1;
    if (moveDir !== 0) {
      state.player.x = Math.max(
        level.railMin,
        Math.min(level.railMax, state.player.x + moveDir * 290 * dt)
      );
    }

    // Keyboard fine aim
    let aimDir = 0;
    if (state.keys.has("ArrowUp") || state.keys.has("KeyW") || state.keys.has("KeyE")) aimDir += 1;
    if (state.keys.has("ArrowDown") || state.keys.has("KeyS") || state.keys.has("KeyQ")) aimDir -= 1;
    if (aimDir !== 0) {
      state.player.aimAngle = clampAim(state.player.aimAngle + aimDir * 1.55 * dt);
    }

    // Update moving spore hazards
    for (const h of state.hazards) {
      const t = (Math.sin(state.elapsed * h.speed + h.phase) + 1) / 2;
      h.x = h.x1 + (h.x2 - h.x1) * t;
      h.y = h.y1 + (h.y2 - h.y1) * t;
      if (h.hitFlash > 0) h.hitFlash = Math.max(0, h.hitFlash - 3 * dt);
    }

    // Update flashes and animations
    for (const b of state.bumpers) {
      if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - 3.5 * dt);
    }
    for (const p of state.prisms) {
      if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - 3.5 * dt);
    }
    for (const t of state.targets) {
      if (t.hitAnim > 0) t.hitAnim = Math.max(0, t.hitAnim - 2.4 * dt);
    }

    // Beams fade
    for (let i = state.beams.length - 1; i >= 0; i--) {
      state.beams[i].life -= dt;
      if (state.beams[i].life <= 0) state.beams.splice(i, 1);
    }

    // Particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.96;
      pt.vy *= 0.96;
      pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }

    // Floating texts
    for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
      const ft = state.floatingTexts[i];
      ft.y -= 32 * dt;
      ft.life -= dt;
      if (ft.life <= 0) state.floatingTexts.splice(i, 1);
    }

    updateHud();
    checkWinLose();
  }

  function clampAim(rad) {
    const min = (-172 * Math.PI) / 180;
    const max = (-8 * Math.PI) / 180;
    return Math.max(min, Math.min(max, rad));
  }

  // Rendering
  function drawBackground(level) {
    const grad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    grad.addColorStop(0, level.palette.top);
    grad.addColorStop(1, level.palette.bot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Soft subterranean bioluminescent radial glows
    const halo1 = ctx.createRadialGradient(220, 180, 20, 220, 180, 280);
    halo1.addColorStop(0, "rgba(74, 242, 200, 0.08)");
    halo1.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = halo1;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const halo2 = ctx.createRadialGradient(740, 210, 20, 740, 210, 290);
    halo2.addColorStop(0, "rgba(167, 139, 250, 0.08)");
    halo2.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = halo2;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Pulsing Mycelium Hyphae Veins
    ctx.save();
    ctx.lineCap = "round";
    for (const vein of state.myceliumVeins) {
      const pulse = 0.14 + 0.1 * Math.sin(state.elapsed * 1.4 + vein.phase);
      ctx.strokeStyle = vein.color;
      ctx.globalAlpha = pulse;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      vein.pts.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
    }
    ctx.restore();

    // Decorative Background Glowing Mushrooms
    for (const sh of state.bgMushrooms) {
      const glowPulse = 0.25 + 0.15 * Math.sin(state.elapsed * 1.8 + sh.phase);
      ctx.save();
      ctx.translate(sh.x, sh.y);
      ctx.rotate(sh.tilt);
      ctx.globalAlpha = glowPulse;

      // Stem
      ctx.fillStyle = "#b7d9d8";
      ctx.fillRect(-sh.capW * 0.14, -sh.stemH, sh.capW * 0.28, sh.stemH);

      // Glowing Cap
      ctx.shadowColor = sh.color;
      ctx.shadowBlur = 14;
      ctx.fillStyle = sh.color;
      ctx.beginPath();
      ctx.ellipse(0, -sh.stemH, sh.capW * 0.5, sh.capH, 0, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Drifting Bioluminescent Spores
    ctx.save();
    for (const m of state.ambientMotes) {
      ctx.globalAlpha = 0.35 + 0.25 * Math.sin(state.elapsed * 2 + m.drift);
      ctx.fillStyle = m.hue;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawCavernFrameAndWalls(level) {
    // Dark stone outer cavern rim
    ctx.save();
    ctx.fillStyle = "#0b1224";
    ctx.fillRect(0, 0, CANVAS_W, CAVE_PAD);
    ctx.fillRect(0, FLOOR_Y + 12, CANVAS_W, CANVAS_H - (FLOOR_Y + 12));
    ctx.fillRect(0, 0, CAVE_PAD, CANVAS_H);
    ctx.fillRect(CANVAS_W - CAVE_PAD, 0, CAVE_PAD, CANVAS_H);

    // Glowing inner border stroke
    ctx.strokeStyle = "rgba(74, 242, 200, 0.32)";
    ctx.lineWidth = 2;
    ctx.strokeRect(CAVE_PAD, CAVE_PAD, CANVAS_W - CAVE_PAD * 2, FLOOR_Y + 12 - CAVE_PAD);

    // Obstacle Walls with glowing mycelium moss trim
    for (const w of state.walls) {
      const wallGrad = ctx.createLinearGradient(w.x, w.y, w.x, w.y + w.h);
      wallGrad.addColorStop(0, "#162544");
      wallGrad.addColorStop(1, "#0c1428");
      ctx.fillStyle = wallGrad;
      ctx.fillRect(w.x, w.y, w.w, w.h);

      ctx.strokeStyle = "rgba(103, 232, 249, 0.38)";
      ctx.lineWidth = 1.6;
      ctx.strokeRect(w.x, w.y, w.w, w.h);

      // Bioluminescent top cap rim
      ctx.fillStyle = level.palette.glow;
      ctx.globalAlpha = 0.48;
      ctx.fillRect(w.x + 2, w.y, w.w - 4, 3);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  function drawBumpers() {
    for (const b of state.bumpers) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.shadowColor = "#38bdf8";
      ctx.shadowBlur = 12 + b.hitFlash * 16;

      // Outer crystal housing
      ctx.strokeStyle = "#0ea5e9";
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      // Reflective mirror core
      ctx.strokeStyle = b.hitFlash > 0.1 ? "#ffffff" : "#bae6fd";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      // End caps
      ctx.fillStyle = "#e0f2fe";
      [
        [b.x1, b.y1],
        [b.x2, b.y2],
      ].forEach(([ex, ey]) => {
        ctx.beginPath();
        ctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }
  }

  function drawPrisms() {
    for (const p of state.prisms) {
      ctx.save();
      ctx.translate(p.x, p.y);
      const pulse = 1 + 0.06 * Math.sin(state.elapsed * 3.5);
      ctx.scale(pulse, pulse);

      ctx.shadowColor = "#a78bfa";
      ctx.shadowBlur = 18 + p.hitFlash * 16;

      // Outer crystal diamond
      ctx.fillStyle = p.hitFlash > 0.1 ? "rgba(237, 233, 254, 0.9)" : "rgba(167, 139, 250, 0.28)";
      ctx.strokeStyle = "#c4b5fd";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -p.r);
      ctx.lineTo(p.r, 0);
      ctx.lineTo(0, p.r);
      ctx.lineTo(-p.r, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Split indicator arrows inside prism
      ctx.strokeStyle = "#e9d5ff";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, 8);
      ctx.lineTo(0, -2);
      ctx.lineTo(-9, -11);
      ctx.moveTo(0, -2);
      ctx.lineTo(9, -11);
      ctx.stroke();

      ctx.restore();
    }
  }

  function drawTargets() {
    for (const t of state.targets) {
      ctx.save();
      ctx.translate(t.x, t.y);
      const bob = Math.sin(state.elapsed * 2.4 + t.pulse) * 2.5;
      ctx.translate(0, bob);

      const isLit = t.lit;
      const glowColor = isLit ? "#4af2c8" : "#22d3ee";

      // Resonance halo
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = isLit ? 26 : 14;

      if (isLit) {
        ctx.strokeStyle = "rgba(74, 242, 200, 0.45)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, t.r + 7 + Math.sin(state.elapsed * 5) * 2, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // Target ring
        ctx.strokeStyle = "rgba(34, 211, 238, 0.45)";
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, t.r + 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Mushroom Target Cap
      ctx.fillStyle = isLit ? "#34d399" : "#0e4f68";
      ctx.strokeStyle = isLit ? "#a7f3d0" : "#67e8f9";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 2, t.r * 0.78, Math.PI, 0);
      ctx.quadraticCurveTo(t.r * 0.82, 8, 0, 8);
      ctx.quadraticCurveTo(-t.r * 0.82, 8, -t.r * 0.78, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Mushroom Stem
      ctx.fillStyle = isLit ? "#d1fae5" : "#8fb9c7";
      ctx.fillRect(-5, 7, 10, 11);

      // Glowing cap spots
      ctx.fillStyle = isLit ? "#ffffff" : "#67e8f9";
      [
        [-8, -4, 2.5],
        [7, -5, 2.2],
        [0, -10, 2.8],
      ].forEach(([sx, sy, sr]) => {
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      });

      ctx.restore();
    }
  }

  function drawHazards() {
    for (const h of state.hazards) {
      ctx.save();
      // Subtle patrol track hint
      ctx.strokeStyle = "rgba(251, 113, 133, 0.16)";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(h.x1, h.y1);
      ctx.lineTo(h.x2, h.y2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.translate(h.x, h.y);
      ctx.rotate(state.elapsed * 1.4);

      ctx.shadowColor = "#fb7185";
      ctx.shadowBlur = 18 + h.hitFlash * 14;

      // Spore spikes
      ctx.fillStyle = h.hitFlash > 0.1 ? "#ffffff" : "#fb7185";
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * (h.r * 0.78), Math.sin(ang) * (h.r * 0.78), 5.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Toxic core
      const coreGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, h.r * 0.85);
      coreGrad.addColorStop(0, "#fde047");
      coreGrad.addColorStop(0.55, "#f43f5e");
      coreGrad.addColorStop(1, "#881337");
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(0, 0, h.r * 0.76, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  function drawTheodolite() {
    const level = LEVELS[state.levelIndex];
    const px = state.player.x;
    const py = state.player.y;
    const pivotY = py + MUZZLE_OFFSET_Y;

    // Survey Rail Track
    ctx.save();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(level.railMin - 18, RAIL_Y + 12);
    ctx.lineTo(level.railMax + 18, RAIL_Y + 12);
    ctx.stroke();

    ctx.strokeStyle = "rgba(74, 242, 200, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(level.railMin - 18, RAIL_Y + 12);
    ctx.lineTo(level.railMax + 18, RAIL_Y + 12);
    ctx.stroke();

    // Rail end-stops
    [level.railMin - 18, level.railMax + 18].forEach((ex) => {
      ctx.fillStyle = "#4af2c8";
      ctx.beginPath();
      ctx.arc(ex, RAIL_Y + 12, 4, 0, Math.PI * 2);
      ctx.fill();
    });

    // Optical Sightline Preview (short rangefinder ray clipped to closest obstacle)
    if (state.mode === "playing") {
      const dx = Math.cos(state.player.aimAngle);
      const dy = Math.sin(state.player.aimAngle);
      const mx = px + dx * BARREL_LEN;
      const my = pivotY + dy * BARREL_LEN;
      const hit = findClosestHit(mx, my, dx, dy);
      const maxPreview = 210;
      const dist = hit ? Math.min(maxPreview, hit.t) : maxPreview;
      ctx.strokeStyle = "rgba(103, 232, 249, 0.38)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.lineTo(mx + dx * dist, my + dy * dist);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Theodolite Tripod / Sliding Brass Carriage
    ctx.fillStyle = "#b45309";
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(px - 22, RAIL_Y + 12);
    ctx.lineTo(px - 10, pivotY + 6);
    ctx.lineTo(px + 10, pivotY + 6);
    ctx.lineTo(px + 22, RAIL_Y + 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Protractor Degree Arc
    ctx.strokeStyle = "rgba(251, 191, 36, 0.55)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, pivotY, 24, Math.PI, 0);
    ctx.stroke();

    // Rotating Optical Telescope Barrel
    ctx.translate(px, pivotY);
    ctx.rotate(state.player.aimAngle);
    const kick = -state.player.recoil;

    // Brass Telescope Tube
    ctx.fillStyle = "#d97706";
    ctx.strokeStyle = "#fde68a";
    ctx.lineWidth = 1.6;
    ctx.fillRect(-10 + kick, -6, BARREL_LEN + 6, 12);
    ctx.strokeRect(-10 + kick, -6, BARREL_LEN + 6, 12);

    // Glowing Cyan Lens Tip
    ctx.shadowColor = "#4af2c8";
    ctx.shadowBlur = 12;
    ctx.fillStyle = "#4af2c8";
    ctx.fillRect(BARREL_LEN - 6 + kick, -5, 6, 10);
    ctx.restore();

    // Degree Readout Badge
    const deg = Math.round((-state.player.aimAngle * 180) / Math.PI);
    ctx.save();
    ctx.fillStyle = "rgba(6, 14, 30, 0.85)";
    ctx.strokeStyle = "rgba(251, 191, 36, 0.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(px - 22, RAIL_Y + 18, 44, 18, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fde68a";
    ctx.font = "700 11px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`${deg}°`, px, RAIL_Y + 27);
    ctx.restore();
  }


  function drawBeamsAndEffects() {
    // Active Laser Beams
    for (const beam of state.beams) {
      const alpha = Math.max(0, beam.life / beam.maxLife);

      ctx.save();
      ctx.lineCap = "round";

      for (const seg of beam.segments) {
        // Outer laser glow
        ctx.globalAlpha = alpha * 0.75;
        ctx.strokeStyle = seg.color;
        ctx.shadowColor = seg.color;
        ctx.shadowBlur = 18;
        ctx.lineWidth = 7 * alpha + 2;

        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
        ctx.stroke();

        // White-hot laser core
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = "#ffffff";
        ctx.shadowBlur = 0;
        ctx.lineWidth = 2.4 * alpha + 0.8;

        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
        ctx.stroke();

        // Animated energy streak
        ctx.globalAlpha = alpha * 0.9;
        ctx.strokeStyle = "#ffffff";
        ctx.shadowColor = seg.color;
        ctx.shadowBlur = 12;
        ctx.lineWidth = 3;
        ctx.setLineDash([12, 18]);
        ctx.lineDashOffset = beam.life * 90;

        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
        ctx.stroke();

        ctx.setLineDash([]);
      }

      ctx.restore();
    }

    // Particles
    ctx.save();

    for (const pt of state.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Floating Feedback Text
    ctx.save();
    ctx.font = "700 14px Segoe UI, sans-serif";
    ctx.textAlign = "center";

    for (const ft of state.floatingTexts) {
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.fillStyle = ft.color;
      ctx.shadowColor = "rgba(0,0,0,0.85)";
      ctx.shadowBlur = 4;
      ctx.fillText(ft.text, ft.x, ft.y);
    }

    ctx.restore();
  }
  {
    // Active Laser Beams
    for (const beam of state.beams) {
      const alpha = Math.max(0, beam.life / beam.maxLife);
      ctx.save();
      ctx.lineCap = "round";

      for (const seg of beam.segments) {
        // Outer glow
        ctx.globalAlpha = alpha * 0.75;
        ctx.strokeStyle = seg.color;
        ctx.shadowColor = seg.color;
        ctx.shadowBlur = 18;
        ctx.lineWidth = 7 * alpha + 2;
        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
        ctx.stroke();

        // White hot core
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = "#ffffff";
        ctx.shadowBlur = 0;
        ctx.lineWidth = 2.4 * alpha + 0.8;
        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Particles
    ctx.save();
    for (const pt of state.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Floating Feedback Texts
    ctx.save();
    ctx.font = "700 14px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    for (const ft of state.floatingTexts) {
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.fillStyle = ft.color;
      ctx.shadowColor = "rgba(0,0,0,0.85)";
      ctx.shadowBlur = 4;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();
  }

  function drawAimReticle() {
    if (state.mode !== "playing" || !state.mouse.inside) return;
    const { x, y } = state.mouse;
    ctx.save();
    ctx.strokeStyle = "rgba(74, 242, 200, 0.72)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.moveTo(x - 14, y);
    ctx.lineTo(x - 5, y);
    ctx.moveTo(x + 5, y);
    ctx.lineTo(x + 14, y);
    ctx.moveTo(x, y - 14);
    ctx.lineTo(x, y - 5);
    ctx.moveTo(x, y + 5);
    ctx.lineTo(x, y + 14);
    ctx.stroke();
    ctx.restore();
  }

  function render() {
    const level = LEVELS[state.levelIndex];
    ctx.save();
    if (state.shakeTime > 0) {
      const mag = 5 * (state.shakeTime / 0.22);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    drawBackground(level);
    drawCavernFrameAndWalls(level);
    drawBumpers();
    drawPrisms();
    drawTargets();
    drawHazards();
    drawTheodolite();
    drawBeamsAndEffects();
    drawAimReticle();

    ctx.restore();
  }

  // Input Handling
  function canvasPointFromEvent(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * CANVAS_W,
      y: ((e.clientY - rect.top) / rect.height) * CANVAS_H,
    };
  }

  canvas.addEventListener("mousemove", (e) => {
    const pt = canvasPointFromEvent(e);
    state.mouse.x = pt.x;
    state.mouse.y = pt.y;
    state.mouse.inside = true;
    if (state.mode === "playing") {
      const dx = pt.x - state.player.x;
      const dy = pt.y - (state.player.y + MUZZLE_OFFSET_Y);
      state.player.aimAngle = clampAim(Math.atan2(dy, dx));
    }
  });

  canvas.addEventListener("mouseleave", () => {
    state.mouse.inside = false;
  });

  canvas.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    if (state.mode === "playing") {
      const pt = canvasPointFromEvent(e);
      const dx = pt.x - state.player.x;
      const dy = pt.y - (state.player.y + MUZZLE_OFFSET_Y);
      state.player.aimAngle = clampAim(Math.atan2(dy, dx));
      fireLaser();
    }
  });

  window.addEventListener("keydown", (e) => {
    state.keys.add(e.code);

    if (e.code === "Space") {
      if (state.mode === "playing") {
        e.preventDefault();
        fireLaser();
      }
    } else if (e.code === "KeyP" || e.code === "Escape") {
      if (state.mode === "playing") {
        togglePause(true);
      } else if (state.mode === "paused") {
        togglePause(false);
      }
    } else if (e.code === "KeyR") {
      if (state.mode === "playing" || state.mode === "paused") {
        restartCurrentLevel();
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    state.keys.delete(e.code);
  });

  function togglePause(pause) {
    if (pause && state.mode === "playing") {
      state.mode = "paused";
      const lvl = LEVELS[state.levelIndex];
      pauseLevelInfoEl.textContent = `Level ${lvl.id} — ${lvl.name}`;
      showScreen("pause");
    } else if (!pause && state.mode === "paused") {
      state.mode = "playing";
      showScreen(null);
    }
  }

  // UI Button Bindings
  document.getElementById("btn-play").addEventListener("click", () => {
    startLevel(0, false);
  });

  document.getElementById("btn-level-select").addEventListener("click", () => {
    renderLevelGrid();
    state.mode = "levels";
    showScreen("levels");
  });

  document.getElementById("btn-levels-back").addEventListener("click", () => {
    state.mode = "menu";
    showScreen("menu");
  });

  document.getElementById("btn-pause").addEventListener("click", () => {
    togglePause(state.mode === "playing");
  });

  document.getElementById("btn-restart-hud").addEventListener("click", () => {
    restartCurrentLevel();
  });

  document.getElementById("btn-resume").addEventListener("click", () => {
    togglePause(false);
  });

  document.getElementById("btn-pause-restart").addEventListener("click", () => {
    restartCurrentLevel();
  });

  document.getElementById("btn-pause-levels").addEventListener("click", () => {
    renderLevelGrid();
    state.mode = "levels";
    showScreen("levels");
  });

  document.getElementById("btn-pause-menu").addEventListener("click", () => {
    state.mode = "menu";
    showScreen("menu");
  });

  document.getElementById("btn-next-level").addEventListener("click", () => {
    const nextIdx = Math.min(LEVELS.length - 1, state.levelIndex + 1);
    startLevel(nextIdx, true);
  });

  document.getElementById("btn-win-restart").addEventListener("click", () => {
    restartCurrentLevel();
  });

  document.getElementById("btn-win-levels").addEventListener("click", () => {
    renderLevelGrid();
    state.mode = "levels";
    showScreen("levels");
  });

  document.getElementById("btn-lose-restart").addEventListener("click", () => {
    restartCurrentLevel();
  });

  document.getElementById("btn-lose-levels").addEventListener("click", () => {
    renderLevelGrid();
    state.mode = "levels";
    showScreen("levels");
  });

  document.getElementById("btn-lose-menu").addEventListener("click", () => {
    state.mode = "menu";
    showScreen("menu");
  });

  document.getElementById("btn-victory-replay").addEventListener("click", () => {
    startLevel(0, false);
  });

  document.getElementById("btn-victory-levels").addEventListener("click", () => {
    renderLevelGrid();
    state.mode = "levels";
    showScreen("levels");
  });

  document.getElementById("btn-victory-menu").addEventListener("click", () => {
    state.mode = "menu";
    showScreen("menu");
  });

  btnSoundEl.addEventListener("click", () => {
    SoundFX.muted = !SoundFX.muted;
    btnSoundEl.textContent = SoundFX.muted ? "🔇" : "🔊";
  });

  // Main Animation Loop
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // Initialize on Level 1 backdrop behind Main Menu
  loadLevel(0, false);
  showScreen("menu");
  requestAnimationFrame(loop);
})();
