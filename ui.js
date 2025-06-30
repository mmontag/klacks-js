import { FKGOAL_MARATHON, FKGOAL_TILES } from './constants.js';

export const ACTIONS = {
  OPEN_MENU: 'open',
  CLOSE_MENU: 'close',
  RESTART_GAME: 'restart',
}

export const MAIN_MENU = 'mainMenu';
export const PAUSE_MENU = 'pauseMenu';
export const SETTINGS_MENU = 'settingsMenu';
export const GAME_SELECT_MENU = 'gameSelectMenu';

const mainMenu = {
  title: 'KLAX REBORN',
  options: [
    {
      label: 'Start Game',
      action: ACTIONS.OPEN_MENU,
      payload: GAME_SELECT_MENU,
    },
    {
      label: 'Settings',
      action: ACTIONS.OPEN_MENU,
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
      action: ACTIONS.CLOSE_MENU,
    },
    {
      label: 'Restart',
      action: ACTIONS.RESTART_GAME,
    },
    {
      label: 'Main Menu',
      action: ACTIONS.OPEN_MENU,
      payload: MAIN_MENU,
    }
  ]
};

export const MENU_MAP = {
  [MAIN_MENU]: mainMenu,
  [PAUSE_MENU]: pauseMenu,
  [SETTINGS_MENU]: settingsMenu,
  [GAME_SELECT_MENU]: gameSelectMenu,
};
