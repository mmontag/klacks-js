import {
  ATTR_MARKED,
  BIN_HEIGHT,
  FKGOAL_DIAGONALS,
  FKGOAL_HORIZONTALS,
  FKGOAL_LINES,
  FKGOAL_POINTS,
  LINE_CLEAR_FREEZE_DURATION,
  N_LANES,
  WILD_COLOR
} from './constants.js';

export function addPoints(state, nPoints) {
  state.score += nPoints;
  if (state.goalType === FKGOAL_POINTS) {
    state.goalCount += nPoints;
  }
}

export function findHorz(state) {
  state.lastlc.horizontals[0] = 0;
  state.lastlc.horizontals[1] = 0;
  state.lastlc.horizontals[2] = 0;

  for (let y = 0; y < BIN_HEIGHT; ++y) {
    let left = 0;
    while (left + 2 < N_LANES) {
      let x = left + 1;
      let nextLeft = x;
      let matchColor = state.binTileColor[y][left] & 0x0F;
      if (matchColor === 0) {
        // Skip empty space
        left = nextLeft;
        continue;
      }
      while (x < N_LANES) {
        let blkHere = state.binTileColor[y][x] & 0x0F;
        if (blkHere === 0) {
          // empty space
          nextLeft = x + 1;
          break;
        } else if (blkHere === WILD_COLOR) {
          x += 1;
        } else if (matchColor === WILD_COLOR || matchColor === blkHere) {
          // the trick to finding overlapping wild-tile matches is to
          // start the next search at the block after the nonwild tile
          nextLeft = x + 1;
          x += 1;
          matchColor = blkHere;
        } else {
          break;
        }
      }
      let matchLen = x - left;
      if (matchLen >= 3) {
        state.lastlc.horizontals[matchLen - 3] += 1;
        for (let x1 = left; x1 < x; ++x1) {
          state.binTileColor[y][x1] |= ATTR_MARKED;
        }
      }
      left = nextLeft;
    }
  }
}

export function findVert(state) {
  state.lastlc.verticals[0] = 0;
  state.lastlc.verticals[1] = 0;
  state.lastlc.verticals[2] = 0;

  for (let x = 0; x < N_LANES; ++x) {
    let bottom = 0;
    while (bottom + 2 < BIN_HEIGHT) {
      let y = bottom + 1;
      let nextBottom = y;
      let matchColor = state.binTileColor[bottom][x] & 0x0F;
      if (matchColor === 0) {
        // Skip empty space
        bottom = nextBottom;
        continue;
      }
      while (y < BIN_HEIGHT) {
        let blkHere = state.binTileColor[y][x] & 0x0F;
        if (blkHere === 0) {
          // empty space
          nextBottom = y + 1;
          break;
        } else if (blkHere === WILD_COLOR) {
          y += 1;
        } else if (matchColor === WILD_COLOR || matchColor === blkHere) {
          // the trick to finding overlapping wild-tile matches is to
          // start the next search at the block after the nonwild tile
          nextBottom = y + 1;
          y += 1;
          matchColor = blkHere;
        } else {
          break;
        }
      }
      let matchLen = y - bottom;
      if (matchLen >= 3) {
        state.lastlc.verticals[matchLen - 3] += 1;
        for (let y1 = bottom; y1 < y; ++y1) {
          state.binTileColor[y1][x] |= ATTR_MARKED;
        }
      }
      bottom = nextBottom;
    }
  }
}

