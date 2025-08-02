import { GOALS } from './constants.js';
import { TextWriter } from './renderer.js';
import { loadAssetToCanvas } from './utils.js';

export const ACTIONS = {
  PUSH_SCREEN: 'pushScreen',
  POP_SCREEN: 'popScreen',
  START_GAME: 'startGame',
  QUIT_TO_MAIN_MENU: 'quitToMainMenu',
  HOST_MULTIPLAYER: 'hostMultiplayer',
  JOIN_MULTIPLAYER: 'joinMultiplayer',
  JOIN_ROOM: 'joinRoom',
  LEAVE_ROOM: 'leaveRoom',
  RETURN_TO_LOBBY: 'returnToLobby',
  EXIT_MULTIPLAYER: 'exitMultiplayer',
  START_MULTIPLAYER_GAME: 'startMultiplayerGame',
  EDIT_PLAYER_NAME: 'editPlayerName',
};
import {
  VIRTUAL_WIDTH,
} from './resolution.js';
export const GAMEPLAY_SCREEN = 'gameplayScreen'; // A sentinel for gameplay mode
export const MAIN_MENU = 'mainMenu';
export const PAUSE_MENU = 'pauseMenu';
export const SETTINGS_MENU = 'settingsMenu';
export const GAME_SELECT_MENU = 'gameSelectMenu';
export const MULTIPLAYER_MENU = 'multiplayerMenu';
export const ROOM_LIST_MENU = 'roomListMenu';
export const LOBBY_SCREEN = 'lobbyScreen';
export const LOBBY_HOST_SCREEN = 'lobbyHostScreen';
export const MULTIPLAYER_PAUSE_MENU = 'multiplayerPauseMenu';
export const GAME_SUMMARY_SCREEN = 'gameSummaryScreen';
export const MULTIPLAYER_SUMMARY_SCREEN = 'multiplayerSummaryScreen';

const MENU_ASSETS = { logo: null };

loadMenuAssets();

/**
 * A custom render function for the multiplayer lobby screen.
 * This is called by the Renderer to draw the player list.
 * @param {CanvasRenderingContext2D} ctx - The rendering context.
 * @param {object} payload - Data passed from the renderer.
 * @param {number} payload.x - The top-left X coordinate for the content area.
 * @param {number} payload.y - The top-left Y coordinate for the content area.
 */
function drawLobby(ctx, { x, y, gameState }) {
  const { players } = gameState;
  const { isHost } = players[0];
  ctx.save();

  ctx.font = '12px monospace';
  const writer = new TextWriter(ctx, x, y, 14);
  if (isHost) {
    writer.writeLine('Waiting for players...');
    writer.writeLine('(You are the host)\n');
  } else {
    writer.writeLine('Waiting for host to start...');
  }
  players.forEach((player, i) => {
    writer.writeLine(`${i + 1}. ${player.name}`);
  });
  ctx.restore();
}

function drawGameSummary(ctx, { x, y, gameState }) {
  const board = gameState.players[0].board;
  const won = board.isGoalReached();

  const summary = {
    'Time:          ': (board.tick / 120).toFixed(1) + 's',
    'Tiles:         ': board.tiles,
    'Vert/Horz/Diag:': board.linesV+'/'+board.linesH+'/'+board.linesD,
    'Total Klaxes:  ': board.linesV + board.linesH + board.linesD,
    'Final Score:   ': board.score,
  };

  ctx.save();
  const writer = new TextWriter(ctx, x, y);
  if (won) writer.writeLine('Goal Reached!');
  Object.entries(summary).forEach(([key, value]) => {
    writer.writeLine(`${key} ${value}`);
  });
  ctx.restore();
}

function drawMultiplayerGameSummary(ctx, { x, y, gameState }) {
  const summary = gameState.multiplayerSummary;
  const lastGame = summary.lastGame;
  const winnerName = gameState.players.find(p => p.id === lastGame.winner)?.name;
  const bestChainName = gameState.players.find(p => p.id === lastGame.bestChainPlayer)?.name;
  const bestChainTotal = lastGame.bestChain * lastGame.bestChainScore;
  const writer = new TextWriter(ctx, x, y);
  writer.writeLine(`Winner!!! ${winnerName}`);
  writer.writeLine(`  ${lastGame.score} points`);
  if (bestChainName) {
    writer.writeLine(`Best Chain: ${bestChainName}`);
    writer.writeLine(`  ${bestChainTotal} points (${lastGame.bestChain} x ${lastGame.bestChainScore})`);
  }
  writer.writeLine('---------------------');
  summary.totals.forEach(player => {
    writer.writeLine(`${player.name}: ${player.wins || 0} wins, ${player.losses || 0} losses`);
  });
}

function drawTitleScreen(ctx, { x, y, menu }) {
  const xcenter = VIRTUAL_WIDTH / 2;
  const logo = MENU_ASSETS.logo;
  const logoW = 200;
  const logoH = logo.height * (logoW / logo.width);
  // ctx.save();
  ctx.drawImage(logo, xcenter - logoW / 2, 20, logoW, logoH);
  // ctx.restore();
}

async function loadMenuAssets() {
  // MENU_ASSETS.logo = await loadAssetToCanvas('./images/klax-logo.svg', 852, 400);
  MENU_ASSETS.logo = await loadAssetToCanvas('./images/klax-reborn.svg', 460, 280);
  console.log('Menu assets loaded.', MENU_ASSETS);
}

