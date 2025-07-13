/**
 * Klacks.js - A Klax Clone
 * Ported from the 2009 C/Allegro game "FK" by Damian Yerrick.
 * JavaScript port by Matt Montag, 2025.
 */

import {
  ACTIONS,
  MENU_MAP,
  MAIN_MENU,
  PAUSE_MENU,
  GAMEPLAY_SCREEN,
  LOBBY_HOST_SCREEN,
  LOBBY_SCREEN,
  ROOM_LIST_MENU,
  MULTIPLAYER_PAUSE_MENU,
} from './ui.js';
import { addPoints, lineCheck, lineClear } from './linecheck.js';
import {
  FKGOAL_MARATHON,
  FKGOAL_TILES,
  FRETS_PER_SECOND,
  KEY_REPEAT_DELAY,
  N_INITIAL_LIVES,
  N_LANES,
  PADDLE_STACK_HEIGHT,
  SIMULATION_HZ,
  SIMULATION_TIMESTEP,
  TOSS_DEPTH,
  N_COLORS_DEFAULT,
  TRACK_DEPTH,
  BIN_HEIGHT,
} from './constants.js';
import { NetBroker } from './broker.js';
import { Renderer } from './renderer.js';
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

const myStorage = sessionStorage;

// --- Utility Functions (Stateless Helpers) ---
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
      suspended: this.suspended,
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
    this.suspended = config.suspended ?? false;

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
    this.screenStack = [{ menu: MENU_MAP[MAIN_MENU], selectedIdx: 0 }];
    this.playerId = null;
    this.ticks = 0;

    /**
     * @type {BoardState}
     */
    this.localBoard = new BoardState();
    this.input = new InputHandler(this.playerId);
    this.lastTimeMs = 0;
    this.accumulator = 0;
    this.gameLoop = this.gameLoop.bind(this);
    this.playerName = myStorage.getItem('playerName');

    this.broker = null;
    this.isSessionHost = false;

    this.remotePlayers = new Map();

    this.renderer = new Renderer(this.ctx);

    this.attachKeyHandlers();

    window.addEventListener('beforeunload', () => {
      if (this.broker) this.broker.close(); // will trigger 'disconnect' event on the server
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

      // If in a multiplayer game, send the input to the server
      if (this.broker && top(this.screenStack) === GAMEPLAY_SCREEN) {
        this.broker.send('input', {
          tick: this.localBoard.tick,
          event: event,
        });
      }
    };

    window.addEventListener('keydown', keyHandler);
    window.addEventListener('keyup', keyHandler);
  }

  promptForPlayerName() {
    let playerName = prompt(
      'Enter your player name (up to 10 characters):',
      this.playerName ?? '');
    if (playerName) {
      // Trim whitespace and limit to 10 characters
      playerName = playerName.trim().substring(0, 10);
      this.playerName = playerName;
      myStorage.setItem('playerName', playerName);
    }
  }

  exitMultiplayer() {
    if (this.broker) {
      this.broker.close();
      this.broker = null;
    }
    this.remotePlayers.clear();
    this.isSessionHost = false;
    this.playerId = null;
    console.log("Exited multiplayer mode.");
  }

  initMultiplayer(isHosting = false) {
    if (this.broker) return; // Already connected

    this.broker = new NetBroker('klacks');

    while (!this.playerName) {
      this.promptForPlayerName();
    }

    if (this.playerName) {
      this.broker.send('player-info', { playerName: this.playerName });
    }

    if (isHosting) {
      this.isSessionHost = true;
      this.broker.send('create-room', {}, (response) => {
        if (response.error) {
          console.error(response.error);
          this.exitMultiplayer();
          return;
        }
        this.playerId = response.playerId;
        this.screenStack.push({ menu: MENU_MAP[LOBBY_HOST_SCREEN], selectedIdx: 0 });
      });
    }

    // --- Setup Socket Event Handlers ---
    const socket = this.broker.socket;

    socket.on('player-joined', (data) => {
      console.log(`Player ${data.playerName} (${data.playerId}) joined.`);
      if (data.playerId === this.playerId) return; // Should not happen, but safeguard
      this.remotePlayers.set(data.playerId, {
        id: data.playerId,
        name: data.playerName,
        board: null,
        input: new InputHandler(),
        buffer: [],
      });
    });

    socket.on('player-left', (data) => {
      console.log(`Player ${data.playerName} (${data.playerId}) has left.`);
      this.remotePlayers.delete(data.playerId);
    });

    socket.on('start-game', (data) => {
      console.log(`Starting game...`);
      const config = data.payload;
      this.screenStack = [GAMEPLAY_SCREEN]; // Switch to gameplay screen
      this.localBoard.reset(config);
      // Initialize boards for all remote players
      this.remotePlayers.forEach(p => p.board = new BoardState(config));
      this.remotePlayers.forEach(p => p.board.suspended = true);
      // Delayed start to absorb network jitter
      setTimeout(() => {
        this.remotePlayers.forEach(p => p.board.suspended = false);
      }, 250);
    });

    socket.on('input', (data) => {
      const player = this.remotePlayers.get(data.playerId);
      if (player && player.buffer) {
        player.buffer.push(data);
      }
    });

    socket.on('new-host', (data) => {
      console.log(`Server assigned new host: ${data.hostId}`);
      this.isSessionHost = (data.hostId === this.playerId);
      // If we are in the lobby and just became host, switch to host menu
      const currentScreen = top(this.screenStack);
      if (this.isSessionHost && currentScreen.menu === MENU_MAP[LOBBY_SCREEN]) {
        this.screenStack[this.screenStack.length-1] = { menu: MENU_MAP[LOBBY_HOST_SCREEN], selectedIdx: 0 };
      }
    });

    socket.on('room-list', (rooms) => {
      MENU_MAP[ROOM_LIST_MENU].options = rooms.map(room => ({
        label: `${room.name} ${'🧍‍♂️'.repeat(room.playerCount)}`,
        action: ACTIONS.JOIN_ROOM,
        payload: { roomId: room.id },
      }));
      console.log('Updated room list:', rooms);
    });
  }

  start() {
    console.log("Klacks.js Initialized. Starting game loop.");
    requestAnimationFrame(this.gameLoop);
  }

  startNewGame(config = {}) {
    console.log('Starting new game...');
    const board = this.localBoard;
    board.reset(config);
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
    const deltaTime = (this.lastTimeMs) ? (currentTimeMs - this.lastTimeMs) / 1000 : 0;
    this.lastTimeMs = currentTimeMs;
    this.accumulator += deltaTime;

    while (this.accumulator >= SIMULATION_TIMESTEP) {
      this.fixedUpdate(SIMULATION_TIMESTEP);
      this.accumulator -= SIMULATION_TIMESTEP;
    }

    this.draw();
    this.localBoard.soundsToPlay.forEach(soundName => sound.play(soundName));
    this.localBoard.soundsToPlay.clear();

    requestAnimationFrame(this.gameLoop);
  }

  fixedUpdate(timestep) {
    this.ticks++;

    this.input.update();
    const topScreen = top(this.screenStack);
    if (topScreen === GAMEPLAY_SCREEN && this.input.newKeys.has(ESCAPE)) {
      sound.play('MENU_BACK');
      if (this.broker) {
        this.screenStack.push({ menu: MENU_MAP[MULTIPLAYER_PAUSE_MENU], selectedIdx: 0 });
      } else {
        this.screenStack.push({ menu: MENU_MAP[PAUSE_MENU], selectedIdx: 0 });
      }
      return;
    }

    if (topScreen !== GAMEPLAY_SCREEN) {
      this.handleMenuInput();
      this.input.keys.clear();
      if (topScreen.menu !== MENU_MAP[MULTIPLAYER_PAUSE_MENU]) {
        return;
      }
    }

    this.advanceBoard(this.localBoard, this.input, timestep);

    for (const { board, input, buffer } of this.remotePlayers.values()) {
      if (!board || board.suspended) continue;
      const currentTick = board.tick;
      this.applyBufferToInput(buffer, input, currentTick);
      input.update();
      this.advanceBoard(board, input, timestep);
    }

    if (this.localBoard.lives <= 0) {
      console.log("Game Over! Final Score:", this.localBoard.score);
      this.startNewGame();
    }
  }

  applyBufferToInput(buffer, input, currentTick) {
    while (buffer.length > 0) {
      const message = buffer[0];
      if (message.tick <= currentTick) {
        buffer.shift();
        input.send(message.event);
      } else {
        break;
      }
    }
  }

  /**
   * Assembles a "snapshot" of the current game state and passes it to the Renderer.
   * This is now the single point of contact between the game logic and the rendering engine.
   */
  draw() {
    const topScreen = top(this.screenStack);
    let context;
    if (topScreen === GAMEPLAY_SCREEN) {
      context = 'InGame';
    } else if (topScreen.menu === MENU_MAP[PAUSE_MENU] || topScreen.menu === MENU_MAP[MULTIPLAYER_PAUSE_MENU]) {
      context = 'Paused';
    } else {
      context = 'MainMenu';
    }

    // Assemble the snapshot of all state the renderer needs.
    const snapshot = {
      context: context,
      boardStates: [{ name: this.playerName, board: this.localBoard }, ...this.remotePlayers.values()],
      currentMenu: topScreen === GAMEPLAY_SCREEN ? null : topScreen,
      ticks: this.ticks,
      playerName: this.playerName,
      isHost: this.isSessionHost,
      players: [
        { id: this.playerId, name: this.playerName },
        ...Array.from(this.remotePlayers.values(), p => ({ id: p.id, name: p.name }))
      ],
    };

    // Pass the snapshot to the renderer.
    this.renderer.render(snapshot);
  }

  handleAction(action, payload) {
    switch (action) {
      case ACTIONS.PUSH_SCREEN:
        this.screenStack.push({ menu: MENU_MAP[payload], selectedIdx: 0 });
        break;
      case ACTIONS.POP_SCREEN:
        if (this.screenStack.length > 1) {
          const popAction = top(this.screenStack)?.menu?.popAction;
          if (popAction) {
            this.handleAction(popAction);
          }
          this.screenStack.pop();
        }
        break;
      case ACTIONS.START_GAME:
        this.startNewGame(payload);
        this.screenStack = [GAMEPLAY_SCREEN];
        break;
      case ACTIONS.QUIT_TO_MAIN_MENU:
        if (this.broker) this.exitMultiplayer();
        this.screenStack = [{ menu: MENU_MAP[MAIN_MENU], selectedIdx: 0 }];
        break;
      case ACTIONS.EDIT_PLAYER_NAME:
        this.promptForPlayerName();
        break;
      case ACTIONS.HOST_MULTIPLAYER:
        this.initMultiplayer(true);
        break;
      case ACTIONS.JOIN_MULTIPLAYER:
        this.initMultiplayer(false);
        this.screenStack.push({ menu: MENU_MAP[ROOM_LIST_MENU], selectedIdx: 0 });
        break;
      case ACTIONS.JOIN_ROOM:
        this.broker.send('join-room', payload, (response) => {
          if (response.error) { return console.error(response.error); }
          this.playerId = response.playerId;
          this.isSessionHost = (response.hostId === this.playerId);

          // Add players already in the room to our remote players map
          response.players.forEach(p => {
            if (p.id !== this.playerId && !this.remotePlayers.has(p.id)) {
              this.remotePlayers.set(p.id, {
                id: p.id,
                name: p.name,
                board: new BoardState(this.localBoard.getConfig()),
                input: new InputHandler(),
                buffer: [],
              });
            }
          });
          this.screenStack.push({ menu: MENU_MAP[LOBBY_SCREEN], selectedIdx: 0 });
        });
        break;
      case ACTIONS.LEAVE_ROOM:
        if (this.broker) {
          this.broker.send('leave-room');
          this.remotePlayers.clear();
          if (this.isSessionHost) {
            // If the host leaves, we should exit multiplayer
            this.exitMultiplayer();
          }
        }
        break;
      case ACTIONS.START_MULTIPLAYER_GAME:
        if (this.isSessionHost) {
          const config = new BoardState().getConfig();
          // We don't switch screens here; we wait for the 'start-game' broadcast
          this.broker.send('start-game', { payload: config });
        }
        break;
      case ACTIONS.EXIT_MULTIPLAYER:
        this.exitMultiplayer();
        break;
    }
  }

  handleMenuInput() {
    let screen = top(this.screenStack);
    const opts = screen.menu.options;
    if (this.input.newKeys.has(UP) || this.input.newKeys.has(DOWN)) {
      let delta = this.input.newKeys.has(UP) ? -1 : 1;
      screen.selectedIdx = (screen.selectedIdx + delta + opts.length) % opts.length;
      sound.play('MENU_MOVE');
    }
    else if (this.input.newKeys.has(SELECT)) {
      const opt = opts[screen.selectedIdx];
      if (opt && opt.action) this.handleAction(opt.action, opt.payload);
      sound.play('MENU_SELECT');
    } else if (this.input.newKeys.has(BACK)) {
      this.handleAction(ACTIONS.POP_SCREEN);
      sound.play('MENU_BACK');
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
