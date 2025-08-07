/**
 * simulator.js - Core Gameplay Mechanics for Klacks.js
 * Contains the game state representation (BoardState) and the functions
 * that govern the game's simulation logic.
 */

import { addPoints, lineCheck, lineClear } from './linecheck.js';
import {
  GOALS,
  FRETS_PER_SECOND,
  N_INITIAL_LIVES,
  N_LANES,
  PADDLE_STACK_HEIGHT,
  TOSS_DEPTH,
  N_COLORS_DEFAULT,
  TRACK_DEPTH,
  BIN_HEIGHT,
  PHASES,
} from './constants.js';
import { KEYS } from './input.js';

// --- Game State & Input ---
export class BoardState {
  constructor(config = {}) {
    this.config = config;
    this.reset();
  }

  getConfig() {
    return this.config;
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
    let nextLane = (r >> 2) % N_LANES;
    let nextColor;
    const nextDepth = r & 0x03;

    if (nextLane === this.trackTileLane[TRACK_DEPTH - 1]) nextLane = N_LANES - 1;

    if (this.queuedTiles.length > 0) {
      nextColor = this.queuedTiles.pop();
    } else {
      nextColor = this.history[nextDepth];
      for (let i = nextDepth; i < this.nColors - 1; ++i) {
        this.history[i] = this.history[i + 1];
      }
      this.history[this.nColors - 1] = nextColor;
    }

    this.trackTileColor[TRACK_DEPTH - 1] = nextColor + 1;
    this.trackTileLane[TRACK_DEPTH - 1] = nextLane;
  }

  isGoalReached() {
    if (this.goalType === GOALS.MARATHON) return false;
    if (this.needLineCheck) return false;
    if (this.lineClearFreezeTime > 0) return false;

    return this.goalCount >= this.goalTarget;
  }

  isPlaying() {
    return this.phase === PHASES.P2_PLAYING;
  }

  isEnded() {
    return this.phase === PHASES.P3_ENDED;
  }

  reset(config = this.config) {
    this.seed = config.seed ?? Date.now();
    this.lives = config.lives ?? N_INITIAL_LIVES;
    this.density = config.density ?? 12;
    this.nColors = config.nColors ?? N_COLORS_DEFAULT;
    this.goalType = config.goalType ?? GOALS.MARATHON;
    this.goalTarget = config.goalTarget ?? 0;

    this.phase = PHASES.P2_PLAYING;
    this.tick = 0;
    this.progress = 0;
    this.densityCounter = 255;
    this.history = Array(this.nColors + 1).fill(0);
    this.paddleX = Math.floor(N_LANES / 2);
    this.paddleTileColors = new Array(PADDLE_STACK_HEIGHT).fill(0);
    this.trackTileLane = new Array(TRACK_DEPTH).fill(0);
    this.trackTileColor = new Array(TRACK_DEPTH).fill(0);
    this.binTileColor = Array(BIN_HEIGHT).fill(0).map(() => new Array(N_LANES).fill(0));
    this.fallingTiles = Array.from({ length: N_LANES }, () => []);
    this.needLineCheck = false;
    this.lastlc = { horizontals: [0, 0, 0], verticals: [0, 0, 0], diagonals: [0, 0, 0] };
    this.goalCount = 0;
    this.chain = 0;
    this.bestChain = 0;
    this.bestChainScore = 0;
    this.score = 0;
    this.tiles = 0;
    this.linesH = 0;
    this.linesV = 0;
    this.linesD = 0;
    this.lastLCPoints = 0;
    this.soundsToPlay = new Set();
    this.lineClearFreezeTime = 0;
    this.initGenerateTile();
    this.queuedTiles = [];
    this.events = [];
  }
}

// --- Gameplay Mechanics (Bare Functions) ---

function shiftPaddle(state, input) {
  if (state.paddleX > 0 && input.dasKeys.has(KEYS.LEFT)) state.paddleX--;
  if (state.paddleX < N_LANES - 1 && input.dasKeys.has(KEYS.RIGHT)) state.paddleX++;
}

export function countTilesOnPaddle(board) {
  let n = 0;
  for (; n < PADDLE_STACK_HEIGHT; n++) if (board.paddleTileColors[n] === 0) break;
  return n;
}