const mainMenu = {
  content: {
    renderFn: drawTitleScreen,
    height: 20,
  },
  options: [
    {
      label: 'Single Player Game',
      action: ACTIONS.PUSH_SCREEN,
      payload: GAME_SELECT_MENU,
    },
    {
      label: 'Multiplayer Game',
      action: ACTIONS.PUSH_SCREEN,
      payload: MULTIPLAYER_MENU,
    },
    {
      label: 'Settings',
      action: ACTIONS.PUSH_SCREEN,
      payload: SETTINGS_MENU,
    },
  ],
};

const gameSelectMenu = {
  title: 'Select Mode',
  options: [
    {
      label: '100 Tiles (Medium)',
      action: ACTIONS.START_GAME,
      payload: {
        goalType: GOALS.TILES,
        goalTarget: 100,
        lives: 5,
      },
    },
    {
      label: '1000 Points (Easy)',
      action: ACTIONS.START_GAME,
      payload: {
        goalType: GOALS.POINTS,
        goalTarget: 1000,
        lives: 5,
      },
    },
    {
      label: '100000 Points, One Life',
      action: ACTIONS.START_GAME,
      payload: {
        goalType: GOALS.POINTS,
        goalTarget: 100000,
        lives: 1,
      },
    },
    {
      label: 'Marathon',
      action: ACTIONS.START_GAME,
      payload: {
        goalType: GOALS.MARATHON,
        lives: 5,
      }
    }
  ],
};

const multiplayerMenu = {
  title: 'Multiplayer',
  options: [
    {
      label: 'Edit Player Name...',
      action: ACTIONS.EDIT_PLAYER_NAME,
    },
    {
      label: 'Create Game',
      action: ACTIONS.HOST_MULTIPLAYER,
    },
    {
      label: 'Join Game',
      action: ACTIONS.JOIN_MULTIPLAYER,
    },
  ],
};

const roomListMenu = {
  title: 'Join a Game',
  content: {
    // This function provides dynamic text for the "waiting" animation.
    text: (ticks) => `Waiting for rooms${'.'.repeat(Math.floor(ticks / 40) % 4)}`,
    height: 11,
    showWhenFn: (menu) => menu.options.length === 0,
  },
  // Options are populated dynamically by the server.
  options: [],
  popAction: ACTIONS.EXIT_MULTIPLAYER,
};

const lobbyScreen = {
  title: 'Lobby',
  content: {
    renderFn: drawLobby,
    height: 80,
  },
  options: [
    {
      label: 'Exit Lobby',
      action: ACTIONS.POP_SCREEN,
    },
  ],
  popAction: ACTIONS.LEAVE_ROOM,
};

const lobbyHostScreen = {
  title: 'Lobby',
  content: {
    renderFn: drawLobby,
    height: 80,
  },
  options: [
    {
      label: 'Start Game',
      action: ACTIONS.START_MULTIPLAYER_GAME,
    },
    {
      label: 'Exit Lobby',
      action: ACTIONS.POP_SCREEN,
    },
  ],
  popAction: ACTIONS.LEAVE_ROOM,
};

const settingsMenu = {
  title: 'Settings [Not Implemented]',
  options: [
    { label: 'Music', action: null },
    { label: 'Sound FX', action: null },
    { label: 'Difficulty', action: null },
  ]
};

const pauseMenu = {
  title: 'Paused',
  options: [
    {
      label: 'Continue',
      action: ACTIONS.POP_SCREEN,
    },
    {
      label: 'Restart',
      action: ACTIONS.START_GAME,
    },
    {
      label: 'Quit to Main Menu',
      action: ACTIONS.QUIT_TO_MAIN_MENU,
    }
  ]
};

const multiplayerPauseMenu = {
  title: 'Leave the game?',
  options: [
    {
      label: 'Continue',
      action: ACTIONS.POP_SCREEN,
    },
    {
      label: 'Return to Lobby',
      action: ACTIONS.RETURN_TO_LOBBY,
    },
  ],
};

const gameSummaryScreen = {
  title: 'Game Summary',
  content: {
    renderFn: drawGameSummary,
    height: 80,
  },
  options: [
    {
      label: 'Retry',
      action: ACTIONS.START_GAME,
    },
    {
      label: 'Quit to Main Menu',
      action: ACTIONS.QUIT_TO_MAIN_MENU,
    }
  ]
}

const multiplayerSummaryScreen = {
  title: 'Game Summary',
  content: {
    renderFn: drawMultiplayerGameSummary,
    height: 95,
  },
  options: [
    {
      label: 'Return to Lobby',
      action: ACTIONS.RETURN_TO_LOBBY,
    },
    {
      label: 'Quit to Main Menu',
      action: ACTIONS.QUIT_TO_MAIN_MENU,
    }
  ]
}

export const MENU_MAP = {
  [MAIN_MENU]: mainMenu,
  [PAUSE_MENU]: pauseMenu,
  [SETTINGS_MENU]: settingsMenu,
  [GAME_SELECT_MENU]: gameSelectMenu,
  [MULTIPLAYER_MENU]: multiplayerMenu,
  [MULTIPLAYER_PAUSE_MENU]: multiplayerPauseMenu,
  [LOBBY_SCREEN]: lobbyScreen,
  [LOBBY_HOST_SCREEN]: lobbyHostScreen,
  [ROOM_LIST_MENU]: roomListMenu,
  [GAME_SUMMARY_SCREEN]: gameSummaryScreen,
  [MULTIPLAYER_SUMMARY_SCREEN]: multiplayerSummaryScreen,
};
