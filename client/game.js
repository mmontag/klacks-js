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
  GAME_SUMMARY_SCREEN,
  MULTIPLAYER_SUMMARY_SCREEN,
  MULTIPLAYER_MENU,
} from './ui.js';
import { BoardState, advanceBoard } from './simulator.js';
import {
  DRAW_EVERY_NTH_TICK,
  SIMULATION_TIMESTEP,
} from './constants.js';
import { NetBroker } from './broker.js';
import { Renderer } from './renderer.js';
import sound from './audio.js';
import { InputHandler, KEY_MAP, KEYS } from './input.js';
import { top } from './utils.js';


const myStorage = sessionStorage;

// --- The Main Game Class ---
class Game {
  constructor(canvasId) {
    const canvas = document.getElementById(canvasId);
    this.ctx = canvas.getContext('2d', { alpha: true });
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
        input: null,
        buffer: [],
      });
    });

    socket.on('player-left', (data) => {
      console.log(`Player ${data.playerName} (${data.playerId}) has left.`);
      this.remotePlayers.delete(data.playerId);
    });

    socket.on('start-game', (data) => {
      const { config } = data;
      console.log(`Starting game with seed ${config.seed}...`);
      this.screenStack = [GAMEPLAY_SCREEN]; // Switch to gameplay screen
      this.localBoard = new BoardState(config);
      // Initialize boards for all remote players
      this.remotePlayers.forEach(p => {
        p.board = new BoardState(config);
        p.board.suspended = true;
        p.buffer = [];
        p.input = new InputHandler();
      });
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

    socket.on('winner', (data) => {
      console.log(`${data.playerName} has won the match.`);
      this.screenStack.push({ menu: MENU_MAP[MULTIPLAYER_SUMMARY_SCREEN], selectedIdx: 0 });
    });
  }

  start() {
    console.log("Klacks.js Initialized. Starting game loop.");
    requestAnimationFrame(this.gameLoop);
  }

  startNewGame(config = {}) {
    console.log('Starting new game...');
    this.localBoard = new BoardState(config);
  }

  isSinglePlayer() {
    return !this.broker;
  }

  gameLoop(currentTimeMs) {
    const deltaTime = (this.lastTimeMs) ? (currentTimeMs - this.lastTimeMs) / 1000 : 0;
    this.lastTimeMs = currentTimeMs;
    this.accumulator += deltaTime;

    while (this.accumulator >= SIMULATION_TIMESTEP) {
      this.fixedUpdate(SIMULATION_TIMESTEP);
      this.accumulator -= SIMULATION_TIMESTEP;
    }

    if (this.ticks % DRAW_EVERY_NTH_TICK <= 1)
      this.draw();
    this.localBoard.soundsToPlay.forEach(s => sound.play(s));
    this.localBoard.soundsToPlay.clear();

    requestAnimationFrame(this.gameLoop);
  }

  fixedUpdate(timestep) {
    this.ticks++;

    this.input.update();
    const topScreen = top(this.screenStack);
    if (topScreen === GAMEPLAY_SCREEN && this.input.newKeys.has(KEYS.ESCAPE)) {
      sound.play('MENU_BACK');
      if (this.broker) {
        this.screenStack.push({ menu: MENU_MAP[MULTIPLAYER_PAUSE_MENU], selectedIdx: 0 });
      } else {
        this.screenStack.push({ menu: MENU_MAP[PAUSE_MENU], selectedIdx: 0 });
      }
      return;
    }

    if (topScreen !== GAMEPLAY_SCREEN) {
      this.handleMenuInput(this.input, topScreen);
      this.input.keys.clear();
      if (topScreen.menu !== MENU_MAP[MULTIPLAYER_PAUSE_MENU]) {
        return;
      }
    }

    if (!this.localBoard.suspended) {
      advanceBoard(this.localBoard, this.input, timestep);
    }

    for (const { board, input, buffer } of this.remotePlayers.values()) {
      if (!board || board.suspended) continue;
      const currentTick = board.tick;
      this.applyBufferToInput(buffer, input, currentTick);
      input.update();
      advanceBoard(board, input, timestep);
    }

    if (this.isSinglePlayer()) {
      if (this.localBoard.lives <= 0) {
        console.log("Game Over! Final Score:", this.localBoard.score);
        this.screenStack.push({ menu: MENU_MAP[GAME_SUMMARY_SCREEN], selectedIdx: 0 });
      } else if (this.localBoard.isGoalReached()) {
        console.log("Goal Achieved! Final Score:", this.localBoard.score);
        this.screenStack.push({ menu: MENU_MAP[GAME_SUMMARY_SCREEN], selectedIdx: 0 });
      }
    } else {
      if (this.localBoard.lives <= 0) {
        // This is a no-op in multiplayer mode. Other players will continue.
        // The renderer is responsible for showing the "Eliminated" state.
      } else if (!this.remotePlayers.values().some(p => p.board.lives > 0)) {
        console.log("You are the last player standing! You win!");
        this.screenStack.push({ menu: MENU_MAP[MULTIPLAYER_SUMMARY_SCREEN], selectedIdx: 0 });
        this.broker.send('winner');
      } else if (this.localBoard.isGoalReached()) {
        console.log("Goal Achieved! Final Score:", this.localBoard.score);
        this.screenStack.push({ menu: MENU_MAP[MULTIPLAYER_SUMMARY_SCREEN], selectedIdx: 0 });
        this.broker.send('winner');
      }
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
    // Assemble the snapshot of all state the renderer needs.
    const snapshot = {
      screenStack: this.screenStack,
      boardStates: [{ name: this.playerName, board: this.localBoard }, ...this.remotePlayers.values()],
      ticks: this.ticks,
      playerName: this.playerName,
      isMultiplayer: !!this.broker,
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
        this.startNewGame(payload || this.localBoard.getConfig());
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
                board: null,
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
      case ACTIONS.RETURN_TO_LOBBY:
        if (this.broker) {
          // HACK: reconstruct the screen stack
          const lobbyScreen = this.isSessionHost ? LOBBY_HOST_SCREEN : LOBBY_SCREEN;
          this.screenStack = [
            { menu: MENU_MAP[MAIN_MENU], selectedIdx: 0 },
            { menu: MENU_MAP[MULTIPLAYER_MENU], selectedIdx: 0 },
            { menu: MENU_MAP[lobbyScreen], selectedIdx: 0 },
          ];
        }
        break;
      case ACTIONS.START_MULTIPLAYER_GAME:
        if (this.isSessionHost) {
          // Make sure the config includes a shared seed
          const seed = Date.now() % 10000;
          // We don't switch screens here; we wait for the 'start-game' broadcast
          this.broker.send('start-game', { config: { seed } });
        }
        break;
      case ACTIONS.EXIT_MULTIPLAYER:
        this.exitMultiplayer();
        break;
    }
  }

  handleMenuInput(input, screen) {
    const opts = screen.menu.options;
    if (input.newKeys.has(KEYS.UP) || input.newKeys.has(KEYS.DOWN)) {
      let delta = input.newKeys.has(KEYS.UP) ? -1 : 1;
      screen.selectedIdx = (screen.selectedIdx + delta + opts.length) % opts.length;
      sound.play('MENU_MOVE');
    }
    else if (input.newKeys.has(KEYS.SELECT)) {
      const opt = opts[screen.selectedIdx];
      if (opt && opt.action) this.handleAction(opt.action, opt.payload);
      sound.play('MENU_SELECT');
    } else if (input.newKeys.has(KEYS.BACK)) {
      this.handleAction(ACTIONS.POP_SCREEN);
      sound.play('MENU_BACK');
    }
  }
}


// --- Application Entry Point ---
window.addEventListener('load', () => {
  const game = new Game('game-canvas');
  game.start();
});
