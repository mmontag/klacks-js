import { sound } from '@pixi/sound';

// 1. Preload assets. It returns a promise.
sound.add({
  OOH: './sounds/voice-ooh.wav',
  YEAH: './sounds/voice-yeah.wav',
  MISS: './sounds/scream-734376.wav',
  CATCH: './sounds/catch-tile.wav',
  DROP: './sounds/drop-tile.wav',
  TOSS: './sounds/boing.wav',
  DIAG: './sounds/nes-fanfare-diagonal.wav',
  HORZ: './sounds/nes-fanfare-horizontal.wav',
  VERT: './sounds/nes-fanfare-vertical.wav',
  MULTI: './sounds/nes-fanfare-multiple.wav',
  MENU_MOVE: './sounds/menu-move.wav',
  MENU_SELECT: './sounds/menu-select.wav',
  MENU_BACK: './sounds/menu-back.wav',
});

export const ORGANIC_SOUNDS = [
  'MISS',
  'CATCH',
  'DROP',
  'TOSS'
];

sound.disableAutoPause = true;
sound.volumeAll = 0.5;

export default sound;
