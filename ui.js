export const ACTIONS = {
  OPEN_MENU: 'open',
  CLOSE_MENU: 'close',
  RESTART_GAME: 'restart',
}

export const settingsMenu = {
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

export const mainMenu = {
  title: 'KLAX REBORN',
  options: [
    {
      label: 'Start Game',
      action: ACTIONS.RESTART_GAME,
    },
    {
      label: 'Settings',
      action: ACTIONS.OPEN_MENU,
      payload: settingsMenu,
    },
  ],
};

export const pauseMenu = {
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
      payload: mainMenu,
    }
  ]
};
