import { FKGOAL_MARATHON, FKGOAL_TILES } from './constants.js';

export const ACTIONS = {
  PUSH_SCREEN: 'pushScreen',
  POP_SCREEN: 'popScreen',
  RESTART_GAME: 'restart',
  QUIT_TO_MAIN_MENU: 'quitToMainMenu',
}

export const GAMEPLAY_SCREEN = 'gameplayScreen'; // A sentinel for gameplay mode
export const MAIN_MENU = 'mainMenu';
export const PAUSE_MENU = 'pauseMenu';
export const SETTINGS_MENU = 'settingsMenu';
export const GAME_SELECT_MENU = 'gameSelectMenu';
export const MULTIPLAYER_MENU = 'multiplayerMenu';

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
      action: ACTIONS.RESTART_GAME,
      payload: {
        goalType: FKGOAL_TILES,
        goalTarget: 100,
        lives: 5,
      },
    },
    {
      label: 'Marathon',
      action: ACTIONS.RESTART_GAME,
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
      label: 'Start Game',
      action: ACTIONS.HOST_GAME,
    },
    {
      label: 'Join Game',
      action: ACTIONS.JOIN_GAME,
    },
  ],
}

const settingsMenu = {
  title: 'Settings',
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
      action: ACTIONS.RESTART_GAME,
    },
    {
      label: 'Quit to Main Menu',
      action: ACTIONS.QUIT_TO_MAIN_MENU,
    }
  ]
};

export const MENU_MAP = {
  [MAIN_MENU]: mainMenu,
  [PAUSE_MENU]: pauseMenu,
  [SETTINGS_MENU]: settingsMenu,
  [GAME_SELECT_MENU]: gameSelectMenu,
  [MULTIPLAYER_MENU]: multiplayerMenu,
};
