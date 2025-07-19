import {
  ATTR_MARKED,
  BIN_HEIGHT,
  BIN_TOTAL_HT,
  BIN_WIDTH,
  GOALS,
  LINE_CLEAR_FLICKER,
  LIP_OFFSET,
  N_COLORS,
  N_COLORS_DEFAULT,
  N_LANES,
  PADDLE_HEIGHT,
  PADDLE_STACK_HEIGHT,
  PADDLE_WIDTH,
  TILE_BASE_HEIGHT,
  TILE_BASE_WIDTH,
  TILE_STACK_OFFSET,
  TILE_WIDTH,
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
import { makecol, lerp, top } from './utils.js';

// --- Visual Asset Setup ---
// These are kept module-scoped as they are stateless and only initialized once.
const PALETTES = { track: [], tile: [] };
const ASSETS = { tileSprites: [] };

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
  write(text) {
    const lines = String(text).split('\n');
    for (const line of lines) {
      this.ctx.fillText(line, this.x, this.y);
      this.y += this.lineHeight;
    }
  }
}


/**
 * The Renderer class is responsible for all visual output of the game.
 * It reads the game state from a "snapshot" object but never modifies it.
 */
export class Renderer {
  /**
   * @param {CanvasRenderingContext2D} ctx The canvas rendering context.
   */
  constructor(ctx) {
    this.ctx = ctx;
    this.xcenter = Math.floor(ctx.canvas.width / 2);
    this.stars = []; // For the starfield background

    // Initialize palettes and sprites once on creation.
    this.setupPalettes();
    this.createTileSprites();
  }

  // --- Main Render Entry Point ---

  /**
   * Renders the entire game screen based on the provided state snapshot.
   * This is the only public method and acts as the main entry point for this class.
   * @param {object} snapshot - A snapshot of the current game state.
   * @param {Array<object>} snapshot.screenStack - Stack of active screens.
   * @param {Array<object>} snapshot.boardStates - Array of all player boards to draw.
   * @param {number} snapshot.ticks - The current master tick count for animations.
   * @param {string} snapshot.playerName - The name of the local player.
   * @param {boolean} snapshot.isHost - Whether the local player is the session host.
   * @param {Array<object>} snapshot.players - List of all players in the session.
   */
  render(snapshot) {
    const { screenStack, boardStates, ticks, playerName, isMultiplayer } = snapshot;

    // Clear the canvas at the start of every frame.
    this.ctx.clearRect(0, 0, this.ctx.canvas.width, this.ctx.canvas.height);

    // Derive the wild color from ticks. It's a purely visual effect.
    const wildColor = (ticks >> 3) % N_COLORS_DEFAULT;

    if (screenStack.includes(GAMEPLAY_SCREEN)) {
      this.ctx.fillStyle = '#000';
      this.ctx.fillRect(0, 0, this.ctx.canvas.width, this.ctx.canvas.height);
      this.drawStarfield(ticks);
      this.drawGameplay(boardStates, playerName, wildColor, isMultiplayer);
    } else {
      // Menu background - currently transparent
    }

    // Step 2: Draw the UI Layer (Menus) on top.
    const topScreen = top(screenStack);
    if (topScreen !== GAMEPLAY_SCREEN) {
      this.drawMenuBox(topScreen, snapshot);
    }
  }

  drawTombstone(snapshot) {
    const ctx = this.ctx;
    const xCtr = this.xcenter;
    const yCtr = TRACK_FRONT_Y;
    const w = TRACK_FRONT_WIDTH - 20;
    const h = 32;
    ctx.save();
    {
      ctx.translate(xCtr, yCtr);
      ctx.rotate(Math.sin(snapshot.ticks / 180));
      ctx.fillStyle = '#000';
      ctx.fillRect(-w/2, -h/2, w, h);
      ctx.fillStyle = '#fff';
      ctx.font = '16px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('Out.ᐟ', 0, 6);
      }
    ctx.restore();
  }

  drawGameplay(snapshot) {
    const { boardStates, playerName: localPlayerName, isMultiplayer } = snapshot;
    const boards = boardStates || [];
    let xPos = [0]; // Default position for single player.
    // Adjust x-positions for multiplayer layouts.
    if (boards.length === 2) xPos = [-100, 100];
    if (boards.length === 3) xPos = [0, -180, 180];

    boards.forEach(({ name, board }, i) => {
      if (!board) return; // Don't draw if a remote player's board hasn't been initialized.
      this.ctx.save();
      this.ctx.translate(xPos[i], 0);
      this.drawTrack();
      this.drawBin();
      this.drawTilesOnTrack(board, wildColor);
      this.drawTilesInBin(board, wildColor);
      this.drawHUD(board, name, name === localPlayerName);
      this.drawPaddleAndTiles(board, wildColor);
      if (isMultiplayer && board.lives <= 0) {
        this.drawTombstone(snapshot);
      }
      this.ctx.restore();
    });
  }

