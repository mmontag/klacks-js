import {
  ATTR_MARKED,
  BIN_HEIGHT,
  BIN_TOTAL_HT,
  BIN_WIDTH,
  COLORS,
  GOALS,
  LINE_CLEAR_FLICKER,
  N_COLORS,
  N_COLORS_DEFAULT,
  N_LANES,
  PADDLE_HEIGHT,
  TILE_BASE_HEIGHT,
  TILE_BASE_WIDTH,
  TILE_STACK_OFFSET,
  TRACK_BACK_WIDTH,
  TRACK_DEPTH,
  TRACK_FRONT_HEIGHT,
  TRACK_FRONT_WIDTH,
  TRACK_FRONT_Y,
  TRACK_HEIGHT,
  WILD_COLOR,
} from './constants.js';
import { countTilesOnPaddle } from './simulator.js';
import { GAMEPLAY_SCREEN } from './ui.js';
import { makecol, lerp, top, outsideIn, loadAssetToCanvas, assert } from './utils.js';
import {
  offsetX,
  offsetY,
  scale,
  VIRTUAL_HEIGHT,
  VIRTUAL_WIDTH,
} from './resolution.js';
import { KEYS } from './input.js';

// --- Visual Asset Setup ---
// These are kept module-scoped as they are stateless and only initialized once.
const PALETTES = { track: [], tile: [] };
const ASSETS = { tileSprites: [] };
const LANES_OUTER_TO_INNER = outsideIn(N_LANES);
const TILE_WIDTH_IN_SPRITE = 54; // Width of the tile-front as drawn in the sprite
const BIN_TILE_ORIGIN_IN_SPRITE = { x: 32, y: 10 }; // Tile bottom center coordinate
const BOARD_TILE_ORIGIN_IN_SPRITE = { x: 36, y: 10 };
const LANE_WIDTH = BIN_WIDTH / N_LANES; // Desired width of the tile-front on screen
const BIN_DRAW_SCALE = LANE_WIDTH / TILE_WIDTH_IN_SPRITE;
const BIN_TILE_SPRITE_WIDTH = 64;
const BIN_TILE_SPRITE_SIZE = BIN_DRAW_SCALE * BIN_TILE_SPRITE_WIDTH;
const BOARD_TILE_SPRITE_WIDTH = 72;
const paddleStates = ['paddle', 'paddlered', 'paddletoss', 'paddleredtoss'];


// --- Utility Functions (Stateless Helpers) ---


/**
 * A helper class to simplify drawing consecutive lines of text.
 */
export class TextWriter {
  /**
   * @param {CanvasRenderingContext2D} ctx The canvas rendering context.
   * @param {number} startX The starting X coordinate for all lines.
   * @param {number} startY The starting Y coordinate for the first line.
   * @param {number} [lineHeight=12] The vertical distance between lines.
   */
  constructor(ctx, startX, startY, lineHeight = 12) {
    this.ctx = ctx;
    this.x = startX;
    this.y = startY + lineHeight; // y-coord is top down; text is positioned by baseline.
    this.lineHeight = lineHeight;
  }

  /**
   * Writes a line of text and advances the Y coordinate for the next line.
   * Automatically handles multi-line strings by splitting on newline characters.
   * @param {string} text The text to draw.
   */
  writeLine(text) {
    const lines = String(text).split('\n');
    for (const line of lines) {
      this.ctx.fillText(line, this.x, this.y);
      this.y += this.lineHeight;
    }
  }
}


/**
 * The Renderer class is responsible for all visual output of the game.
 * It reads the game state from a "gameState" object but never modifies it.
 */
export class Renderer {
  /**
   * @param {CanvasRenderingContext2D} ctx The canvas rendering context.
   */
  constructor(ctx) {
    this.ctx = ctx;
    this.xcenter = 0;
    this.stars = []; // For the starfield background

    // Initialize palettes and sprites once on creation.
    this.setupPalettes();
    this.loadTileSprites();
  }

  updateDimensions(virtualWidth) {
    this.xcenter = Math.floor(virtualWidth / 2);
  }

  // --- Main Render Entry Point ---