export function findDiag(state) {
  state.lastlc.diagonals[0] = 0;
  state.lastlc.diagonals[1] = 0;
  state.lastlc.diagonals[2] = 0;

  // Bottom-left to top-right diagonals
  for (let y = -2; y < BIN_HEIGHT - 2; ++y) {
    let left = 0;
    if (y < 0) {
      left = -y;
    }
    while (left + 2 < N_LANES && left + y < BIN_HEIGHT) {
      let x = left + 1;
      let nextLeft = x;
      let matchColor = state.binTileColor[y + left][left] & 0x0F;
      if (matchColor === 0) {
        // Skip empty space
        left = nextLeft;
        continue;
      }
      while (x < N_LANES && x + y < BIN_HEIGHT) {
        let blkHere = state.binTileColor[y + x][x] & 0x0F;
        if (blkHere === 0) {
          // empty space
          nextLeft = x + 1;
          break;
        } else if (blkHere === WILD_COLOR) {
          x += 1;
        } else if (matchColor === WILD_COLOR || matchColor === blkHere) {
          // the trick to finding overlapping wild-tile matches is to
          // start the next search at the block after the nonwild tile
          nextLeft = x + 1;
          x += 1;
          matchColor = blkHere;
        } else {
          break;
        }
      }
      let matchLen = x - left;
      if (matchLen >= 3) {
        state.lastlc.diagonals[matchLen - 3] += 1;
        for (let x1 = left; x1 < x; ++x1) {
          state.binTileColor[y + x1][x1] |= ATTR_MARKED;
        }
      }
      left = nextLeft;
    }
  }

  // Top-left to bottom-right diagonals
  for (let y = 2; y < BIN_HEIGHT + 2; ++y) {
    let left = 0;
    if (y > BIN_HEIGHT - 1) {
      left = y - (BIN_HEIGHT - 1);
    }
    while (left + 2 < N_LANES && y - left >= 2) {
      let x = left + 1;
      let nextLeft = x;
      let matchColor = state.binTileColor[y - left][left] & 0x0F;
      if (matchColor === 0) {
        // Skip empty space
        left = nextLeft;
        continue;
      }
      while (x < N_LANES && y - x >= 0) {
        let blkHere = state.binTileColor[y - x][x] & 0x0F;
        if (blkHere === 0) {
          // empty space
          nextLeft = x + 1;
          break;
        } else if (blkHere === WILD_COLOR) {
          x += 1;
        } else if (matchColor === WILD_COLOR || matchColor === blkHere) {
          // the trick to finding overlapping wild-tile matches is to
          // start the next search at the block after the nonwild tile
          nextLeft = x + 1;
          x += 1;
          matchColor = blkHere;
        } else {
          break;
        }
      }
      let matchLen = x - left;
      if (matchLen >= 3) {
        state.lastlc.diagonals[matchLen - 3] += 1;
        for (let x1 = left; x1 < x; ++x1) {
          state.binTileColor[y - x1][x1] |= ATTR_MARKED;
        }
      }
      left = nextLeft;
    }
  }
}

export function lineClear(state) {
  for (let x = 0; x < N_LANES; ++x) {
    // Clear marked tiles
    for (let y = 0; y < BIN_HEIGHT; ++y) {
      if (ATTR_MARKED & state.binTileColor[y][x]) {
        state.binTileColor[y][x] = 0;
      }
    }

    // Drop tiles down to fill gaps
    let dsty = 0;
    for (let y = 0; y < BIN_HEIGHT; ++y) {
      const srcTile = state.binTileColor[y][x];
      if (srcTile) {
        if (dsty < y) {
          state.binTileColor[y][x] = 0;
          state.binTileColor[dsty][x] = srcTile;
          state.soundsToPlay.add('DROP');
        }
        ++dsty;
      }
    }
  }
  state.needLineCheck = true;
}

export function lineCheck(state) {
  let nClears = 0;

  state.needLineCheck = false;
  findHorz(state);
  nClears += state.lastlc.horizontals[0]
    + state.lastlc.horizontals[1]
    + state.lastlc.horizontals[2];
  findVert(state);
  nClears += state.lastlc.verticals[0]
    + state.lastlc.verticals[1]
    + state.lastlc.verticals[2];
  findDiag(state);
  nClears += state.lastlc.diagonals[0]
    + state.lastlc.diagonals[1]
    + state.lastlc.diagonals[2];

  if (nClears > 0) {
    state.soundsToPlay.add('LINE');
    state.chain += nClears;
    let pointsNow = 0;
    state.lineClearFreezeTime = LINE_CLEAR_FREEZE_DURATION;

    // this won't ever get taken, but it's there because a future
    // update might include 0-lcd mode
    if (state.lineClearFreezeTime === 0) {
      lineClear(state);
    }
    pointsNow +=  1000 * state.lastlc.horizontals[0];
    pointsNow +=  5000 * state.lastlc.horizontals[1];
    pointsNow += 10000 * state.lastlc.horizontals[2];
    pointsNow +=    50 * state.lastlc.verticals[0];
    pointsNow += 10000 * state.lastlc.verticals[1];
    pointsNow += 15000 * state.lastlc.verticals[2];
    pointsNow +=  5000 * state.lastlc.diagonals[0];
    pointsNow += 10000 * state.lastlc.diagonals[1];
    pointsNow += 20000 * state.lastlc.diagonals[2];
    state.lastLCPoints = pointsNow;
    addPoints(state, pointsNow * state.chain);

    const linesH = state.lastlc.horizontals[0]
      + 2 * state.lastlc.horizontals[1]
      + 3 * state.lastlc.horizontals[2];
    const linesV = state.lastlc.verticals[0]
      + 2 * state.lastlc.verticals[1]
      + 3 * state.lastlc.verticals[2];
    const linesD = state.lastlc.diagonals[0]
      + 2 * state.lastlc.diagonals[1]
      + 3 * state.lastlc.diagonals[2];
    if (state.goalType === FKGOAL_LINES) {
      state.goalCount += linesH;
    }
    if (state.goalType === FKGOAL_LINES || state.goalType === FKGOAL_HORIZONTALS) {
      state.goalCount += linesV;
    }
    if (state.goalType === FKGOAL_LINES || state.goalType === FKGOAL_DIAGONALS) {
      state.goalCount += linesD;
    }
  } else {
    state.chain = 0;
  }
}
