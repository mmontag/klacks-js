import { KEY_REPEAT_DELAY, SIMULATION_HZ } from './constants.js';

export const KEYS = {
  LEFT: 'left',
  RIGHT: 'right',
  DROP: 'drop',
  TOSS: 'up',
  FASTER: 'down',
  PAUSE: 'pause',
  UP: 'up',
  DOWN: 'down',
  SELECT: 'select',
  BACK: 'escape',
  ESCAPE: 'escape',
}

export const KEY_MAP = {
  ArrowLeft: KEYS.LEFT,
  ArrowRight: KEYS.RIGHT,
  ArrowDown: KEYS.FASTER,
  ArrowUp: KEYS.TOSS,
  Space: KEYS.DROP,
  Enter: KEYS.SELECT,
  Escape: KEYS.ESCAPE,
};

export class InputHandler {
  constructor() {
    this.keys = new Set();
    this.lastKeys = new Set();
    this.newKeys = new Set();
    this.dasDir = null;
    this.dasCharge = 0;
    this.dasKeys = new Set();
  }

  send(event) {
    const { type, action } = event;
    if (type === 'keydown') {
      this.keys.add(action);
    } else if (type === 'keyup') {
      this.keys.delete(action);
    }
  }

  update() {
    this.newKeys.clear();
    for (const key of this.keys) {
      if (!this.lastKeys.has(key)) this.newKeys.add(key);
    }
    this.lastKeys = new Set(this.keys);
    this.dasKeys = new Set(this.newKeys);

    if (this.newKeys.has(KEYS.LEFT)) { this.dasDir = KEYS.LEFT; this.dasCharge = 0; }
    else if (this.newKeys.has(KEYS.RIGHT)) { this.dasDir = KEYS.RIGHT; this.dasCharge = 0; }

    if (this.keys.has(this.dasDir)) {
      this.dasCharge++;
      if (this.dasCharge >= SIMULATION_HZ * KEY_REPEAT_DELAY && this.dasCharge % 4 === 0) {
        this.dasKeys.add(this.dasDir);
      }
    } else {
      this.dasDir = null;
    }
  }
}