  /**
   * Draws a generic menu box with a title, options, and optional custom content.
   */
  drawMenuBox(menuState, snapshot) {
    const { ticks } = snapshot;
    const { menu, selectedIdx } = menuState;
    const canvas = this.ctx.canvas;
    const lineHeight = 12, menuMargin = 24;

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
    const menuWidth = canvas.width * 0.75;
    const menuLeft = (canvas.width - menuWidth) / 2;
    const menuTop = (canvas.height - menuHeight) / 2;

    // Draw the inset box background with transparency.
    this.ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
    this.ctx.fillRect(menuLeft, menuTop, menuWidth, menuHeight);

    // Draw decorations and title.
    this.ctx.font = '22px Montserrat, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    const menuTitleWidth = this.ctx.measureText(menu.title).width;
    this.ctx.fillStyle = '#000c';
    this.ctx.fillRect(menuLeft, menuTop - 30, menuTitleWidth + 8, 30);
    this.ctx.fillStyle = '#fff';
    this.ctx.fillText(menu.title, menuLeft, menuTop - 8);
    this.ctx.font = '12px monospace';
    this.ctx.lineWidth = 2;
    this.ctx.strokeStyle = '#a00';
    this.ctx.strokeRect(menuLeft, menuTop, menuWidth, menuHeight);

    // Draw custom content block if it should be shown.
    if (shouldShowContent && contentHeight > 0) {
      const contentX = menuLeft + menuMargin;
      const contentY = menuTop + menuMargin;
      if (content.renderFn) {
        // For complex content, call a dedicated render function.
        content.renderFn(this.ctx, { x: contentX, y: contentY, snapshot });
      } else if (content.text) {
        // For simple text, use a TextWriter.
        const text = typeof content.text === 'function' ? content.text(ticks) : content.text;
        const writer = new TextWriter(this.ctx, contentX, contentY, lineHeight);
        writer.write(text);
      }
    }

    // Draw menu options and selector using a TextWriter.
    const menuTextTop = menuTop + menuMargin + paddedContentHeight;
    const optionsWriter = new TextWriter(this.ctx, menuLeft + menuMargin, menuTextTop, lineHeight);

    menu.options.forEach((option, i) => {
      if (i === selectedIdx) {
        this.ctx.fillStyle = '#f00';
        this.ctx.beginPath();
        // Calculate indicator position based on the writer's current Y.
        this.ctx.arc(optionsWriter.x - 9, optionsWriter.y - (lineHeight / 2) + 1, 3.5, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.fillStyle = '#fff';
      }
      optionsWriter.write(option.label);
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
      [0, 0, 0], [3, 0, 0], [3, 1.67, 0], [3, 3, 0], [0, 2.67, 0.5], [0, 1, 3],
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

  drawPaddleAndTiles(state, wildColor) {
    const ctx = this.ctx;
    const paddleX = this.xcenter - TRACK_FRONT_WIDTH / 2 + state.paddleX * TILE_WIDTH + (TILE_WIDTH / 2) - (PADDLE_WIDTH / 2);
    const numTilesOnPaddle = countTilesOnPaddle(state);
    const paddleY = TRACK_FRONT_Y + TRACK_FRONT_HEIGHT + TILE_STACK_OFFSET * numTilesOnPaddle;

    ctx.fillStyle = '#cccccc'; ctx.fillRect(paddleX, paddleY, PADDLE_WIDTH, PADDLE_HEIGHT);
    ctx.fillStyle = '#999999'; ctx.fillRect(paddleX, paddleY + PADDLE_HEIGHT - 3, PADDLE_WIDTH, 3);

    let tileY = paddleY - TILE_BASE_HEIGHT;
    for (let y = numTilesOnPaddle - 1; y >= 0; y--) {
      let tileColor = state.paddleTileColors[y];
      if (tileColor === WILD_COLOR) tileColor = wildColor;
      const sprite = ASSETS.tileSprites[tileColor];
      if (sprite) ctx.drawImage(sprite, paddleX, tileY, TILE_WIDTH, TILE_BASE_HEIGHT);
      tileY -= TILE_STACK_OFFSET;
    }
  }

  drawTilesInBin(state, wildColor) {
    const ctx = this.ctx;
    const dst_w = BIN_WIDTH / N_LANES, dst_h = TILE_BASE_HEIGHT;
    const floorY = TRACK_FRONT_Y + BIN_TOTAL_HT + LIP_OFFSET;

    for (let y = 0; y < BIN_HEIGHT; y++) {
      for (let x = 0; x < N_LANES; x++) {
        let tile = state.binTileColor[y][x];
        if (tile) {
          let tileColor = (tile & 0x0F);
          if (tile & ATTR_MARKED) tileColor = state.tick & LINE_CLEAR_FLICKER ? tileColor : -1;
          else if (tileColor === WILD_COLOR) tileColor = wildColor;

          const sprite = ASSETS.tileSprites[tileColor];
          if (!sprite) continue;

          const dst_x = this.xcenter - (BIN_WIDTH / 2) + x / N_LANES * BIN_WIDTH;
          const dst_y = floorY - TILE_BASE_HEIGHT - (y * TILE_STACK_OFFSET);
          ctx.drawImage(sprite, dst_x, dst_y, dst_w, dst_h);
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
      if (tileColor === WILD_COLOR) tileColor = wildColor;

      const sprite = ASSETS.tileSprites[tileColor];
      if (sprite) ctx.drawImage(sprite, tileLeftX, tileBottomY - tileHeight, tileWidth, tileHeight);
    }
  }

  drawHUD(state, playerName, isLocal) {
    this.ctx.font = '10px monospace';
    this.ctx.textAlign = 'left';

    const writer = new TextWriter(this.ctx, 180, 11);

    if (playerName) {
      this.ctx.fillStyle = '#f0a020';
      writer.write(`${playerName} ${isLocal ? '(you)' : ''}`);
    }

    this.ctx.fillStyle = '#ffffff';
    writer.write(`Score: ${state.score}`);
    writer.write(`Lives: ${state.lives}`);
    writer.write(`Chain: ${state.chain}`);

    if (state.goalType !== GOALS.MARATHON) {
      const remaining = Math.max(0, state.goalTarget - state.goalCount);
      writer.write(`${remaining} ${state.goalType} to go`);
    }

    if (state.lineClearFreezeTime) {
      this.ctx.textAlign = 'center';
      this.ctx.fillStyle = '#22dd44';
      this.ctx.font = '16px sans-serif';
      this.ctx.fillText(`+${state.lastLCPoints}`, this.xcenter, TRACK_FRONT_Y + 50);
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
