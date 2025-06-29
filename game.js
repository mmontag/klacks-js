/**
 * Klacks.js - A Klax Clone
 * Ported from the 2009 C/Allegro game "FK" by Damian Yerrick.
 * JavaScript port started in 2025.
 */

import { ACTIONS, mainMenu, pauseMenu, settingsMenu } from './ui.js';

// --- Constants and Globals ---
const ATTR_MARKED = 0x10;
const EVERY_NTH_FRAME = 1;
const N_COLORS_DEFAULT = 6; // Debug mode, only 2 colors
const N_INITIAL_LIVES = 100; // Debug mode, start with 100 lives
const WILD_COLOR = N_COLORS_DEFAULT; // Last color is wild
const BIN_HEIGHT = 5;
const PADDLE_STACK_HEIGHT = 5;
const N_COLORS = 10; // 0-10, 11 colors including wild
const TILE_BASE_WIDTH = 32;
const TILE_BASE_HEIGHT = 12;
const TILE_STACK_OFFSET = 9;
const N_LANES = 5;
const TRACK_DEPTH = 20;
const TRACK_BACK_WIDTH = 64;
const TRACK_FRONT_WIDTH = 136;
const TRACK_FRONT_HEIGHT = 8;
const TRACK_HEIGHT = 80;
const TRACK_FRONT_Y = 144;
const TILE_WIDTH = TRACK_FRONT_WIDTH / N_LANES;
const BIN_TOTAL_HT = 96;
const BIN_WIDTH = 138;
const LIP_OFFSET = 12;
const PADDLE_HEIGHT = 10;
const PADDLE_WIDTH = TILE_WIDTH;
const TOSS_DEPTH = 8;

const FKGOAL_MARATHON = 0;
const FKGOAL_SECONDS = 1;
const FKGOAL_LINES = 2;
const FKGOAL_DIAGONALS = 3;
const FKGOAL_TILES = 4;
const FKGOAL_POINTS = 5;
const FKGOAL_HORIZONTALS = 6;
const FKGOAL_N_TYPES = 7;

// Key Aliases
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
  ArrowLeft: LEFT,
  ArrowRight: RIGHT,
  ArrowDown: FASTER,
  ArrowUp: TOSS,
  Space: DROP,
  KeyP: PAUSE,
  Enter: SELECT,
  Escape: ESCAPE,
}

const PALETTES = {
  track: [], // For the track background
  tile: [],  // For coloring the tiles
};

const ASSETS = {
  tileSprites: [], // Pre-rendered tile sprites for each color
};

let xcenter = 0; // Center X position for drawing

// --- Game State (from fk.h) ---
class GameState {
  constructor() {
    this.reset();
  }

  reset() {
    // randomizer state
    this.seed = Date.now();
    this.density = 12;
    this.densityCounter = 255;
    this.history = Array(N_COLORS + 1).fill(0); // LRU color history
    this.nColors = 0;
    // track state
    this.progress = 0; // Floating point version of FKFixed
    this.trackTileX = new Array(TRACK_DEPTH).fill(0);
    this.trackTileColor = new Array(TRACK_DEPTH).fill(0);
    // paddle state
    this.paddleX = Math.floor(N_LANES / 2);
    this.paddleTileColors = new Array(PADDLE_STACK_HEIGHT).fill(0);
    // bin state
    this.binTileColor = Array(BIN_HEIGHT).fill(0).map(() => new Array(N_LANES).fill(0));
    this.needLineCheck = false;
    this.lineClearFreezeTime = 0;
    this.lastlc = {
      horizontals: [0, 0, 0],
      verticals: [0, 0, 0],
      diagonals: [0, 0, 0],
    };
    // scoring
    this.chain = 0;
    this.lives = N_INITIAL_LIVES;
    this.waveSet = 0;
    this.wave = 0;
    this.goalType = FKGOAL_MARATHON;
    this.goalCount = 0;
    this.goalTarget = 0;
    this.score = 0;
    this.waveTime = 0;
    this.lastLCPoints = 0;
    this.soundsToPlay = new Set();
    this.ticks = 0;

    this.menuState = {
      current: mainMenu,
      previous: [], // Stack of previous menus
      selectedIdx: 0,
    };

    initGenerateTile(this, N_COLORS_DEFAULT);
  }
}

