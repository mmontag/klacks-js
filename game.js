/**
 * FK.js - A Klax Clone Port
 * Ported from the 2009 C/Allegro game "FK" by Damian Yerrick.
 * JavaScript port started in 2025.
 */

  // --- Constants and Globals ---
const N_TRACKS = 5;
const BIN_HEIGHT = 5;
const TRACK_DEPTH = 10;
const PADDLE_STACK_HEIGHT = 5;
const N_COLORS = 8;
const TILE_BASE_WIDTH = 32;
const TILE_BASE_HEIGHT = 12;
const TILE_STACK_OFFSET = 9;
const TRACK_FRONT_WIDTH = 136;
const TRACK_FRONT_HEIGHT = 8;
const TRACK_HEIGHT = 80;
const TRACK_FRONT_Y = 144;
const BIN_TOTAL_HT = 96;
const BIN_WIDTH = 138;
const LIP_OFFSET = 12;
const TILE_WIDTH = TRACK_FRONT_WIDTH / N_TRACKS;
const PADDLE_HEIGHT = 10;
const PADDLE_WIDTH = TILE_WIDTH;
const TOSS_DEPTH = 8;


const LEFT = 'left';
const RIGHT = 'right';
const DROP = 'drop';
const TOSS = 'toss';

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
  constructor() { this.reset(); }

  reset() {
    // randomizer state
    this.seed = Date.now();
    this.density = 12;
    this.densityCounter = 255;
    this.history = [];
    this.nColors = 0;
    // track state
    this.progress = 0; // Floating point version of FKFixed
    this.trackTileX = new Array(TRACK_DEPTH).fill(0);
    this.trackTileColor = new Array(TRACK_DEPTH).fill(0);
    // paddle state
    this.paddleX = Math.floor(N_TRACKS / 2);
    this.paddleTileColors = new Array(PADDLE_STACK_HEIGHT).fill(0);
    // bin state
    this.binTileColor = Array(BIN_HEIGHT).fill(0).map(() => new Array(N_TRACKS).fill(0));
    this.needLineCheck = false;
    this.lineClearFreezeTime = 0;
    // scoring
    this.soundsToPlay = new Set();
  }
}

