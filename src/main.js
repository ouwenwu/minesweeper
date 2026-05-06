import './styles.css';

const DIFFICULTIES = {
  easy: { label: '初级', rows: 9, cols: 9, mines: 10 },
  medium: { label: '中级', rows: 16, cols: 16, mines: 40 },
  hard: { label: '高级', rows: 30, cols: 16, mines: 99 },
};

const NUMBER_COLORS = {
  1: '#2563eb',
  2: '#15803d',
  3: '#dc2626',
  4: '#4338ca',
  5: '#b45309',
  6: '#0f766e',
  7: '#111827',
  8: '#64748b',
};

const boardEl = document.querySelector('#board');
const boardWrap = document.querySelector('#boardWrap');
const difficultySelect = document.querySelector('#difficultySelect');
const restartButton = document.querySelector('#restartButton');
const menuButton = document.querySelector('#menuButton');
const menuPanel = document.querySelector('#menuPanel');
const mineCounter = document.querySelector('#mineCounter');
const timerEl = document.querySelector('#timer');
const statusText = document.querySelector('#statusText');
const revealModeButton = document.querySelector('#revealMode');
const flagModeButton = document.querySelector('#flagMode');
const zoomButton = document.querySelector('#zoomButton');

const ZOOM_LEVELS = [
  { factor: 0.75, hint: '棋盘已缩小，可查看更多区域' },
  { factor: 1, hint: '棋盘已适应屏幕宽度' },
  { factor: 1.45, hint: '棋盘已放大，可以拖动查看' },
  { factor: 2.05, hint: '棋盘已大幅放大，可以拖动查看' },
];
const MIN_ZOOM = 0.65;
const MAX_ZOOM = 2.6;

let state = createInitialState('hard');
let timerId = null;
let actionMode = 'reveal';
let transientStatus = '';
let zoomLevel = 1;
let zoomFactor = ZOOM_LEVELS[zoomLevel].factor;
let pinchState = null;
let suppressBoardClickUntil = 0;

function createInitialState(difficultyKey) {
  const config = DIFFICULTIES[difficultyKey];
  return {
    difficultyKey,
    config,
    cells: Array.from({ length: config.rows * config.cols }, (_, index) => ({
      index,
      row: Math.floor(index / config.cols),
      col: index % config.cols,
      hasMine: false,
      adjacent: 0,
      revealed: false,
      flagged: false,
    })),
    firstMove: true,
    gameOver: false,
    won: false,
    flags: 0,
    revealedSafeCells: 0,
    elapsed: 0,
  };
}

function renderBoard() {
  boardEl.style.setProperty('--rows', state.config.rows);
  boardEl.style.setProperty('--cols', state.config.cols);
  boardEl.innerHTML = '';

  const fragment = document.createDocumentFragment();
  for (const cell of state.cells) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = getCellClass(cell);
    button.dataset.index = String(cell.index);
    button.setAttribute('role', 'gridcell');
    button.setAttribute('aria-label', getCellLabel(cell));
    button.disabled = state.gameOver;

    if (cell.revealed) {
      if (cell.hasMine) {
        button.textContent = '✹';
      } else if (cell.adjacent > 0) {
        button.textContent = String(cell.adjacent);
        button.style.color = NUMBER_COLORS[cell.adjacent];
      }
    } else if (cell.flagged) {
      button.textContent = '⚑';
    }

    fragment.appendChild(button);
  }

  boardEl.appendChild(fragment);
  updateHud();
}

function getCellClass(cell) {
  const classes = ['cell'];
  if (cell.revealed) classes.push('revealed');
  if (cell.flagged) classes.push('flagged');
  if (state.gameOver && cell.hasMine) classes.push('mine');
  if (state.gameOver && cell.revealed && cell.hasMine) classes.push('blast');
  return classes.join(' ');
}

function getCellLabel(cell) {
  if (cell.flagged) return `第 ${cell.row + 1} 行第 ${cell.col + 1} 列，已插旗`;
  if (!cell.revealed) return `第 ${cell.row + 1} 行第 ${cell.col + 1} 列，未翻开`;
  if (cell.hasMine) return `第 ${cell.row + 1} 行第 ${cell.col + 1} 列，地雷`;
  if (cell.adjacent === 0) return `第 ${cell.row + 1} 行第 ${cell.col + 1} 列，空白`;
  return `第 ${cell.row + 1} 行第 ${cell.col + 1} 列，周围 ${cell.adjacent} 个雷`;
}

function updateHud() {
  mineCounter.textContent = String(Math.max(0, state.config.mines - state.flags)).padStart(2, '0');
  timerEl.textContent = String(state.elapsed).padStart(3, '0');

  if (transientStatus && !state.gameOver) {
    statusText.textContent = transientStatus;
  } else if (state.won) {
    statusText.textContent = `完成 ${state.config.label} 扫雷，用时 ${state.elapsed} 秒`;
  } else if (state.gameOver) {
    statusText.textContent = '踩到地雷，棋盘已锁定';
  } else if (state.firstMove) {
    statusText.textContent = '第一步一定安全';
  } else {
    statusText.textContent = '继续排查，数字表示周围地雷数量';
  }
}

