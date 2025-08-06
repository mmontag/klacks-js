export const N_INITIAL_LIVES = 5;
export const N_LANES = 5;
export const N_COLORS = 11; // 0-10, 11 colors including wild
export const N_COLORS_DEFAULT = 7;
export const WILD_COLOR = N_COLORS_DEFAULT; // Last color is wild
export const ATTR_MARKED = 0x10;
export const FRETS_PER_SECOND = 3;
export const BIN_HEIGHT = 5;
export const PADDLE_STACK_HEIGHT = 5;
export const TILE_BASE_WIDTH = 32;
export const TILE_BASE_HEIGHT = 12;
export const TILE_STACK_OFFSET = 8;
export const TRACK_DEPTH = 16;
export const TRACK_BACK_WIDTH = 64;
export const TRACK_FRONT_WIDTH = 130;
export const TRACK_FRONT_HEIGHT = 8;
export const TRACK_HEIGHT = 80;
export const TRACK_FRONT_Y = 144;
export const TILE_WIDTH = TRACK_FRONT_WIDTH / N_LANES;
export const BIN_TOTAL_HT = 96;
export const BIN_WIDTH = 140;
export const PADDLE_HEIGHT = 10;
export const PADDLE_WIDTH = TILE_WIDTH;
export const TOSS_DEPTH = 8;
export const LINE_CLEAR_FREEZE_DURATION = 1.0; // Seconds
export const LINE_CLEAR_FLICKER = 0x08; // On 8 ticks, off 8 ticks
export const SIMULATION_HZ = 120; // Simulation ticks per second
export const DRAW_EVERY_NTH_TICK = 1;
export const SIMULATION_TIMESTEP = 1 / SIMULATION_HZ; // Seconds
export const KEY_REPEAT_DELAY = .25; // Seconds
export const SANDWICH_BIN = [
  [1, 2, 3, 4, 5],
  [1, 2, 3, 4, 5],
  [6, 6, 7, 6, 6],
  [1, 2, 0, 4, 5],
  [0, 0, 0, 0, 0]
];

export const GOALS = {
  MARATHON: 'Marathon',
  SECONDS: 'Seconds',
  LINES: 'Lines',
  DIAGONALS: 'Diagonals',
  TILES: 'Tiles',
  POINTS: 'Points',
  HORIZONTALS: 'Horizontals',
};

export const PHASES = {
  P1_WAITING: 'waiting',
  P2_PLAYING: 'playing',
  P3_ENDED: 'ended',
}

const YELLOW = '#FEFE23';
const GREEN = '#36F033';
const RED = '#FE4203';
const PINK = '#FE5CBE';
const WHITE = '#F5F5F5';

export const COLORS = {
  MENU_BORDER: RED,
  MENU_INDICATOR: RED,
  MENU_ITEM_TEXT: WHITE,
}
