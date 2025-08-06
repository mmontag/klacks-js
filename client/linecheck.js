import {
  ATTR_MARKED,
  BIN_HEIGHT,
  GOALS,
  LINE_CLEAR_FREEZE_DURATION,
  N_LANES,
  WILD_COLOR
} from './constants.js';

export function addPoints(state, nPoints) {
  state.score += nPoints;
  if (state.goalType === GOALS.POINTS) {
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
  state.needLineCheck = false;
  findHorz(state);
  const horz = state.lastlc.horizontals;
  const nHorz = horz[0] + horz[1] + horz[2];
  findVert(state);
  const vert = state.lastlc.verticals;
  const nVert = vert[0] + vert[1] + vert[2];
  findDiag(state);
  const diag = state.lastlc.diagonals;
  const nDiag = diag[0] + diag[1] + diag[2];

  // Update our loosely defined "game events". These will be sent to the server in multiplayer games.
  for (let i = 0; i < horz.length; i++) {
    if (horz[i] > 0) state.events.push({ type: 'klax', direction: 'horz', size: i + 3, count: horz[i] });
  }
  for (let i = 0; i < vert.length; i++) {
    if (vert[i] > 0) state.events.push({ type: 'klax', direction: 'vert', size: i + 3, count: vert[i] });
  }
  for (let i = 0; i < diag.length; i++) {
    if (diag[i] > 0) state.events.push({ type: 'klax', direction: 'diag', size: i + 3, count: diag[i] });
  }

  const nClears = nHorz + nVert + nDiag;
  const nFoursFives = horz[1] + horz[2] + vert[1] + vert[2] + diag[1] + diag[2];

  if (nFoursFives > 0) state.soundsToPlay.add('MULTI');
  else if (nDiag > 0) state.soundsToPlay.add('DIAG');
  else if (nVert > 0) state.soundsToPlay.add('VERT');
  else if (nHorz > 0) state.soundsToPlay.add('HORZ');

  if (nClears > 0) {
    state.chain += nClears;
    let pointsNow = 0;
    state.lineClearFreezeTime = LINE_CLEAR_FREEZE_DURATION;

    // this won't ever get taken, but it's there because a future
    // update might include 0-lcd mode
    if (state.lineClearFreezeTime === 0) {
      lineClear(state);
    }
    pointsNow += 1000 * horz[0];
    pointsNow += 5000 * horz[1];
    pointsNow += 10000 * horz[2];
    pointsNow += 50 * vert[0];
    pointsNow += 10000 * vert[1];
    pointsNow += 15000 * vert[2];
    pointsNow += 5000 * diag[0];
    pointsNow += 10000 * diag[1];
    pointsNow += 20000 * diag[2];
    state.lastLCPoints = pointsNow;
    addPoints(state, pointsNow * state.chain);

    if (pointsNow > state.bestChainScore) {
      state.bestChain = state.chain;
      state.bestChainScore = pointsNow;
    }

    if (pointsNow >= 70000 || state.chain >= 7)
      state.soundsToPlay.add('OUTSTANDING');
    else if (state.chain >= 6)
      state.soundsToPlay.add('COMBO');
    else if (pointsNow >= 40000 || state.chain >= 5)
      state.soundsToPlay.add('DAMN');
    else if (pointsNow >= 20000 || state.chain >= 3)
      state.soundsToPlay.add('OOH');
    else if (pointsNow >= 15000 || state.chain >= 2)
      state.soundsToPlay.add('YEAH');

    const linesH = horz[0] + 2 * horz[1] + 3 * horz[2];
    const linesV = vert[0] + 2 * vert[1] + 3 * vert[2];
    const linesD = diag[0] + 2 * diag[1] + 3 * diag[2];
    state.linesH += linesH;
    state.linesV += linesV;
    state.linesD += linesD;
    if (state.goalType === GOALS.LINES) {
      state.goalCount += linesH;
    }
    if (state.goalType === GOALS.LINES || state.goalType === GOALS.HORIZONTALS) {
      state.goalCount += linesV;
    }
    if (state.goalType === GOALS.LINES || state.goalType === GOALS.DIAGONALS) {
      state.goalCount += linesD;
    }
  } else {
    state.chain = 0;
  }
}
