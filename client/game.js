/**
 * Klacks.js - A Klax Clone
 * Ported from the 2009 C/Allegro game "FK" by Damian Yerrick.
 * JavaScript port started in 2025.
 */

import { ACTIONS, MENU_MAP, MAIN_MENU, PAUSE_MENU, GAMEPLAY_SCREEN } from './ui.js';
import { addPoints, lineCheck, lineClear } from './linecheck.js';
import {
  ATTR_MARKED,
  BIN_HEIGHT,
  BIN_TOTAL_HT,
  BIN_WIDTH,
  EVERY_NTH_FRAME,
  FKGOAL_MARATHON,
  FKGOAL_TILES,
  FRETS_PER_SECOND, KEY_REPEAT_DELAY, LINE_CLEAR_FLICKER,
  LIP_OFFSET,
  N_COLORS,
  N_COLORS_DEFAULT,
  N_INITIAL_LIVES,
  N_LANES,
  PADDLE_HEIGHT,
  PADDLE_STACK_HEIGHT,
  PADDLE_WIDTH,
  SIMULATION_HZ,
  SIMULATION_TIMESTEP,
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
import { LocalBroker, NetBroker } from './broker.js';
import sound from './audio.js';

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
function top(arr) { return arr[arr.length - 1]; }

// --- Game State & Input ---
class BoardState {
  constructor(config) {
    this.reset(config);
  }

  getConfig() {
    return {
      seed: this.seed,
      lives: this.lives,
      density: this.density,
      nColors: this.nColors,
      goalType: this.goalType,
      goalTarget: this.goalTarget,
    };
  }

  pseudoRand() {
    this.seed = (this.seed * 2147001325 + 715136305) | 0;
    return (this.seed >>> 17) & 0x7FFF;
  }

  initGenerateTile() {
    for (let i = 0; i < this.nColors; ++i) this.history[i] = i;
  }

  generateTile() {
    const r = this.pseudoRand();
    let nextX = (r >> 2) % N_LANES;
    const nextDepth = r & 0x03;

    if (nextX === this.trackTileX[TRACK_DEPTH - 1]) nextX = N_LANES - 1;

    const nextColor = this.history[nextDepth];
    for (let i = nextDepth; i < this.nColors - 1; ++i) {
      this.history[i] = this.history[i + 1];
    }
    this.history[this.nColors - 1] = nextColor;

    this.trackTileColor[TRACK_DEPTH - 1] = nextColor + 1;
    this.trackTileX[TRACK_DEPTH - 1] = nextX;
  }

  reset(config = {}) {
    this.seed = config.seed ?? Date.now();
    this.lives = config.lives ?? N_INITIAL_LIVES;
    this.density = config.density ?? 12;
    this.nColors = config.nColors ?? N_COLORS_DEFAULT;
    this.goalType = config.goalType ?? FKGOAL_MARATHON;
    this.goalTarget = config.goalTarget ?? 0;

    this.tick = 0;
    this.progress = 0;
    this.densityCounter = 255;
    this.history = Array(this.nColors + 1).fill(0);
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
    this.initGenerateTile();
  }
}

class InputHandler {
  constructor() {
    this.keys = new Set();
    this.lastKeys = new Set();
    this.newKeys = new Set();
    this.dasDir = null;
    this.dasCharge = 0;
    this.dasKeys = new Set();
  }

  send(event) {
    const { type, action } = event;
    if (type === 'keydown') {
      this.keys.add(action);
    } else if (type === 'keyup') {
      this.keys.delete(action);
    }
  }

  update() {
    this.newKeys.clear();
    for (const key of this.keys) {
      if (!this.lastKeys.has(key)) this.newKeys.add(key);
    }
    this.lastKeys = new Set(this.keys);
    this.dasKeys = new Set(this.newKeys);

    if (this.newKeys.has(LEFT)) { this.dasDir = LEFT; this.dasCharge = 0; }
    else if (this.newKeys.has(RIGHT)) { this.dasDir = RIGHT; this.dasCharge = 0; }

    if (this.keys.has(this.dasDir)) {
      this.dasCharge++;
      if (this.dasCharge >= SIMULATION_HZ * KEY_REPEAT_DELAY && this.dasCharge % 4 === 0) this.dasKeys.add(this.dasDir);
    } else {
      this.dasDir = null;
    }
  }
}

// --- The Main Game Class ---
class Game {
  constructor(canvasId) {
    const canvas = document.getElementById(canvasId);
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.xcenter = Math.floor(canvas.width / 2);
    // this.menuState = { current: MENU_MAP[MAIN_MENU], previous: [], selectedIdx: 0 };
    this.screenStack = [{ menu: MENU_MAP[MAIN_MENU], selectedIdx: 0 }];
    this.playerId = `player_${Math.random().toString(32).slice(2,6)}`;
    this.ticks = 0;

    /**
     * @type {BoardState}
     */
    this.localBoard = new BoardState();
    this.input = new InputHandler(this.playerId);
    this.lastTimeMs = 0;
    this.accumulator = 0;
    this.gameLoop = this.gameLoop.bind(this);

    this.role = null;
    this.broker = null;
    this.remoteBoards = new Map();
    this.inputBuffers = new Map();
    this.remoteInputs = new Map();
    this.isSessionHost = false;

    this.setupPalettes();
    this.createTileSprites();
    this.attachKeyHandlers();

    window.addEventListener('beforeunload', () => {
      if (this.broker) {
        this.broker.send({
          type: 'disconnect',
          playerId: this.playerId,
        });
      }
    });

    window.addEventListener('blur', () => {
      sound.volumeAll = 0.05;
    });

    window.addEventListener('focus', () => {
      sound.volumeAll = 1.0;
    });
  }

  attachKeyHandlers() {
    const keyHandler = (e) => {
      if (e.repeat) return;
      const action = KEY_MAP[e.code];
      if (!action) return;

      e.preventDefault();

      const event = {
        type: e.type,
        action: action,
      };

      this.input.send(event);

      if (this.broker) {
        this.broker.send({
          type: 'input',
          playerId: this.playerId,
          tick: this.localBoard.tick,
          event: event,
        });
      }
    };

    window.addEventListener('keydown', keyHandler);
    window.addEventListener('keyup', keyHandler);
  }

  start() {
    console.log("Klacks.js Initialized. Starting game loop.");

    const urlParams = new URLSearchParams(window.location.search);
    const role = urlParams.get('role');
    this.broker = new NetBroker('klacks-message');
    this.input.broker = this.broker;

    this.broker.onmessage = (data) => {
      if (data.playerId === this.playerId) return; // Ignore our own messages

      switch (data.type) {
        case 'init':
          // A host has started a game. Join it.
          console.log(`Joining game hosted by ${data.playerId}`);
          this.remoteBoards.delete(data.playerId);
          if (!this.remoteBoards.has(data.playerId)) {
            // Delayed start to absorb network jitter.
            // Input events will be queued in the buffer.
            // Remote board starts running from tick=0 immediately when it is added.
            setTimeout(() =>
                this.remoteBoards.set(data.playerId, new BoardState(data.payload))
              , 200);
            this.inputBuffers.set(data.playerId, []);
            this.remoteInputs.set(data.playerId, new InputHandler());
          }
          this.startNewGame(data.payload);

          // Announce our presence to everyone (including the host)
          this.broker.send({ playerId: this.playerId, type: 'announce' });
          break;

        case 'announce':
          // A new player has joined. Create a remote board for them.
          console.log(`Player ${data.playerId} announced their presence.`);
          this.remoteBoards.delete(data.playerId);
          if (!this.remoteBoards.has(data.playerId)) {
            setTimeout(() =>
                this.remoteBoards.set(data.playerId, new BoardState(this.localBoard.getConfig()))
              , 200);
            this.inputBuffers.set(data.playerId, []);
            this.remoteInputs.set(data.playerId, new InputHandler());
          }
          break;

        case 'input':
          // Add the input event to the correct player's buffer
          const buffer = this.inputBuffers.get(data.playerId);
          if (buffer) {
            buffer.push(data);
          }
          break;

        case 'disconnect':
          // A player has disconnected. Remove their board and buffers.
          console.log(`Player ${data.playerId} has disconnected.`);
          this.remoteBoards.delete(data.playerId);
          this.inputBuffers.delete(data.playerId);
          this.remoteInputs.delete(data.playerId);
          break;
      }
    };

    if (role === 'host') {
      this.isSessionHost = true;
      console.log(`Running as SESSION HOST with ID ${this.playerId}`);
      // The user will start the game from the menu, which calls startNewGame()
    } else {
      console.log(`Running as CLIENT with ID ${this.playerId}`);
    }

    requestAnimationFrame(this.gameLoop);
  }

  startNewGame(config = {}) {
    console.log('Starting new game...');
    const board = this.localBoard;
    board.reset(config); // Reset the state with any provided config

    if (this.isSessionHost) {
      console.log('Host is broadcasting init message...');
      // If we are the host, notify clients that a new game has started
      this.broker.send({
        type: 'init',
        playerId: this.playerId,
        payload: {
          ...this.localBoard.getConfig(),
        }
      });
    }
  }

  advanceBoard(board, input, timestep) {
    board.tick++;

    this.shiftPaddle(board, input);
    if (input.newKeys.has(DROP)) this.dropTileInBin(board, input);
    if (input.newKeys.has(TOSS)) this.tossTileToTrack(board, input);
    if (board.needLineCheck) lineCheck(board);
    if (board.lineClearFreezeTime > 0) {
      board.lineClearFreezeTime -= timestep;
      if (board.lineClearFreezeTime <= 0) {
        board.lineClearFreezeTime = 0;
        lineClear(board);
      }
    } else {
      let speed = FRETS_PER_SECOND;
      if (input.keys.has(FASTER)) speed *= 4;
      this.tilesForwardTo(board, board.progress + speed * timestep);
    }
  }

  gameLoop(currentTimeMs) {
    // It's good practice to calculate deltaTime here
    const deltaTime = (this.lastTimeMs) ? (currentTimeMs - this.lastTimeMs) / 1000 : 0;
    this.lastTimeMs = currentTimeMs;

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
    this.localBoard.soundsToPlay.forEach(soundName => {
      sound.play(soundName);
    });
    this.localBoard.soundsToPlay.clear();

    requestAnimationFrame(this.gameLoop);
  }

  fixedUpdate(timestep) {
    this.ticks++;
    this.wildColor = (this.ticks >> 3) % N_COLORS_DEFAULT;

    this.input.update();
    const topScreen = top(this.screenStack);
    if (topScreen === GAMEPLAY_SCREEN && this.input.newKeys.has(ESCAPE)) {
      this.screenStack.push({ menu: MENU_MAP[PAUSE_MENU], selectedIdx: 0 });
      return;
    }

    if (topScreen !== GAMEPLAY_SCREEN) {
      this.handleMenuInput();
      // TODO: Early return only if single player
      return;
    }

    this.advanceBoard(this.localBoard, this.input, timestep);

    for (const [playerId, remoteBoard] of this.remoteBoards.entries()) {
      const buffer =      this.inputBuffers.get(playerId);
      const remoteInput = this.remoteInputs.get(playerId);
      const currentTick = this.remoteBoards.get(playerId).tick;
      this.applyBufferToInput(buffer, remoteInput, currentTick);

      remoteInput.update();
      this.advanceBoard(remoteBoard, remoteInput, timestep);
    }

    // Check for local player game over
    if (this.localBoard.lives <= 0) {
      console.log("Game Over! Final Score:", this.localBoard.score);
      this.startNewGame(); // Or switch to summary mode
    }
  }

  applyBufferToInput(buffer, input, currentTick) {
    while (buffer.length > 0) {
      const message = buffer[0];
      if (message.tick <= currentTick) {
        buffer.shift(); // Remove from buffer
        input.send(message.event);
      } else {
        break;
      }
    }
  }

  draw() {
    this.ctx.fillStyle = '#0000aa';
    this.ctx.clearRect(0, 0, this.ctx.canvas.width, this.ctx.canvas.height);

    if (top(this.screenStack) !== GAMEPLAY_SCREEN) {
      this.drawMenu();
    } else {
      this.drawStarfield();

      const boardsToDraw = [[this.playerId, this.localBoard], ...this.remoteBoards.entries()];
      let xPos = [0];
      if (boardsToDraw.length === 1) xPos = [0];
      if (boardsToDraw.length === 2) xPos = [-100, 100];
      if (boardsToDraw.length === 3) xPos = [0, -180, 180];
      // Create a simple horizontal layout
      boardsToDraw.forEach(([playerId, board], i) => {
        this.ctx.translate(xPos[i], 0);
        this.drawTrack();
        this.drawBin();
        this.drawTilesOnTrack(board);
        this.drawTilesInBin(board);
        this.drawPaddleAndTiles(board);
        this.drawHUD(board, playerId);
        this.ctx.translate(-xPos[i], 0);
      });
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
    this.ctx.fillStyle = '#111';
    this.ctx.fillRect(this.xcenter - TRACK_FRONT_WIDTH / 2 + 10, TRACK_FRONT_Y + 32, TRACK_FRONT_WIDTH - 20, 24);
    this.ctx.fillStyle = '#333';
    this.ctx.fillRect(this.xcenter - TRACK_FRONT_WIDTH / 2 + 10, TRACK_FRONT_Y + 55, TRACK_FRONT_WIDTH - 20, 2);
  }

  drawPaddleAndTiles(state) {
    const ctx = this.ctx;
    const paddleX = this.xcenter - TRACK_FRONT_WIDTH / 2 + state.paddleX * TILE_WIDTH + (TILE_WIDTH / 2) - (PADDLE_WIDTH / 2);
    const numTilesOnPaddle = this.countTilesOnPaddle(state);
    const paddleY = TRACK_FRONT_Y + TRACK_FRONT_HEIGHT + TILE_STACK_OFFSET * numTilesOnPaddle;

    ctx.fillStyle = '#cccccc'; ctx.fillRect(paddleX, paddleY, PADDLE_WIDTH, PADDLE_HEIGHT);
    ctx.fillStyle = '#999999'; ctx.fillRect(paddleX, paddleY + PADDLE_HEIGHT - 3, PADDLE_WIDTH, 3);

    let tileY = paddleY - TILE_BASE_HEIGHT;
    for (let y = numTilesOnPaddle - 1; y >= 0; y--) {
      let tileColor = state.paddleTileColors[y];
      if (tileColor === WILD_COLOR) tileColor = this.wildColor;
      const sprite = ASSETS.tileSprites[tileColor];
      if (sprite) ctx.drawImage(sprite, paddleX, tileY, TILE_WIDTH, TILE_BASE_HEIGHT);
      tileY -= TILE_STACK_OFFSET;
    }
  }

  drawTilesInBin(state) {
    const ctx = this.ctx;
    const dst_w = BIN_WIDTH / N_LANES, dst_h = TILE_BASE_HEIGHT;
    const floorY = TRACK_FRONT_Y + BIN_TOTAL_HT + LIP_OFFSET;

    for (let y = 0; y < BIN_HEIGHT; y++) {
      for (let x = 0; x < N_LANES; x++) {
        let tile = state.binTileColor[y][x];
        if (tile) {
          let tileColor = (tile & 0x0F);
          if (tile & ATTR_MARKED) tileColor = this.ticks & LINE_CLEAR_FLICKER ? tileColor : -1;
          else if (tileColor === WILD_COLOR) tileColor = this.wildColor;

          const sprite = ASSETS.tileSprites[tileColor];
          if (!sprite) continue;

          const dst_x = this.xcenter - (BIN_WIDTH / 2) + x / N_LANES * BIN_WIDTH;
          const dst_y = floorY - TILE_BASE_HEIGHT - (y * TILE_STACK_OFFSET);
          ctx.drawImage(sprite, dst_x, dst_y, dst_w, dst_h);
        }
      }
    }
  }

  drawTilesOnTrack(state) {
    const ctx = this.ctx;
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
      if (tileColor === WILD_COLOR) tileColor = this.wildColor;
      
      const sprite = ASSETS.tileSprites[tileColor];
      if (sprite) ctx.drawImage(sprite, tileLeftX, tileBottomY - tileHeight, tileWidth, tileHeight);
    }
  }

  drawHUD(state, playerId = null) {
    const xPos = 180;
    const lineHeight = 11; let y = 2;
    this.ctx.font = '10px monospace';
    this.ctx.textAlign = 'left';
    if (this.remoteBoards.size > 0) {
      this.ctx.fillStyle = '#f0a020';
      this.ctx.fillText(`${playerId} ${state === this.localBoard ? '(local)' : '(remote)'}`, xPos, lineHeight);
    }
    this.ctx.fillStyle = '#ffffff';
    this.ctx.fillText(`Score: ${state.score}`, xPos, lineHeight * y++);
    this.ctx.fillText(`Lives: ${state.lives}`, xPos, lineHeight * y++);
    this.ctx.fillText(`Chain: ${state.chain}`, xPos, lineHeight * y++);
    if (state.goalType !== FKGOAL_MARATHON) {
      this.ctx.fillText(`${state.goalTarget - state.goalCount} ${state.goalType} to go`, xPos, lineHeight * y++);
    }
    if (state.lineClearFreezeTime) {
      this.ctx.textAlign = 'center';
      this.ctx.fillStyle = '#ff0000';
      this.ctx.font = '16px monospace';
      this.ctx.fillText(`+${state.lastLCPoints}`, this.xcenter, TRACK_FRONT_Y + 50);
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
      let y = (star.y + this.ticks * star.z * 0.01) % this.ctx.canvas.height;
      this.ctx.fillStyle = star.color;
      this.ctx.fillRect(star.x, y, star.size, star.size);
    }
  }
  
  drawMenu() {
    const { menu, selectedIdx } = top(this.screenStack);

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
    this.ctx.strokeRect(menuLeft + 10 * Math.sin(this.ticks / 60), menuTop + 10 * Math.cos(this.ticks / 40), menuWidth, menuHeight);
    this.ctx.strokeStyle = '#a00';
    this.ctx.strokeRect(menuLeft, menuTop, menuWidth, menuHeight);
    this.ctx.fillStyle = '#fff';
    this.ctx.font = '22px Avenir';
    this.ctx.fillText(menu.title, menuLeft, menuTop - 8);
    this.ctx.font = '12px monospace';

    for (let i = 0; i < menuText.length; i++) {
      this.ctx.fillText(menuText[i], menuLeft + menuMargin, menuTop + menuMargin + (i + 1) * lineHeight - 1);
      if (i === selectedIdx) {
        this.ctx.fillStyle = '#f00';
        this.ctx.beginPath();
        this.ctx.arc(menuLeft + menuMargin - 9, menuTop + menuMargin + (i + 1) * lineHeight - 5, 3.5, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.fillStyle = '#fff';
      }
    }
  }

  handleAction(action, payload) {
    switch (action) {
      case ACTIONS.PUSH_SCREEN:
        this.screenStack.push({ menu: MENU_MAP[payload], selectedIdx: 0 });
        break;
      case ACTIONS.POP_SCREEN:
        if (this.screenStack.length > 1)
          this.screenStack.pop();
        break;
      case ACTIONS.RESTART_GAME:
        this.startNewGame(payload);
        this.screenStack = [GAMEPLAY_SCREEN];
        break;
      case ACTIONS.QUIT_TO_MAIN_MENU:
        this.screenStack = [{ menu: MENU_MAP[MAIN_MENU], selectedIdx: 0 }];
        break;
    }
  }

  handleMenuInput() {
    let screen = top(this.screenStack);
    const opts = screen.menu.options;
    if (this.input.newKeys.has(UP)) screen.selectedIdx = (screen.selectedIdx - 1 + opts.length) % opts.length;
    else if (this.input.newKeys.has(DOWN)) screen.selectedIdx = (screen.selectedIdx + 1) % opts.length;
    else if (this.input.newKeys.has(SELECT)) {
      const opt = opts[screen.selectedIdx];
      if (opt.action) this.handleAction(opt.action, opt.payload);
    } else if (this.input.newKeys.has(BACK)) {
      this.handleAction(ACTIONS.POP_SCREEN);
    }
  }

  /**
   * @param {BoardState} state
   * @param {InputHandler} input
   */
  shiftPaddle(state, input) {
    const oldPaddleX = state.paddleX;

    if (state.paddleX > 0 && input.dasKeys.has(LEFT)) state.paddleX--;
    if (state.paddleX < N_LANES - 1 && input.dasKeys.has(RIGHT)) state.paddleX++;
    // if (state.paddleX !== oldPaddleX) state.soundsToPlay.add('SHIFT');
  }
  
  countTilesOnPaddle(board) {
    let n = 0;
    for (; n < PADDLE_STACK_HEIGHT; n++) if (board.paddleTileColors[n] === 0) break;
    return n;
  }
  
  popTileFromPaddle(state) {
    const popped = state.paddleTileColors[0];
    if (!popped) return 0;
    for (let y = 0; y < PADDLE_STACK_HEIGHT - 1; y++) {
      state.paddleTileColors[y] = state.paddleTileColors[y + 1];
    }
    state.paddleTileColors[PADDLE_STACK_HEIGHT - 1] = 0;
    return popped;
  }

  dropTileInBin(state) {
    if (state.binTileColor[BIN_HEIGHT - 1][state.paddleX]) return;
    const popped = this.popTileFromPaddle(state);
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
  
  tossTileToTrack(state) {
    for (let z = TOSS_DEPTH; z < TRACK_DEPTH; z++) {
      if (state.trackTileColor[z] === 0) {
        const popped = this.popTileFromPaddle(state);
        if (popped) {
          state.trackTileColor[z] = popped;
          state.trackTileX[z] = state.paddleX;
          state.soundsToPlay.add('TOSS');
        }
        return;
      }
    }
  }

  tryCatching(state) {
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

  tilesForwardBy1(state) {
    if (state.trackTileColor[0]) {
      if (!this.tryCatching(state)) {
        state.lives--;
        if (state === this.localBoard)
          sound.play('MISS', { speed: 0.8 + Math.random() * 0.4 });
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

  tilesForwardTo(state, new_progress) {
    while (Math.floor(state.progress) < Math.floor(new_progress)) {
      this.tilesForwardBy1(state);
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