function setStatusHint(message) {
  transientStatus = message;
  updateHud();
}

function clearStatusHint() {
  transientStatus = '';
}

function startTimer() {
  if (timerId) return;
  timerId = window.setInterval(() => {
    state.elapsed += 1;
    updateHud();
  }, 1000);
}

function stopTimer() {
  if (!timerId) return;
  window.clearInterval(timerId);
  timerId = null;
}

function placeMines(safeIndex) {
  const forbidden = new Set([safeIndex, ...getNeighborIndexes(safeIndex)]);
  const candidates = state.cells
    .map((cell) => cell.index)
    .filter((index) => !forbidden.has(index));

  shuffle(candidates);
  for (const mineIndex of candidates.slice(0, state.config.mines)) {
    state.cells[mineIndex].hasMine = true;
  }

  for (const cell of state.cells) {
    cell.adjacent = getNeighborIndexes(cell.index).filter((index) => state.cells[index].hasMine).length;
  }
}

function shuffle(items) {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
}

function getNeighborIndexes(index) {
  const cell = state.cells[index];
  const indexes = [];
  for (let rowOffset = -1; rowOffset <= 1; rowOffset += 1) {
    for (let colOffset = -1; colOffset <= 1; colOffset += 1) {
      if (rowOffset === 0 && colOffset === 0) continue;
      const row = cell.row + rowOffset;
      const col = cell.col + colOffset;
      if (row >= 0 && row < state.config.rows && col >= 0 && col < state.config.cols) {
        indexes.push(row * state.config.cols + col);
      }
    }
  }
  return indexes;
}

function revealCell(index) {
  if (state.gameOver) return;
  const cell = state.cells[index];
  if (!cell || cell.flagged) return;

  if (cell.revealed) {
    revealAroundNumber(index);
    return;
  }

  if (state.firstMove) {
    placeMines(index);
    state.firstMove = false;
    startTimer();
  }

  if (cell.hasMine) {
    cell.revealed = true;
    endGame(false);
    return;
  }

  floodReveal(index);
  checkWin();
  renderBoard();
}

function floodReveal(startIndex) {
  const queue = [startIndex];
  const visited = new Set();

  while (queue.length > 0) {
    const index = queue.shift();
    if (visited.has(index)) continue;
    visited.add(index);

    const cell = state.cells[index];
    if (!cell || cell.revealed || cell.flagged || cell.hasMine) continue;

    cell.revealed = true;
    state.revealedSafeCells += 1;

    if (cell.adjacent === 0) {
      for (const neighborIndex of getNeighborIndexes(index)) {
        const neighbor = state.cells[neighborIndex];
        if (!neighbor.revealed && !neighbor.flagged && !neighbor.hasMine) {
          queue.push(neighborIndex);
        }
      }
    }
  }
}

function toggleFlag(index) {
  if (state.gameOver) return;
  const cell = state.cells[index];
  if (!cell || cell.revealed) return;

  if (!cell.flagged && state.flags >= state.config.mines) {
    setStatusHint('旗子数量已达上限');
    return;
  }

  clearStatusHint();
  cell.flagged = !cell.flagged;
  state.flags += cell.flagged ? 1 : -1;
  renderBoard();
}

function revealAroundNumber(index) {
  const cell = state.cells[index];
  if (!cell || !cell.revealed || cell.hasMine || cell.adjacent === 0) return;

  const neighborIndexes = getNeighborIndexes(index);
  const flaggedCount = neighborIndexes.filter((neighborIndex) => state.cells[neighborIndex].flagged).length;
  if (flaggedCount !== cell.adjacent) return;

  clearStatusHint();
  for (const neighborIndex of neighborIndexes) {
    const neighbor = state.cells[neighborIndex];
    if (neighbor.revealed || neighbor.flagged) continue;

    if (neighbor.hasMine) {
      neighbor.revealed = true;
      endGame(false);
      return;
    }

    floodReveal(neighborIndex);
  }

  checkWin();
  renderBoard();
}

function checkWin() {
  const safeCellCount = state.cells.length - state.config.mines;
  if (state.revealedSafeCells !== safeCellCount) return;

  state.won = true;
  state.gameOver = true;
  for (const cell of state.cells) {
    if (cell.hasMine) cell.flagged = true;
  }
  state.flags = state.config.mines;
  stopTimer();
}

function endGame(won) {
  state.won = won;
  state.gameOver = true;
  for (const cell of state.cells) {
    if (cell.hasMine) cell.revealed = true;
  }
  stopTimer();
  renderBoard();
}