  /**
   * Renders the entire game screen based on the provided state snapshot.
   * This is the only public method and acts as the main entry point for this class.
   * @param {object} gameState - A snapshot of the current game state.
   */
  render(gameState) {
    const { screenStack, ticks } = gameState;
    const canvas = this.ctx.canvas;

    // Clear the canvas at the start of every frame.
    this.ctx.clearRect(0, 0, canvas.width, canvas.height);

    this.ctx.save();
    this.ctx.translate(offsetX, offsetY);
    this.ctx.scale(scale, scale);

    // Derive the wild color from ticks. It's a purely visual effect.
    const wildColor = (ticks >> 3) % N_COLORS_DEFAULT;

    if (screenStack.includes(GAMEPLAY_SCREEN)) {
      this.ctx.fillStyle = '#000';
      this.ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
      this.drawStarfield(ticks);
      this.drawGameplay(gameState, wildColor);
    } else {
      // Menu background - currently transparent
    }

    // Step 2: Draw the UI Layer (Menus) on top.
    const topScreen = top(screenStack);
    if (topScreen !== GAMEPLAY_SCREEN) {
      this.drawMenuBox(topScreen, gameState);
    }
    this.ctx.restore();
  }

  drawTombstone(gameState) {
    const ctx = this.ctx;
    const xCtr = this.xcenter;
    const yCtr = TRACK_FRONT_Y;
    const w = TRACK_FRONT_WIDTH - 20;
    const h = 32;
    ctx.save();
    {
      ctx.translate(xCtr, yCtr);
      ctx.rotate(Math.sin(gameState.ticks / 180) / 10);
      ctx.fillStyle = '#000';
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.fillStyle = '#fff';
      ctx.font = '16px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('Out.ᐟ', 0, 6);
    }
    ctx.restore();
  }

  drawGameplay(gameState, wildColor) {
    const { players, isMultiplayer } = gameState;
    let xPos = [0]; // Default position for single player.
    // Adjust x-positions for multiplayer layouts.
    if (players.length === 2) xPos = [-100, 100];
    if (players.length === 3) xPos = [0, -180, 180];

    players.forEach((player, i) => {
      if (!player.board) return; // Don't draw if a remote player's board hasn't been initialized.
      const isTossing = player.input.keys.has(KEYS.TOSS);
      this.ctx.save();
      {
        this.ctx.translate(xPos[i], 0);
        this.drawTrack();
        this.drawBin();
        this.drawTilesOnTrack(player.board, wildColor);
        this.drawTilesInBin(player.board, wildColor);
        this.drawHUD(player.board, player.name, player.isLocal, isMultiplayer);
        this.drawFallingTiles(player.board, wildColor);
        this.drawPaddleAndTiles(player.board, wildColor, isTossing);
        if (isMultiplayer && player.board.isEnded()) {
          this.drawTombstone(gameState);
        }
      }
      this.ctx.restore();
    });
  }

