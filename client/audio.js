import { sound } from 'https://esm.sh/@pixi/sound';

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
});
// Or: sound.add('laser', './assets/sounds/laser-shoot.wav');

sound.disableAutoPause = true;

export default sound;
