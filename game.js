/**
 * Klacks.js - A Klax Clone
 * Ported from the 2009 C/Allegro game "FK" by Damian Yerrick.
 * JavaScript port started in 2025.
 */

import { ACTIONS, MENU_MAP, MAIN_MENU, PAUSE_MENU } from './ui.js';
import { addPoints, lineCheck, lineClear } from './linecheck.js';
import {
  ATTR_MARKED,
  BIN_HEIGHT,
  BIN_TOTAL_HT,
  BIN_WIDTH,
  EVERY_NTH_FRAME,
  FKGOAL_MARATHON,
  FKGOAL_TILES,
  FRETS_PER_SECOND,
  LIP_OFFSET,
  N_COLORS,
  N_COLORS_DEFAULT,
  N_INITIAL_LIVES,
  N_LANES,
  PADDLE_HEIGHT,
  PADDLE_STACK_HEIGHT,
  PADDLE_WIDTH, SIMULATION_TIMESTEP,
  TILE_BASE_HEIGHT,
  TILE_BASE_WIDTH,
  TILE_STACK_OFFSET,
  TILE_WIDTH,
  TOSS_DEPTH,
  TRACK_BACK_WIDTH,
  TRACK_DEPTH,
  TRACK_FRONT_HEIGHT,
  TRACK_FRONT_WIDTH,
  TRACK_FRONT_Y,
  TRACK_HEIGHT,
  WILD_COLOR
} from './constants.js';
import { LocalBroker } from './broker.js';

// --- Key Aliases & Constants ---
const LEFT = 'left';
const RIGHT = 'right';
const DROP = 'drop';
const TOSS = 'up';
const FASTER = 'down';
const PAUSE = 'pause';
const UP = 'up';
const DOWN = 'down';
const SELECT = 'select';
const BACK = 'escape';
const ESCAPE = 'escape';

const KEY_MAP = {
  ArrowLeft: LEFT, ArrowRight: RIGHT, ArrowDown: FASTER, ArrowUp: TOSS,
  Space: DROP, KeyP: PAUSE, Enter: SELECT, Escape: ESCAPE,
};

const PALETTES = { track: [], tile: [] };
const ASSETS = { tileSprites: [] };

const MODE = {
  PLAYING: 'playing',
  MENU: 'menu',
  SUMMARY: 'summary',
  HIGH_SCORES: 'high_scores',
};

// --- Utility Functions (Stateless Helpers) ---
function makecol(r, g, b) { return `rgb(${r}, ${g}, ${b})`; }
function lerp(a, b, t) { return a + (b - a) * t; }

// --- Game State & Input ---
class BoardState {
  constructor() {
    this.reset();
  }

  fkRand() {
    this.seed = (this.seed * 2147001325 + 715136305) | 0;
    return (this.seed >>> 17) & 0x7FFF;
  }

  initGenerateTile(nColors) {
    this.nColors = Math.min(nColors, N_COLORS + 1);
    for (let i = 0; i < this.nColors; ++i) this.history[i] = i;
  }

  generateTile() {
    const r = this.fkRand();
    let nextX = (r >> 2) & 0x03;
    const nextDepth = r & 0x03;

    if (nextX === this.trackTileX[TRACK_DEPTH - 1]) nextX = 4;

    const nextColor = this.history[nextDepth];
    for (let i = nextDepth; i < this.nColors - 1; ++i) {
      this.history[i] = this.history[i + 1];
    }
    this.history[this.nColors - 1] = nextColor;

    this.trackTileColor[TRACK_DEPTH - 1] = nextColor + 1;
    this.trackTileX[TRACK_DEPTH - 1] = nextX;
  }

  reset(config = {}) {
    this.seed = Date.now();
    this.density = 12;
    this.nColors = 0;
    this.lives = config.lives ?? N_INITIAL_LIVES;
    this.goalType = config.goalType ?? FKGOAL_MARATHON;
    this.goalTarget = config.goalTarget ?? 0;

    this.progress = 0;
    this.densityCounter = 255;
    this.history = Array(N_COLORS + 1).fill(0);
    this.paddleX = Math.floor(N_LANES / 2);
    this.paddleTileColors = new Array(PADDLE_STACK_HEIGHT).fill(0);
    this.trackTileX = new Array(TRACK_DEPTH).fill(0);
    this.trackTileColor = new Array(TRACK_DEPTH).fill(0);
    this.binTileColor = Array(BIN_HEIGHT).fill(0).map(() => new Array(N_LANES).fill(0));
    this.needLineCheck = false;
    this.lastlc = { horizontals: [0, 0, 0], verticals: [0, 0, 0], diagonals: [0, 0, 0] };
    this.goalCount = 0;
    this.chain = 0;
    this.score = 0;
    this.lastLCPoints = 0;
    this.soundsToPlay = new Set();
    this.lineClearFreezeTime = 0;
    this.ticks = 0;
    this.initGenerateTile(N_COLORS_DEFAULT);
  }
}

