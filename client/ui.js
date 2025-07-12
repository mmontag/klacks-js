import { FKGOAL_MARATHON, FKGOAL_TILES } from './constants.js';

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
}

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
        goalType: FKGOAL_TILES,
        goalTarget: 100,
        lives: 5,
      },
    },
    {
      label: 'Marathon',
      action: ACTIONS.START_GAME,
      payload: {
        goalType: FKGOAL_MARATHON,
        lives: 5,
      }
    }
  ],
}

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
  // popAction: ACTIONS.EXIT_MULTIPLAYER,
}

// Note: The options for this menu will be populated dynamically from the server.
const roomListMenu = {
  title: 'Join a Game',
  options: [],
  popAction: ACTIONS.EXIT_MULTIPLAYER,
};

const lobbyScreen = {
  title: 'Lobby',
  options: [
    {
      label: 'Exit Lobby',
      action: ACTIONS.POP_SCREEN,
    },
  ],
  popAction: ACTIONS.LEAVE_ROOM,
}

const lobbyHostScreen = {
  title: 'Lobby',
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
}

const settingsMenu = {
  title: 'Settings [Not Implemented]',
  options: [
    {
      label: 'Music',
      action: null,
    },
    {
      label: 'Sound FX',
      action: null,
    },
    {
      label: 'Difficulty',
      action: null,
    },
  ]
}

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
};