// --- Input Handler (replaces joyconfig.c) ---
class InputHandler {
  constructor() {
    this.keys = new Set();
    this.lastKeys = new Set();
    this.newKeys = new Set();
    this.keyMap = KEY_MAP;
    this.dasDir = null; // Direction for Delayed Auto Shift
    this.dasCharge = 0;

    window.addEventListener('keydown', (e) => {
      if (this.keyMap[e.code]) {
        this.keys.add(this.keyMap[e.code]);
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => {
      if (this.keyMap[e.code]) this.keys.delete(this.keyMap[e.code]);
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


// --- Drawing Functions (from drawing.c) ---
function makecol(r, g, b) {
  return `rgb(${r}, ${g}, ${b})`;
}

function setupPalettes() {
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
    [0, 0, 0],   // black - empty tile - not used
    [3, 0, 0],   // red
    [3, 2, 0],   // orange
    [3, 3, 0],   // yellow
    [0, 3, 0],   // green
    [0, 1, 3],   // blue
    [2, 0, 3],   // purple
    [0, 3, 3],   // cyan
    [3, 3, 3],   // white
    [0, 2, 0],   // dark green
    [2, 2, 2],   // gray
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

function createTileSprites() {
  const width = TILE_BASE_WIDTH;
  const height = TILE_BASE_HEIGHT;
  const diff = TILE_BASE_HEIGHT - TILE_STACK_OFFSET;
  for (let c = 0; c < N_COLORS; c++) {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    const palette = PALETTES.tile[c];
    ctx.fillStyle = palette[4];
    ctx.fillRect(0, diff, width, TILE_STACK_OFFSET);
    const topFace = new Path2D();
    topFace.moveTo(0, diff);
    topFace.lineTo(width, diff);
    topFace.lineTo(width - diff, 0);
    topFace.lineTo(diff, 0);
    topFace.closePath();
    ctx.fillStyle = palette[2];
    ctx.fill(topFace);
    ctx.fillRect(0, height - 0.5, width, 1);
    // ctx.fillStyle = palette[2];
    // const sideFace = new Path2D();
    // sideFace.moveTo(0, height); sideFace.lineTo(0, 4); sideFace.lineTo(4,0); sideFace.lineTo(4, height - 4); sideFace.closePath();
    // ctx.fill(sideFace);
    ASSETS.tileSprites[c] = canvas;
  }
}

function drawTrack(ctx) {
  ctx.fillStyle = PALETTES.track[5][3]; // Use a single color for the track
  const yBase = TRACK_FRONT_Y;
  const yTop = yBase - TRACK_HEIGHT;
  const xBotLeft = xcenter - TRACK_FRONT_WIDTH / 2;
  const xBotRight = xcenter + TRACK_FRONT_WIDTH / 2;
  const xTopLeft = xcenter - TRACK_BACK_WIDTH / 2;
  const xTopRight = xcenter + TRACK_BACK_WIDTH / 2;

  const trackSurface = new Path2D();
  trackSurface.moveTo(xBotLeft, yBase);
  trackSurface.lineTo(xBotRight, yBase);
  trackSurface.lineTo(xTopRight, yTop);
  trackSurface.lineTo(xTopLeft, yTop);
  trackSurface.closePath();
  ctx.fill(trackSurface);

  ctx.fillStyle = PALETTES.track[5][1];
  // Draw a fret for each unit of track depth, with one-point perspective
  const frets = 20;
  const vanishingHeight = (yBase - yTop) * TRACK_FRONT_WIDTH / (TRACK_FRONT_WIDTH - TRACK_BACK_WIDTH);
  const yZero = yBase - vanishingHeight;
  for (let i = 0; i < frets; i++) {
    // 2. Determine the fret's linear position in "depth" (from 0.0 to 1.0)
    const depthT = i / (frets - 1);

    // 3. The screen-space distances from the vanishing point to the front and back of the track
    const distFront = yBase - yZero;
    const distBack = yTop - yZero;

    // 4. Linearly interpolate the RECIPROCAL of the distance.
    const reciprocalDist = lerp(1 / distFront, 1 / distBack, depthT);

    // 5. Convert back to real distance and add the vanishing point Y to get the final coordinate.
    const y = yZero + (1 / reciprocalDist);

    // We can find how far 'y' is between yBase and yTop to lerp the width
    const widthT = (y - yBase) / (yTop - yBase);
    const width = lerp(TRACK_FRONT_WIDTH, TRACK_BACK_WIDTH, widthT);
    const x = xcenter - width / 2;

    // Draw the fret line
    ctx.fillRect(x, y, width, 1);
  }

  // Draw the lane lines
  ctx.strokeStyle = PALETTES.track[5][1]; // Use a lighter gray for the lines
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 1; x < N_LANES; ++x) {
    const laneX1 = lerp(xBotLeft, xBotRight, x / N_LANES);
    const laneX2 = lerp(xTopLeft, xTopRight, x / N_LANES);
    ctx.moveTo(laneX1, yBase);
    ctx.lineTo(laneX2, yTop);
  }
  ctx.stroke();
  ctx.closePath();
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Port of fkDrawBin
function drawBin(ctx, lefty = false) {

  const x1 = xcenter - TRACK_FRONT_WIDTH / 2;
  // Draw the front of the track lanes (colored)
  // const x2 = xcenter + TRACK_FRONT_WIDTH / 2;
  // for (let x = 0; x < N_TRACKS; ++x) {
  //   const l = Math.floor(x1 + (x2 - x1) * x / N_TRACKS);
  //   const r = Math.floor(x1 + (x2 - x1) * (x + 1) / N_TRACKS - 1);
  //   const fret = lefty ? (N_TRACKS - 1) - x : x;
  //   for (let y = 0; y < TRACK_FRONT_HEIGHT; ++y) {
  //     ctx.fillStyle = PALETTES.track[fret][y % 8];
  //     ctx.fillRect(l, TRACK_FRONT_Y + y, r - l + 1, 1);
  //   }
  // }

  for (let y = 0; y < TRACK_FRONT_HEIGHT; ++y) {
    ctx.fillStyle = PALETTES.track[5][y % 8];
    ctx.fillRect(x1, TRACK_FRONT_Y + y, TRACK_FRONT_WIDTH, 1);
  }

  // Draw the black area for indicators and bin
  ctx.fillStyle = '#000';
  ctx.fillRect(
    xcenter - TRACK_FRONT_WIDTH / 2, TRACK_FRONT_Y + TRACK_FRONT_HEIGHT,
    TRACK_FRONT_WIDTH, BIN_TOTAL_HT - 81
  );
  ctx.fillStyle = '#222';
  ctx.fillRect(
    xcenter - BIN_WIDTH / 2, TRACK_FRONT_Y + BIN_TOTAL_HT - 80,
    BIN_WIDTH, 80
  );

  // Draw the silver lip at the bottom
  for (let y = 0; y < 8; ++y) {
    const sliverY = TRACK_FRONT_Y + BIN_TOTAL_HT + y * 3;
    ctx.fillStyle = PALETTES.track[5][7 - y];
    ctx.fillRect(
      xcenter - y * 2 - (2 + BIN_WIDTH / 2), sliverY,
      (BIN_WIDTH) + y * 4 + 4, 3
    );
  }
}

function drawTileOnPaddle(ctx, tileColor, x, y) {
  // draws a tile on the paddle at the specified x, y position
  // if (tileColor < 0) return; // No tile to draw
  const sprite = ASSETS.tileSprites[tileColor];
  ctx.drawImage(sprite, x, y, TILE_WIDTH, TILE_BASE_HEIGHT);
}

function countTilesOnPaddle(state) {
  let n = 0;
  for (; n < PADDLE_STACK_HEIGHT; n++)
    if (state.paddleTileColors[n] === 0) break;
  return n;
}

function drawPaddle(ctx, x, y) {
  ctx.fillStyle = '#cccccc';
  ctx.fillRect(x, y, PADDLE_WIDTH, PADDLE_HEIGHT);
  ctx.fillStyle = '#999999';
  ctx.fillRect(x, y + PADDLE_HEIGHT - 3, PADDLE_WIDTH, 3);
}

function drawPaddleAndTiles(ctx, state) {
  const paddleX =
    xcenter - TRACK_FRONT_WIDTH / 2 +
    state.paddleX * TILE_WIDTH +
    (TILE_WIDTH / 2) - (PADDLE_WIDTH / 2);
  const numTilesOnPaddle = countTilesOnPaddle(state);
  const paddleY =
    TRACK_FRONT_Y + TRACK_FRONT_HEIGHT +
    TILE_STACK_OFFSET * numTilesOnPaddle;

  drawPaddle(ctx, paddleX, paddleY);

  let tileY = paddleY - TILE_BASE_HEIGHT;
  for (let y = numTilesOnPaddle - 1; y >= 0; y--) {
    // let tileColor = state.paddleTileColors[y] - 1; // Subtract 1 to get palette index
    let tileColor = state.paddleTileColors[y];
    if (tileColor === WILD_COLOR) {
      tileColor = (state.ticks >> 3) % N_COLORS;
    }

    drawTileOnPaddle(ctx, tileColor, paddleX, tileY);
    tileY -= TILE_STACK_OFFSET;
  }
}

function drawTilesInBin(ctx, state) {
  const dst_w = BIN_WIDTH / N_LANES;
  const dst_h = TILE_BASE_HEIGHT;

  for (let y = 0; y < BIN_HEIGHT; y++) {
    for (let x = 0; x < N_LANES; x++) {
      let tile = state.binTileColor[y][x]; // Get the encoded tile
      if (tile) {
        // let tileColor = (tile & 0x0F) - 1; // Subtract 1 to get palette index
        let tileColor = (tile & 0x0F); // Extract the color (1-15)

        if (tile & ATTR_MARKED) {
          tileColor = state.ticks & 0x04 ? tileColor : -1; // Flashing effect
        } else if (tileColor === WILD_COLOR) {
          tileColor = (state.ticks >> 3) & 0x07; // Color cycling effect
        }

        const sprite = ASSETS.tileSprites[tileColor];
        if (!sprite) continue;

        const dst_x =
          xcenter - (BIN_WIDTH / 2)
          + x / N_LANES * BIN_WIDTH;

        const floorY = TRACK_FRONT_Y + BIN_TOTAL_HT + LIP_OFFSET;
        const dst_y = floorY - TILE_BASE_HEIGHT - (y * TILE_STACK_OFFSET);

        ctx.drawImage(sprite, dst_x, dst_y, dst_w, dst_h);
      }
    }
  }
}

// NEW: Port of perspective drawing for tiles on the track
function drawTilesOnTrack(ctx, state) {
  const yBase = TRACK_FRONT_Y;
  const yTop = yBase - TRACK_HEIGHT;
  const xBotLeft = xcenter - TRACK_FRONT_WIDTH / 2;
  const xTopLeft = xcenter - TRACK_BACK_WIDTH / 2;

  // --- Pre-calculate perspective constants (same as in drawTrack) ---
  const vanishingHeight = (yBase - yTop) * TRACK_FRONT_WIDTH / (TRACK_FRONT_WIDTH - TRACK_BACK_WIDTH);
  const yZero = yBase - vanishingHeight;
  const distFront = yBase - yZero;
  const distBack = yTop - yZero;

  // --- Loop through tiles, from back to front ---
  const zOffset = 1.0 - (state.progress % 1.0);
  for (let z = TRACK_DEPTH - 1; z >= 0; --z) {
    if (state.trackTileColor[z] <= 0) continue;

    // The tile's continuous world Z position (higher Z is closer to player)
    const tileZ = z + zOffset;
    if (tileZ >= TRACK_DEPTH) continue; // Don't draw tiles beyond the front

    // ====================================================================
    // NEW UNIFIED PERSPECTIVE LOGIC
    // ====================================================================

    // 1. Convert tileZ (0=far, 20=near) to perspective depthT (1=far, 0=near)
    // We use (TRACK_DEPTH - tileZ) so that when tileZ is high (near), depthT is low (near).
    const depthT = tileZ / TRACK_DEPTH;

    // 2. Calculate the tile's base Y position, same as the frets
    const reciprocalDist = lerp(1 / distFront, 1 / distBack, depthT);
    const tileBottomY = yZero + (1 / reciprocalDist);

    // 3. Calculate the track width and lane width at this exact Y
    const widthT = (tileBottomY - yBase) / (yTop - yBase);
    const trackWidthAtY = lerp(TRACK_FRONT_WIDTH, TRACK_BACK_WIDTH, widthT);
    const tileWidth = trackWidthAtY / N_LANES;

    // 4. Calculate the tile's height based on the perspective scale
    // The scale is the ratio of the current tile width to its width at the front.
    const scale = tileWidth / TILE_WIDTH;
    const tileHeight = TILE_BASE_HEIGHT * scale;

    // 5. Calculate the tile's X position
    const lane = state.trackTileX[z];
    const trackLeftX = lerp(xBotLeft, xTopLeft, widthT);
    const tileLeftX = trackLeftX + (lane * tileWidth);

    // ====================================================================
    // END of new logic
    // ====================================================================

    // Get the sprite to draw
    let tileColor = state.trackTileColor[z];
    if (tileColor === WILD_COLOR) { // Assuming you have these constants
      tileColor = (state.ticks >> 3) % N_COLORS;
    }
    const sprite = ASSETS.tileSprites[tileColor];
    if (!sprite) continue;

    // Draw the image. The Y coordinate is the tile's *bottom*, so we subtract its height.
    ctx.drawImage(sprite, tileLeftX, tileBottomY - tileHeight, tileWidth, tileHeight);
  }
}

// --- Core Logic Functions (from track.c) ---
function fkSrand(state, value) {
  state.seed = value;
}

function fkRand(state) {
  state.seed = (state.seed * 2147001325 + 715136305) | 0; // Stay in 32-bit int
  return (state.seed >>> 17) & 0x7FFF;
}

// NEW: Port of init_generateTile
function initGenerateTile(state, nColors) {
  state.nColors = Math.min(nColors, N_COLORS + 1);
  for (let i = 0; i < state.nColors; ++i) {
    state.history[i] = i;
  }
  state.density = 12;
  state.densityCounter = 255;
}

// NEW: Port of generateTile
function generateTile(state) {
  const r = fkRand(state);
  let nextX = (r >> 2) & 0x03; // 0-3
  const nextDepth = r & 0x03; // 0-3

  if (nextX === state.trackTileX[TRACK_DEPTH - 1]) {
    console.log("Tile generated in same column, using orange column");
    nextX = 4;
  } // Use orange if same column

  // LRU color randomizer
  const nextColor = state.history[nextDepth];
  for (let i = nextDepth; i < state.nColors - 1; ++i) {
    state.history[i] = state.history[i + 1];
  }
  state.history[state.nColors - 1] = nextColor;

  console.log(`Generated tile: color=${nextColor}, x=${nextX}, depth=${nextDepth}`);

  state.trackTileColor[TRACK_DEPTH - 1] = nextColor + 1; // +1 because 0 is empty
  state.trackTileX[TRACK_DEPTH - 1] = nextX;
}

// --- FIX: Full port of shiftPaddle with DAS logic ---
function shiftPaddle(state, input) {
  const oldPaddleX = state.paddleX;
  let dasKeys = new Set(input.newKeys);

  // Handle Delayed Auto Shift (DAS)
  if (input.newKeys.has(LEFT)) {
    input.dasDir = LEFT;
    input.dasCharge = 0;
  } else if (input.newKeys.has(RIGHT)) {
    input.dasDir = RIGHT;
    input.dasCharge = 0;
  }

  if (input.keys.has(input.dasDir)) {
    input.dasCharge++;
    // After 15 frames, move every 2 frames
    if (input.dasCharge >= 15) {
      if (input.dasCharge % 2 === 0) dasKeys.add(input.dasDir);
    }
  } else {
    input.dasDir = null;
  }

  if (state.paddleX > 0 && dasKeys.has(LEFT)) {
    state.paddleX--;
  }
  if (state.paddleX < N_LANES - 1 && dasKeys.has(RIGHT)) {
    state.paddleX++;
  }

  if (state.paddleX !== oldPaddleX) {
    state.soundsToPlay.add('SHIFT');
  }
}

// NEW: Port of popTileFromPaddle
function popTileFromPaddle(state) {
  const popped = state.paddleTileColors[0];
  if (!popped) return 0;
  for (let y = 0; y < PADDLE_STACK_HEIGHT - 1; y++) {
    state.paddleTileColors[y] = state.paddleTileColors[y + 1];
  }
  state.paddleTileColors[PADDLE_STACK_HEIGHT - 1] = 0;
  return popped;
}

// NEW: Port of dropTileInBin
function dropTileInBin(state) {
  if (state.binTileColor[BIN_HEIGHT - 1][state.paddleX]) return; // Column is full
  const popped = popTileFromPaddle(state);
  if (!popped) return; // Paddle is empty

  for (let y = 0; y < BIN_HEIGHT; y++) {
    if (!state.binTileColor[y][state.paddleX]) {
      state.binTileColor[y][state.paddleX] = popped;
      state.soundsToPlay.add('DROP');
      if (state.lineClearFreezeTime === 0) {
        state.needLineCheck = true;
      }
      break;
    }
  }

  console.log("Bin State:");
  const rows = [];
  for (let y = BIN_HEIGHT - 1; y >= 0; y--) {
    let row = '';
    for (let x = 0; x < N_LANES; x++) {
      const tile = state.binTileColor[y][x];
      row += (tile !== null ? ((tile & 0x0F).toString(16)) + ' ' : '. ');
    }
    rows.push(row);
  }
  console.log(rows.join('\n'));
}

function tossTileToTrack(state) {
  for (let z = TOSS_DEPTH; z < TRACK_DEPTH; z++) {
    if (state.trackTileColor[z] === 0) {
      const popped = popTileFromPaddle(state);
      if (popped) {
        state.trackTileColor[z] = popped;
        state.trackTileX[z] = state.paddleX;
        state.soundsToPlay.add('TOSS');
      }
      return;
    }
  }
}

// NEW: Port of tryCatching
function tryCatching(state) {
  if (state.trackTileX[0] !== state.paddleX) return false; // Must be under the paddle
  if (state.paddleTileColors[PADDLE_STACK_HEIGHT - 1] !== 0) return false; // Paddle is full

  // Shift existing tiles up
  for (let y = PADDLE_STACK_HEIGHT - 2; y >= 0; --y) {
    state.paddleTileColors[y + 1] = state.paddleTileColors[y];
  }
  state.paddleTileColors[0] = state.trackTileColor[0];

  addPoints(state, 5);
  console.log('score', state.score);
  if (state.goalType === FKGOAL_TILES) {
    state.goalCount++;
  }
  state.soundsToPlay.add('CATCH');
  return true;
}

// NEW: Port of tilesForwardBy1
function tilesForwardBy1(state) {
  if (state.trackTileColor[0]) { // A tile has reached the end
    if (!tryCatching(state)) {
      state.lives--; // Missed tile
      state.soundsToPlay.add('MISS');
    }
  }

  // Move all tiles forward by 1
  for (let z = 0; z < TRACK_DEPTH - 1; ++z) {
    state.trackTileX[z] = state.trackTileX[z + 1];
    state.trackTileColor[z] = state.trackTileColor[z + 1];
  }

  // Generate a new tile at the back?
  const countup = state.density + state.densityCounter;
  if (countup >= 256) {
    state.densityCounter = countup - 256;
    if (state.density < 80) state.density++; // Increase density up to a max of 80
    generateTile(state);
  } else {
    state.densityCounter = countup;
    state.trackTileColor[TRACK_DEPTH - 1] = 0; // No tile generated
  }
}

// NEW: Port of tilesForwardTo
function tilesForwardTo(state, new_progress) {
  while (Math.floor(state.progress) < Math.floor(new_progress)) {
    tilesForwardBy1(state);
    state.progress += 1.0;
  }
  state.progress = new_progress;
}

function drawHUD(ctx, state) {
  const lineHeight = 10;
  let y = 2;
  ctx.fillStyle = '#ffffff';
  ctx.font = '10px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`Score: ${state.score}`, 10, lineHeight * y++);
  ctx.fillText(`Lives: ${state.lives}`, 10, lineHeight * y++);
  ctx.fillText(`Chain: ${state.chain}`, 10, lineHeight * y++);
  ctx.fillText(`Last Color: ${state.history[state.nColors - 1] + 1}`, 10, lineHeight * y++);
  // ctx.fillText(`Wave: ${state.wave + 1}`, 10, lineHeight * y++);
  // ctx.fillText(`Goal: ${state.goalCount}/${state.goal}`, 10, lineHeight * y++);
  // const goalTypes = [
  //   'Marathon', 'Seconds', 'Lines', 'Diagonals', 'Tiles', 'Points', 'Horizontals'
  // ];
  // ctx.fillText(`Goal Type: ${goalTypes[state.goalType] || 'Unknown'}`, 10, lineHeight * y++);
}


function drawStarfield(ctx, tick) {
  // Static array to store star data
  if (!drawStarfield.stars) {
    const STAR_COUNT = 80;
    const width = ctx.canvas.width;
    const height = ctx.canvas.height;
    drawStarfield.stars = [];
    for (let i = 0; i < STAR_COUNT; i++) {
      drawStarfield.stars.push({
        x: Math.random() * width,
        y: Math.random() * height,
        z: 0.5 + Math.random() * 2.5,
        size: Math.random() > 0.85 ? 2 : 1,
        color: ['#fff', '#bbf', '#eef'][Math.floor(Math.random() * 3)],
      });
    }
  }
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  for (const star of drawStarfield.stars) {
    // Animate vertical position (wrap around)
    let y = (star.y + tick * star.z * 0.01) % height;
    ctx.fillStyle = star.color;
    ctx.fillRect(star.x, y, star.size, star.size);
  }
}

// --- Main Game Loop ---
window.addEventListener('load', () => {
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  xcenter = Math.floor(canvas.width / 2);


  setupPalettes();
  createTileSprites();
  const state = new GameState();
  const input = new InputHandler();
  let lastTime = 0;

  function update(deltaTime) {
    input.update();

    if (state.menuState.current) {
      handleMenuInput(state, input);
      return;
    }

    if (input.newKeys.has(ESCAPE)) {
      state.menuState.current = pauseMenu; // Open main menu
      return;
    }

    shiftPaddle(state, input);

    if (input.newKeys.has(DROP)) {
      dropTileInBin(state);
    }

    if (input.newKeys.has(TOSS)) {
      tossTileToTrack(state);
    }

    if (state.needLineCheck) {
      lineCheck(state);
    }

    if (state.lineClearFreezeTime > 0) {
      state.lineClearFreezeTime--;
      if (state.lineClearFreezeTime === 0) {
        lineClear(state);
      }
    } else {
      // Advance track progress
      let speed = 0.1; // Was 0x0c00 in fixed-point, this is an approximation
      if (input.keys.has(FASTER)) {
        speed *= 4;
      }
      tilesForwardTo(state, state.progress + speed);
      if (state.lives === 0) {
        // Game over logic
        console.log("Game Over! Final Score:", state.score);
        // Reset the game state for a new game
        state.reset();
      }
    }
  }

  function handleAction(state, action, payload) {
    switch (action) {
      case ACTIONS.OPEN_MENU:
        state.menuState.previous.push(state.menuState.current);
        state.menuState.current = payload; // payload should be the new menu object
        state.menuState.selectedIdx = 0; // Reset selection
        break;
      case ACTIONS.CLOSE_MENU:
        if (state.menuState.previous.length > 0) {
          state.menuState.current = state.menuState.previous.pop();
        } else {
          state.menuState.current = null; // No menu open
        }
        state.menuState.selectedIdx = 0; // Reset selection
        break;
      case ACTIONS.RESTART_GAME:
        state.reset();
        state.menuState.current = null; // Close menu
        break;
    }
  }

  function handleMenuInput(state, input) {
    const menuState = state.menuState;
    const opts = state.menuState.current.options;
    if (input.newKeys.has(UP)) {
      menuState.selectedIdx =
        (menuState.selectedIdx - 1 + opts.length) % opts.length;
    } else if (input.newKeys.has(DOWN)) {
      menuState.selectedIdx =
        (menuState.selectedIdx + 1) % opts.length;
    } else if (input.newKeys.has(SELECT)) {
      const opt = opts[menuState.selectedIdx];
      // if (opt.action) opt.action(menuState);
      handleAction(state, opt.action, opt.payload);
    } else if (input.newKeys.has(BACK)) {
      handleAction(state, ACTIONS.CLOSE_MENU);
    }
  }

  function drawMenu(ctx, menuState) {
    const options = { ...menuState.current.options };
    if (menuState.previous.length > 0) {

    }
    const menuText = menuState.current.options.map(opt => opt.label);

    const lineHeight = 12;
    const menuMargin = 24;
    const menuHeight = menuText.length * lineHeight + menuMargin * 2;
    const menuWidth = canvas.width * 0.75;
    const menuLeft = (canvas.width - menuWidth) / 2;
    const menuTop = (canvas.height - menuHeight) / 2;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#500';
    ctx.strokeRect(menuLeft + 10*Math.sin(state.ticks/30), menuTop + 10*Math.cos(state.ticks/30), menuWidth, menuHeight);
    ctx.strokeStyle = '#a00';
    ctx.strokeRect(menuLeft, menuTop, menuWidth, menuHeight);
    ctx.fillStyle = '#fff';
    ctx.font = '12px monospace';

    for (let i = 0; i < menuText.length; i++) {
      ctx.fillText(menuText[i], menuLeft + menuMargin, menuTop + menuMargin + (i+1) * lineHeight - 1);
      if (i === menuState.selectedIdx) {
        // Draw a red dot next to the selected option
        ctx.fillStyle = '#f00';
        ctx.beginPath();
        // Draw a 4 pixel circle at the left of the text
        ctx.arc(menuLeft + menuMargin - 9, menuTop + menuMargin + (i+1) * lineHeight - 5, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
      }
    }
  }

  function draw() {
    // In the original, the background isn't cleared every frame,
    // but sprites are erased by blitting the static BG over them.
    // For now, we clear and redraw everything.
    ctx.fillStyle = '#0000aa';
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (state.menuState.current) {
      drawMenu(ctx, state.menuState);
    } else {
      drawStarfield(ctx, state.ticks);
      drawTrack(ctx, state);
      drawBin(ctx);
      drawTilesOnTrack(ctx, state);
      drawTilesInBin(ctx, state);
      drawPaddleAndTiles(ctx, state);
      drawHUD(ctx, state);
    }
  }

  function gameLoop(currentTime) {

    if (state.ticks % EVERY_NTH_FRAME === 0) {
      const deltaTime = (currentTime - lastTime) / 1000;
      update(deltaTime);
      draw();
      lastTime = currentTime;
    }
    state.ticks++;
    requestAnimationFrame(gameLoop);
  }

  console.log("Klacks.js Initialized. Starting game loop.");
  requestAnimationFrame(gameLoop);
});


function addPoints(state, nPoints) {
  state.score += nPoints;
  if (state.goalType === FKGOAL_POINTS) {
    state.goalCount += nPoints;
  }
}

function findHorz(state) {
  state.lastlc.horizontals[0] = 0;
  state.lastlc.horizontals[1] = 0;
  state.lastlc.horizontals[2] = 0;

  for (let y = 0; y < BIN_HEIGHT; ++y) {
    let left = 0;
    while (left + 2 < N_LANES) {
      let x = left + 1;
      let nextLeft = x;
      let matchColor = state.binTileColor[y][left] & 0x0F;
      if (matchColor === 0) {
        // Skip empty space
        left = nextLeft;
        continue;
      }
      while (x < N_LANES) {
        let blkHere = state.binTileColor[y][x] & 0x0F;
        if (blkHere === 0) {
          // empty space
          nextLeft = x + 1;
          break;
        } else if (blkHere === WILD_COLOR) {
          x += 1;
        } else if (matchColor === WILD_COLOR || matchColor === blkHere) {
          // the trick to finding overlapping wild-tile matches is to
          // start the next search at the block after the nonwild tile
          nextLeft = x + 1;
          x += 1;
          matchColor = blkHere;
        } else {
          break;
        }
      }
      let matchLen = x - left;
      if (matchLen >= 3) {
        state.lastlc.horizontals[matchLen - 3] += 1;
        for (let x1 = left; x1 < x; ++x1) {
          state.binTileColor[y][x1] |= ATTR_MARKED;
        }
      }
      left = nextLeft;
    }
  }
}

function findVert(state) {
  state.lastlc.verticals[0] = 0;
  state.lastlc.verticals[1] = 0;
  state.lastlc.verticals[2] = 0;

  for (let x = 0; x < N_LANES; ++x) {
    let bottom = 0;
    while (bottom + 2 < BIN_HEIGHT) {
      let y = bottom + 1;
      let nextBottom = y;
      let matchColor = state.binTileColor[bottom][x] & 0x0F;
      if (matchColor === 0) {
        // Skip empty space
        bottom = nextBottom;
        continue;
      }
      while (y < BIN_HEIGHT) {
        let blkHere = state.binTileColor[y][x] & 0x0F;
        if (blkHere === 0) {
          // empty space
          nextBottom = y + 1;
          break;
        } else if (blkHere === WILD_COLOR) {
          y += 1;
        } else if (matchColor === WILD_COLOR || matchColor === blkHere) {
          // the trick to finding overlapping wild-tile matches is to
          // start the next search at the block after the nonwild tile
          nextBottom = y + 1;
          y += 1;
          matchColor = blkHere;
        } else {
          break;
        }
      }
      let matchLen = y - bottom;
      if (matchLen >= 3) {
        state.lastlc.verticals[matchLen - 3] += 1;
        for (let y1 = bottom; y1 < y; ++y1) {
          state.binTileColor[y1][x] |= ATTR_MARKED;
        }
      }
      bottom = nextBottom;
    }
  }
}

function findDiag(state) {
  state.lastlc.diagonals[0] = 0;
  state.lastlc.diagonals[1] = 0;
  state.lastlc.diagonals[2] = 0;

  // Bottom-left to top-right diagonals
  for (let y = -2; y < BIN_HEIGHT - 2; ++y) {
    let left = 0;
    if (y < 0) {
      left = -y;
    }
    while (left + 2 < N_LANES && left + y < BIN_HEIGHT) {
      let x = left + 1;
      let nextLeft = x;
      let matchColor = state.binTileColor[y + left][left] & 0x0F;
      if (matchColor === 0) {
        // Skip empty space
        left = nextLeft;
        continue;
      }
      while (x < N_LANES && x + y < BIN_HEIGHT) {
        let blkHere = state.binTileColor[y + x][x] & 0x0F;
        if (blkHere === 0) {
          // empty space
          nextLeft = x + 1;
          break;
        } else if (blkHere === WILD_COLOR) {
          x += 1;
        } else if (matchColor === WILD_COLOR || matchColor === blkHere) {
          // the trick to finding overlapping wild-tile matches is to
          // start the next search at the block after the nonwild tile
          nextLeft = x + 1;
          x += 1;
          matchColor = blkHere;
        } else {
          break;
        }
      }
      let matchLen = x - left;
      if (matchLen >= 3) {
        state.lastlc.diagonals[matchLen - 3] += 1;
        for (let x1 = left; x1 < x; ++x1) {
          state.binTileColor[y + x1][x1] |= ATTR_MARKED;
        }
      }
      left = nextLeft;
    }
  }

  // Top-left to bottom-right diagonals
  for (let y = 2; y < BIN_HEIGHT + 2; ++y) {
    let left = 0;
    if (y > BIN_HEIGHT - 1) {
      left = y - (BIN_HEIGHT - 1);
    }
    while (left + 2 < N_LANES && y - left >= 2) {
      let x = left + 1;
      let nextLeft = x;
      let matchColor = state.binTileColor[y - left][left] & 0x0F;
      if (matchColor === 0) {
        // Skip empty space
        left = nextLeft;
        continue;
      }
      while (x < N_LANES && y - x >= 0) {
        let blkHere = state.binTileColor[y - x][x] & 0x0F;
        if (blkHere === 0) {
          // empty space
          nextLeft = x + 1;
          break;
        } else if (blkHere === WILD_COLOR) {
          x += 1;
        } else if (matchColor === WILD_COLOR || matchColor === blkHere) {
          // the trick to finding overlapping wild-tile matches is to
          // start the next search at the block after the nonwild tile
          nextLeft = x + 1;
          x += 1;
          matchColor = blkHere;
        } else {
          break;
        }
      }
      let matchLen = x - left;
      if (matchLen >= 3) {
        state.lastlc.diagonals[matchLen - 3] += 1;
        for (let x1 = left; x1 < x; ++x1) {
          state.binTileColor[y - x1][x1] |= ATTR_MARKED;
        }
      }
      left = nextLeft;
    }
  }
}

function lineClear(state) {
  for (let x = 0; x < N_LANES; ++x) {
    // Clear marked tiles
    for (let y = 0; y < BIN_HEIGHT; ++y) {
      if (ATTR_MARKED & state.binTileColor[y][x]) {
        state.binTileColor[y][x] = 0;
      }
    }

    // Drop tiles down to fill gaps
    let dsty = 0;
    for (let y = 0; y < BIN_HEIGHT; ++y) {
      const srcTile = state.binTileColor[y][x];
      if (srcTile) {
        if (dsty < y) {
          state.binTileColor[y][x] = 0;
          state.binTileColor[dsty][x] = srcTile;
          state.soundsToPlay.add('DROP');
        }
        ++dsty;
      }
    }
  }
  state.needLineCheck = true;
}

function lineCheck(state) {
  let nClears = 0;

  state.needLineCheck = false;
  findHorz(state);
  nClears += state.lastlc.horizontals[0]
    + state.lastlc.horizontals[1]
    + state.lastlc.horizontals[2];
  findVert(state);
  nClears += state.lastlc.verticals[0]
    + state.lastlc.verticals[1]
    + state.lastlc.verticals[2];
  findDiag(state);
  nClears += state.lastlc.diagonals[0]
    + state.lastlc.diagonals[1]
    + state.lastlc.diagonals[2];

  if (nClears > 0) {
    state.soundsToPlay.add('LINE');
    state.chain += nClears;
    let pointsNow = 0;
    state.lineClearFreezeTime = 60;

    // this won't ever get taken, but it's there because a future
    // update might include 0-lcd mode
    if (state.lineClearFreezeTime === 0) {
      lineClear(state);
    }
    pointsNow +=  1000 * state.lastlc.horizontals[0];
    pointsNow +=  5000 * state.lastlc.horizontals[1];
    pointsNow += 10000 * state.lastlc.horizontals[2];
    pointsNow +=    50 * state.lastlc.verticals[0];
    pointsNow += 10000 * state.lastlc.verticals[1];
    pointsNow += 15000 * state.lastlc.verticals[2];
    pointsNow +=  5000 * state.lastlc.diagonals[0];
    pointsNow += 10000 * state.lastlc.diagonals[1];
    pointsNow += 20000 * state.lastlc.diagonals[2];
    state.lastLCPoints = pointsNow;
    addPoints(state, pointsNow * state.chain);

    const linesH = state.lastlc.horizontals[0]
      + 2 * state.lastlc.horizontals[1]
      + 3 * state.lastlc.horizontals[2];
    const linesV = state.lastlc.verticals[0]
      + 2 * state.lastlc.verticals[1]
      + 3 * state.lastlc.verticals[2];
    const linesD = state.lastlc.diagonals[0]
      + 2 * state.lastlc.diagonals[1]
      + 3 * state.lastlc.diagonals[2];
    if (state.goalType === FKGOAL_LINES) {
      state.goalCount += linesH;
    }
    if (state.goalType === FKGOAL_LINES || state.goalType === FKGOAL_HORIZONTALS) {
      state.goalCount += linesV;
    }
    if (state.goalType === FKGOAL_LINES || state.goalType === FKGOAL_DIAGONALS) {
      state.goalCount += linesD;
    }
  } else {
    state.chain = 0;
  }
}