  /**
   * Draws a generic menu box with a title, options, and optional custom content.
   */
  drawMenuBox(menuState, gameState) {
    const { ticks } = gameState;
    const { menu, selectedIdx } = menuState;
    const lineHeight = 14, menuMargin = 24;

    // Check if the content block should be displayed based on the `showWhen` property.
    const content = menu.content;
    const shouldShowContent = content && (!content.showWhenFn || content.showWhenFn(menu));

    // Calculate menu dimensions dynamically.
    let contentHeight = 0;
    if (shouldShowContent) {
      if (content.renderFn) {
        // For custom render functions, use the explicitly defined height.
        contentHeight = content.height || 0;
      } else if (content.text) {
        // For text content, calculate height based on number of lines.
        const text = typeof content.text === 'function' ? content.text(ticks) : content.text;
        // Ensure an empty string results in 0 lines.
        const numLines = text ? String(text).split('\n').length : 0;
        contentHeight = numLines * lineHeight;
      }
    }

    const paddedContentHeight = contentHeight > 0 && menu.options.length > 0 ? contentHeight + menuMargin : contentHeight;
    const menuHeight = paddedContentHeight + menu.options.length * lineHeight + menuMargin * 2;
    const menuWidth = Math.min(VIRTUAL_WIDTH * 0.85, 288);
    const menuLeft = (VIRTUAL_WIDTH - menuWidth) / 2;
    const menuTop = (VIRTUAL_HEIGHT - menuHeight) / 2;

    // Draw the inset box background with transparency.
    this.ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
    this.ctx.fillRect(menuLeft, menuTop, menuWidth, menuHeight);

    // Draw decorations and title.
    if (menu.title) {
      this.ctx.font = '22px Montserrat, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const menuTitleWidth = this.ctx.measureText(menu.title).width;
      this.ctx.fillStyle = '#000c';
      this.ctx.fillRect(menuLeft, menuTop - 30, menuTitleWidth + 8, 30);
      this.ctx.fillStyle = '#fff';
      this.ctx.fillText(menu.title, menuLeft, menuTop - 8);
    }
    this.ctx.font = '12px monospace';
    this.ctx.lineWidth = 2;
    this.ctx.strokeStyle = COLORS.MENU_BORDER;
    this.ctx.strokeRect(menuLeft, menuTop, menuWidth, menuHeight);

    // Draw custom content block if it should be shown.
    if (shouldShowContent && contentHeight > 0) {
      const contentX = menuLeft + menuMargin;
      const contentY = menuTop + menuMargin;
      if (content.renderFn) {
        // For complex content, call a dedicated render function.
        content.renderFn(this.ctx, { x: contentX, y: contentY, gameState });
      } else if (content.text) {
        // For simple text, use a TextWriter.
        const text = typeof content.text === 'function' ? content.text(ticks) : content.text;
        const writer = new TextWriter(this.ctx, contentX, contentY, lineHeight);
        writer.writeLine(text);
      }
    }

    // Draw menu options and selector using a TextWriter.
    const menuTextTop = menuTop + menuMargin + paddedContentHeight;
    const optionsWriter = new TextWriter(this.ctx, menuLeft + menuMargin, menuTextTop, lineHeight);

    menu.options.forEach((option, i) => {
      if (i === selectedIdx) {
        this.ctx.fillStyle = COLORS.MENU_INDICATOR;
        this.ctx.beginPath();
        // Calculate indicator position based on the writer's current Y.
        this.ctx.arc(optionsWriter.x - 9, optionsWriter.y - (lineHeight / 2) + 3, 3.5, 0, Math.PI * 2);
        this.ctx.fill();
      }
      this.ctx.fillStyle = COLORS.MENU_ITEM_TEXT;
      optionsWriter.writeLine(option.label);
    });
  }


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
      [0,   0,   0],   // 0
      [3,   0,   0],   // 1
      [3,   1.7, 0],   // 2
      [3,   3,   0],   // 3
      [0,   2.7, 0.5], // 4
      [0,   1,   3],   // 5
      [2,   0,   3],   // 6
      [0,   3,   3],   // 7
      [3,   3,   3],   // 8
      [0,   2,   0],   // 9
      [1.5, 1.5, 1.5], // 10
    ];
    assert(tileColors.length === N_COLORS);
    const tileBlacklevel = 0;
    const tileGain = 17 * 5;
    for (let color = 0; color < tileColors.length; color++) {
      PALETTES.tile[color] = makecol(
        (tileBlacklevel + tileGain * tileColors[color][0]),
        (tileBlacklevel + tileGain * tileColors[color][1]),
        (tileBlacklevel + tileGain * tileColors[color][2])
      );
    }
  }

  /**
   * Creates a new canvas by colorizing a source canvas using a multiply blend.
   * Black/transparent will remain unchanged.
   * @param {OffscreenCanvas | HTMLCanvasElement} sourceCanvas - The canvas with the white sprite.
   * @param {string} color - The color to apply (e.g., '#FF0000').
   * @returns {OffscreenCanvas} A new canvas with the colorized sprite.
   */
  applyMultiplyBlend(sourceCanvas, color) {
    const newCanvas = new OffscreenCanvas(sourceCanvas.width, sourceCanvas.height);
    const ctx = newCanvas.getContext('2d');

    ctx.drawImage(sourceCanvas, 0, 0);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, newCanvas.width, newCanvas.height);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(sourceCanvas, 0, 0);
    ctx.globalCompositeOperation = 'source-over';

    return newCanvas;
  }

  applyHorizontalFlip(sourceCanvas) {
    const newCanvas = new OffscreenCanvas(sourceCanvas.width, sourceCanvas.height);
    const ctx = newCanvas.getContext('2d');

    ctx.translate(sourceCanvas.width, 0); // Move origin to the right edge
    ctx.scale(-1, 1); // Flip horizontally
    ctx.drawImage(sourceCanvas, 0, 0);

    return newCanvas;
  }


  async loadTileSprites() {
    const ext = 'svg';
    const w = 128, h = 128;
    const lanes = [2, 1, 0, 1, 2];
    const frames = [0, 1, 2, 3, 4, 5, 6, 7];
    const binHeights = [0, 1, 2, 3, 4];

    const loadAsset = (url) => loadAssetToCanvas(url, w, h);

    const tilePromises = lanes.map(x => frames.map(t => loadAsset(`./images/tiles/board${x}${t}.${ext}`)));
    const binPromises = lanes.map(x => binHeights.map(h => loadAsset(`./images/tiles/bin${h}${x}.${ext}`)));
    const paddlePromises = lanes.map(x => paddleStates.map(s => loadAsset(`./images/paddle/${s}${x}.${ext}`)));

    const [tileSprites, binSprites, paddleSprites] = await Promise.all([
      Promise.all(tilePromises.map(p => Promise.all(p))),
      Promise.all(binPromises.map(p => Promise.all(p))),
      Promise.all(paddlePromises.map(p => Promise.all(p))),
    ]);

    const colors = PALETTES.tile;
    // [c][x][t] = color, lane, frame #
    ASSETS.tileAnimSprites = colors.map(c => tileSprites.map((x, i) => x.map(t => {
      if (i === 0 || i === 1)
        return this.applyHorizontalFlip(this.applyMultiplyBlend(t, c));
      return this.applyMultiplyBlend(t, c);
    })));
    // [c][x][h] = color, lane, height
    ASSETS.binSprites = colors.map(c => binSprites.map((x, i) => x.map(h => {
      if (i === 0 || i === 1)
        return this.applyHorizontalFlip(this.applyMultiplyBlend(h, c));
      return this.applyMultiplyBlend(h, c);
    })));
    // [x][s] = lane, state
    ASSETS.paddleSprites = paddleSprites.map((x, i) => x.map(s => {
      if (i === 0 || i === 1)
        return this.applyHorizontalFlip(s);
      return s;
    }));

    console.log("Sprites loaded.", ASSETS.tileAnimSprites, ASSETS.binSprites, ASSETS.paddleSprites);
  }

  drawTrack() {
    const yBase = TRACK_FRONT_Y, yTop = yBase - TRACK_HEIGHT;
    const xBotLeft = this.xcenter - TRACK_FRONT_WIDTH / 2, xBotRight = this.xcenter + TRACK_FRONT_WIDTH / 2;
    const xTopLeft = this.xcenter - TRACK_BACK_WIDTH / 2, xTopRight = this.xcenter + TRACK_BACK_WIDTH / 2;

    this.ctx.fillStyle = PALETTES.track[5][3];
    const trackSurface = new Path2D();
    trackSurface.moveTo(xBotLeft, yBase);
    trackSurface.lineTo(xBotRight, yBase);
    trackSurface.lineTo(xTopRight, yTop);
    trackSurface.lineTo(xTopLeft, yTop);
    trackSurface.closePath();
    this.ctx.fill(trackSurface);

    this.ctx.fillStyle = PALETTES.track[5][1];
    const vanishingHeight = (yBase - yTop) * TRACK_FRONT_WIDTH / (TRACK_FRONT_WIDTH - TRACK_BACK_WIDTH);
    const yZero = yBase - vanishingHeight;
    const distFront = yBase - yZero, distBack = yTop - yZero;
    for (let i = 0; i < TRACK_DEPTH; i++) {
      const depthT = i / (TRACK_DEPTH - 1);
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
      this.ctx.moveTo(laneX1, yBase);
      this.ctx.lineTo(laneX2, yTop);
    }
    this.ctx.stroke();
    this.ctx.closePath();
  }

  // TODO: replace the bin with SVG artwork
  drawBin() {
    // Front edge of the track
    const x0 = this.xcenter - TRACK_FRONT_WIDTH / 2;
    for (let y = 0; y < TRACK_FRONT_HEIGHT; ++y) {
      this.ctx.fillStyle = PALETTES.track[5][y % 8];
      this.ctx.fillRect(x0, TRACK_FRONT_Y + y, TRACK_FRONT_WIDTH, 2);
    }

    // Track shadow at top of bin
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(this.xcenter - TRACK_FRONT_WIDTH / 2, TRACK_FRONT_Y + TRACK_FRONT_HEIGHT, TRACK_FRONT_WIDTH, BIN_TOTAL_HT - 81);

    // Bin back wall
    this.ctx.fillStyle = '#222';
    this.ctx.fillRect(this.xcenter - BIN_WIDTH / 2, TRACK_FRONT_Y + BIN_TOTAL_HT - 80, BIN_WIDTH, 80);

    // Bin floor
    const x1 = BIN_WIDTH / 2;
    const x2 = BIN_WIDTH / 2 + 8;
    const y1 = TRACK_FRONT_Y + BIN_TOTAL_HT;
    const y2 = TRACK_FRONT_Y + BIN_TOTAL_HT + 24;
    const gradient = this.ctx.createLinearGradient(0, y1, 0, y2);
    gradient.addColorStop(0.0, PALETTES.track[5][7]);
    gradient.addColorStop(0.3, PALETTES.track[5][5]);
    gradient.addColorStop(0.7, PALETTES.track[5][2]);
    gradient.addColorStop(1.0, PALETTES.track[5][0]);
    this.ctx.fillStyle = gradient;
    this.ctx.beginPath();
    this.ctx.moveTo(this.xcenter - x1, y1);
    this.ctx.lineTo(this.xcenter + x1, y1);
    this.ctx.lineTo(this.xcenter + x2, y2);
    this.ctx.lineTo(this.xcenter - x2, y2);
    this.ctx.closePath();
    this.ctx.fill();

    // Score/announce area
    this.ctx.fillStyle = '#111';
    this.ctx.fillRect(this.xcenter - TRACK_FRONT_WIDTH / 2 + 10, TRACK_FRONT_Y + 32, TRACK_FRONT_WIDTH - 20, 24);
    this.ctx.fillStyle = '#333';
    this.ctx.fillRect(this.xcenter - TRACK_FRONT_WIDTH / 2 + 10, TRACK_FRONT_Y + 55, TRACK_FRONT_WIDTH - 20, 2);
  }

  drawPaddleAndTiles(state, wildColor, isTossing) {
    const ctx = this.ctx;
    const paddleRowWidth = TRACK_FRONT_WIDTH + 12;
    const paddleWidth = paddleRowWidth / N_LANES;
    const paddleDrawScale = paddleWidth / TILE_WIDTH_IN_SPRITE;
    const paddleX = this.xcenter - paddleRowWidth / 2 + state.paddleX * paddleWidth;
    const numTilesOnPaddle = countTilesOnPaddle(state);
    const paddleY = TRACK_FRONT_Y + TRACK_FRONT_HEIGHT + TILE_STACK_OFFSET * (numTilesOnPaddle + 1);

    let                        paddleState  = 'paddle';
    if (numTilesOnPaddle >= 5) paddleState += 'red';
    if (isTossing)             paddleState += 'toss';
    const paddleSprite = ASSETS.paddleSprites[state.paddleX][paddleStates.indexOf(paddleState)];
    let dstX = paddleX + (paddleWidth / 2) - BIN_TILE_ORIGIN_IN_SPRITE.x * paddleDrawScale;
    ctx.drawImage(paddleSprite, dstX, paddleY - 19, BIN_TILE_SPRITE_SIZE, BIN_TILE_SPRITE_SIZE);

    let tileY = paddleY;
    for (let y = numTilesOnPaddle - 1; y >= 0; y--) {
      let tileColor = state.paddleTileColors[y];
      if (tileColor === WILD_COLOR) tileColor = wildColor;

      const sprite = ASSETS.binSprites[tileColor][state.paddleX][4];
      let dstY = tileY - 54 * paddleDrawScale;

      if (sprite) ctx.drawImage(sprite, dstX, dstY, BIN_TILE_SPRITE_SIZE, BIN_TILE_SPRITE_SIZE);
      tileY -= TILE_STACK_OFFSET;
    }
  }

  drawFallingTiles(board, wildColor) {
    const ctx = this.ctx;
    const MAX_FALLING_TILE_AGE = 100;
    const { fallingTiles } = board;
    const FALLING_PLANE_WIDTH = TRACK_FRONT_WIDTH + 14;
    const tileWidth = FALLING_PLANE_WIDTH / N_LANES;
    const tileDrawScale = tileWidth / TILE_WIDTH_IN_SPRITE;
    const tileDrawSize = tileDrawScale * BOARD_TILE_SPRITE_WIDTH;
    ctx.save();
    fallingTiles.forEach((laneTiles, i) => {
      let dstX =  this.xcenter - FALLING_PLANE_WIDTH / 2 + i * tileWidth + tileWidth / 2;
          dstX -= BOARD_TILE_ORIGIN_IN_SPRITE.x * tileDrawScale;
      for (let tile of laneTiles) {
        const dstY = TRACK_FRONT_Y + tile.age - 22;
        const frame = tile.age < 8 ? Math.floor(tile.age / 2) : 4;
        const color = tile.color === WILD_COLOR ? wildColor : tile.color;
        const sprite = ASSETS.tileAnimSprites[color][i][frame];
        ctx.globalAlpha = 1 - tile.age / MAX_FALLING_TILE_AGE;
        if (sprite) ctx.drawImage(sprite, dstX, dstY, tileDrawSize, tileDrawSize);
        tile.age += 1;
        // We can do this because the oldest falling tile is guaranteed to be in last position.
        if (tile.age > MAX_FALLING_TILE_AGE) laneTiles.pop();
      }
    });
    ctx.restore();
  }

  drawTilesInBin(state, wildColor) {
    const ctx = this.ctx;
    const floorY = TRACK_FRONT_Y + BIN_TOTAL_HT;

    for (let y = 0; y < BIN_HEIGHT; y++) {
      for (let x of LANES_OUTER_TO_INNER) {
        let tile = state.binTileColor[y][x];
        if (tile) {
          let tileColor = (tile & 0x0F);
          if (tile & ATTR_MARKED && state.tick & LINE_CLEAR_FLICKER) continue;
          if (tileColor === WILD_COLOR) tileColor = wildColor;

          // const sprite = ASSETS.tileSprites[tileColor];
          // binSprites are now preloaded
          const sprite = ASSETS.binSprites[tileColor][x][y];
          if (!sprite) continue;

          let dst_x = 14 + this.xcenter - (BIN_WIDTH / 2) + x * LANE_WIDTH;
          let dst_y = 0.5 + floorY - 7 - (y * TILE_STACK_OFFSET);
          dst_x -= BIN_TILE_ORIGIN_IN_SPRITE.x * BIN_DRAW_SCALE;
          dst_y -= BIN_TILE_ORIGIN_IN_SPRITE.y * BIN_DRAW_SCALE;
          ctx.drawImage(sprite, dst_x, dst_y, BIN_TILE_SPRITE_SIZE, BIN_TILE_SPRITE_SIZE);
        }
      }
    }
  }

  drawTilesOnTrack(state, wildColor) {
    const ctx = this.ctx;
    const yBase = TRACK_FRONT_Y, yTop = yBase - TRACK_HEIGHT;
    const xBotLeft = this.xcenter - TRACK_FRONT_WIDTH / 2, xTopLeft = this.xcenter - TRACK_BACK_WIDTH / 2;
    const vanishingHeight = (yBase - yTop) * TRACK_FRONT_WIDTH / (TRACK_FRONT_WIDTH - TRACK_BACK_WIDTH);
    const yZero = yBase - vanishingHeight;
    const distFront = yBase - yZero, distBack = yTop - yZero;

    const zOffset = 0; // 1.0 - (state.progress % 1.0);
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
      const scale = tileWidth / TILE_WIDTH_IN_SPRITE;
      const lane = state.trackTileLane[z];
      const tileLeftX = lerp(xBotLeft, xTopLeft, widthT) + (lane * tileWidth);
      const tileCenterX = tileLeftX + (tileWidth / 2);

      let tileColor = state.trackTileColor[z];
      if (tileColor === WILD_COLOR) tileColor = wildColor;

      const tileSize = BOARD_TILE_SPRITE_WIDTH * scale;

      const frame = Math.floor(state.progress * 8) % 8;
      const sprite = ASSETS.tileAnimSprites[tileColor][lane][frame];
      let dstX = tileCenterX - BOARD_TILE_ORIGIN_IN_SPRITE.x * scale;
      let dstY = tileBottomY - (BOARD_TILE_SPRITE_WIDTH - BOARD_TILE_ORIGIN_IN_SPRITE.y) * scale;
      if (sprite) ctx.drawImage(sprite, dstX, dstY, tileSize, tileSize);
    }
  }

  drawHUD(state, playerName, isLocal, isMultiplayer) {
    this.ctx.font = '10px monospace';
    this.ctx.textAlign = 'left';

    const writer = new TextWriter(this.ctx, 180, 11);

    if (playerName && isMultiplayer) {
      this.ctx.fillStyle = '#f0a020';
      writer.writeLine(`${playerName} ${isLocal ? '(you)' : ''}`);
    }

    this.ctx.fillStyle = '#ffffff';
    writer.writeLine(`Score: ${state.score}`);
    writer.writeLine(`Lives: ${state.lives}`);
    writer.writeLine(`Chain: ${state.chain}`);

    if (state.goalType !== GOALS.MARATHON) {
      const remaining = Math.max(0, state.goalTarget - state.goalCount);
      writer.writeLine(`${remaining} ${state.goalType} to go`);
    }

    if (state.lineClearFreezeTime && state.lastLCPoints > 0) {
      this.ctx.textAlign = 'center';
      const fontSize = 16 + Math.floor(state.lastLCPoints / 1000);
      const jiggleAmount = Math.max(0, (state.lastLCPoints - 4000) / 500);
      const jiggleX = Math.random() * jiggleAmount;
      const jiggleY = Math.random() * jiggleAmount;
      this.ctx.font = `${fontSize}px sans-serif`;
      if (jiggleAmount >= 5 && this.lastJiggleX) {
        const steps = 6;
        for (let i = 1; i <= steps; i++) {
          const jx = lerp(this.lastJiggleX, jiggleX, i/(steps+1));
          const jy = lerp(this.lastJiggleY, jiggleY, i/(steps+1));
          this.ctx.fillStyle = `rgba(34, 221, 68, ${i / (steps + 1)})`;
          this.ctx.fillText(`+${state.lastLCPoints}`, this.xcenter + jx, TRACK_FRONT_Y + 50 + jy);
        }
      }
      this.ctx.fillStyle = '#22dd44';
      this.ctx.fillText(`+${state.lastLCPoints}`, this.xcenter + jiggleX, TRACK_FRONT_Y + 50 + jiggleY);
      this.lastJiggleX = jiggleX;
      this.lastJiggleY = jiggleY;
    }
  }

  drawStarfield(ticks) {
    if (this.stars.length === 0) {
      for (let i = 0; i < 80; i++) {
        this.stars.push({
          x: Math.random() * this.ctx.canvas.width, y: Math.random() * this.ctx.canvas.height,
          z: 0.5 + Math.random() * 2.5, size: Math.random() > 0.85 ? 2 : 1,
          color: ['#fff', '#bbf', '#eef'][Math.floor(Math.random() * 3)],
        });
      }
    }
    for (const star of this.stars) {
      let y = (star.y + ticks * star.z * 0.02) % this.ctx.canvas.height;
      this.ctx.fillStyle = star.color;
      this.ctx.fillRect(star.x, y, star.size, star.size);
    }
  }
}
