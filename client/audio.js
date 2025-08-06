import { sound, filters } from '@pixi/sound';

const soundDefinitions = {
  OOH: './sounds/voice-ooh.wav',
  YEAH: './sounds/voice-yeah.wav',
  DAMN: './sounds/damn-son.wav',
  COMBO: './sounds/combo-king.mp3',
  OUTSTANDING: './sounds/outstanding.mp3',
  MISS: {
    src: [
      './sounds/scream-734376.wav',
      './sounds/mk64_wario05.wav',
      './sounds/Evilhrte.wav',
      './sounds/Evilhrtf.wav',
      './sounds/Evilhrtj.wav',
    ],
    pitchRange: [0.9, 1.3],
  },
  CATCH: {
    src: './sounds/catch-tile.wav',
    pitchRange: [0.9, 1.3],
    volume: 0.35,
  },
  DROP: {
    src: './sounds/drop-tile.wav',
    pitchRange: [0.9, 1.3],
    volume: 0.65,
  },
  TOSS: {
    src: './sounds/boing.wav',
    pitchRange: [0.9, 1.3],
  },
  DIAG: './sounds/nes-fanfare-diagonal.wav',
  HORZ: './sounds/nes-fanfare-horizontal.wav',
  VERT: './sounds/nes-fanfare-vertical.wav',
  MULTI: './sounds/nes-fanfare-multiple.wav',
  MENU_MOVE: './sounds/menu-move.wav',
  MENU_SELECT: './sounds/menu-select.wav',
  MENU_BACK: './sounds/menu-back.wav',
  PLAYER_JOIN: './sounds/message.wav',
  PLAYER_LEAVE: './sounds/death.wav',
  READY_SET_GO: {
    src: './sounds/mk64_countdown.wav',
    pitchRange: [1.189, 1.189],
  },
  POISON_TILE: './sounds/Exorcism.wav',
};

sound.disableAutoPause = true;
sound.volumeAll = 0.5;

/**
 * @class SoundShuffler
 * @classdesc A wrapper around @pixi/sound to manage complex sound events with
 * multiple samples, playback strategies, and pitch randomization.
 */
class SoundShuffler {
  /**
   * @constructor
   */
  constructor(definitions) {
    // The soundBank stores the configuration and state for each sound alias.
    this.soundBank = new Map();
    if (definitions) {
      this.add(definitions);
    }
  }

  /**
   * Utility to shuffle an array in place using the Fisher-Yates algorithm.
   * @private
   * @param {Array<any>} array - The array to shuffle.
   * @returns {Array<any>} The shuffled array.
   */
  _shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
  }

  /**
   * Adds one or more sound definitions to the system.
   * @param {Object.<string, string|string[]|object>} definitions - An object where keys are sound aliases
   * and values are the configuration. The configuration can be a single URL (string),
   * an array of URLs, or a detailed configuration object.
   * @returns {Promise<void>} A promise that resolves when all sounds in this batch are loaded.
   */
  add(definitions) {
    const loadPromises = [];

    for (const [alias, config] of Object.entries(definitions)) {
      // 1. Normalize the configuration from various shorthand forms.
      let normalizedConfig;
      if (typeof config === 'string') {
        normalizedConfig = { src: [config] };
      } else if (Array.isArray(config)) {
        normalizedConfig = { src: config };
      } else {
        normalizedConfig = { ...config };
        if (typeof normalizedConfig.src === 'string') {
          normalizedConfig.src = [normalizedConfig.src];
        }
      }

      // 2. Apply default values for a complete configuration.
      const finalConfig = {
        strategy: 'random',
        pitchRange: [1.0, 1.0],
        volume: 1.0,
        preload: true,
        ...normalizedConfig
      };

      // 3. Load each sound file into pixi/sound with a unique internal alias.
      const pixiAliases = finalConfig.src.map((url, index) => {
        const pixiAlias = `${alias}_${index}`;
        const promise = new Promise((resolve) => {
          sound.add(pixiAlias, {
            url: url,
            preload: finalConfig.preload,
            volume: finalConfig.volume,
            loaded: () => resolve(),
          });
        });
        loadPromises.push(promise);
        return pixiAlias;
      });

      // 4. Store the final configuration and state management object in our bank.
      this.soundBank.set(alias, {
        config: finalConfig,
        pixiAliases: pixiAliases,
        state: {
          roundRobinIndex: 0,
          shuffledIndices: [],
        }
      });
    }
    return Promise.all(loadPromises);
  }

  /**
   * Plays a sound by its alias.
   * @param {string} alias - The alias of the sound to play.
   * @param {number|null} [volume=null] - Optional volume multiplier for this playback.
   * @returns {PIXI.sound.IMediaInstance | null} The sound instance that was played, or null if not found.
   */
  play(alias, volume = null, pan = 0) {
    const soundData = this.soundBank.get(alias);
    if (!soundData) {
      console.warn(`Sound with alias "${alias}" not found.`);
      return null;
    }

    const { config, state, pixiAliases } = soundData;

    // 1. Select a specific sound file based on the defined strategy.
    let selectedPixiAlias;
    if (pixiAliases.length === 1) {
      selectedPixiAlias = pixiAliases[0];
    } else {
      switch (config.strategy) {
        case 'round-robin':
          selectedPixiAlias = pixiAliases[state.roundRobinIndex];
          state.roundRobinIndex = (state.roundRobinIndex + 1) % pixiAliases.length;
          break;
        case 'shuffle':
          if (state.shuffledIndices.length === 0) {
            const indices = Array.from({ length: pixiAliases.length }, (_, i) => i);
            state.shuffledIndices = this._shuffle(indices);
          }
          const index = state.shuffledIndices.pop();
          selectedPixiAlias = pixiAliases[index];
          break;
        case 'random':
        default:
          const randomIndex = Math.floor(Math.random() * pixiAliases.length);
          selectedPixiAlias = pixiAliases[randomIndex];
          break;
      }
    }

    if (!selectedPixiAlias) {
      console.error(`Could not select a sound for alias "${alias}"`);
      return null;
    }

    // 2. Find the sound object in the underlying pixi/sound library.
    const soundInstance = sound.find(selectedPixiAlias);

    // 3. Apply pitch randomization if specified.
    const [minPitch, maxPitch] = config.pitchRange;
    if (minPitch !== maxPitch) {
      // PIXI.sound uses the 'speed' property to control pitch.
      soundInstance.speed = minPitch + Math.random() * (maxPitch - minPitch);
    } else {
      soundInstance.speed = minPitch; // Ensure it's reset to the base pitch.
    }

    // 4. Apply volume if specified.
    if (volume != null) {
      soundInstance.volume = volume * config.volume;
    }

    // 5. Play the sound and return the instance.
    return soundInstance.play();
  }
}

const soundSystem = new SoundShuffler(soundDefinitions);

export default soundSystem;