class InputHandler {
  constructor(broker) {
    this.broker = broker;
    this.keys = new Set();
    this.lastKeys = new Set();
    this.newKeys = new Set();
    this.dasDir = null;
    this.dasCharge = 0;

    window.addEventListener('keydown', (e) => {
      const action = KEY_MAP[e.code];
      if (action) {
        this.keys.add(action);
        e.preventDefault();

        if (this.broker) {
          this.broker.send({
            type: 'input',
            payload: {
              type: 'keydown',
              action: action,
              time: performance.now(),
            },
          });
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      const action = KEY_MAP[e.code];
      if (action) {
        this.keys.delete(action);

        if (this.broker) {
          this.broker.send({
            type: 'input',
            payload: {
              type: 'keyup',
              action: action,
              time: performance.now(),
            },
          });
        }
      }
    });
  }

  update() {
    this.newKeys.clear();
    for (const key of this.keys) {
      if (!this.lastKeys.has(key)) this.newKeys.add(key);
    }
    this.lastKeys = new Set(this.keys);
  }
}

// --- The Main Game Class ---
class Game {
  constructor(canvasId) {
    const canvas = document.getElementById(canvasId);
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.xcenter = Math.floor(canvas.width / 2);
    this.menuState = { current: MENU_MAP[MAIN_MENU], previous: [], selectedIdx: 0 };

    /**
     * @type {BoardState}
     */
    this.boardState = new BoardState();
    this.input = new InputHandler();

    this.setupPalettes();
    this.createTileSprites();

    this.lastTime = 0;
    this.accumulator = 0;
    this.gameLoop = this.gameLoop.bind(this);
    this.broker = null;
    this.isHost = false;
  }

  start() {
    console.log("Klacks.js Initialized. Starting game loop.");

    const urlParams = new URLSearchParams(window.location.search);
    const mode = urlParams.get('mode');

    if (mode === 'host') {
      this.isHost = true;
      this.broker = new LocalBroker('klax-game');
      console.log("Running as HOST. Open a new tab with '?mode=client' to connect.");
      // Send the initial state to any listening clients
      this.broker.send({ type: 'init', seed: this.boardState.seed, config: { lives: this.boardState.lives } });
    } else if (mode === 'client') {
      this.isHost = false;
      this.broker = new LocalBroker('klax-game');
      console.log("Running as CLIENT. Waiting for host data...");

      this.broker.onmessage = (data) => {
        // The client is just a replay machine. It only reacts to messages.
        switch (data.type) {
          case 'init':
            // Initialize the game state to be identical to the host's
            console.log('Received init data from host. Syncing state.');
            this.boardState = new BoardState(); // Create a fresh state
            this.boardState.seed = data.seed; // IMPORTANT: Sync the seed
            this.boardState.lives = data.config.lives;
            break;
          case 'input':
            // We received an input event from the host.
            // We would add this to our input buffer to be processed by our
            // "ghost" simulation in fixedUpdate.
            console.log('Received input:', data.payload);
            break;
        }
      };
    }

    this.lastTime = performance.now();
    this.gameLoop(this.lastTime);
  }

  gameLoop(currentTime) {
    // It's good practice to calculate deltaTime here
    const deltaTime = (this.lastTime) ? (currentTime - this.lastTime) / 1000 : 0;
    this.lastTime = currentTime;

    // Add the real time elapsed to our accumulator
    this.accumulator += deltaTime;

    // Process the accumulated time in fixed-step chunks
    while (this.accumulator >= SIMULATION_TIMESTEP) {
      // Call a new method for the deterministic update
      this.fixedUpdate(SIMULATION_TIMESTEP);

      // Decrease the accumulator by one chunk
      this.accumulator -= SIMULATION_TIMESTEP;
    }

    // The draw call is independent and can run as fast as possible
    this.draw();

    requestAnimationFrame(this.gameLoop);
  }



  fixedUpdate(deltaTime) {
    this.boardState.ticks++;
    this.input.update();

    if (this.menuState.current) {
      this.handleMenuInput();
      return;
    }

    if (this.input.newKeys.has(ESCAPE)) {
      this.menuState.current = MENU_MAP[PAUSE_MENU];
      return;
    }

    this.shiftPaddle();
    if (this.input.newKeys.has(DROP)) this.dropTileInBin();
    if (this.input.newKeys.has(TOSS)) this.tossTileToTrack();

    if (this.boardState.needLineCheck) {
      lineCheck(this.boardState);
    }

    if (this.boardState.lineClearFreezeTime > 0) {
      this.boardState.lineClearFreezeTime -= deltaTime;
      if (this.boardState.lineClearFreezeTime <= 0) {
        this.boardState.lineClearFreezeTime = 0;
        lineClear(this.boardState);
      }
    } else {
      let speed = FRETS_PER_SECOND;
      if (this.input.keys.has(FASTER)) speed *= 4;
      this.tilesForwardTo(this.boardState.progress + speed * deltaTime);
      
      if (this.boardState.lives === 0) {
        console.log("Game Over! Final Score:", this.boardState.score);
        this.boardState.reset();
      }
    }
  }

  draw() {
    this.ctx.fillStyle = '#0000aa';
    this.ctx.clearRect(0, 0, this.ctx.canvas.width, this.ctx.canvas.height);

    if (this.menuState.current) {
      this.drawMenu();
    } else {
      this.drawStarfield();
      this.drawTrack();
      this.drawBin();
      this.drawTilesOnTrack();
      this.drawTilesInBin();
      this.drawPaddleAndTiles();
      this.drawHUD();
    }
  }

  // --- Asset and Palette Setup ---
  setupPalettes() {
    const trackColors = [[0, 3, 0], [3, 0, 0], [3, 3, 0], [0, 1, 3], [3, 2, 0], [2, 2, 2], [1, 1, 1]];
    const trackBlacklevel = [96, 64, 24, 23, 22, 21, 16, 16];
    const trackGain = [50, 50, 50, 49, 48, 47, 40, 30];
    for (let fret = 0; fret < 7; ++fret) {
      PALETTES.track[fret] = [];
      for (let z = 0; z < 8; z++) {
        const r = trackBlacklevel[z] + trackGain[z] * trackColors[fret][0];
        const g = trackBlacklevel[z] + trackGain[z] * trackColors[fret][1];
        const b = trackBlacklevel[z] + trackGain[z] * trackColors[fret][2];
        PALETTES.track[fret][z] = makecol(r, g, b);
      }
    }

    const tileColors = [
      [0, 0, 0], [3, 0, 0], [3, 2, 0], [3, 3, 0], [0, 3, 0], [0, 1, 3],
      [2, 0, 3], [0, 3, 3], [3, 3, 3], [0, 2, 0], [2, 2, 2],
    ];
    const tileBlacklevel = [0, 0, 0, 0, 102];
    const tileGain = [17 * 2, 17 * 3, 17 * 4, 17 * 5, 17 * 3];
    for (let color = 0; color < N_COLORS; color++) {
      PALETTES.tile[color] = [];
      for (let z = 0; z < 5; ++z) {
        PALETTES.tile[color][z + 1] = makecol(
          (tileBlacklevel[z] + tileGain[z] * tileColors[color][0]),
          (tileBlacklevel[z] + tileGain[z] * tileColors[color][1]),
          (tileBlacklevel[z] + tileGain[z] * tileColors[color][2])
        );
      }
    }
  }

  createTileSprites() {
    const width = TILE_BASE_WIDTH, height = TILE_BASE_HEIGHT;
    const diff = height - TILE_STACK_OFFSET;
    for (let c = 0; c < N_COLORS; c++) {
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext('2d');
      const palette = PALETTES.tile[c];
      ctx.fillStyle = palette[4];
      ctx.fillRect(0, diff, width, TILE_STACK_OFFSET);
      const topFace = new Path2D();
      topFace.moveTo(0, diff); topFace.lineTo(width, diff);
      topFace.lineTo(width - diff, 0); topFace.lineTo(diff, 0);
      topFace.closePath();
      ctx.fillStyle = palette[2];
      ctx.fill(topFace);
      ctx.fillRect(0, height - 0.5, width, 1);
      ASSETS.tileSprites[c] = canvas;
    }
  }

  // --- Drawing Methods ---
  drawTrack() {
    const yBase = TRACK_FRONT_Y, yTop = yBase - TRACK_HEIGHT;
    const xBotLeft = this.xcenter - TRACK_FRONT_WIDTH / 2, xBotRight = this.xcenter + TRACK_FRONT_WIDTH / 2;
    const xTopLeft = this.xcenter - TRACK_BACK_WIDTH / 2, xTopRight = this.xcenter + TRACK_BACK_WIDTH / 2;
    
    this.ctx.fillStyle = PALETTES.track[5][3];
    const trackSurface = new Path2D();
    trackSurface.moveTo(xBotLeft, yBase); trackSurface.lineTo(xBotRight, yBase);
    trackSurface.lineTo(xTopRight, yTop); trackSurface.lineTo(xTopLeft, yTop);
    trackSurface.closePath();
    this.ctx.fill(trackSurface);

    this.ctx.fillStyle = PALETTES.track[5][1];
    const frets = 20;
    const vanishingHeight = (yBase - yTop) * TRACK_FRONT_WIDTH / (TRACK_FRONT_WIDTH - TRACK_BACK_WIDTH);
    const yZero = yBase - vanishingHeight;
    const distFront = yBase - yZero, distBack = yTop - yZero;
    for (let i = 0; i < frets; i++) {
      const depthT = i / (frets - 1);
      const reciprocalDist = lerp(1 / distFront, 1 / distBack, depthT);
      const y = yZero + (1 / reciprocalDist);
      const widthT = (y - yBase) / (yTop - yBase);
      const width = lerp(TRACK_FRONT_WIDTH, TRACK_BACK_WIDTH, widthT);
      this.ctx.fillRect(this.xcenter - width / 2, y, width, 1);
    }

    this.ctx.strokeStyle = PALETTES.track[5][1];
    this.ctx.lineWidth = 1;
    this.ctx.beginPath();
    for (let x = 1; x < N_LANES; ++x) {
      const laneX1 = lerp(xBotLeft, xBotRight, x / N_LANES);
      const laneX2 = lerp(xTopLeft, xTopRight, x / N_LANES);
      this.ctx.moveTo(laneX1, yBase); this.ctx.lineTo(laneX2, yTop);
    }
    this.ctx.stroke(); this.ctx.closePath();
  }

  drawBin() {
    const x1 = this.xcenter - TRACK_FRONT_WIDTH / 2;
    for (let y = 0; y < TRACK_FRONT_HEIGHT; ++y) {
      this.ctx.fillStyle = PALETTES.track[5][y % 8];
      this.ctx.fillRect(x1, TRACK_FRONT_Y + y, TRACK_FRONT_WIDTH, 1);
    }
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(this.xcenter - TRACK_FRONT_WIDTH / 2, TRACK_FRONT_Y + TRACK_FRONT_HEIGHT, TRACK_FRONT_WIDTH, BIN_TOTAL_HT - 81);
    this.ctx.fillStyle = '#222';
    this.ctx.fillRect(this.xcenter - BIN_WIDTH / 2, TRACK_FRONT_Y + BIN_TOTAL_HT - 80, BIN_WIDTH, 80);
    for (let y = 0; y < 8; ++y) {
      const sliverY = TRACK_FRONT_Y + BIN_TOTAL_HT + y * 3;
      this.ctx.fillStyle = PALETTES.track[5][7 - y];
      this.ctx.fillRect(this.xcenter - y * 2 - (2 + BIN_WIDTH / 2), sliverY, (BIN_WIDTH) + y * 4 + 4, 3);
    }
  }

  drawPaddleAndTiles() {
    const state = this.boardState, ctx = this.ctx;
    const paddleX = this.xcenter - TRACK_FRONT_WIDTH / 2 + state.paddleX * TILE_WIDTH + (TILE_WIDTH / 2) - (PADDLE_WIDTH / 2);
    const numTilesOnPaddle = this.countTilesOnPaddle();
    const paddleY = TRACK_FRONT_Y + TRACK_FRONT_HEIGHT + TILE_STACK_OFFSET * numTilesOnPaddle;

    ctx.fillStyle = '#cccccc'; ctx.fillRect(paddleX, paddleY, PADDLE_WIDTH, PADDLE_HEIGHT);
    ctx.fillStyle = '#999999'; ctx.fillRect(paddleX, paddleY + PADDLE_HEIGHT - 3, PADDLE_WIDTH, 3);

    let tileY = paddleY - TILE_BASE_HEIGHT;
    for (let y = numTilesOnPaddle - 1; y >= 0; y--) {
      let tileColor = state.paddleTileColors[y];
      if (tileColor === WILD_COLOR) tileColor = (state.ticks >> 3) % N_COLORS;
      const sprite = ASSETS.tileSprites[tileColor];
      if (sprite) ctx.drawImage(sprite, paddleX, tileY, TILE_WIDTH, TILE_BASE_HEIGHT);
      tileY -= TILE_STACK_OFFSET;
    }
  }

  drawTilesInBin() {
    const state = this.boardState, ctx = this.ctx;
    const dst_w = BIN_WIDTH / N_LANES, dst_h = TILE_BASE_HEIGHT;
    const floorY = TRACK_FRONT_Y + BIN_TOTAL_HT + LIP_OFFSET;
    
    for (let y = 0; y < BIN_HEIGHT; y++) {
      for (let x = 0; x < N_LANES; x++) {
        let tile = state.binTileColor[y][x];
        if (tile) {
          let tileColor = (tile & 0x0F);
          if (tile & ATTR_MARKED) tileColor = state.ticks & 0x04 ? tileColor : -1;
          else if (tileColor === WILD_COLOR) tileColor = (state.ticks >> 3) & 0x07;

          const sprite = ASSETS.tileSprites[tileColor];
          if (!sprite) continue;

          const dst_x = this.xcenter - (BIN_WIDTH / 2) + x / N_LANES * BIN_WIDTH;
          const dst_y = floorY - TILE_BASE_HEIGHT - (y * TILE_STACK_OFFSET);
          ctx.drawImage(sprite, dst_x, dst_y, dst_w, dst_h);
        }
      }
    }
  }

  drawTilesOnTrack() {
    const state = this.boardState, ctx = this.ctx;
    const yBase = TRACK_FRONT_Y, yTop = yBase - TRACK_HEIGHT;
    const xBotLeft = this.xcenter - TRACK_FRONT_WIDTH / 2, xTopLeft = this.xcenter - TRACK_BACK_WIDTH / 2;
    const vanishingHeight = (yBase - yTop) * TRACK_FRONT_WIDTH / (TRACK_FRONT_WIDTH - TRACK_BACK_WIDTH);
    const yZero = yBase - vanishingHeight;
    const distFront = yBase - yZero, distBack = yTop - yZero;

    const zOffset = 1.0 - (state.progress % 1.0);
    for (let z = TRACK_DEPTH - 1; z >= 0; --z) {
      if (state.trackTileColor[z] <= 0) continue;
      const tileZ = z + zOffset;
      if (tileZ >= TRACK_DEPTH) continue;

      const depthT = tileZ / TRACK_DEPTH;
      const reciprocalDist = lerp(1 / distFront, 1 / distBack, depthT);
      const tileBottomY = yZero + (1 / reciprocalDist);
      const widthT = (tileBottomY - yBase) / (yTop - yBase);
      const trackWidthAtY = lerp(TRACK_FRONT_WIDTH, TRACK_BACK_WIDTH, widthT);
      const tileWidth = trackWidthAtY / N_LANES;
      const scale = tileWidth / TILE_WIDTH;
      const tileHeight = TILE_BASE_HEIGHT * scale;
      const lane = state.trackTileX[z];
      const tileLeftX = lerp(xBotLeft, xTopLeft, widthT) + (lane * tileWidth);

      let tileColor = state.trackTileColor[z];
      if (tileColor === WILD_COLOR) tileColor = (state.ticks >> 3) % N_COLORS;
      
      const sprite = ASSETS.tileSprites[tileColor];
      if (sprite) ctx.drawImage(sprite, tileLeftX, tileBottomY - tileHeight, tileWidth, tileHeight);
    }
  }

  drawHUD() {
    const state = this.boardState;
    const lineHeight = 10; let y = 2;
    this.ctx.fillStyle = '#ffffff'; this.ctx.font = '10px monospace';
    this.ctx.textAlign = 'left';
    this.ctx.fillText(`Score: ${state.score}`, 10, lineHeight * y++);
    this.ctx.fillText(`Lives: ${state.lives}`, 10, lineHeight * y++);
    this.ctx.fillText(`Chain: ${state.chain}`, 10, lineHeight * y++);
    if (state.lineClearFreezeTime) {
      this.ctx.fillText(`${state.lastLCPoints} !`, 10, lineHeight * y++);
    }
    if (state.goalType !== FKGOAL_MARATHON) {
      this.ctx.fillText(`${state.goalTarget - state.goalCount} ${state.goalType} to go`, 10, lineHeight * y++);
    }
  }

  drawStarfield() {
    if (!this.drawStarfield.stars) {
      this.drawStarfield.stars = [];
      for (let i = 0; i < 80; i++) {
        this.drawStarfield.stars.push({
          x: Math.random() * this.ctx.canvas.width, y: Math.random() * this.ctx.canvas.height,
          z: 0.5 + Math.random() * 2.5, size: Math.random() > 0.85 ? 2 : 1,
          color: ['#fff', '#bbf', '#eef'][Math.floor(Math.random() * 3)],
        });
      }
    }
    for (const star of this.drawStarfield.stars) {
      let y = (star.y + this.boardState.ticks * star.z * 0.01) % this.ctx.canvas.height;
      this.ctx.fillStyle = star.color;
      this.ctx.fillRect(star.x, y, star.size, star.size);
    }
  }
  
  drawMenu() {
    const menuState = this.menuState;
    const menu = menuState.current;
    const menuText = menu.options.map(opt => opt.label);
    const canvas = this.ctx.canvas;

    const lineHeight = 12, menuMargin = 24;
    const menuHeight = menuText.length * lineHeight + menuMargin * 2;
    const menuWidth = canvas.width * 0.75;
    const menuLeft = (canvas.width - menuWidth) / 2;
    const menuTop = (canvas.height - menuHeight) / 2;

    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, canvas.width, canvas.height);
    this.ctx.lineWidth = 2;
    this.ctx.strokeStyle = '#500';
    this.ctx.strokeRect(menuLeft + 10 * Math.sin(this.boardState.ticks / 30), menuTop + 10 * Math.cos(this.boardState.ticks / 30), menuWidth, menuHeight);
    this.ctx.strokeStyle = '#a00';
    this.ctx.strokeRect(menuLeft, menuTop, menuWidth, menuHeight);
    this.ctx.fillStyle = '#fff';
    this.ctx.font = '22px Avenir';
    this.ctx.fillText(menu.title, menuLeft, menuTop - 8);
    this.ctx.font = '12px monospace';

    for (let i = 0; i < menuText.length; i++) {
      this.ctx.fillText(menuText[i], menuLeft + menuMargin, menuTop + menuMargin + (i + 1) * lineHeight - 1);
      if (i === menuState.selectedIdx) {
        this.ctx.fillStyle = '#f00';
        this.ctx.beginPath();
        this.ctx.arc(menuLeft + menuMargin - 9, menuTop + menuMargin + (i + 1) * lineHeight - 5, 3.5, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.fillStyle = '#fff';
      }
    }
  }

  handleAction(action, payload) {
    const menuState = this.menuState;
    switch (action) {
      case ACTIONS.OPEN_MENU:
        menuState.previous.push(menuState.current);
        menuState.current = MENU_MAP[payload];
        menuState.selectedIdx = 0;
        break;
      case ACTIONS.CLOSE_MENU:
        menuState.current = menuState.previous.pop() || null;
        menuState.selectedIdx = 0;
        break;
      case ACTIONS.RESTART_GAME:
        this.boardState.reset(payload);
        this.menuState.current = null;
        break;
    }
  }

  handleMenuInput() {
    const menuState = this.menuState;
    const opts = menuState.current.options;
    if (this.input.newKeys.has(UP)) menuState.selectedIdx = (menuState.selectedIdx - 1 + opts.length) % opts.length;
    else if (this.input.newKeys.has(DOWN)) menuState.selectedIdx = (menuState.selectedIdx + 1) % opts.length;
    else if (this.input.newKeys.has(SELECT)) {
      const opt = opts[menuState.selectedIdx];
      if (opt.action) this.handleAction(opt.action, opt.payload);
    } else if (this.input.newKeys.has(BACK)) {
      this.handleAction(ACTIONS.CLOSE_MENU);
    }
  }

  // --- Game Logic Methods ---
  shiftPaddle() {
    const state = this.boardState, input = this.input;
    const oldPaddleX = state.paddleX;
    let dasKeys = new Set(input.newKeys);

    if (input.newKeys.has(LEFT)) { input.dasDir = LEFT; input.dasCharge = 0; } 
    else if (input.newKeys.has(RIGHT)) { input.dasDir = RIGHT; input.dasCharge = 0; }

    if (input.keys.has(input.dasDir)) {
      input.dasCharge++;
      if (input.dasCharge >= 15 && input.dasCharge % 2 === 0) dasKeys.add(input.dasDir);
    } else {
      input.dasDir = null;
    }

    if (state.paddleX > 0 && dasKeys.has(LEFT)) state.paddleX--;
    if (state.paddleX < N_LANES - 1 && dasKeys.has(RIGHT)) state.paddleX++;
    if (state.paddleX !== oldPaddleX) state.soundsToPlay.add('SHIFT');
  }
  
  countTilesOnPaddle() {
    let n = 0;
    for (; n < PADDLE_STACK_HEIGHT; n++) if (this.boardState.paddleTileColors[n] === 0) break;
    return n;
  }
  
  popTileFromPaddle() {
    const state = this.boardState;
    const popped = state.paddleTileColors[0];
    if (!popped) return 0;
    for (let y = 0; y < PADDLE_STACK_HEIGHT - 1; y++) {
      state.paddleTileColors[y] = state.paddleTileColors[y + 1];
    }
    state.paddleTileColors[PADDLE_STACK_HEIGHT - 1] = 0;
    return popped;
  }

  dropTileInBin() {
    const state = this.boardState;
    if (state.binTileColor[BIN_HEIGHT - 1][state.paddleX]) return;
    const popped = this.popTileFromPaddle();
    if (!popped) return;
    for (let y = 0; y < BIN_HEIGHT; y++) {
      if (!state.binTileColor[y][state.paddleX]) {
        state.binTileColor[y][state.paddleX] = popped;
        state.soundsToPlay.add('DROP');
        if (state.lineClearFreezeTime === 0) state.needLineCheck = true;
        break;
      }
    }
  }
  
  tossTileToTrack() {
    const state = this.boardState;
    for (let z = TOSS_DEPTH; z < TRACK_DEPTH; z++) {
      if (state.trackTileColor[z] === 0) {
        const popped = this.popTileFromPaddle();
        if (popped) {
          state.trackTileColor[z] = popped;
          state.trackTileX[z] = state.paddleX;
          state.soundsToPlay.add('TOSS');
        }
        return;
      }
    }
  }

  tryCatching() {
    const state = this.boardState;
    if (state.trackTileX[0] !== state.paddleX) return false;
    if (state.paddleTileColors[PADDLE_STACK_HEIGHT - 1] !== 0) return false;

    for (let y = PADDLE_STACK_HEIGHT - 2; y >= 0; --y) {
      state.paddleTileColors[y + 1] = state.paddleTileColors[y];
    }
    state.paddleTileColors[0] = state.trackTileColor[0];

    addPoints(state, 5);
    if (state.goalType === FKGOAL_TILES) state.goalCount++;
    state.soundsToPlay.add('CATCH');
    return true;
  }

  tilesForwardBy1() {
    const state = this.boardState;
    if (state.trackTileColor[0]) {
      if (!this.tryCatching()) {
        state.lives--;
        state.soundsToPlay.add('MISS');
      }
    }

    for (let z = 0; z < TRACK_DEPTH - 1; ++z) {
      state.trackTileX[z] = state.trackTileX[z + 1];
      state.trackTileColor[z] = state.trackTileColor[z + 1];
    }

    const countup = state.density + state.densityCounter;
    if (countup >= 256) {
      state.densityCounter = countup - 256;
      if (state.density < 80) state.density++;
      state.generateTile();
    } else {
      state.densityCounter = countup;
      state.trackTileColor[TRACK_DEPTH - 1] = 0;
    }
  }

  tilesForwardTo(new_progress) {
    const state = this.boardState;
    while (Math.floor(state.progress) < Math.floor(new_progress)) {
      this.tilesForwardBy1();
      state.progress += 1.0;
    }
    state.progress = new_progress;
  }
}


// --- Application Entry Point ---
window.addEventListener('load', () => {
  const game = new Game('game-canvas');
  game.start();
});
