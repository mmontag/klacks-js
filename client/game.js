/**
 * Klacks.js - A Klax Clone
 * Ported from the 2009 C/Allegro game "FK" by Damian Yerrick.
 * JavaScript port by Matt Montag, 2025.
 */

import {
  ACTIONS,
  GAME_SUMMARY_SCREEN,
  GAMEPLAY_SCREEN,
  LOBBY_HOST_SCREEN,
  LOBBY_SCREEN,
  MAIN_MENU,
  MENU_MAP,
  MULTIPLAYER_MENU,
  MULTIPLAYER_PAUSE_MENU,
  MULTIPLAYER_SUMMARY_SCREEN,
  PAUSE_MENU,
  ROOM_LIST_MENU,
} from './ui.js';
import { advanceBoard, BoardState } from './simulator.js';
import { PHASES, SIMULATION_TIMESTEP } from './constants.js';
import { NetBroker } from './broker.js';
import { Renderer } from './renderer.js';
import sound from './audio.js';
import { InputHandler, KEY_MAP, KEYS } from './input.js';
import { assert, top } from './utils.js';
import { VIRTUAL_WIDTH, updateResolution } from './resolution.js';

const myStorage = localStorage;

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

    this.state = {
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
          input: this.input,
        }
      ],
    };
    window.Klax = this; // Exposed for debugging

    this.attachKeyHandlers();
    this.attachTouchHandlers();

    window.addEventListener('beforeunload', () => {
      if (this.broker) this.broker.close(); // will trigger 'disconnect' event on the server
    });

    const resizeObserver = new ResizeObserver(entries => {
      for (let entry of entries) {
        const dpr = window.devicePixelRatio || 1;
        const { width, height } = entry.contentRect;
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        updateResolution(canvas);
        this.renderer.updateDimensions(VIRTUAL_WIDTH);
      }
    });
    resizeObserver.observe(canvas);
  }

  getLocalPlayer() {
    return this.state.players[0];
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
      if (this.state.isMultiplayer && top(this.state.screenStack) === GAMEPLAY_SCREEN) {
        this.broker.send('input', {
          tick: this.getLocalPlayer().board.tick,
          event: event,
        });
      }
    };

    window.addEventListener('keydown', keyHandler);
    window.addEventListener('keyup', keyHandler);
  }

  // MOBILE SUPPORT
  attachTouchHandlers() {
    if ('ontouchstart' in window || navigator.maxTouchPoints) {
      document.body.classList.add('touch-device');
      // Prevent scrolling on touch devices
      document.body.addEventListener('touchend', (e) => {
        e.preventDefault();
      }, { passive: false });
    }

    const buttons = document.querySelectorAll('[data-key]');
    buttons.forEach(button => {
      const action = button.dataset.key;
      const touchHandler = (e) => {
        const event = {
          type: e.type === 'touchstart' ? 'keydown' : 'keyup',
          action: action,
        };
        this.input.send(event);
      };

      button.addEventListener('touchstart', touchHandler, { passive: false });
      button.addEventListener('touchend', touchHandler, { passive: false });
    });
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
    this.state.isMultiplayer = false;
    this.state.players = [this.getLocalPlayer()];
    this.getLocalPlayer().isHost = false;
    console.log("Exited multiplayer mode.");
  }

  initMultiplayer(isHosting = false) {
    if (this.broker) return; // Already connected

    this.broker = new NetBroker('klacks');
    this.state.isMultiplayer = true;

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
        this.pushScreen(LOBBY_HOST_SCREEN);
      });
    }

    // --- Setup Socket Event Handlers ---
    const socket = this.broker.socket;

    socket.on('player-joined', (data) => {
      console.log(`Player ${data.playerName} (${data.playerId}) joined.`);
      sound.play('PLAYER_JOIN');
      if (data.playerId === this.getLocalPlayer().id) return; // Should not happen, but safeguard
      this.state.players.push({
        id: data.playerId,
        name: data.playerName,
        isLocal: false,
        isHost: false,
        board: null,
        input: new InputHandler(),
        inputQueue: [],
        commandQueue: [],
      });
    });

    socket.on('player-left', (data) => {
      console.log(`Player ${data.playerName} (${data.playerId}) has left.`);
      sound.play('PLAYER_LEAVE');
      this.state.players = this.state.players.filter(p => p.id !== data.playerId);
    });

    socket.on('start-game', (data) => {
      const { config } = data;
      console.log(`Starting game with seed ${config.seed}...`);
      sound.play('READY_SET_GO');
      this.state.screenStack = [GAMEPLAY_SCREEN]; // Switch to gameplay screen

      this.state.players.forEach(p => {
        p.board = new BoardState(config);
        p.board.lineClearFreezeTime = 3; // countdown to game start
        if (!p.isLocal) {
          p.board.phase = PHASES.P1_WAITING;
          p.input = new InputHandler();
          p.inputQueue = [];
          p.commandQueue = [];
        }
      });
      // Delayed start to absorb network jitter
      setTimeout(() => {
        this.state.players.forEach(p => {
          if (!p.isLocal) p.board.phase = PHASES.P2_PLAYING;
        });
      }, 250);
    });

    socket.on('input', (data) => {
      if (data.playerId === this.getLocalPlayer().id) return; // Don't process our own commands
      const player = this.state.players.find(p => p.id === data.playerId);
      if (player && player.inputQueue) {
        player.inputQueue.push(data);
      }
    });

    socket.on('new-host', (data) => {
      console.log(`Server assigned new host: ${data.hostId}`);
      this.state.players.forEach(p => p.isHost = (p.id === data.hostId));
      // If we are in the lobby and just became host, switch to host menu
      const currentScreen = top(this.state.screenStack);
      if (this.getLocalPlayer().isHost && currentScreen.menu === MENU_MAP[LOBBY_SCREEN]) {
        this.state.screenStack[this.state.screenStack.length-1] = { menu: MENU_MAP[LOBBY_HOST_SCREEN], selectedIdx: 0 };
      }
    });

    socket.on('room-list', (rooms) => {
      if (!this.getLocalPlayer().isHost) {
        if (rooms.length > MENU_MAP[ROOM_LIST_MENU].options.length)
          sound.play('PLAYER_JOIN');
        else if (rooms.length < MENU_MAP[ROOM_LIST_MENU].options.length)
          sound.play('PLAYER_LEAVE');
      }
      MENU_MAP[ROOM_LIST_MENU].options = rooms.map(room => ({
        label: `${room.name} ${'🧍‍♂️'.repeat(room.playerCount)}`,
        action: ACTIONS.JOIN_ROOM,
        payload: { roomId: room.id },
      }));
    });

    socket.on('game-summary', (data) => {
      this.state.multiplayerSummary = data;
      this.pushScreen(MULTIPLAYER_SUMMARY_SCREEN);
    });

    socket.on('game-command', (command) => {
      console.log('Received game-command:', command);
      for (const targetId of command.targets) {
        const player = this.state.players.find(p => p.id === targetId);
        player?.commandQueue.push(command);
      }
    });
  }

  start() {
    console.log("Starting game loop.");
    requestAnimationFrame(this.gameLoop);
  }

  startNewGame(config = {}) {
    console.log('Starting new game...');
    this.getLocalPlayer().board = new BoardState(config);
  }

  gameLoop(currentTimeMs) {
    const deltaTime = (this.lastTimeMs) ? (currentTimeMs - this.lastTimeMs) / 1000 : 0;
    this.lastTimeMs = currentTimeMs;
    this.accumulator += deltaTime;

    while (this.accumulator >= SIMULATION_TIMESTEP) {
      this.fixedUpdate(SIMULATION_TIMESTEP);
      this.accumulator -= SIMULATION_TIMESTEP;
    }

    this.renderer.render(this.state);

    this.state.players.forEach((player, i) => {
      const volume = player.isLocal ? 1.0 : 0.25;
      // TODO: dedicated sound channel for each player
      if (player.board) {
        player.board.soundsToPlay.forEach(s => sound.play(s, volume));
        player.board.soundsToPlay.clear();
      }
    });

    requestAnimationFrame(this.gameLoop);
  }

  emitLocalBoardEvents(player) {
    if (!player.board) return;
    if (!player.isLocal) return;
    if (!this.state.isMultiplayer) return;

    for (const event of player.board.events) {
      const message = { ...event, tick: player.board.tick };
      console.log('Sending event:', message);
      this.broker.send('game-event', message);
    }
    player.board.events = [];
  }

  fixedUpdate(timestep) {
    this.state.ticks++;

    this.input.update();
    const topScreen = top(this.state.screenStack);
    const localPlayer = this.getLocalPlayer();

    if (topScreen === GAMEPLAY_SCREEN && this.input.newKeys.has(KEYS.ESCAPE)) {
      sound.play('MENU_BACK');
      if (this.state.isMultiplayer) {
        this.pushScreen(MULTIPLAYER_PAUSE_MENU);
      } else {
        this.pushScreen(PAUSE_MENU);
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

    for (const player of this.state.players) {
      // This is disabled because we now check inside advanceBoard().
      // if (!player.board || player.board.suspended) continue;
      if (this.state.isMultiplayer)
        this.applyCommandQueue(player.commandQueue, player.input, player.board.tick);
      if (player.isLocal) {
        advanceBoard(player.board, this.input, timestep);
      } else {
        this.applyInputQueue(player.inputQueue, player.input, player.board.tick);
        player.input.update();
        advanceBoard(player.board, player.input, timestep);
      }
    }

    if (this.state.isMultiplayer) {
      this.emitLocalBoardEvents(localPlayer);
      if (localPlayer.board.isEnded() && !localPlayer.board.sentEndGame) {
        localPlayer.board.sentEndGame = true;
        this.broker.send('end-game', this.getLocalGameSummary());
      }
    } else {
      // We could make a distinction here between lives == 0 and isGoalReached().
      if (localPlayer.board.isEnded()) {
        console.log("Game Over! Final Score:", localPlayer.board.score);
        this.pushScreen(GAME_SUMMARY_SCREEN);
      }
    }
  }

  // inputQueue -> input
  applyInputQueue(inputQueue, input, currentTick) {
    while (inputQueue.length > 0) {
      const message = inputQueue[0];
      if (message.tick <= currentTick) {
        inputQueue.shift();
        if (message.event.type === 'FORFEIT') {
          input.commands.push(message.event);
        } else {
          input.send(message.event);
        }
      } else {
        break;
      }
    }
  }

  // commandQueue -> input.commands
  applyCommandQueue(commandQueue, input, currentTick) {
    while (commandQueue.length > 0) {
      const command = commandQueue[0];
      if (command.tick <= currentTick) {
        commandQueue.shift();
        // The commands are bolted on to the input. It's just another array.
        // We move commands from one array to another when the tick has elapsed.
        // Once they move into this array, they are handled immediately in advanceBoard.
        input.commands.push(command);
      } else {
        break;
      }
    }
  }
  
  pushScreen(menuName, selectedIdx = 0) {
    assert(MENU_MAP[menuName], `Invalid menu name: ${menuName}`);
    this.state.screenStack.push({ menu: MENU_MAP[menuName], selectedIdx });
  }

  getLocalGameSummary() {
    const localPlayer = this.getLocalPlayer();
    return {
      score: localPlayer.board.score,
      bestChain: localPlayer.board.bestChain,
      bestChainScore: localPlayer.board.bestChainScore,
    };
  }

  handleAction(action, payload) {
    switch (action) {
      case ACTIONS.PUSH_SCREEN:
        this.pushScreen(payload);
        break;
      case ACTIONS.POP_SCREEN:
        if (this.state.screenStack.length > 1) {
          const popAction = top(this.state.screenStack)?.menu?.popAction;
          if (popAction) {
            this.handleAction(popAction);
          }
          this.state.screenStack.pop();
        }
        break;
      case ACTIONS.START_GAME:
        this.startNewGame(payload || this.getLocalPlayer().board.getConfig());
        this.state.screenStack = [GAMEPLAY_SCREEN];
        break;
      case ACTIONS.QUIT_TO_MAIN_MENU:
        if (this.broker) this.exitMultiplayer();
        this.state.screenStack = [{ menu: MENU_MAP[MAIN_MENU], selectedIdx: 0 }];
        break;
      case ACTIONS.EDIT_PLAYER_NAME:
        this.promptForPlayerName();
        break;
      case ACTIONS.HOST_MULTIPLAYER:
        this.initMultiplayer(true);
        break;
      case ACTIONS.JOIN_MULTIPLAYER:
        this.initMultiplayer(false);
        this.pushScreen(ROOM_LIST_MENU);
        break;
      case ACTIONS.JOIN_ROOM:
        this.broker.send('join-room', payload, (response) => {
          if (response.error) { return console.error(response.error); }
          this.getLocalPlayer().id = response.playerId;
          this.getLocalPlayer().isHost = (response.hostId === this.getLocalPlayer().id);

          // Add players already in the room to our remote players map
          response.players.forEach(p => {
            if (p.id !== this.getLocalPlayer().id) {
              this.state.players.push({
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
          this.pushScreen(LOBBY_SCREEN);
        });
        break;
      case ACTIONS.LEAVE_ROOM:
        if (this.broker) {
          this.broker.send('leave-room');
          if (this.getLocalPlayer().isHost) {
            // If the host leaves, we should exit multiplayer
            this.exitMultiplayer();
          } else {
            this.state.players = [this.getLocalPlayer()]; // Reset to local player only
          }
        }
        break;
      case ACTIONS.RETURN_TO_LOBBY:
        if (this.broker) {
          const localBoard = this.getLocalPlayer().board;

          // Simulation in-band message for the tombstone
          if (localBoard.isPlaying()) {
            this.broker.send('input', {
              tick: localBoard.tick,
              event: { type: 'FORFEIT' },
            });
          }

          // Out-of-band message reporting the final score to the server
          if (!localBoard.sentEndGame) {
            this.broker.send('end-game', this.getLocalGameSummary());
            localBoard.sentEndGame = true;
          }

          // HACK: reconstruct the screen stack
          const lobbyScreen = this.getLocalPlayer().isHost ? LOBBY_HOST_SCREEN : LOBBY_SCREEN;
          this.state.screenStack = [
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
          this.broker.send('start-game', { config: { seed, lives: 100 } });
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