// --- Input Handler (replaces joyconfig.c) ---
class InputHandler {
  constructor() {
    this.keys = new Set();
    this.lastKeys = new Set();
    this.newKeys = new Set();
    this.keyMap = { ArrowLeft: LEFT, ArrowRight: RIGHT, ArrowDown: DROP, ArrowUp: TOSS, };
    this.dasDir = null; // Direction for Delayed Auto Shift
    this.dasCharge = 0;

    window.addEventListener('keydown', (e) => {
      if (this.keyMap[e.code]) this.keys.add(this.keyMap[e.code]);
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

  const tileColors = [[3, 0, 0], [3, 2, 0], [3, 3, 0], [0, 3, 0], [0, 3, 3], [0, 1, 3], [2, 0, 3], [2, 2, 2]];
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

// NEW: Port of drawTrack for the scrolling conveyor
function drawTrack(ctx, state) {
  const zdelta = state.progress >> 13; // Use game progress for scroll effect
  for (let y = TRACK_HEIGHT; y < TRACK_HEIGHT * 2; y++) {
    if (TRACK_FRONT_Y - TRACK_HEIGHT * 2 + y < 0) continue;
    // This is a simplified perspective calculation from the original C code
    const z = (TRACK_HEIGHT * 2 * TRACK_DEPTH * 8) / y - (TRACK_DEPTH * 8);
    const zsub = (z + zdelta) & 0x07;
    const x1 = xcenter - y * TRACK_FRONT_WIDTH / (TRACK_HEIGHT * 4);
    const x2 = xcenter + y * TRACK_FRONT_WIDTH / (TRACK_HEIGHT * 4);

    for (let x = 0; x < 5; ++x) {
      const fret = 5 + (x & 1); // Alternating gray colors
      const l = Math.floor(x1 + (x2 - x1) * x / N_TRACKS);
      const r = Math.floor(x1 + (x2 - x1) * (x + 1) / N_TRACKS - 1);
      ctx.fillStyle = PALETTES.track[fret][zsub];
      ctx.fillRect(l, TRACK_FRONT_Y - TRACK_HEIGHT * 2 + y, r - l + 1, 1);
    }
  }
}

// Port of fkDrawBin
function drawBin(ctx, lefty = false) {
  const x1 = xcenter - TRACK_FRONT_WIDTH / 2;
  const x2 = xcenter + TRACK_FRONT_WIDTH / 2;

  // Draw the front of the track lanes
  for (let x = 0; x < N_TRACKS; ++x) {
    const l = Math.floor(x1 + (x2 - x1) * x / N_TRACKS);
    const r = Math.floor(x1 + (x2 - x1) * (x + 1) / N_TRACKS - 1);
    const fret = lefty ? (N_TRACKS - 1) - x : x;
    for (let y = 0; y < TRACK_FRONT_HEIGHT; ++y) {
      ctx.fillStyle = PALETTES.track[fret][y % 8];
      ctx.fillRect(l, TRACK_FRONT_Y + y, r - l + 1, 1);
    }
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

function drawTileOnPaddle(ctx, colorId, x, y) {
  // draws a tile on the paddle at the specified x, y position
  if (colorId <= 0) return; // No tile to draw
  const sprite = ASSETS.tileSprites[colorId - 1];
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
    const colorId = state.paddleTileColors[y];
    drawTileOnPaddle(ctx, colorId, paddleX, tileY);
    tileY -= TILE_STACK_OFFSET;
  }
}

function drawTilesInBin(ctx, state) {
  const dst_w = BIN_WIDTH / N_TRACKS;
  const dst_h = TILE_BASE_HEIGHT;
  for (let y = 0; y < BIN_HEIGHT; y++) {
    for (let x = 0; x < N_TRACKS; x++) {
      const colorId = state.binTileColor[y][x];
      if (colorId > 0) {
        const sprite = ASSETS.tileSprites[colorId - 1];
        // Port of drawTileInBin positioning
        const dst_x =
          xcenter - (BIN_WIDTH / 2)
          + x / N_TRACKS * BIN_WIDTH;

        // --- FIX: Correct vertical positioning ---
        // The floor is at TRACK_FRONT_Y + BIN_TOTAL_HT.
        // We place the bottom of the sprite there, then offset up.
        const floorY = TRACK_FRONT_Y + BIN_TOTAL_HT + LIP_OFFSET;
        const dst_y = floorY - TILE_BASE_HEIGHT - (y * TILE_STACK_OFFSET);

        ctx.drawImage(sprite, dst_x, dst_y, dst_w, dst_h);
      }
    }
  }
}

// NEW: Port of perspective drawing for tiles on the track
function drawTilesOnTrack(ctx, state) {
  const zOffset = 1.0 - (state.progress % 1.0);
  for (let z = TRACK_DEPTH - 1; z >= 0; --z) {
    if (state.trackTileColor[z] > 0) {
      const tileZ = z + zOffset;
      if (tileZ < 0) continue;

      const tileColor = state.trackTileColor[z] - 1;
      const tileX = state.trackTileX[z];
      const sprite = ASSETS.tileSprites[tileColor];

      // Perspective scaling logic from drawTileOnTrack in drawing.c
      const perspectiveZ = (TRACK_DEPTH - 1) + tileZ;

      const dst_w = (TILE_WIDTH * TRACK_DEPTH) / perspectiveZ;
      const dst_h = (TILE_BASE_HEIGHT * TRACK_DEPTH) / perspectiveZ;

      const dst_x_center_offset = (TRACK_FRONT_WIDTH * TRACK_DEPTH * (tileX * 2 - (N_TRACKS - 1))) / (perspectiveZ * N_TRACKS * 2);
      const dst_y = (TRACK_HEIGHT * 2 * TRACK_DEPTH) / perspectiveZ;

      const final_x = xcenter + dst_x_center_offset - (dst_w / 2);
      const final_y = (TRACK_FRONT_Y - TRACK_HEIGHT * 2) + dst_y - dst_h;

      ctx.drawImage(sprite, final_x, final_y, dst_w, dst_h);
    }
  }
}

// --- Core Logic Functions (from track.c) ---
function fkSrand(state, value) { state.seed = value; }
function fkRand(state) {
  state.seed = (state.seed * 2147001325 + 715136305) | 0; // Stay in 32-bit int
  return (state.seed >>> 17) & 0x7FFF;
}

// NEW: Port of init_generateTile
function init_generateTile(state, nColors) {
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

  if (nextX === state.trackTileX[TRACK_DEPTH - 1]) nextX = 4; // Use orange if same column

  // LRU color randomizer ("bag" system)
  const nextColor = state.history[nextDepth];
  state.history.splice(nextDepth, 1);
  state.history.push(nextColor);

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
  if (state.paddleX < N_TRACKS - 1 && dasKeys.has(RIGHT)) {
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
      return;
    }
  }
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

// --- Main Game Loop ---
window.addEventListener('load', () => {
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  xcenter = Math.floor(canvas.width / 2);


  setupPalettes();
  createTileSprites();
  const gameState = new GameState();
  const input = new InputHandler();
  init_generateTile(gameState, 5); // Start with 5 colors
  let lastTime = 0;

  function update(deltaTime) {
    input.update();
    shiftPaddle(gameState, input);

    if (input.newKeys.has(DROP)) {
      dropTileInBin(gameState);
    }

    if (input.newKeys.has(TOSS)) {
      tossTileToTrack(gameState);
    }

    // Advance track progress
    const speed = 0.1; // Was 0x0c00 in fixed-point, this is an approximation
    tilesForwardTo(gameState, gameState.progress + speed);
  }

  function draw() {
    // In the original, the background isn't cleared every frame,
    // but sprites are erased by blitting the static BG over them.
    // For now, we clear and redraw everything.
    ctx.fillStyle = '#0000aa';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    drawTrack(ctx, gameState);
    drawBin(ctx);
    drawTilesOnTrack(ctx, gameState);
    drawTilesInBin(ctx, gameState);
    drawPaddleAndTiles(ctx, gameState);
  }

  function gameLoop(currentTime) {
    const deltaTime = (currentTime - lastTime) / 1000;
    update(deltaTime);
    draw();
    lastTime = currentTime;
    requestAnimationFrame(gameLoop);
  }

  console.log("FK.js Initialized. Starting game loop.");
  requestAnimationFrame(gameLoop);
});
