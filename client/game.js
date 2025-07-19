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
    this.input = new InputHandler();
    this.lastTimeMs = 0;
    this.accumulator = 0;
    this.gameLoop = this.gameLoop.bind(this);

    this.broker = null;

    this.renderer = new Renderer(this.ctx);

    this.gameState = {
      screenStack: [{ menu: MENU_MAP[MAIN_MENU], selectedIdx: 0 }],
      ticks: 0,
      isMultiplayer: false,
      players: [
        {
          id: null,
          name: myStorage.getItem('playerName'),
          isLocal: true,
          isHost: false,
          board: new BoardState(),
        }
      ],
    };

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

  getLocalPlayer() {
    return this.gameState.players[0];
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
      if (this.gameState.isMultiplayer && top(this.gameState.screenStack) === GAMEPLAY_SCREEN) {
        this.broker.send('input', {
          tick: this.getLocalPlayer().board.tick,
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
      this.getLocalPlayer().name ?? '');
    if (playerName) {
      // Trim whitespace and limit to 10 characters
      playerName = playerName.trim().substring(0, 10);
      this.getLocalPlayer().name = playerName;
      myStorage.setItem('playerName', playerName);
    }
  }

  exitMultiplayer() {
    if (this.broker) {
      this.broker.close();
      this.broker = null;
    }
    this.gameState.isMultiplayer = false;
    this.gameState.players = [this.getLocalPlayer()];
    this.getLocalPlayer().isHost = false;
    console.log("Exited multiplayer mode.");
  }

  initMultiplayer(isHosting = false) {
    if (this.broker) return; // Already connected

    this.broker = new NetBroker('klacks');
    this.gameState.isMultiplayer = true;

    while (!this.getLocalPlayer().name) {
      this.promptForPlayerName();
    }

    if (this.getLocalPlayer().name) {
      this.broker.send('player-info', { playerName: this.getLocalPlayer().name });
    }

    if (isHosting) {
      this.getLocalPlayer().isHost = true;
      this.broker.send('create-room', {}, (response) => {
        if (response.error) {
          console.error(response.error);
          this.exitMultiplayer();
          return;
        }
        this.getLocalPlayer().id = response.playerId;
        this.gameState.screenStack.push({ menu: MENU_MAP[LOBBY_HOST_SCREEN], selectedIdx: 0 });
      });
    }

    // --- Setup Socket Event Handlers ---
    const socket = this.broker.socket;

    socket.on('player-joined', (data) => {
      console.log(`Player ${data.playerName} (${data.playerId}) joined.`);
      if (data.playerId === this.getLocalPlayer().id) return; // Should not happen, but safeguard
      this.gameState.players.push({
        id: data.playerId,
        name: data.playerName,
        isLocal: false,
        isHost: false,
        board: null,
        input: new InputHandler(),
        buffer: [],
      });
    });

    socket.on('player-left', (data) => {
      console.log(`Player ${data.playerName} (${data.playerId}) has left.`);
      this.gameState.players = this.gameState.players.filter(p => p.id !== data.playerId);
    });

    socket.on('start-game', (data) => {
      const { config } = data;
      console.log(`Starting game with seed ${config.seed}...`);
      this.gameState.screenStack = [GAMEPLAY_SCREEN]; // Switch to gameplay screen
      this.gameState.players.forEach(p => {
        p.board = new BoardState(config);
        if (!p.isLocal) {
          p.board.suspended = true;
          p.buffer = [];
        }
      });
      // Delayed start to absorb network jitter
      setTimeout(() => {
        this.gameState.players.forEach(p => {
          if (!p.isLocal) p.board.suspended = false;
        });
      }, 250);
    });

    socket.on('input', (data) => {
      const player = this.gameState.players.find(p => p.id === data.playerId);
      if (player && player.buffer) {
        player.buffer.push(data);
      }
    });

    socket.on('new-host', (data) => {
      console.log(`Server assigned new host: ${data.hostId}`);
      this.gameState.players.forEach(p => p.isHost = (p.id === data.hostId));
      // If we are in the lobby and just became host, switch to host menu
      const currentScreen = top(this.gameState.screenStack);
      if (this.getLocalPlayer().isHost && currentScreen.menu === MENU_MAP[LOBBY_SCREEN]) {
        this.gameState.screenStack[this.gameState.screenStack.length-1] = { menu: MENU_MAP[LOBBY_HOST_SCREEN], selectedIdx: 0 };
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
      this.gameState.screenStack.push({ menu: MENU_MAP[MULTIPLAYER_SUMMARY_SCREEN], selectedIdx: 0 });
    });
  }

  start() {
    console.log("Klacks.js Initialized. Starting game loop.");
    requestAnimationFrame(this.gameLoop);
  }

  startNewGame(config = {}) {
    console.log('Starting new game...');
    this.getLocalPlayer().board = new BoardState(config);
  }

  isSinglePlayer() {
    return !this.gameState.isMultiplayer;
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
    this.getLocalPlayer().board.soundsToPlay.forEach(s => sound.play(s));
    this.getLocalPlayer().board.soundsToPlay.clear();

    requestAnimationFrame(this.gameLoop);
  }

  fixedUpdate(timestep) {
    this.gameState.ticks++;

    this.input.update();
    const topScreen = top(this.gameState.screenStack);
    if (topScreen === GAMEPLAY_SCREEN && this.input.newKeys.has(KEYS.ESCAPE)) {
      sound.play('MENU_BACK');
      if (this.gameState.isMultiplayer) {
        this.gameState.screenStack.push({ menu: MENU_MAP[MULTIPLAYER_PAUSE_MENU], selectedIdx: 0 });
      } else {
        this.gameState.screenStack.push({ menu: MENU_MAP[PAUSE_MENU], selectedIdx: 0 });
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

    for (const player of this.gameState.players) {
      if (!player.board || player.board.suspended) continue;
      
      if (player.isLocal) {
        advanceBoard(player.board, this.input, timestep);
      } else {
        const currentTick = player.board.tick;
        this.applyBufferToInput(player.buffer, player.input, currentTick);
        player.input.update();
        advanceBoard(player.board, player.input, timestep);
      }
    }

    if (this.isSinglePlayer()) {
      const localPlayer = this.getLocalPlayer();
      if (localPlayer.board.lives <= 0) {
        console.log("Game Over! Final Score:", localPlayer.board.score);
        this.gameState.screenStack.push({ menu: MENU_MAP[GAME_SUMMARY_SCREEN], selectedIdx: 0 });
      } else if (localPlayer.board.isGoalReached()) {
        console.log("Goal Achieved! Final Score:", localPlayer.board.score);
        this.gameState.screenStack.push({ menu: MENU_MAP[GAME_SUMMARY_SCREEN], selectedIdx: 0 });
      }
    } else {
      const localPlayer = this.getLocalPlayer();
      const remotePlayers = this.gameState.players.slice(1);
      if (localPlayer.board.lives <= 0) {
        // This is a no-op in multiplayer mode. Other players will continue.
        // The renderer is responsible for showing the "Eliminated" state.
      } else if (!remotePlayers.some(p => p.board.lives > 0)) {
        console.log("You are the last player standing! You win!");
        this.gameState.screenStack.push({ menu: MENU_MAP[MULTIPLAYER_SUMMARY_SCREEN], selectedIdx: 0 });
        this.broker.send('winner');
      } else if (localPlayer.board.isGoalReached()) {
        console.log("Goal Achieved! Final Score:", localPlayer.board.score);
        this.gameState.screenStack.push({ menu: MENU_MAP[MULTIPLAYER_SUMMARY_SCREEN], selectedIdx: 0 });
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

  draw() {
    this.renderer.render(this.gameState);
  }

  handleAction(action, payload) {
    switch (action) {
      case ACTIONS.PUSH_SCREEN:
        this.gameState.screenStack.push({ menu: MENU_MAP[payload], selectedIdx: 0 });
        break;
      case ACTIONS.POP_SCREEN:
        if (this.gameState.screenStack.length > 1) {
          const popAction = top(this.gameState.screenStack)?.menu?.popAction;
          if (popAction) {
            this.handleAction(popAction);
          }
          this.gameState.screenStack.pop();
        }
        break;
      case ACTIONS.START_GAME:
        this.startNewGame(payload || this.getLocalPlayer().board.getConfig());
        this.gameState.screenStack = [GAMEPLAY_SCREEN];
        break;
      case ACTIONS.QUIT_TO_MAIN_MENU:
        if (this.broker) this.exitMultiplayer();
        this.gameState.screenStack = [{ menu: MENU_MAP[MAIN_MENU], selectedIdx: 0 }];
        break;
      case ACTIONS.EDIT_PLAYER_NAME:
        this.promptForPlayerName();
        break;
      case ACTIONS.HOST_MULTIPLAYER:
        this.initMultiplayer(true);
        break;
      case ACTIONS.JOIN_MULTIPLAYER:
        this.initMultiplayer(false);
        this.gameState.screenStack.push({ menu: MENU_MAP[ROOM_LIST_MENU], selectedIdx: 0 });
        break;
      case ACTIONS.JOIN_ROOM:
        this.broker.send('join-room', payload, (response) => {
          if (response.error) { return console.error(response.error); }
          this.getLocalPlayer().id = response.playerId;
          this.getLocalPlayer().isHost = (response.hostId === this.getLocalPlayer().id);

          // Add players already in the room to our remote players map
          response.players.forEach(p => {
            if (p.id !== this.getLocalPlayer().id) {
              this.gameState.players.push({
                id: p.id,
                name: p.name,
                isLocal: false,
                isHost: false,
                board: null,
                input: new InputHandler(),
                buffer: [],
              });
            }
          });
          this.gameState.screenStack.push({ menu: MENU_MAP[LOBBY_SCREEN], selectedIdx: 0 });
        });
        break;
      case ACTIONS.LEAVE_ROOM:
        if (this.broker) {
          this.broker.send('leave-room');
          if (this.getLocalPlayer().isHost) {
            // If the host leaves, we should exit multiplayer
            this.exitMultiplayer();
          }
        }
        break;
      case ACTIONS.RETURN_TO_LOBBY:
        if (this.broker) {
          // HACK: reconstruct the screen stack
          const lobbyScreen = this.getLocalPlayer().isHost ? LOBBY_HOST_SCREEN : LOBBY_SCREEN;
          this.gameState.screenStack = [
            { menu: MENU_MAP[MAIN_MENU], selectedIdx: 0 },
            { menu: MENU_MAP[MULTIPLAYER_MENU], selectedIdx: 0 },
            { menu: MENU_MAP[lobbyScreen], selectedIdx: 0 },
          ];
        }
        break;
      case ACTIONS.START_MULTIPLAYER_GAME:
        if (this.getLocalPlayer().isHost) {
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
