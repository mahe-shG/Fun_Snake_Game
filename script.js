(() => {
  "use strict";

  // DOM References
  const rootEl = document.documentElement;
  const bodyEl = document.body;
  const boardFrame = document.getElementById("board-frame");
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const modal = document.getElementById("modal");
  const startPanel = document.getElementById("start-panel");
  const pausePanel = document.getElementById("pause-panel");
  const gameoverPanel = document.getElementById("gameover-panel");

  const startButton = document.querySelector(".btn-start");
  const restartButton = document.querySelector(".btn-restart");
  const resumeButton = document.getElementById("btn-resume");
  const pauseRestartButton = document.getElementById("btn-pause-restart");
  const configureButton = document.getElementById("btn-configure");
  const pauseToggleButton = document.getElementById("btn-pause");
  const soundToggleButton = document.getElementById("btn-sound");

  const scoreEl = document.getElementById("score");
  const highScoreEl = document.getElementById("high_score");
  const timeEl = document.getElementById("time");
  const comboBadge = document.getElementById("combo-badge");
  const statusText = document.getElementById("status-text");
  const snakeLengthEl = document.getElementById("snake-length");
  const modeReadoutEl = document.getElementById("mode-readout");

  const finalScoreEl = document.getElementById("final-score");
  const finalBestEl = document.getElementById("final-best");
  const finalLengthEl = document.getElementById("final-length");
  const finalTimeEl = document.getElementById("final-time");
  const newRecordBadge = document.getElementById("new-record-badge");
  const gameoverBadge = document.getElementById("gameover-badge");

  const themeButtons = document.querySelectorAll("[data-theme-choice]");
  const speedButtons = document.querySelectorAll("[data-speed]");
  const wallButtons = document.querySelectorAll("[data-walls]");
  const dpadButtons = document.querySelectorAll(".dpad-btn");

  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  // Configuration & Constants
  const SPEED_PRESETS = {
    chill: { baseMs: 145, minMs: 90, stepMs: 1.4, label: "CHILL" },
    arcade: { baseMs: 112, minMs: 62, stepMs: 1.6, label: "ARCADE" },
    hyper: { baseMs: 82, minMs: 46, stepMs: 1.2, label: "HYPER" },
  };

  const OPPOSITE_DIR = {
    up: "down",
    down: "up",
    left: "right",
    right: "left",
  };

  const DIR_VECTOR = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 },
  };

  const COMBO_WINDOW_MS = 4500;

  // Game State
  let gameState = "idle"; // 'idle' | 'playing' | 'paused' | 'gameover'
  let speedKey = localStorage.getItem("serpentSpeed") || "arcade";
  let wallsMode = localStorage.getItem("serpentWalls") || "solid";
  let activeTheme = localStorage.getItem("serpentTheme") || "biolume";
  let isMuted = localStorage.getItem("serpentMuted") === "true";

  if (!SPEED_PRESETS[speedKey]) speedKey = "arcade";
  if (wallsMode !== "solid" && wallsMode !== "portal") wallsMode = "solid";

  let highScore = Number(localStorage.getItem("highScore")) || 0;
  let score = 0;
  let beatRecordThisRun = false;
  let elapsedMs = 0;
  let lastFrameTime = 0;
  let lastTickTime = 0;
  let combo = 1;
  let lastEatTime = 0;

  // Grid & Geometry State
  let cols = 22;
  let rows = 15;
  let cellSize = 30;
  let offsetX = 0;
  let offsetY = 0;
  let canvasWidth = 0;
  let canvasHeight = 0;

  // Snake & Entities
  let snake = [];
  let prevSnake = [];
  let direction = "right";
  let directionQueue = [];
  let food = { x: 10, y: 7 };
  let particles = [];
  let ripples = [];

  // Cached Palette for Canvas
  let palette = {
    bg: "#0b1018",
    primary: "#2de2a6",
    secondary: "#19b5fe",
    food: "#ff5d73",
    danger: "#ff4d6d",
    gridDot: "rgba(148, 179, 214, 0.14)",
    text: "#f3f7fb",
  };

  // Procedural Web Audio Synth
  class SoundEngine {
    constructor() {
      this.ctx = null;
    }

    ensureContext() {
      if (isMuted) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    playTone({ freq, endFreq, duration, type = "sine", gain = 0.08, delay = 0 }) {
      const audio = this.ensureContext();
      if (!audio) return;
      const now = audio.currentTime + delay;
      const osc = audio.createOscillator();
      const amp = audio.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
      }

      amp.gain.setValueAtTime(0.0001, now);
      amp.gain.linearRampToValueAtTime(gain, now + 0.012);
      amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(amp);
      amp.connect(audio.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    turn() {
      this.playTone({ freq: 240, endFreq: 190, duration: 0.045, type: "triangle", gain: 0.025 });
    }

    eat(comboLevel) {
      const base = 420 + Math.min(comboLevel - 1, 4) * 65;
      this.playTone({ freq: base, endFreq: base * 1.35, duration: 0.11, type: "sine", gain: 0.085 });
      this.playTone({ freq: base * 1.5, endFreq: base * 2, duration: 0.13, type: "triangle", gain: 0.05, delay: 0.04 });
    }

    pause(paused) {
      if (paused) {
        this.playTone({ freq: 440, endFreq: 310, duration: 0.12, type: "sine", gain: 0.05 });
      } else {
        this.playTone({ freq: 310, endFreq: 480, duration: 0.12, type: "sine", gain: 0.05 });
      }
    }

    gameover() {
      this.playTone({ freq: 260, endFreq: 110, duration: 0.28, type: "sawtooth", gain: 0.06 });
      this.playTone({ freq: 180, endFreq: 75, duration: 0.36, type: "sine", gain: 0.08, delay: 0.06 });
    }
  }

  const sfx = new SoundEngine();

  // Helpers
  function readPaletteFromCSS() {
    const styles = getComputedStyle(rootEl);
    palette = {
      bg: styles.getPropertyValue("--bg-board").trim() || "#0b1018",
      primary: styles.getPropertyValue("--accent-primary").trim() || "#2de2a6",
      secondary: styles.getPropertyValue("--accent-secondary").trim() || "#19b5fe",
      food: styles.getPropertyValue("--accent-food").trim() || "#ff5d73",
      danger: styles.getPropertyValue("--accent-danger").trim() || "#ff4d6d",
      gridDot: styles.getPropertyValue("--grid-dot").trim() || "rgba(148, 179, 214, 0.14)",
      text: styles.getPropertyValue("--text-primary").trim() || "#f3f7fb",
    };
  }

  function applyTheme(themeName) {
    activeTheme = themeName;
    rootEl.setAttribute("data-theme", themeName);
    localStorage.setItem("serpentTheme", themeName);
    themeButtons.forEach((btn) => {
      const selected = btn.dataset.themeChoice === themeName;
      btn.classList.toggle("is-active", selected);
      btn.setAttribute("aria-pressed", String(selected));
    });
    readPaletteFromCSS();
  }

  function updateConfigUI() {
    speedButtons.forEach((btn) => {
      const active = btn.dataset.speed === speedKey;
      btn.classList.toggle("is-selected", active);
      btn.setAttribute("aria-pressed", String(active));
    });
    wallButtons.forEach((btn) => {
      const active = btn.dataset.walls === wallsMode;
      btn.classList.toggle("is-selected", active);
      btn.setAttribute("aria-pressed", String(active));
    });
    boardFrame.classList.toggle("is-portal", wallsMode === "portal");
    modeReadoutEl.textContent = `${SPEED_PRESETS[speedKey].label} · ${wallsMode.toUpperCase()}`;
  }

  function updateSoundUI() {
    soundToggleButton.classList.toggle("is-muted", isMuted);
    soundToggleButton.setAttribute("aria-pressed", String(isMuted));
    soundToggleButton.setAttribute("aria-label", isMuted ? "Unmute sound effects" : "Mute sound effects");
  }

  function formatTime(ms) {
    const totalSec = Math.floor(ms / 1000);
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  }

  function getTickDuration() {
    const preset = SPEED_PRESETS[speedKey];
    const eatenCount = Math.max(0, snake.length - 3);
    return Math.max(preset.minMs, preset.baseMs - eatenCount * preset.stepMs);
  }

  function setGameState(nextState) {
    gameState = nextState;
    bodyEl.setAttribute("data-state", nextState);

    const statusLabels = {
      idle: "READY",
      playing: "LIVE",
      paused: "PAUSED",
      gameover: "OFFLINE",
    };
    statusText.textContent = statusLabels[nextState] || "READY";

    const isPlayingOrPaused = nextState === "playing" || nextState === "paused";
    pauseToggleButton.disabled = !isPlayingOrPaused;
    pauseToggleButton.classList.toggle("is-paused", nextState === "paused");
    pauseToggleButton.setAttribute("aria-pressed", String(nextState === "paused"));
    pauseToggleButton.setAttribute("aria-label", nextState === "paused" ? "Resume game" : "Pause game");

    if (nextState === "playing") {
      modal.classList.remove("is-visible");
      startPanel.hidden = true;
      pausePanel.hidden = true;
      gameoverPanel.hidden = true;
    } else {
      modal.classList.add("is-visible");
      startPanel.hidden = nextState !== "idle";
      pausePanel.hidden = nextState !== "paused";
      gameoverPanel.hidden = nextState !== "gameover";
    }
  }

  // Grid Sizing & DPR Scaling
  function resizeCanvas() {
    const rect = boardFrame.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvasWidth = rect.width;
    canvasHeight = rect.height;

    canvas.width = Math.floor(canvasWidth * dpr);
    canvas.height = Math.floor(canvasHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Choose target cell size smoothly based on viewport width
    const targetCell = canvasWidth < 520 ? 24 : 30;
    const newCols = Math.max(12, Math.floor((canvasWidth - 20) / targetCell));
    const newRows = Math.max(10, Math.floor((canvasHeight - 20) / targetCell));

    cellSize = Math.min(
      Math.floor((canvasWidth - 20) / newCols),
      Math.floor((canvasHeight - 20) / newRows)
    );

    cols = newCols;
    rows = newRows;
    offsetX = (canvasWidth - cols * cellSize) / 2;
    offsetY = (canvasHeight - rows * cellSize) / 2;

    if (gameState === "idle") {
      initDemoEntities();
    } else {
      // Keep food & snake safely inside bounds if window resizes mid-session
      snake = snake.map((seg) => ({
        x: Math.max(0, Math.min(cols - 1, seg.x)),
        y: Math.max(0, Math.min(rows - 1, seg.y)),
      }));
      prevSnake = snake.map((seg) => ({ ...seg }));
      if (food.x >= cols || food.y >= rows) {
        food = spawnFood();
      }
    }
  }

  function spawnFood() {
    if (rows <= 0 || cols <= 0 || snake.length >= rows * cols) {
      return { x: 0, y: 0 };
    }
    const occupied = new Set(snake.map((s) => `${s.x},${s.y}`));
    const freeCells = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (!occupied.has(`${x},${y}`)) {
          freeCells.push({ x, y });
        }
      }
    }
    if (freeCells.length === 0) return { x: 0, y: 0 };
    return freeCells[Math.floor(Math.random() * freeCells.length)];
  }

  function initDemoEntities() {
    const midY = Math.floor(rows / 2);
    const startX = Math.max(4, Math.floor(cols * 0.35));
    snake = [
      { x: startX, y: midY },
      { x: startX - 1, y: midY },
      { x: startX - 2, y: midY },
      { x: startX - 3, y: midY },
    ];
    prevSnake = snake.map((seg) => ({ ...seg }));
    direction = "right";
    directionQueue = [];
    food = {
      x: Math.min(cols - 3, startX + Math.max(4, Math.floor(cols * 0.25))),
      y: midY,
    };
    snakeLengthEl.textContent = String(snake.length);
  }

  function resetSession() {
    const midY = Math.floor(rows / 2);
    const startX = Math.max(3, Math.floor(cols / 3));
    snake = [
      { x: startX, y: midY },
      { x: startX - 1, y: midY },
      { x: startX - 2, y: midY },
    ];
    prevSnake = snake.map((seg) => ({ ...seg }));
    direction = "right";
    directionQueue = [];
    food = spawnFood();
    particles = [];
    ripples = [];

    score = 0;
    combo = 1;
    lastEatTime = 0;
    elapsedMs = 0;
    beatRecordThisRun = false;

    scoreEl.textContent = "0";
    timeEl.textContent = "00:00";
    snakeLengthEl.textContent = String(snake.length);
    comboBadge.hidden = true;
    boardFrame.classList.remove("is-shake");
  }

  function startSession() {
    resetSession();
    const now = performance.now();
    lastFrameTime = now;
    lastTickTime = now;
    setGameState("playing");
    sfx.pause(false);
  }

  function togglePause() {
    if (gameState === "playing") {
      setGameState("paused");
      sfx.pause(true);
    } else if (gameState === "paused") {
      const now = performance.now();
      lastFrameTime = now;
      lastTickTime = now;
      setGameState("playing");
      sfx.pause(false);
    }
  }

  function queueDirection(nextDir) {
    if (gameState !== "playing") return;
    const planned = directionQueue.length > 0 ? directionQueue[directionQueue.length - 1] : direction;
    if (nextDir === planned || OPPOSITE_DIR[nextDir] === planned) {
      return;
    }
    if (directionQueue.length < 2) {
      directionQueue.push(nextDir);
      sfx.turn();
    }
  }

  // Visual Effects Spawners
  function spawnBurst(gridX, gridY, color, count = 14) {
    if (reducedMotionQuery.matches) return;
    const cx = offsetX + (gridX + 0.5) * cellSize;
    const cy = offsetY + (gridY + 0.5) * cellSize;

    ripples.push({
      x: cx,
      y: cy,
      radius: cellSize * 0.25,
      maxRadius: cellSize * 2.2,
      alpha: 0.75,
      color,
    });

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = 1.4 + Math.random() * 2.8;
      particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2 + Math.random() * 2.6,
        alpha: 1,
        decay: 0.025 + Math.random() * 0.02,
        color,
      });
    }
  }

  function bumpMetric(cardEl) {
    if (reducedMotionQuery.matches) return;
    cardEl.classList.remove("is-bump");
    void cardEl.offsetWidth;
    cardEl.classList.add("is-bump");
    setTimeout(() => cardEl.classList.remove("is-bump"), 220);
  }

  function triggerGameOver(reasonText) {
    sfx.gameover();
    if (!reducedMotionQuery.matches) {
      boardFrame.classList.add("is-shake");
      spawnBurst(snake[0].x, snake[0].y, palette.danger, 20);
    }

    gameoverBadge.textContent = reasonText;
    finalScoreEl.textContent = String(score);
    finalBestEl.textContent = String(highScore);
    finalLengthEl.textContent = String(snake.length);
    finalTimeEl.textContent = formatTime(elapsedMs);
    newRecordBadge.hidden = !beatRecordThisRun;

    setGameState("gameover");
  }

  // Core Logic Tick
  function stepGame(now) {
    prevSnake = snake.map((seg) => ({ ...seg }));

    if (directionQueue.length > 0) {
      direction = directionQueue.shift();
    }

    const vec = DIR_VECTOR[direction];
    let nextX = snake[0].x + vec.x;
    let nextY = snake[0].y + vec.y;

    if (wallsMode === "portal") {
      if (nextX < 0) nextX = cols - 1;
      else if (nextX >= cols) nextX = 0;
      if (nextY < 0) nextY = rows - 1;
      else if (nextY >= rows) nextY = 0;
    } else if (nextX < 0 || nextX >= cols || nextY < 0 || nextY >= rows) {
      triggerGameOver("WALL IMPACT");
      return;
    }

    const willEat = nextX === food.x && nextY === food.y;
    const bodyToCheck = willEat ? snake : snake.slice(0, -1);
    const hitSelf = bodyToCheck.some((seg) => seg.x === nextX && seg.y === nextY);

    if (hitSelf) {
      triggerGameOver("SELF COLLISION");
      return;
    }

    const nextHead = { x: nextX, y: nextY };
    snake.unshift(nextHead);

    if (willEat) {
      if (lastEatTime > 0 && now - lastEatTime <= COMBO_WINDOW_MS) {
        combo = Math.min(5, combo + 1);
      } else {
        combo = 1;
      }
      lastEatTime = now;

      const gained = 10 * combo;
      score += gained;
      scoreEl.textContent = String(score);
      snakeLengthEl.textContent = String(snake.length);
      bumpMetric(scoreEl.closest(".metric-card"));

      if (combo > 1) {
        comboBadge.textContent = `×${combo}`;
        comboBadge.hidden = false;
      } else {
        comboBadge.hidden = true;
      }

      if (score > highScore) {
        highScore = score;
        beatRecordThisRun = true;
        highScoreEl.textContent = String(highScore);
        localStorage.setItem("highScore", String(highScore));
        bumpMetric(highScoreEl.closest(".metric-card"));
      }

      sfx.eat(combo);
      spawnBurst(food.x, food.y, palette.food, 16);
      food = spawnFood();
    } else {
      snake.pop();
      if (combo > 1 && lastEatTime > 0 && now - lastEatTime > COMBO_WINDOW_MS) {
        combo = 1;
        comboBadge.hidden = true;
      }
    }
  }

  // Rendering Pipeline (60fps Interpolated Canvas)
  function cellCenter(gridX, gridY) {
    return {
      x: offsetX + (gridX + 0.5) * cellSize,
      y: offsetY + (gridY + 0.5) * cellSize,
    };
  }

  function getInterpolatedPoints(alpha) {
    const t = reducedMotionQuery.matches ? 1 : alpha;
    const pts = [];

    for (let i = 0; i < snake.length; i++) {
      const curr = snake[i];
      const prev = prevSnake[Math.min(i, prevSnake.length - 1)] || curr;
      const dx = curr.x - prev.x;
      const dy = curr.y - prev.y;

      // Avoid interpolating across the whole board on portal wrap
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        pts.push(cellCenter(curr.x, curr.y));
      } else {
        pts.push(cellCenter(prev.x + dx * t, prev.y + dy * t));
      }
    }
    return pts;
  }

  function drawGridDots(headCenter, foodCenter) {
    const influenceRadius = cellSize * 4.2;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const cx = offsetX + (x + 0.5) * cellSize;
        const cy = offsetY + (y + 0.5) * cellSize;

        const distHead = Math.hypot(cx - headCenter.x, cy - headCenter.y);
        const distFood = Math.hypot(cx - foodCenter.x, cy - foodCenter.y);

        let radius = 1.15;
        let alpha = 0.22;

        if (distHead < influenceRadius) {
          const factor = 1 - distHead / influenceRadius;
          radius += factor * 1.4;
          alpha += factor * 0.42;
        }
        if (distFood < influenceRadius * 0.85) {
          const factor = 1 - distFood / (influenceRadius * 0.85);
          radius += factor * 1.0;
          alpha += factor * 0.3;
        }

        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fillStyle = palette.gridDot;
        ctx.globalAlpha = Math.min(0.85, alpha);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawFood(foodCenter, now) {
    const pulse = reducedMotionQuery.matches ? 0 : Math.sin(now * 0.0055) * 0.16;
    const baseRadius = cellSize * 0.31;

    // Outer ambient halo
    const halo = ctx.createRadialGradient(
      foodCenter.x,
      foodCenter.y,
      baseRadius * 0.2,
      foodCenter.x,
      foodCenter.y,
      cellSize * (0.95 + pulse * 0.6)
    );
    halo.addColorStop(0, palette.food);
    halo.addColorStop(0.45, `${palette.food}44`);
    halo.addColorStop(1, "transparent");

    ctx.beginPath();
    ctx.arc(foodCenter.x, foodCenter.y, cellSize * (0.95 + pulse * 0.6), 0, Math.PI * 2);
    ctx.fillStyle = halo;
    ctx.fill();

    // Orbit ring
    ctx.beginPath();
    ctx.arc(foodCenter.x, foodCenter.y, baseRadius * (1.35 + pulse * 0.5), 0, Math.PI * 2);
    ctx.strokeStyle = palette.food;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Core orb
    ctx.beginPath();
    ctx.arc(foodCenter.x, foodCenter.y, baseRadius * (1 + pulse * 0.15), 0, Math.PI * 2);
    ctx.fillStyle = palette.food;
    ctx.fill();

    // Specular highlight
    ctx.beginPath();
    ctx.arc(
      foodCenter.x - baseRadius * 0.28,
      foodCenter.y - baseRadius * 0.28,
      baseRadius * 0.28,
      0,
      Math.PI * 2
    );
    ctx.fillStyle = "#ffffff";
    ctx.globalAlpha = 0.72;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawSnakeRibbon(points, foodCenter) {
    if (points.length === 0) return;

    const head = points[0];
    const tail = points[points.length - 1];
    const bodyWidth = cellSize * 0.66;

    // Split into continuous segments (in case of portal wrap jump)
    const chains = [];
    let currentChain = [points[0]];
    const wrapThreshold = cellSize * 1.85;

    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const curr = points[i];
      if (Math.hypot(curr.x - prev.x, curr.y - prev.y) > wrapThreshold) {
        chains.push(currentChain);
        currentChain = [curr];
      } else {
        currentChain.push(curr);
      }
    }
    chains.push(currentChain);

    const gradient = ctx.createLinearGradient(head.x, head.y, tail.x, tail.y);
    gradient.addColorStop(0, palette.primary);
    gradient.addColorStop(1, palette.secondary);

    // Subtle soft glow under the ribbon
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowColor = palette.primary;
    ctx.shadowBlur = 16;

    for (const chain of chains) {
      if (chain.length < 2) {
        ctx.beginPath();
        ctx.arc(chain[0].x, chain[0].y, bodyWidth * 0.5, 0, Math.PI * 2);
        ctx.fillStyle = gradient;
        ctx.fill();
        continue;
      }

      ctx.beginPath();
      ctx.moveTo(chain[0].x, chain[0].y);
      for (let i = 1; i < chain.length - 1; i++) {
        const midX = (chain[i].x + chain[i + 1].x) * 0.5;
        const midY = (chain[i].y + chain[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(chain[i].x, chain[i].y, midX, midY);
      }
      ctx.lineTo(chain[chain.length - 1].x, chain[chain.length - 1].y);

      ctx.strokeStyle = gradient;
      ctx.lineWidth = bodyWidth;
      ctx.stroke();
    }
    ctx.restore();

    // Inner luminous spine highlights on body nodes
    for (let i = points.length - 1; i >= 1; i--) {
      const ratio = 1 - i / points.length;
      const nodeRadius = Math.max(2, cellSize * 0.14 * (0.45 + ratio * 0.65));
      ctx.beginPath();
      ctx.arc(points[i].x, points[i].y, nodeRadius, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.globalAlpha = 0.12 + ratio * 0.2;
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Expressive Head Cap + Eyes tracking food
    const headRadius = bodyWidth * 0.56;
    ctx.beginPath();
    ctx.arc(head.x, head.y, headRadius, 0, Math.PI * 2);
    ctx.fillStyle = palette.primary;
    ctx.fill();

    const dirVec = DIR_VECTOR[direction];
    const perpX = -dirVec.y;
    const perpY = dirVec.x;

    // Subtle gaze toward food
    const toFoodAngle = Math.atan2(foodCenter.y - head.y, foodCenter.x - head.x);
    const gazeX = Math.cos(toFoodAngle) * (cellSize * 0.035);
    const gazeY = Math.sin(toFoodAngle) * (cellSize * 0.035);

    const eyeForward = headRadius * 0.34;
    const eyeSpread = headRadius * 0.44;
    const eyeRadius = Math.max(2.2, cellSize * 0.095);

    [-1, 1].forEach((side) => {
      const ex = head.x + dirVec.x * eyeForward + perpX * eyeSpread * side;
      const ey = head.y + dirVec.y * eyeForward + perpY * eyeSpread * side;

      ctx.beginPath();
      ctx.arc(ex, ey, eyeRadius, 0, Math.PI * 2);
      ctx.fillStyle = "#061014";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(ex + gazeX, ey + gazeY, eyeRadius * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
    });
  }

  function updateAndDrawEffects() {
    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i];
      r.radius += (r.maxRadius - r.radius) * 0.14;
      r.alpha -= 0.03;
      if (r.alpha <= 0) {
        ripples.splice(i, 1);
        continue;
      }
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = r.alpha;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.95;
      p.vy *= 0.95;
      p.alpha -= p.decay;
      if (p.alpha <= 0) {
        particles.splice(i, 1);
        continue;
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = p.alpha;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function renderFrame(now) {
    requestAnimationFrame(renderFrame);

    if (gameState === "playing") {
      const dt = Math.min(100, now - lastFrameTime);
      elapsedMs += dt;
      timeEl.textContent = formatTime(elapsedMs);

      const tickMs = getTickDuration();
      while (now - lastTickTime >= tickMs && gameState === "playing") {
        lastTickTime += tickMs;
        stepGame(now);
      }
    }
    lastFrameTime = now;

    // Clear board
    ctx.clearRect(0, 0, canvasWidth, canvasHeight);

    const tickMs = getTickDuration();
    const alpha =
      gameState === "playing" ? Math.min(1, Math.max(0, (now - lastTickTime) / tickMs)) : 1;

    const points = getInterpolatedPoints(alpha);
    const foodCenter = cellCenter(food.x, food.y);
    const headCenter = points[0] || foodCenter;

    drawGridDots(headCenter, foodCenter);
    drawFood(foodCenter, now);
    drawSnakeRibbon(points, foodCenter);
    updateAndDrawEffects();
  }

  // Event Listeners
  themeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      applyTheme(btn.dataset.themeChoice);
    });
  });

  speedButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      speedKey = btn.dataset.speed;
      localStorage.setItem("serpentSpeed", speedKey);
      updateConfigUI();
    });
  });

  wallButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      wallsMode = btn.dataset.walls;
      localStorage.setItem("serpentWalls", wallsMode);
      updateConfigUI();
    });
  });

  soundToggleButton.addEventListener("click", () => {
    isMuted = !isMuted;
    localStorage.setItem("serpentMuted", String(isMuted));
    updateSoundUI();
  });

  pauseToggleButton.addEventListener("click", togglePause);
  startButton.addEventListener("click", startSession);
  restartButton.addEventListener("click", startSession);
  resumeButton.addEventListener("click", togglePause);
  pauseRestartButton.addEventListener("click", startSession);
  configureButton.addEventListener("click", () => {
    initDemoEntities();
    setGameState("idle");
  });

  // Keyboard Controls
  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();

    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
      // Allow space/enter on focused buttons when modal is open, otherwise prevent page scroll
      if (gameState === "playing" || key !== " ") {
        event.preventDefault();
      }
    }

    if (key === "m") {
      isMuted = !isMuted;
      localStorage.setItem("serpentMuted", String(isMuted));
      updateSoundUI();
      return;
    }

    if (key === "p" || (key === " " && (gameState === "playing" || gameState === "paused"))) {
      event.preventDefault();
      togglePause();
      return;
    }

    if ((key === "enter" || key === " ") && (gameState === "idle" || gameState === "gameover")) {
      if (document.activeElement && document.activeElement.tagName === "BUTTON") {
        // Let native button activation handle Enter/Space on focused controls except canvas/body
        return;
      }
      event.preventDefault();
      startSession();
      return;
    }

    if (key === "arrowup" || key === "w") {
      queueDirection("up");
    } else if (key === "arrowright" || key === "d") {
      queueDirection("right");
    } else if (key === "arrowdown" || key === "s") {
      queueDirection("down");
    } else if (key === "arrowleft" || key === "a") {
      queueDirection("left");
    }
  });

  // Touch D-Pad Controls
  dpadButtons.forEach((btn) => {
    btn.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      queueDirection(btn.dataset.dir);
    });
  });

  // Swipe Gestures on Arena
  let touchStartX = 0;
  let touchStartY = 0;

  boardFrame.addEventListener(
    "touchstart",
    (event) => {
      if (event.touches.length !== 1) return;
      touchStartX = event.touches[0].clientX;
      touchStartY = event.touches[0].clientY;
    },
    { passive: true }
  );

  boardFrame.addEventListener(
    "touchmove",
    (event) => {
      if (gameState !== "playing" || event.touches.length !== 1) return;
      const dx = event.touches[0].clientX - touchStartX;
      const dy = event.touches[0].clientY - touchStartY;
      const threshold = 24;

      if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) return;

      if (Math.abs(dx) > Math.abs(dy)) {
        queueDirection(dx > 0 ? "right" : "left");
      } else {
        queueDirection(dy > 0 ? "down" : "up");
      }
      touchStartX = event.touches[0].clientX;
      touchStartY = event.touches[0].clientY;
    },
    { passive: true }
  );

  // Auto-pause if user switches browser tab while playing
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && gameState === "playing") {
      setGameState("paused");
    }
  });

  // Initialization
  highScoreEl.textContent = String(highScore);
  applyTheme(activeTheme);
  updateConfigUI();
  updateSoundUI();
  setGameState("idle");

  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(() => resizeCanvas());
    ro.observe(boardFrame);
  }
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();

  lastFrameTime = performance.now();
  lastTickTime = lastFrameTime;
  requestAnimationFrame(renderFrame);
})();
