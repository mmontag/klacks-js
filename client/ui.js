import { GOALS } from './constants.js';
import { TextWriter } from './renderer.js';

export const ACTIONS = {
  PUSH_SCREEN: 'pushScreen',
  POP_SCREEN: 'popScreen',
  START_GAME: 'startGame',
  QUIT_TO_MAIN_MENU: 'quitToMainMenu',
  HOST_MULTIPLAYER: 'hostMultiplayer',
  JOIN_MULTIPLAYER: 'joinMultiplayer',
  JOIN_ROOM: 'joinRoom',
  LEAVE_ROOM: 'leaveRoom',
  EXIT_MULTIPLAYER: 'exitMultiplayer',
  START_MULTIPLAYER_GAME: 'startMultiplayerGame',
  EDIT_PLAYER_NAME: 'editPlayerName',
};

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
export const GAME_OVER_SCREEN = 'gameOverScreen';
export const GAME_SUMMARY_SCREEN = 'gameSummaryScreen';

/**
 * A custom render function for the multiplayer lobby screen.
 * This is called by the Renderer to draw the player list.
 * @param {CanvasRenderingContext2D} ctx - The rendering context.
 * @param {object} payload - Data passed from the renderer.
 * @param {number} payload.x - The top-left X coordinate for the content area.
 * @param {number} payload.y - The top-left Y coordinate for the content area.
 * @param {boolean} payload.isHost - Whether the local player is the host.
 * @param {Array<object>} payload.players - The list of players in the lobby.
 */
function drawLobby(ctx, { x, y, isHost, players }) {
  ctx.save();
  const lineHeight = 16;
  let currentY = y + lineHeight; // Start drawing below the top margin.

  ctx.font = '12px monospace';
  if (isHost) {
    ctx.fillText('Waiting for players... (You are the host)', x, currentY);
  } else {
    ctx.fillText('Waiting for host to start game...', x, currentY);
  }
  currentY += lineHeight * 1.5; // Add extra space

  ctx.font = '14px monospace';
  players.forEach((player, i) => {
    ctx.fillText(`${i + 1}. ${player.name}`, x, currentY);
    currentY += lineHeight;
  });
  ctx.restore();
}

function drawGameSummary(ctx, { x, y, contentData }) {
  const { summary } = contentData;
  ctx.save();
  const writer = new TextWriter(ctx, x, y);
  Object.entries(summary).forEach(([key, value]) => {
    writer.write(`${key} ${value}`);
  });
  ctx.restore();
}

const mainMenu = {
  title: 'KLAX REBORN',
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
      label: '100 Tiles',
      action: ACTIONS.START_GAME,
      payload: {
        goalType: GOALS.TILES,
        goalTarget: 100,
        lives: 5,
      },
    },
    {
      label: '1000 Points',
      action: ACTIONS.START_GAME,
      payload: {
        goalType: GOALS.POINTS,
        goalTarget: 1000,
        lives: 5,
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
      label: 'Return to Game',
      action: ACTIONS.POP_SCREEN,
    },
    {
      label: 'Leave Game',
      action: ACTIONS.QUIT_TO_MAIN_MENU,
    },
  ],
};

const gameOverScreen = {
  title: 'Game Over',
  content: {
    text: 'You have lost the game.',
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
  [GAME_OVER_SCREEN]: gameOverScreen,
  [GAME_SUMMARY_SCREEN]: gameSummaryScreen,
};
