(() => {
  "use strict";

  const TILE = 16;
  const STEP = 1 / 120;
  const MAX_FRAME = 0.05;

  const GRAVITY = 2100;
  const MAX_FALL = 780;
  const JUMP_V = 540;
  const JUMP_CUT = 0.45;
  const ACCEL = 1400;
  const FRICTION = 1700;
  const MAX_WALK = 150;
  const MAX_RUN = 230;
  const COYOTE = 0.09;
  const JUMP_BUF = 0.12;

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const hud = document.getElementById("hud");
  const controls = document.getElementById("controls");
  const overlay = document.getElementById("overlay");
  const hudScore = document.getElementById("hudScore");
  const hudCoins = document.getElementById("hudCoins");
  const hudWorld = document.getElementById("hudWorld");
  const hudLives = document.getElementById("hudLives");
  const bestScore = document.getElementById("bestScore");

  const keys = new Set();
  const leftPtrs = new Set();
  const rightPtrs = new Set();
  const jumpPtrs = new Set();

  const audio = {
    ctx: null,
    master: null,
    musicTimer: 0,
    musicStep: 0,
    muted: false,
    unlock() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.2;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === "suspended") this.ctx.resume();
    },
    tone(freq, dur, type, vol, endFreq) {
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    },
    jump() {
      this.tone(420, 0.12, "square", 0.12, 740);
    },
    coin() {
      this.tone(980, 0.07, "square", 0.1);
      this.tone(1310, 0.12, "square", 0.08);
    },
    stomp() {
      this.tone(220, 0.1, "triangle", 0.16, 90);
    },
    bump() {
      this.tone(180, 0.08, "square", 0.1);
    },
    power() {
      this.tone(392, 0.09, "square", 0.1);
      this.tone(523, 0.1, "square", 0.1);
      this.tone(659, 0.16, "square", 0.1);
    },
    hurt() {
      this.tone(220, 0.18, "sawtooth", 0.1, 90);
    },
    die() {
      this.tone(392, 0.4, "square", 0.12, 80);
    },
    win() {
      [523, 659, 784, 1046].forEach((f, i) => {
        setTimeout(() => this.tone(f, 0.16, "square", 0.1), i * 110);
      });
    },
    break() {
      this.tone(140, 0.12, "triangle", 0.14, 60);
    },
    tickMusic(dt, playing) {
      if (!playing || !this.ctx || this.muted) return;
      this.musicTimer += dt;
      const beat = 0.18;
      if (this.musicTimer < beat) return;
      this.musicTimer -= beat;
      const melody = [
        523, 0, 659, 784, 0, 659, 523, 392,
        440, 523, 587, 0, 523, 440, 392, 0,
        659, 784, 880, 784, 659, 523, 587, 523,
        392, 440, 523, 0, 392, 330, 262, 0,
      ];
      const bass = [
        131, 131, 196, 196, 165, 165, 196, 196,
        175, 175, 196, 196, 131, 131, 98, 98,
      ];
      const n = melody[this.musicStep % melody.length];
      const b = bass[this.musicStep % bass.length];
      if (n) this.tone(n, 0.14, "square", 0.035);
      if (b) this.tone(b, 0.16, "triangle", 0.03);
      this.musicStep += 1;
    },
  };

  function rumble(ms) {
    if (navigator.vibrate) navigator.vibrate(ms);
  }

  function blank(w, h) {
    return Array.from({ length: h }, () => Array(w).fill("."));
  }

  function setTile(map, x, y, ch) {
    if (y >= 0 && y < map.length && x >= 0 && x < map[0].length) map[y][x] = ch;
  }

  function fillRect(map, x, y, w, h, ch) {
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) setTile(map, x + i, y + j, ch);
    }
  }

  function ground(map, x0, x1, gy) {
    for (let x = x0; x < x1; x++) {
      setTile(map, x, gy, "#");
      for (let y = gy + 1; y < map.length; y++) setTile(map, x, y, "#");
    }
  }

  function pipe(map, x, topY) {
    for (let y = topY; y < map.length; y++) {
      const ch = y === topY ? "p" : "|";
      setTile(map, x, y, ch);
      setTile(map, x + 1, y, ch);
    }
  }

  function stairs(map, x, baseY, steps, dir) {
    for (let i = 0; i < steps; i++) {
      const tx = x + i * dir;
      for (let k = 0; k <= i; k++) setTile(map, tx, baseY - k, "#");
    }
  }

  function finalize(grid, name, sky) {
    const entities = [];
    const blocks = new Map();
    let spawn = { x: 32, y: 64 };
    let goal = { x: (grid[0].length - 5) * TILE, y: 8 * TILE };
    for (let y = 0; y < grid.length; y++) {
      for (let x = 0; x < grid[0].length; x++) {
        const c = grid[y][x];
        const key = `${x},${y}`;
        if (c === "S") {
          spawn = { x: x * TILE + 3, y: y * TILE };
          grid[y][x] = ".";
        } else if (c === "e") {
          entities.push(makeEnemy("grump", x * TILE, y * TILE));
          grid[y][x] = ".";
        } else if (c === "h") {
          entities.push(makeEnemy("hopper", x * TILE, y * TILE));
          grid[y][x] = ".";
        } else if (c === "G") {
          goal = { x: x * TILE, y: y * TILE };
          grid[y][x] = ".";
        } else if (c === "m") {
          entities.push(makeMover(x * TILE, y * TILE, 48));
          grid[y][x] = ".";
        } else if (c === "?" || c === "Q" || c === "B") {
          blocks.set(key, {
            kind: c === "B" ? "brick" : "q",
            prize: c === "Q" ? "sun" : "coin",
            used: false,
            bump: 0,
          });
        }
      }
    }
    return {
      name,
      sky,
      rows: grid.map((r) => r.join("")),
      w: grid[0].length,
      h: grid.length,
      entities,
      blocks,
      spawn,
      goal,
    };
  }

  function makeEnemy(kind, x, y) {
    return {
      kind,
      x,
      y,
      w: 14,
      h: 14,
      vx: kind === "hopper" ? 40 : -46,
      vy: 0,
      alive: true,
      flatten: 0,
      hop: Math.random() * 1.2,
    };
  }

  function makeMover(x, y, span) {
    return {
      kind: "mover",
      x,
      y,
      w: TILE * 3,
      h: 8,
      vx: 42,
      vy: 0,
      minX: x,
      maxX: x + span,
      alive: true,
    };
  }

  function buildMeadow() {
    const W = 108;
    const H = 16;
    const m = blank(W, H);
    ground(m, 0, 32, 13);
    setTile(m, 3, 12, "S");
    setTile(m, 8, 11, "o");
    setTile(m, 9, 11, "o");
    setTile(m, 10, 11, "o");
    setTile(m, 12, 9, "Q");
    setTile(m, 13, 9, "?");
    setTile(m, 14, 9, "?");
    pipe(m, 26, 11);
    ground(m, 36, 50, 13);
    fillRect(m, 34, 9, 1, 1, "B");
    fillRect(m, 35, 9, 1, 1, "?");
    fillRect(m, 36, 9, 1, 1, "B");
    setTile(m, 34, 7, "o");
    setTile(m, 35, 7, "o");
    setTile(m, 36, 7, "o");
    setTile(m, 38, 12, "e");
    stairs(m, 42, 12, 4, 1);
    ground(m, 50, 68, 13);
    fillRect(m, 47, 10, 4, 1, "=");
    setTile(m, 48, 9, "o");
    setTile(m, 49, 9, "o");
    setTile(m, 56, 12, "h");
    setTile(m, 61, 12, "e");
    setTile(m, 64, 9, "?");
    ground(m, 76, 108, 13);
    fillRect(m, 70, 10, 3, 1, "=");
    setTile(m, 71, 9, "o");
    setTile(m, 82, 9, "B");
    setTile(m, 83, 9, "Q");
    setTile(m, 84, 9, "B");
    setTile(m, 88, 12, "e");
    setTile(m, 92, 12, "e");
    pipe(m, 96, 10);
    setTile(m, 102, 12, "G");
    return finalize(m, "Meadow Ridge", "day");
  }

  function buildCanyon() {
    const W = 120;
    const H = 16;
    const m = blank(W, H);
    ground(m, 0, 14, 13);
    setTile(m, 3, 12, "S");
    setTile(m, 8, 9, "?");
    setTile(m, 18, 12, "e");
    ground(m, 18, 28, 13);
    fillRect(m, 15, 11, 2, 1, "=");
    setTile(m, 22, 12, "e");
    pipe(m, 25, 11);
    ground(m, 34, 48, 12);
    fillRect(m, 30, 10, 3, 1, "=");
    setTile(m, 31, 8, "o");
    setTile(m, 32, 8, "o");
    fillRect(m, 38, 8, 5, 1, "B");
    setTile(m, 40, 8, "Q");
    setTile(m, 44, 11, "h");
    ground(m, 54, 62, 13);
    setTile(m, 50, 10, "o");
    fillRect(m, 49, 11, 3, 1, "=");
    setTile(m, 57, 12, "e");
    stairs(m, 58, 12, 5, 1);
    ground(m, 70, 78, 10);
    setTile(m, 72, 9, "e");
    fillRect(m, 66, 12, 3, 1, "=");
    ground(m, 86, 120, 13);
    fillRect(m, 80, 11, 4, 1, "=");
    setTile(m, 81, 9, "o");
    setTile(m, 82, 9, "o");
    setTile(m, 83, 10, "s");
    setTile(m, 90, 12, "h");
    setTile(m, 94, 9, "?");
    setTile(m, 95, 9, "B");
    setTile(m, 96, 9, "?");
    setTile(m, 100, 12, "e");
    setTile(m, 104, 12, "e");
    pipe(m, 108, 11);
    setTile(m, 114, 12, "G");
    return finalize(m, "Canyon Run", "dusk");
  }

  function buildSkyway() {
    const W = 126;
    const H = 16;
    const m = blank(W, H);
    ground(m, 0, 12, 13);
    setTile(m, 3, 12, "S");
    setTile(m, 8, 9, "Q");
    fillRect(m, 14, 11, 5, 1, "=");
    setTile(m, 16, 10, "o");
    fillRect(m, 22, 9, 5, 1, "=");
    setTile(m, 24, 8, "e");
    fillRect(m, 30, 7, 4, 1, "B");
    setTile(m, 31, 7, "?");
    setTile(m, 34, 11, "m");
    fillRect(m, 42, 10, 4, 1, "=");
    setTile(m, 44, 9, "h");
    fillRect(m, 50, 8, 6, 1, "=");
    setTile(m, 51, 7, "o");
    setTile(m, 52, 7, "o");
    setTile(m, 53, 7, "o");
    setTile(m, 54, 7, "o");
    ground(m, 60, 70, 13);
    setTile(m, 63, 12, "e");
    setTile(m, 66, 10, "s");
    setTile(m, 67, 10, "s");
    fillRect(m, 72, 11, 3, 1, "=");
    setTile(m, 76, 9, "m");
    fillRect(m, 86, 8, 5, 1, "=");
    setTile(m, 88, 7, "Q");
    ground(m, 96, 126, 13);
    pipe(m, 100, 11);
    setTile(m, 106, 12, "e");
    setTile(m, 110, 12, "h");
    setTile(m, 114, 9, "B");
    setTile(m, 115, 9, "?");
    setTile(m, 116, 9, "B");
    setTile(m, 120, 12, "G");
    return finalize(m, "Skyway", "sky");
  }

  const LEVELS = [buildMeadow, buildCanyon, buildSkyway];

  const game = {
    mode: "title",
    levelIndex: 0,
    level: null,
    lives: 5,
    coins: 0,
    score: 0,
    best: Number(localStorage.getItem("leapstone-best") || 0),
    time: 0,
    invuln: 0,
    combo: 0,
    camera: { x: 0, y: 0 },
    shake: 0,
    holdRun: 0,
    coyote: 0,
    jumpBuf: 0,
    jumpHeld: false,
    jumpWas: false,
    deadTimer: 0,
    clearTimer: 0,
    particles: [],
    pickups: [],
    pops: [],
    view: { w: 320, h: 224, scale: 2, cssW: 320, cssH: 224, dpr: 1 },
  };

  const player = {
    x: 32,
    y: 64,
    w: 10,
    h: 14,
    vx: 0,
    vy: 0,
    big: false,
    facing: 1,
    grounded: false,
    dead: false,
    win: false,
    squash: 1,
    stretch: 1,
  };

  function resetPlayer(x, y, big) {
    player.x = x;
    player.y = y;
    player.w = big ? 12 : 10;
    player.h = big ? 28 : 14;
    player.vx = 0;
    player.vy = 0;
    player.big = !!big;
    player.facing = 1;
    player.grounded = false;
    player.dead = false;
    player.win = false;
    player.squash = 1;
    player.stretch = 1;
  }

  function playerBox() {
    return { x: player.x, y: player.y, w: player.w, h: player.h };
  }

  function getTile(tx, ty) {
    const lvl = game.level;
    if (!lvl) return "#";
    if (tx < 0 || tx >= lvl.w) return "#";
    if (ty < 0) return ".";
    if (ty >= lvl.h) return ".";
    return lvl.rows[ty][tx];
  }

  function isSolid(ch) {
    return ch === "#" || ch === "=" || ch === "B" || ch === "?" || ch === "Q" || ch === "D" || ch === "p" || ch === "|";
  }

  function setMap(tx, ty, ch) {
    const row = game.level.rows[ty];
    if (!row) return;
    game.level.rows[ty] = row.slice(0, tx) + ch + row.slice(tx + 1);
  }

  function solidsAt(x, y, w, h) {
    const x0 = Math.floor(x / TILE);
    const x1 = Math.floor((x + w - 0.001) / TILE);
    const y0 = Math.floor(y / TILE);
    const y1 = Math.floor((y + h - 0.001) / TILE);
    const out = [];
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const t = getTile(tx, ty);
        if (isSolid(t)) {
          out.push({
            tx,
            ty,
            t,
            x: tx * TILE,
            y: ty * TILE,
            w: TILE,
            h: TILE,
          });
        }
      }
    }
    for (const e of game.level.entities) {
      if (e.kind === "mover" && e.alive) {
        if (x < e.x + e.w && x + w > e.x && y < e.y + e.h && y + h > e.y) {
          out.push({
            tx: -1,
            ty: -1,
            t: "=",
            x: e.x,
            y: e.y,
            w: e.w,
            h: e.h,
            mover: e,
          });
        }
      }
    }
    return out;
  }

  function overlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function spawnParticles(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random());
      game.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 40,
        life: 0.35 + Math.random() * 0.25,
        color,
        s: 2 + Math.random() * 2,
      });
    }
  }

  function addScore(n, x, y) {
    game.score += n;
    if (game.score > game.best) {
      game.best = game.score;
      localStorage.setItem("leapstone-best", String(game.best));
    }
    if (x != null) game.pops.push({ x, y, text: `+${n}`, life: 0.7 });
    refreshHud();
  }

  function collectCoin(x, y, fromBlock) {
    game.coins += 1;
    audio.coin();
    addScore(fromBlock ? 200 : 100, x, y - 8);
    spawnParticles(x, y, "#ffd24a", 6, 90);
    if (game.coins >= 100) {
      game.coins -= 100;
      game.lives += 1;
      addScore(1000, x, y - 18);
    }
    refreshHud();
  }

  function bumpBlock(tx, ty) {
    const key = `${tx},${ty}`;
    const b = game.level.blocks.get(key);
    if (!b) return;
    if (b.used && b.kind === "q") {
      audio.bump();
      b.bump = 0.12;
      return;
    }
    b.bump = 0.14;
    if (b.kind === "brick") {
      if (player.big) {
        setMap(tx, ty, ".");
        game.level.blocks.delete(key);
        audio.break();
        rumble(12);
        spawnParticles(tx * TILE + 8, ty * TILE + 8, "#d07a45", 10, 120);
        addScore(50, tx * TILE, ty * TILE);
      } else {
        audio.bump();
      }
      return;
    }
    b.used = true;
    setMap(tx, ty, "D");
    audio.bump();
    if (b.prize === "sun") {
      game.pickups.push({
        kind: "sun",
        x: tx * TILE + 1,
        y: ty * TILE - 16,
        w: 14,
        h: 14,
        vx: 70,
        vy: -40,
        emerge: 0.2,
      });
    } else {
      collectCoin(tx * TILE + 8, ty * TILE - 4, true);
    }
  }

  function growPlayer() {
    if (player.big) {
      addScore(1000, player.x, player.y);
      return;
    }
    player.big = true;
    player.y -= 14;
    player.h = 28;
    player.w = 12;
    audio.power();
    rumble(18);
  }

  function hurtPlayer() {
    if (game.invuln > 0 || player.dead || player.win) return;
    if (player.big) {
      player.big = false;
      player.h = 14;
      player.w = 10;
      player.y += 14;
      game.invuln = 1.6;
      audio.hurt();
      rumble(20);
      player.vx = -player.facing * 120;
      player.vy = -220;
      return;
    }
    killPlayer();
  }

  function killPlayer() {
    if (player.dead) return;
    player.dead = true;
    player.vy = -420;
    player.vx = 0;
    game.mode = "dead";
    game.deadTimer = 1.6;
    audio.die();
    rumble(35);
    refreshHud();
  }

  function startLevel(index, keepBig) {
    game.levelIndex = index;
    game.level = LEVELS[index]();
    const s = game.level.spawn;
    resetPlayer(s.x, s.y, keepBig);
    followCamera(true);
    game.invuln = 0;
    game.combo = 0;
    game.holdRun = 0;
    game.coyote = 0;
    game.jumpBuf = 0;
    game.particles = [];
    game.pickups = [];
    game.pops = [];
    game.mode = "play";
    refreshHud();
    showPlayUi(true);
  }

  function startGame() {
    game.lives = 5;
    game.coins = 0;
    game.score = 0;
    audio.musicStep = 0;
    startLevel(0, false);
  }

  function showPlayUi(on) {
    hud.hidden = !on;
    controls.hidden = !on;
    overlay.hidden = on;
    const hint = document.getElementById("rotateHint");
    if (hint) hint.hidden = !on;
  }

  function refreshHud() {
    hudScore.textContent = String(game.score).padStart(6, "0");
    hudCoins.textContent = String(game.coins).padStart(2, "0");
    hudWorld.textContent = `1-${game.levelIndex + 1}`;
    hudLives.textContent = `×${game.lives}`;
    bestScore.textContent = String(game.best);
  }

  function inputLeft() {
    return keys.has("ArrowLeft") || keys.has("a") || keys.has("A") || leftPtrs.size > 0;
  }
  function inputRight() {
    return keys.has("ArrowRight") || keys.has("d") || keys.has("D") || rightPtrs.size > 0;
  }
  function inputJump() {
    return (
      keys.has(" ") ||
      keys.has("ArrowUp") ||
      keys.has("w") ||
      keys.has("W") ||
      keys.has("z") ||
      keys.has("Z") ||
      keys.has("x") ||
      keys.has("X") ||
      jumpPtrs.size > 0
    );
  }

  function updatePlayer(dt) {
    const left = inputLeft();
    const right = inputRight();
    const jump = inputJump();
    const jumpPressed = jump && !game.jumpWas;
    game.jumpWas = jump;

    if (left || right) game.holdRun += dt;
    else game.holdRun = 0;
    const maxV = game.holdRun > 0.32 ? MAX_RUN : MAX_WALK;

    if (left && !right) {
      player.vx -= ACCEL * dt;
      player.facing = -1;
    } else if (right && !left) {
      player.vx += ACCEL * dt;
      player.facing = 1;
    } else {
      const s = Math.sign(player.vx);
      player.vx -= s * FRICTION * dt;
      if (Math.sign(player.vx) !== s) player.vx = 0;
    }
    player.vx = Math.max(-maxV, Math.min(maxV, player.vx));

    if (jumpPressed) game.jumpBuf = JUMP_BUF;
    else game.jumpBuf = Math.max(0, game.jumpBuf - dt);

    if (player.grounded) game.coyote = COYOTE;
    else game.coyote = Math.max(0, game.coyote - dt);

    if (game.jumpBuf > 0 && game.coyote > 0 && !player.dead) {
      player.vy = -JUMP_V - Math.abs(player.vx) * 0.18;
      player.grounded = false;
      game.coyote = 0;
      game.jumpBuf = 0;
      game.jumpHeld = true;
      player.stretch = 1.18;
      player.squash = 0.86;
      audio.jump();
    }
    if (game.jumpHeld && !jump && player.vy < 0) {
      player.vy *= JUMP_CUT;
      game.jumpHeld = false;
    }
    if (!jump) game.jumpHeld = false;

    player.vy = Math.min(MAX_FALL, player.vy + GRAVITY * dt);

    player.x += player.vx * dt;
    for (const s of solidsAt(player.x, player.y, player.w, player.h)) {
      if (player.vx > 0) player.x = s.x - player.w;
      else if (player.vx < 0) player.x = s.x + s.w;
      player.vx = 0;
    }

    player.y += player.vy * dt;
    let grounded = false;
    let ride = null;
    for (const s of solidsAt(player.x, player.y, player.w, player.h)) {
      if (player.vy > 0) {
        player.y = s.y - player.h;
        player.vy = 0;
        grounded = true;
        if (s.mover) ride = s.mover;
        if (!player.grounded) {
          player.squash = 1.16;
          player.stretch = 0.9;
        }
      } else if (player.vy < 0) {
        player.y = s.y + s.h;
        player.vy = 0;
        if (s.tx >= 0) bumpBlock(s.tx, s.ty);
      }
    }
    player.grounded = grounded;
    if (grounded) game.combo = 0;
    if (ride) player.x += ride.vx * dt;

    if (player.x < 0) {
      player.x = 0;
      player.vx = 0;
    }

    const lvl = game.level;
    if (player.y > lvl.h * TILE + 24) killPlayer();

    player.squash += (1 - player.squash) * Math.min(1, dt * 12);
    player.stretch += (1 - player.stretch) * Math.min(1, dt * 12);
    game.invuln = Math.max(0, game.invuln - dt);

    for (let y = Math.floor(player.y / TILE); y <= Math.floor((player.y + player.h - 1) / TILE); y++) {
      for (let x = Math.floor(player.x / TILE); x <= Math.floor((player.x + player.w - 1) / TILE); x++) {
        if (getTile(x, y) === "o") {
          setMap(x, y, ".");
          collectCoin(x * TILE + 8, y * TILE + 8, false);
        }
        if (getTile(x, y) === "s") hurtPlayer();
      }
    }

    const g = lvl.goal;
    if (
      !player.win &&
      overlap(playerBox(), { x: g.x, y: g.y - 48, w: 16, h: 64 })
    ) {
      player.win = true;
      game.mode = "clear";
      game.clearTimer = 1.8;
      audio.win();
      addScore(2000 + game.levelIndex * 1000, g.x, g.y);
    }
  }

  function updateEnemies(dt) {
    for (const e of game.level.entities) {
      if (e.kind === "mover") {
        e.x += e.vx * dt;
        if (e.x < e.minX) {
          e.x = e.minX;
          e.vx *= -1;
        }
        if (e.x > e.maxX) {
          e.x = e.maxX;
          e.vx *= -1;
        }
        continue;
      }
      if (!e.alive) {
        e.flatten += dt;
        continue;
      }
      e.vy = Math.min(MAX_FALL, e.vy + GRAVITY * dt);
      e.x += e.vx * dt;
      for (const s of solidsAt(e.x, e.y, e.w, e.h)) {
        if (e.vx > 0) e.x = s.x - e.w;
        else e.x = s.x + s.w;
        e.vx *= -1;
      }
      e.y += e.vy * dt;
      let onGround = false;
      for (const s of solidsAt(e.x, e.y, e.w, e.h)) {
        if (e.vy >= 0) {
          e.y = s.y - e.h;
          e.vy = 0;
          onGround = true;
        } else {
          e.y = s.y + s.h;
          e.vy = 0;
        }
      }
      if (e.kind === "hopper" && onGround) {
        e.hop -= dt;
        if (e.hop <= 0) {
          e.vy = -420;
          e.hop = 1.15;
          onGround = false;
        }
      }
      if (e.kind === "grump" && onGround) {
        const ahead = e.vx > 0 ? e.x + e.w + 1 : e.x - 1;
        const foot = getTile(Math.floor(ahead / TILE), Math.floor((e.y + e.h + 2) / TILE));
        if (!isSolid(foot)) e.vx *= -1;
      }
      if (e.y > game.level.h * TILE) e.alive = false;

      if (player.dead || player.win || game.invuln > 0.05) continue;
      if (!overlap(playerBox(), e)) continue;
      const stomp = player.vy > 80 && player.y + player.h - e.y < 10;
      if (stomp) {
        e.alive = false;
        e.h = 6;
        player.vy = -380;
        game.combo += 1;
        audio.stomp();
        rumble(10);
        addScore(100 * game.combo, e.x, e.y);
        spawnParticles(e.x + 7, e.y + 4, "#c4a484", 8, 100);
      } else {
        hurtPlayer();
      }
    }
    game.level.entities = game.level.entities.filter((e) => e.kind === "mover" || e.alive || e.flatten < 0.4);
  }

  function updatePickups(dt) {
    for (const p of game.pickups) {
      if (p.emerge > 0) {
        p.emerge -= dt;
        p.y -= 40 * dt;
        continue;
      }
      p.vy = Math.min(MAX_FALL, p.vy + GRAVITY * dt);
      p.x += p.vx * dt;
      for (const s of solidsAt(p.x, p.y, p.w, p.h)) {
        if (p.vx > 0) p.x = s.x - p.w;
        else p.x = s.x + s.w;
        p.vx *= -1;
      }
      p.y += p.vy * dt;
      for (const s of solidsAt(p.x, p.y, p.w, p.h)) {
        if (p.vy > 0) {
          p.y = s.y - p.h;
          p.vy = 0;
        } else {
          p.y = s.y + s.h;
          p.vy = 0;
        }
      }
      if (overlap(playerBox(), p)) {
        p.dead = true;
        growPlayer();
      }
    }
    game.pickups = game.pickups.filter((p) => !p.dead && p.y < game.level.h * TILE + 32);
  }

  function updateFx(dt) {
    game.shake = Math.max(0, game.shake - dt);
    for (const b of game.level.blocks.values()) b.bump = Math.max(0, b.bump - dt);
    for (const p of game.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 520 * dt;
    }
    game.particles = game.particles.filter((p) => p.life > 0);
    for (const p of game.pops) {
      p.life -= dt;
      p.y -= 28 * dt;
    }
    game.pops = game.pops.filter((p) => p.life > 0);
  }

  function update(dt) {
    game.time += dt;
    if (game.mode === "play") {
      updatePlayer(dt);
      updateEnemies(dt);
      updatePickups(dt);
      updateFx(dt);
      audio.tickMusic(dt, true);
    } else if (game.mode === "dead") {
      player.vy += GRAVITY * dt;
      player.y += player.vy * dt;
      player.x += player.vx * dt;
      updateFx(dt);
      game.deadTimer -= dt;
      if (game.deadTimer <= 0) {
        game.lives -= 1;
        if (game.lives <= 0) {
          game.mode = "over";
          showOver("Ridge rest", "The grumps held the crystal this time.", true);
        } else {
          startLevel(game.levelIndex, false);
        }
      }
    } else if (game.mode === "clear") {
      updateFx(dt);
      game.clearTimer -= dt;
      if (game.clearTimer <= 0) {
        if (game.levelIndex + 1 >= LEVELS.length) {
          game.mode = "victory";
          showOver("Crystal bound", `Pip cleared every ridge. Score ${game.score}`, false);
        } else {
          startLevel(game.levelIndex + 1, player.big);
        }
      }
    }
    followCamera();
  }

  function followCamera(snap) {
    if (!game.level) return;
    const v = game.view;
    const portrait = v.cssW < v.cssH;
    const look = v.w * (portrait ? 0.22 : 0.3);
    const targetX = player.x + player.w * 0.5 - look;
    const maxX = Math.max(0, game.level.w * TILE - v.w);
    const desiredX = Math.max(0, Math.min(maxX, targetX));
    const worldH = game.level.h * TILE;
    let desiredY;
    if (v.h >= worldH * 0.92) {
      desiredY = worldH - v.h * 0.8;
    } else {
      const targetY = player.y + player.h * 0.5 - v.h * 0.58;
      desiredY = Math.max(0, Math.min(Math.max(0, worldH - v.h), targetY));
    }
    if (snap) {
      game.camera.x = desiredX;
      game.camera.y = desiredY;
      return;
    }
    game.camera.x += (desiredX - game.camera.x) * 0.14;
    game.camera.y += (desiredY - game.camera.y) * 0.12;
  }

  function px(map, pal, x, y, flip) {
    for (let j = 0; j < map.length; j++) {
      const row = map[j];
      for (let i = 0; i < row.length; i++) {
        const ch = row[i];
        if (ch === "." || !pal[ch]) continue;
        const dx = flip ? row.length - 1 - i : i;
        ctx.fillStyle = pal[ch];
        ctx.fillRect(x + dx, y + j, 1, 1);
      }
    }
  }

  const PAL_PIP = {
    a: "#ffb24a",
    d: "#e08928",
    s: "#ffd7a8",
    t: "#2ec4b6",
    u: "#1a8f86",
    p: "#ff9a3c",
    e: "#1b1b1b",
    w: "#fff6e8",
    n: "#3b2a22",
  };
  const SPR_PIP = [
    "...aaaa...",
    "..aaaaaa..",
    "..s.ww.s..",
    "..se..es..",
    "...sdds...",
    ".tttttttt.",
    "tt.pppp.tt",
    "..pppppp..",
    "..pppppp..",
    "..pp..pp..",
    "..nn..nn..",
  ];
  const PAL_GRUMP = {
    g: "#7b5a48",
    d: "#5a3f32",
    e: "#1b1b1b",
    w: "#f3ece3",
    m: "#c45c4a",
  };
  const SPR_GRUMP = [
    ".gggggg.",
    "gggggggg",
    "gwe..ewg",
    "ggdmmdgg",
    ".gggggg.",
    "dd....dd",
  ];
  const PAL_HOP = {
    g: "#c45c8a",
    d: "#8a3d63",
    e: "#1b1b1b",
    w: "#fff",
  };
  const SPR_HOP = [
    "..gggg..",
    ".gggggg.",
    "gwe..ewg",
    "gggddggg",
    ".gg..gg.",
    "dd....dd",
  ];
  const PAL_SUN = {
    y: "#ffd24a",
    o: "#f0a020",
    w: "#fff4c8",
  };
  const SPR_SUN = [
    "...o.o...",
    "..yyyyy..",
    ".yywwwyy.",
    "oyywowyyo",
    ".yywwwyy.",
    "..yyyyy..",
    "...o.o...",
  ];

  function drawPip(x, y) {
    if (game.invuln > 0 && Math.floor(game.time * 20) % 2 === 0) return;
    const spr = SPR_PIP;
    const yScale = player.big ? 2 : 1;
    const h = spr.length * yScale;
    const w = 10;
    const ox = x + (player.w - w) / 2;
    const oy = y + player.h - h;
    ctx.save();
    ctx.translate(ox + w / 2, oy + h);
    ctx.scale(player.facing * player.stretch, player.squash * yScale);
    ctx.translate(-w / 2, -spr.length);
    px(spr, PAL_PIP, 0, 0, false);
    ctx.restore();
  }

  function drawTile(t, tx, ty) {
    const x = tx * TILE;
    let y = ty * TILE;
    const b = game.level.blocks.get(`${tx},${ty}`);
    if (b && b.bump > 0) y -= Math.sin((b.bump / 0.14) * Math.PI) * 4;
    if (t === "#" || t === "=") {
      ctx.fillStyle = t === "=" ? "#6a8f4a" : "#8a5a32";
      ctx.fillRect(x, y, TILE, TILE);
      if (t === "#") {
        const above = getTile(tx, ty - 1);
        if (!isSolid(above) && above !== "p" && above !== "|") {
          ctx.fillStyle = "#3d9a46";
          ctx.fillRect(x, y, TILE, 4);
          ctx.fillStyle = "#64c46e";
          ctx.fillRect(x, y, TILE, 2);
        } else {
          ctx.fillStyle = "#6a4324";
          ctx.fillRect(x + 2, y + 3, 3, 3);
          ctx.fillRect(x + 9, y + 8, 4, 2);
        }
      } else {
        ctx.fillStyle = "#8fbc62";
        ctx.fillRect(x, y, TILE, 3);
      }
      return;
    }
    if (t === "B") {
      ctx.fillStyle = "#d07a45";
      ctx.fillRect(x, y, TILE, TILE);
      ctx.fillStyle = "#f0d0b0";
      ctx.fillRect(x, y + 7, TILE, 1);
      ctx.fillRect(x + 7, y, 1, 7);
      ctx.fillRect(x + 4, y + 8, 1, 8);
      ctx.fillStyle = "#a85a30";
      ctx.fillRect(x, y + TILE - 1, TILE, 1);
      return;
    }
    if (t === "?" || t === "Q" || t === "D") {
      ctx.fillStyle = t === "D" ? "#c9a36a" : "#f0c43c";
      ctx.fillRect(x, y, TILE, TILE);
      ctx.fillStyle = t === "D" ? "#a8884e" : "#c49218";
      ctx.fillRect(x, y, TILE, 1);
      ctx.fillRect(x, y + TILE - 1, TILE, 1);
      if (t !== "D") {
        ctx.fillStyle = "#6a4a10";
        ctx.fillRect(x + 6, y + 4, 4, 6);
        ctx.fillRect(x + 7, y + 11, 2, 2);
      }
      return;
    }
    if (t === "p" || t === "|") {
      ctx.fillStyle = "#2a8a4c";
      ctx.fillRect(x, y, TILE, TILE);
      ctx.fillStyle = "#3cb86a";
      ctx.fillRect(x + 2, y, 12, TILE);
      ctx.fillStyle = "#7ee09a";
      ctx.fillRect(x + 3, y, 2, TILE);
      if (t === "p") {
        ctx.fillStyle = "#2a8a4c";
        ctx.fillRect(x - 2, y, TILE + 4, 6);
        ctx.fillStyle = "#3cb86a";
        ctx.fillRect(x - 1, y + 1, TILE + 2, 4);
      }
      return;
    }
    if (t === "o") {
      const bob = Math.sin(game.time * 7 + tx) * 1.4;
      const spin = 0.4 + 0.6 * Math.abs(Math.sin(game.time * 5 + ty));
      ctx.save();
      ctx.translate(x + 8, y + 8 + bob);
      ctx.scale(spin, 1);
      ctx.fillStyle = "#ffd24a";
      ctx.beginPath();
      ctx.ellipse(0, 0, 5, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff4c0";
      ctx.beginPath();
      ctx.ellipse(-1, -2, 2, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }
    if (t === "s") {
      ctx.fillStyle = "#c4ccd4";
      ctx.beginPath();
      ctx.moveTo(x, y + TILE);
      ctx.lineTo(x + 4, y + 4);
      ctx.lineTo(x + 8, y + TILE);
      ctx.lineTo(x + 12, y + 4);
      ctx.lineTo(x + TILE, y + TILE);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#6d7680";
      ctx.fillRect(x, y + TILE - 2, TILE, 2);
    }
  }

  function drawHills(color, speed, amp, base) {
    const v = game.view;
    const x0 = game.camera.x - 16;
    const x1 = game.camera.x + v.w + 16;
    const floor = base + 14;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x0, floor);
    for (let x = x0; x <= x1; x += 8) {
      const wx = x * 0.012 * speed;
      const y = base + Math.sin(wx) * amp + Math.sin(wx * 0.41) * amp * 0.45;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(x1, floor);
    ctx.closePath();
    ctx.fill();
  }

  function skyColors() {
    if (game.level.sky === "dusk") return ["#c9785a", "#f3c98a"];
    if (game.level.sky === "sky") return ["#6eb7ea", "#d8f0ff"];
    return ["#7fd0ea", "#d7f4c2"];
  }

  function drawWorld() {
    const v = game.view;
    const [top, bot] = skyColors();
    const g = ctx.createLinearGradient(0, 0, 0, v.h);
    g.addColorStop(0, top);
    g.addColorStop(1, bot);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, v.w, v.h);

    const camX = game.camera.x;
    const camY = game.camera.y;
    const groundY = (game.level.h - 3) * TILE;

    ctx.save();
    ctx.translate(-camX * 0.25, -camY * 0.15);
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    for (let i = 0; i < 8; i++) {
      const cx = (i * 110 + 40) % (game.level.w * TILE);
      cloud(cx, 24 + (i % 3) * 14, 16 + (i % 2) * 6);
    }
    ctx.restore();

    ctx.save();
    ctx.translate(-Math.round(camX), -Math.round(camY));
    if (game.level.sky !== "sky") {
      drawHills(game.level.sky === "dusk" ? "#8c6a3e" : "#6cbc7a", 0.35, 18, groundY - 28);
      drawHills(game.level.sky === "dusk" ? "#6e4e2c" : "#4fa05f", 0.55, 24, groundY - 10);
    }

    const tx0 = Math.max(0, Math.floor(camX / TILE) - 1);
    const tx1 = Math.min(game.level.w - 1, Math.ceil((camX + v.w) / TILE) + 1);
    const ty0 = Math.max(0, Math.floor(camY / TILE) - 1);
    const ty1 = Math.min(game.level.h - 1, Math.ceil((camY + v.h) / TILE) + 1);
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const t = getTile(tx, ty);
        if (t !== ".") drawTile(t, tx, ty);
      }
    }
    ctx.fillStyle = "#2a1810";
    ctx.fillRect(camX - 8, game.level.h * TILE, v.w + 16, 160);

    const goal = game.level.goal;
    ctx.fillStyle = "#2a9aa8";
    ctx.fillRect(goal.x + 6, goal.y - 52, 4, 68);
    ctx.fillStyle = "#5ce1e6";
    ctx.beginPath();
    ctx.moveTo(goal.x + 8, goal.y - 64);
    ctx.lineTo(goal.x + 18, goal.y - 40);
    ctx.lineTo(goal.x + 8, goal.y - 28);
    ctx.lineTo(goal.x - 2, goal.y - 40);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#d7ffff";
    ctx.beginPath();
    ctx.moveTo(goal.x + 8, goal.y - 60);
    ctx.lineTo(goal.x + 13, goal.y - 42);
    ctx.lineTo(goal.x + 8, goal.y - 36);
    ctx.closePath();
    ctx.fill();

    for (const e of game.level.entities) {
      if (e.kind === "mover") {
        ctx.fillStyle = "#6a8f4a";
        ctx.fillRect(e.x, e.y, e.w, e.h);
        ctx.fillStyle = "#8fbc62";
        ctx.fillRect(e.x, e.y, e.w, 2);
        continue;
      }
      const spr = e.kind === "hopper" ? SPR_HOP : SPR_GRUMP;
      const pal = e.kind === "hopper" ? PAL_HOP : PAL_GRUMP;
      if (!e.alive) {
        ctx.globalAlpha = Math.max(0, 1 - e.flatten * 3);
        ctx.fillStyle = pal.g;
        ctx.fillRect(e.x, e.y + 8, 14, 4);
        ctx.globalAlpha = 1;
      } else {
        const sw = spr[0].length;
        const sh = spr.length;
        ctx.save();
        ctx.translate(Math.round(e.x + e.w / 2), Math.round(e.y + e.h));
        ctx.scale(e.vx > 0 ? -2 : 2, 2);
        ctx.translate(-sw / 2, -sh);
        px(spr, pal, 0, 0, false);
        ctx.restore();
      }
    }

    for (const p of game.pickups) {
      px(SPR_SUN, PAL_SUN, Math.round(p.x), Math.round(p.y), false);
    }

    if (!player.dead || game.deadTimer > 0) {
      drawPip(Math.round(player.x), Math.round(player.y));
    }

    for (const p of game.particles) {
      ctx.globalAlpha = Math.max(0, p.life * 3);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.s, p.s);
      ctx.globalAlpha = 1;
    }
    ctx.font = "bold 8px system-ui, sans-serif";
    ctx.fillStyle = "#fff6e8";
    for (const p of game.pops) {
      ctx.globalAlpha = Math.max(0, p.life * 1.6);
      ctx.fillText(p.text, p.x, p.y);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  function cloud(x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.arc(x + r, y + 2, r * 0.8, 0, Math.PI * 2);
    ctx.arc(x - r * 0.7, y + 3, r * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }

  function render() {
    const v = game.view;
    ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, v.cssW, v.cssH);

    if (game.mode === "title") {
      drawTitleBg();
      return;
    }

    const scale = v.scale;
    ctx.save();
    if (game.shake > 0) {
      ctx.translate((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3);
    }
    ctx.scale(scale, scale);
    drawWorld();
    ctx.restore();
  }

  function drawTitleBg() {
    const v = game.view;
    const g = ctx.createLinearGradient(0, 0, 0, v.cssH);
    g.addColorStop(0, "#7fd0ea");
    g.addColorStop(1, "#d7f4c2");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, v.cssW, v.cssH);
    ctx.save();
    ctx.scale(v.scale, v.scale);
    const groundY = v.h * 0.78;
    game.camera.x = 0;
    game.camera.y = 0;
    drawHills("#6cbc7a", 0.2, 18, groundY - 26);
    drawHills("#4fa05f", 0.35, 22, groundY - 8);
    ctx.restore();
  }

  function showOver(title, body, again) {
    showPlayUi(false);
    overlay.hidden = false;
    overlay.className = "overlay";
    overlay.innerHTML = `
      <div class="card">
        <p class="eyebrow">${again ? "Try again" : "Clear"}</p>
        <h1>${title}</h1>
        <p class="tag">${body}</p>
        <p class="best">Score <strong>${game.score}</strong> · Best <strong>${game.best}</strong></p>
        <div class="row-btns">
          <button id="btnAgain" type="button">${again ? "Retry" : "Play again"}</button>
          <button id="btnTitle" type="button">Title</button>
        </div>
      </div>`;
    document.getElementById("btnAgain").onclick = () => {
      audio.unlock();
      startGame();
    };
    document.getElementById("btnTitle").onclick = () => showTitle();
  }

  function showPause() {
    game.mode = "pause";
    controls.hidden = true;
    const hint = document.getElementById("rotateHint");
    if (hint) hint.hidden = true;
    overlay.hidden = false;
    overlay.className = "overlay";
    overlay.innerHTML = `
      <div class="card">
        <p class="eyebrow">Paused</p>
        <h1>Hold up</h1>
        <p class="tag">Ridge ${game.levelIndex + 1} of ${LEVELS.length}</p>
        <div class="row-btns">
          <button id="btnResume" type="button">Resume</button>
          <button id="btnTitle" type="button">Title</button>
        </div>
      </div>`;
    document.getElementById("btnResume").onclick = () => {
      overlay.hidden = true;
      controls.hidden = false;
      if (hint) hint.hidden = false;
      game.mode = "play";
    };
    document.getElementById("btnTitle").onclick = () => showTitle();
  }

  function showTitle() {
    game.mode = "title";
    showPlayUi(false);
    overlay.hidden = false;
    overlay.className = "overlay title";
    overlay.innerHTML = `
      <div class="card">
        <p class="eyebrow">Original pocket platformer</p>
        <h1>Leapstone</h1>
        <p class="tag">Pip the scarf scout hops ridges, stomps grumps, and races for the crystal. Built for thumbs.</p>
        <ul class="howto">
          <li>Hold ◀ ▶ to run · JUMP to leap</li>
          <li>Stomp grumps from above</li>
          <li>Bump gold blocks · grab glints</li>
        </ul>
        <p class="best">Best <strong id="bestScore">${game.best}</strong></p>
        <button id="btnStart" type="button">Play</button>
        <p class="fineprint">Original game and art. Not affiliated with Nintendo.</p>
      </div>`;
    document.getElementById("btnStart").onclick = () => {
      audio.unlock();
      startGame();
    };
  }

  function bindHold(btn, set) {
    const down = (e) => {
      e.preventDefault();
      set.add(e.pointerId);
      btn.classList.add("is-down");
      try {
        btn.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      audio.unlock();
    };
    const up = (e) => {
      set.delete(e.pointerId);
      if (set.size === 0) btn.classList.remove("is-down");
    };
    btn.addEventListener("pointerdown", down);
    btn.addEventListener("pointerup", up);
    btn.addEventListener("pointercancel", up);
    btn.addEventListener("lostpointercapture", up);
  }

  bindHold(document.getElementById("btnLeft"), leftPtrs);
  bindHold(document.getElementById("btnRight"), rightPtrs);
  bindHold(document.getElementById("btnJump"), jumpPtrs);

  document.getElementById("btnStart").onclick = () => {
    audio.unlock();
    startGame();
  };
  document.getElementById("btnPause").onclick = () => {
    if (game.mode === "play") showPause();
  };

  window.addEventListener("keydown", (e) => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", " ", "w", "a", "s", "d", "W", "A", "S", "D"].includes(e.key)) {
      e.preventDefault();
    }
    keys.add(e.key);
    audio.unlock();
    if (e.key === "Enter" && game.mode === "title") startGame();
    if (e.key === "p" || e.key === "P" || e.key === "Escape") {
      if (game.mode === "play") showPause();
      else if (game.mode === "pause") {
        overlay.hidden = true;
        game.mode = "play";
      }
    }
  });
  window.addEventListener("keyup", (e) => keys.delete(e.key));
  window.addEventListener("blur", () => keys.clear());
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && game.mode === "play") showPause();
  });
  document.addEventListener("contextmenu", (e) => e.preventDefault());
  document.addEventListener(
    "touchmove",
    (e) => {
      e.preventDefault();
    },
    { passive: false }
  );

  function fit() {
    const vv = window.visualViewport;
    const cssW = Math.max(1, Math.floor(vv ? vv.width : window.innerWidth));
    const cssH = Math.max(1, Math.floor(vv ? vv.height : window.innerHeight));
    const app = document.getElementById("app");
    app.style.width = `${cssW}px`;
    app.style.height = `${cssH}px`;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    canvas.width = Math.floor(cssW * dpr);
    canvas.height = Math.floor(cssH * dpr);
    const portrait = cssW < cssH;
    const targetTilesX = portrait ? 12 : 18;
    let scale = cssW / (targetTilesX * TILE);
    scale = Math.max(1.7, Math.min(4.2, scale));
    game.view = {
      cssW,
      cssH,
      dpr,
      scale,
      w: cssW / scale,
      h: cssH / scale,
    };
  }

  window.addEventListener("resize", fit);
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", fit);
    window.visualViewport.addEventListener("scroll", fit);
  }

  let last = performance.now();
  let acc = 0;
  function loop(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > MAX_FRAME) dt = MAX_FRAME;
    acc += dt;
    while (acc >= STEP) {
      if (game.mode !== "pause" && game.mode !== "over" && game.mode !== "victory" && game.mode !== "title") {
        update(STEP);
      } else if (game.mode === "title") {
        game.time += STEP;
      }
      acc -= STEP;
    }
    render();
    requestAnimationFrame(loop);
  }

  fit();
  refreshHud();
  requestAnimationFrame(loop);
})();
