(() => {
  const COLS = 4;
  const ROWS = 5;

  const initialPieces = [
    { id: 'G',  w: 2, h: 2, x: 1, y: 0, type: 'goal', label: '娘' },
    { id: 'V1', w: 1, h: 2, x: 0, y: 0, type: 'vert', label: '' },
    { id: 'V2', w: 1, h: 2, x: 3, y: 0, type: 'vert', label: '' },
    { id: 'V3', w: 1, h: 2, x: 0, y: 2, type: 'vert', label: '' },
    { id: 'V4', w: 1, h: 2, x: 3, y: 2, type: 'vert', label: '' },
    { id: 'H1', w: 2, h: 1, x: 1, y: 2, type: 'horiz', label: '' },
    { id: 'S1', w: 1, h: 1, x: 1, y: 3, type: 'small', label: '' },
    { id: 'S2', w: 1, h: 1, x: 2, y: 3, type: 'small', label: '' },
    { id: 'S3', w: 1, h: 1, x: 0, y: 4, type: 'small', label: '' },
    { id: 'S4', w: 1, h: 1, x: 3, y: 4, type: 'small', label: '' },
  ];

  const boardEl = document.getElementById('board');
  const moveCountEl = document.getElementById('moveCount');
  const resetBtn = document.getElementById('resetBtn');
  const undoBtn = document.getElementById('undoBtn');
  const winOverlay = document.getElementById('winOverlay');
  const playAgainBtn = document.getElementById('playAgainBtn');

  let state = {
    pieces: deepClone(initialPieces),
    selectedId: null,
    moves: 0,
    history: [],
  };

  const pieceEls = new Map();

  function deepClone(obj) { return JSON.parse(JSON.stringify(obj)); }

  function setCellSizeVar() {
    const rect = boardEl.getBoundingClientRect();
    const cell = rect.width / COLS;
    boardEl.style.setProperty('--cell', `${cell}px`);
  }

  function buildPieces() {
    boardEl.innerHTML = '';
    pieceEls.clear();
    for (const p of state.pieces) {
      const el = document.createElement('div');
      el.className = `piece ${p.type}`;
      el.dataset.id = p.id;
      el.dataset.w = String(p.w);
      el.dataset.h = String(p.h);
      el.dataset.x = String(p.x);
      el.dataset.y = String(p.y);
      // Inline fallback for Safari older versions
      el.style.left = `calc(var(--cell) * ${p.x})`;
      el.style.top  = `calc(var(--cell) * ${p.y})`;
      el.style.width  = `calc(var(--cell) * ${p.w})`;
      el.style.height = `calc(var(--cell) * ${p.h})`;

      const label = document.createElement('small');
      label.textContent = p.label || '';
      el.appendChild(label);

      // Arrow controls
      const dirs = [ ['up','▲'], ['right','▶'], ['down','▼'], ['left','◀'] ];
      for (const [dir, sym] of dirs) {
        const btn = document.createElement('button');
        btn.className = `arrow ${dir}`;
        btn.type = 'button';
        btn.textContent = sym;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          tryMove(p.id, dir);
        });
        el.appendChild(btn);
      }

      el.addEventListener('click', (e) => {
        e.stopPropagation();
        selectPiece(p.id);
      });

      // Enable drag-to-slide
      setupDragging(el, p.id);

      pieceEls.set(p.id, el);
      boardEl.appendChild(el);
    }

    boardEl.addEventListener('click', () => selectPiece(null));
  }

  function getCellSize() {
    const v = getComputedStyle(boardEl).getPropertyValue('--cell');
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : boardEl.getBoundingClientRect().width / COLS;
  }

  function maxStepsFromGrid(p, grid) {
    const res = { left: 0, right: 0, up: 0, down: 0 };
    // Left
    for (let s = 1; p.x - s >= 0; s++) {
      let ok = true;
      for (let yy = 0; yy < p.h; yy++) {
        if (grid[p.y + yy][p.x - s] !== null) { ok = false; break; }
      }
      if (!ok) break; res.left = s;
    }
    // Right
    for (let s = 1; p.x + p.w - 1 + s < COLS; s++) {
      let ok = true;
      for (let yy = 0; yy < p.h; yy++) {
        if (grid[p.y + yy][p.x + p.w - 1 + s] !== null) { ok = false; break; }
      }
      if (!ok) break; res.right = s;
    }
    // Up
    for (let s = 1; p.y - s >= 0; s++) {
      let ok = true;
      for (let xx = 0; xx < p.w; xx++) {
        if (grid[p.y - s][p.x + xx] !== null) { ok = false; break; }
      }
      if (!ok) break; res.up = s;
    }
    // Down
    for (let s = 1; p.y + p.h - 1 + s < ROWS; s++) {
      let ok = true;
      for (let xx = 0; xx < p.w; xx++) {
        if (grid[p.y + p.h - 1 + s][p.x + xx] !== null) { ok = false; break; }
      }
      if (!ok) break; res.down = s;
    }
    return res;
  }

  function setupDragging(el, id) {
    let dragging = false;
    let startX = 0, startY = 0;
    let originLeft = 0, originTop = 0;
    let axis = null; // 'x' | 'y'
    let limits = { left: 0, right: 0, up: 0, down: 0 };

    const onPointerDown = (e) => {
      if (e.button !== undefined && e.button !== 0) return; // left button only
      e.preventDefault();
      selectPiece(id);
      const p = findPiece(id);
      const grid = occupancy(id);
      limits = maxStepsFromGrid(p, grid);
      const cell = getCellSize();
      originLeft = p.x * cell;
      originTop = p.y * cell;
      startX = e.clientX;
      startY = e.clientY;
      axis = null;
      dragging = true;
      el.classList.add('dragging');
      el.style.transition = 'none';
      el.setPointerCapture?.(e.pointerId);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp, { once: true });
    };

    const onPointerMove = (e) => {
      if (!dragging) return;
      const cell = getCellSize();
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!axis) {
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
          axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
        } else {
          return; // ignore tiny jitter
        }
      }
      if (axis === 'x') {
        const minPx = -limits.left * cell;
        const maxPx = limits.right * cell;
        const clamped = Math.min(maxPx, Math.max(minPx, dx));
        el.style.left = `${originLeft + clamped}px`;
        el.style.top = `${originTop}px`;
      } else {
        const minPx = -limits.up * cell;
        const maxPx = limits.down * cell;
        const clamped = Math.min(maxPx, Math.max(minPx, dy));
        el.style.top = `${originTop + clamped}px`;
        el.style.left = `${originLeft}px`;
      }
    };

    const onPointerUp = (e) => {
      if (!dragging) return;
      dragging = false;
      el.classList.remove('dragging');
      el.style.transition = '';
      window.removeEventListener('pointermove', onPointerMove);

      const cell = getCellSize();
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      let moved = 0;
      if (axis === 'x') {
        const minPx = -limits.left * cell;
        const maxPx = limits.right * cell;
        const clamped = Math.min(maxPx, Math.max(minPx, dx));
        moved = Math.round(clamped / cell);
        if (moved > 0) for (let i = 0; i < moved; i++) tryMove(id, 'right');
        if (moved < 0) for (let i = 0; i < -moved; i++) tryMove(id, 'left');
      } else if (axis === 'y') {
        const minPx = -limits.up * cell;
        const maxPx = limits.down * cell;
        const clamped = Math.min(maxPx, Math.max(minPx, dy));
        moved = Math.round(clamped / cell);
        if (moved > 0) for (let i = 0; i < moved; i++) tryMove(id, 'down');
        if (moved < 0) for (let i = 0; i < -moved; i++) tryMove(id, 'up');
      }

      // If no move happened, snap back to origin via render
      render();
      selectPiece(id);
    };

    el.addEventListener('pointerdown', onPointerDown);
  }

  function occupancy(excludeId = null) {
    const grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    for (const p of state.pieces) {
      if (excludeId && p.id === excludeId) continue;
      for (let dy = 0; dy < p.h; dy++) {
        for (let dx = 0; dx < p.w; dx++) {
          grid[p.y + dy][p.x + dx] = p.id;
        }
      }
    }
    return grid;
  }

  function findPiece(id) { return state.pieces.find(p => p.id === id); }

  function canMove(id, dir) {
    const p = findPiece(id);
    if (!p) return false;
    const grid = occupancy(id);
    if (dir === 'left') {
      if (p.x - 1 < 0) return false;
      for (let yy = p.y; yy < p.y + p.h; yy++) {
        if (grid[yy][p.x - 1] !== null) return false;
      }
      return true;
    }
    if (dir === 'right') {
      if (p.x + p.w >= COLS) return false;
      for (let yy = p.y; yy < p.y + p.h; yy++) {
        if (grid[yy][p.x + p.w] !== null) return false;
      }
      return true;
    }
    if (dir === 'up') {
      if (p.y - 1 < 0) return false;
      for (let xx = p.x; xx < p.x + p.w; xx++) {
        if (grid[p.y - 1][xx] !== null) return false;
      }
      return true;
    }
    if (dir === 'down') {
      if (p.y + p.h >= ROWS) return false;
      for (let xx = p.x; xx < p.x + p.w; xx++) {
        if (grid[p.y + p.h][xx] !== null) return false;
      }
      return true;
    }
    return false;
  }

  function tryMove(id, dir) {
    if (!canMove(id, dir)) return;
    // Save history
    state.history.push({
      pieces: deepClone(state.pieces),
      moves: state.moves,
      selectedId: state.selectedId,
    });
    if (state.history.length > 2000) state.history.shift();

    const p = findPiece(id);
    if (dir === 'left') p.x -= 1;
    if (dir === 'right') p.x += 1;
    if (dir === 'up') p.y -= 1;
    if (dir === 'down') p.y += 1;
    state.moves += 1;
    render();
    checkWin();
  }

  function selectPiece(id) {
    state.selectedId = id;
    updateSelectionUI();
  }

  function updateSelectionUI() {
    for (const [id, el] of pieceEls.entries()) {
      const isSel = state.selectedId === id;
      el.classList.toggle('selected', isSel);
      const [up, right, down, left] = el.querySelectorAll('.arrow');
      if (isSel) {
        up.disabled = !canMove(id, 'up');
        right.disabled = !canMove(id, 'right');
        down.disabled = !canMove(id, 'down');
        left.disabled = !canMove(id, 'left');
      }
    }
  }

  function render() {
    // Update positions and counters
    for (const p of state.pieces) {
      const el = pieceEls.get(p.id);
      if (!el) continue;
      el.dataset.x = String(p.x);
      el.dataset.y = String(p.y);
      el.style.left = `calc(var(--cell) * ${p.x})`;
      el.style.top  = `calc(var(--cell) * ${p.y})`;
    }
    moveCountEl.textContent = String(state.moves);
    undoBtn.disabled = state.history.length === 0;
    updateSelectionUI();
  }

  function reset() {
    state = { pieces: deepClone(initialPieces), selectedId: null, moves: 0, history: [] };
    buildPieces();
    render();
    hideWin();
  }

  function undo() {
    const snap = state.history.pop();
    if (!snap) return;
    state.pieces = deepClone(snap.pieces);
    state.moves = snap.moves;
    state.selectedId = snap.selectedId;
    render();
  }

  function checkWin() {
    const g = state.pieces.find(p => p.type === 'goal');
    if (g && g.x === 1 && g.y === 3) {
      showWin();
    }
  }

  function showWin() { winOverlay.classList.remove('hidden'); }
  function hideWin() { winOverlay.classList.add('hidden'); }

  // Keyboard support: arrows move the selected piece
  window.addEventListener('keydown', (e) => {
    const id = state.selectedId;
    if (!id) return;
    if (e.key === 'ArrowUp') { e.preventDefault(); tryMove(id, 'up'); }
    if (e.key === 'ArrowRight') { e.preventDefault(); tryMove(id, 'right'); }
    if (e.key === 'ArrowDown') { e.preventDefault(); tryMove(id, 'down'); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); tryMove(id, 'left'); }
  });

  // Buttons
  resetBtn.addEventListener('click', reset);
  undoBtn.addEventListener('click', undo);
  playAgainBtn.addEventListener('click', reset);

  // Resize handling
  const ro = new ResizeObserver(setCellSizeVar);
  ro.observe(boardEl);
  window.addEventListener('resize', setCellSizeVar);

  // Init
  setCellSizeVar();
  buildPieces();
  render();
})();
