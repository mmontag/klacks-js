export const ACTIONS = {
  OPEN_MENU: 'open',
  CLOSE_MENU: 'close',
  RESTART_GAME: 'restart',
}

class Menu {
  constructor(title, options) {
    this.title = title;
    this.options = options || [];
  }
}

class MenuItem {
  constructor(label, action, payload = null) {
    this.label = label;
    this.action = action;
    this.payload = payload;
  }

}

export const pauseMenu = {
  title: 'Pause Menu',
  options: [
    {
      label: 'Continue',
      action: ACTIONS.CLOSE_MENU,
    },
    {
      label: 'Restart',
      action: ACTIONS.RESTART_GAME,
    }
  ]
};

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

export const mainMenu = new Menu(
  'Klacks',
  [
    new MenuItem('Start Game', ACTIONS.RESTART_GAME),
    new MenuItem('Settings', ACTIONS.OPEN_MENU, settingsMenu),
  ]
);