function popTileFromPaddle(state) {
  const popped = state.paddleTileColors[0];
  if (!popped) return 0;
  for (let y = 0; y < PADDLE_STACK_HEIGHT - 1; y++) {
    state.paddleTileColors[y] = state.paddleTileColors[y + 1];
  }
  state.paddleTileColors[PADDLE_STACK_HEIGHT - 1] = 0;
  return popped;
}

function dropTileInBin(state) {
  if (state.binTileColor[BIN_HEIGHT - 1][state.paddleX]) return;
  const popped = popTileFromPaddle(state);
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

function tossTileToTrack(state) {
  for (let z = TOSS_DEPTH; z < TRACK_DEPTH; z++) {
    if (state.trackTileColor[z] === 0) {
      const popped = popTileFromPaddle(state);
      if (popped) {
        state.trackTileColor[z] = popped;
        state.trackTileLane[z] = state.paddleX;
        state.soundsToPlay.add('TOSS');
      }
      return;
    }
  }
}

function tryCatching(state) {
  if (state.trackTileLane[0] !== state.paddleX) {
    state.fallingTiles[state.trackTileLane[0]].unshift({
      color: state.trackTileColor[0],
      age: 0,
    });
    console.log('falling tiles', state.fallingTiles);
    return false;
  }
  // If we made it here, we know the tile is aligned with the paddle,
  // so we just check the paddle stack height.
  if (state.paddleTileColors[PADDLE_STACK_HEIGHT - 1] !== 0) return false;

  // TODO: this "bucket brigade" array shifting makes no sense in JavaScript
  for (let y = PADDLE_STACK_HEIGHT - 2; y >= 0; --y) {
    state.paddleTileColors[y + 1] = state.paddleTileColors[y];
  }
  state.paddleTileColors[0] = state.trackTileColor[0];

  addPoints(state, 5);
  if (state.goalType === GOALS.TILES) state.goalCount++;
  state.tiles++;
  state.soundsToPlay.add('CATCH');
  return true;
}

function tilesForwardBy1(state) {
  if (state.trackTileColor[0]) {
    if (!tryCatching(state)) {
      state.lives--;
      state.soundsToPlay.add('MISS');
    }
  }

  for (let z = 0; z < TRACK_DEPTH - 1; ++z) {
    state.trackTileLane[z] = state.trackTileLane[z + 1];
    state.trackTileColor[z] = state.trackTileColor[z + 1];
  }

  state.densityCounter += state.density;
  if (state.densityCounter >= 256) {
    state.densityCounter -= 256;
    // The density increases by 1 for every tile generated
    if (state.density < 80) state.density++;
    state.generateTile();
  } else {
    state.trackTileColor[TRACK_DEPTH - 1] = 0;
  }
}

function tilesForwardTo(state, new_progress) {
  while (Math.floor(state.progress) < Math.floor(new_progress)) {
    tilesForwardBy1(state);
    state.progress += 1.0;
  }
  state.progress = new_progress;
}

/**
 * The main entry point for advancing the game simulation by one step.
 * This function mutates the board object passed to it.
 * @param {BoardState} board The board state to advance.
 * @param {InputHandler} input The input state for this tick.
 * @param {number} timestep The duration of the simulation step.
 */
export function advanceBoard(board, input, timestep) {
  if (board.phase !== PHASES.P2_PLAYING) return;
  board.tick++;

  // Process non-input commands
  for (const command of input.commands) {
    if (command.type === 'FORFEIT') {
      board.lives = 0;
    } else if (command.type === 'POISON_TILE') {
      // Inject a black tile into the queuedTiles
      board.queuedTiles.push(9); // 10 is index of black tile
      board.soundsToPlay.add('POISON_TILE');
    }
  }
  input.commands = []; // Clear commands after processing

  shiftPaddle(board, input);
  if (input.newKeys.has(KEYS.DROP)) dropTileInBin(board);
  if (input.newKeys.has(KEYS.TOSS)) tossTileToTrack(board);
  if (board.needLineCheck) lineCheck(board);
  if (board.lineClearFreezeTime > 0) {
    board.lineClearFreezeTime -= timestep;
    if (board.lineClearFreezeTime <= 0) {
      board.lineClearFreezeTime = 0;
      lineClear(board);
    }
  } else {
    let speed = FRETS_PER_SECOND;
    if (input.keys.has(KEYS.FASTER)) speed *= 4;
    tilesForwardTo(board, board.progress + speed * timestep);
  }

  // Check for game over conditions
  if (board.lives <= 0 || board.isGoalReached()) {
    board.phase = PHASES.P3_ENDED;
  }
}
