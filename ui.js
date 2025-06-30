export const ACTIONS = {
  OPEN_MENU: 'open',
  CLOSE_MENU: 'close',
  RESTART_GAME: 'restart',
}

export const MAIN_MENU = 'mainMenu';
export const PAUSE_MENU = 'pauseMenu';
export const SETTINGS_MENU = 'settingsMenu';

const mainMenu = {
  title: 'KLAX REBORN',
  options: [
    {
      label: 'Start Game',
      action: ACTIONS.RESTART_GAME,
    },
    {
      label: 'Settings',
      action: ACTIONS.OPEN_MENU,
      payload: SETTINGS_MENU,
    },
  ],
};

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
};