function resetGame(difficultyKey = state.difficultyKey) {
  stopTimer();
  clearStatusHint();
  state = createInitialState(difficultyKey);
  renderBoard();
}

boardEl.addEventListener('click', (event) => {
  if (Date.now() < suppressBoardClickUntil) return;
  const button = event.target.closest('.cell');
  if (!button) return;
  handleCellAction(Number(button.dataset.index));
});

difficultySelect.addEventListener('change', (event) => {
  resetGame(event.target.value);
  closeMenu();
});

restartButton.addEventListener('click', () => {
  resetGame();
  closeMenu();
});

menuButton.addEventListener('click', () => {
  const isOpen = !menuPanel.hidden;
  menuPanel.hidden = isOpen;
  menuButton.setAttribute('aria-expanded', String(!isOpen));
});

zoomButton.addEventListener('click', () => {
  setZoomLevel((zoomLevel + 1) % ZOOM_LEVELS.length);
});

boardWrap.addEventListener('touchstart', handleBoardTouchStart, { passive: false });
boardWrap.addEventListener('touchmove', handleBoardTouchMove, { passive: false });
boardWrap.addEventListener('touchend', handleBoardTouchEnd);
boardWrap.addEventListener('touchcancel', handleBoardTouchEnd);

revealModeButton.addEventListener('click', () => setActionMode('reveal'));
flagModeButton.addEventListener('click', () => setActionMode('flag'));

function handleCellAction(index) {
  if (actionMode === 'flag') {
    toggleFlag(index);
  } else {
    clearStatusHint();
    revealCell(index);
  }
}

function setActionMode(mode) {
  actionMode = mode;
  clearStatusHint();
  revealModeButton.classList.toggle('active', mode === 'reveal');
  flagModeButton.classList.toggle('active', mode === 'flag');
  updateHud();
}

function setZoomLevel(level) {
  zoomLevel = level;
  applyBoardZoom(ZOOM_LEVELS[zoomLevel].factor, ZOOM_LEVELS[zoomLevel].hint);
}

function applyBoardZoom(nextFactor, hint) {
  const previousCenterX = boardWrap.scrollLeft + boardWrap.clientWidth / 2;
  const previousCenterY = boardWrap.scrollTop + boardWrap.clientHeight / 2;
  const previousWidth = Math.max(boardWrap.scrollWidth, 1);
  const previousHeight = Math.max(boardWrap.scrollHeight, 1);

  zoomFactor = clamp(nextFactor, MIN_ZOOM, MAX_ZOOM);
  boardWrap.style.setProperty('--zoom-factor', zoomFactor.toFixed(2));
  zoomButton.classList.toggle('active', zoomFactor > MIN_ZOOM);
  zoomButton.setAttribute('aria-label', `缩放，当前 ${Math.round(zoomFactor * 100)}%`);
  if (hint) setStatusHint(hint);

  requestAnimationFrame(() => {
    const xRatio = previousCenterX / previousWidth;
    const yRatio = previousCenterY / previousHeight;
    boardWrap.scrollLeft = boardWrap.scrollWidth * xRatio - boardWrap.clientWidth / 2;
    boardWrap.scrollTop = boardWrap.scrollHeight * yRatio - boardWrap.clientHeight / 2;
  });
}

function handleBoardTouchStart(event) {
  if (event.touches.length !== 2) return;
  event.preventDefault();
  pinchState = {
    distance: getTouchDistance(event.touches),
    factor: zoomFactor,
  };
}

function handleBoardTouchMove(event) {
  if (!pinchState || event.touches.length !== 2) return;
  event.preventDefault();
  const nextFactor = pinchState.factor * (getTouchDistance(event.touches) / pinchState.distance);
  applyBoardZoom(nextFactor);
}

function handleBoardTouchEnd(event) {
  if (event.touches.length >= 2) return;
  if (!pinchState) return;
  pinchState = null;
  suppressBoardClickUntil = Date.now() + 350;
  zoomLevel = getClosestZoomLevel(zoomFactor);
  setStatusHint(`棋盘缩放 ${Math.round(zoomFactor * 100)}%，可拖动查看`);
}

function getTouchDistance(touches) {
  const [first, second] = touches;
  return Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
}

function getClosestZoomLevel(factor) {
  let closestIndex = 0;
  let closestDistance = Number.POSITIVE_INFINITY;
  ZOOM_LEVELS.forEach((level, index) => {
    const distance = Math.abs(level.factor - factor);
    if (distance < closestDistance) {
      closestDistance = distance;
      closestIndex = index;
    }
  });
  return closestIndex;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function closeMenu() {
  menuPanel.hidden = true;
  menuButton.setAttribute('aria-expanded', 'false');
}

applyBoardZoom(zoomFactor);
renderBoard();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}service-worker.js`).catch((error) => {
      console.info('Service worker registration failed:', error);
    });
  });
}
