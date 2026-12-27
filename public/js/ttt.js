/* =====================================================================
   Khalo — Tic-Tac-Toe Game (Solo vs Minimax AI + Socket.IO Table vs Table)
   ===================================================================== */

window.KhaloTTT = (() => {
  const WINS = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6],
  ];

  function checkWinner(board) {
    for (const [a, b, c] of WINS) {
      if (board[a] && board[a] === board[b] && board[a] === board[c]) {
        return { winner: board[a], line: [a, b, c] };
      }
    }
    if (board.every(Boolean)) return { winner: 'draw', line: [] };
    return null;
  }

  function minimax(board, isMax) {
    const res = checkWinner(board);
    if (res) {
      if (res.winner === 'O') return 10;
      if (res.winner === 'X') return -10;
      return 0;
    }
    if (isMax) {
      let best = -Infinity;
      for (let i = 0; i < 9; i++) {
        if (!board[i]) {
          board[i] = 'O';
          best = Math.max(best, minimax(board, false));
          board[i] = null;
        }
      }
      return best;
    }
    let best = Infinity;
    for (let i = 0; i < 9; i++) {
      if (!board[i]) {
        board[i] = 'X';
        best = Math.min(best, minimax(board, true));
        board[i] = null;
      }
    }
    return best;
  }

  function bestAiMove(board, hard = true) {
    const empty = board.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
    if (!empty.length) return -1;
    if (!hard && Math.random() < 0.55) {
      return empty[Math.floor(Math.random() * empty.length)];
    }
    let bestScore = -Infinity;
    let move = empty[0];
    for (const idx of empty) {
      board[idx] = 'O';
      const score = minimax(board, false);
      board[idx] = null;
      if (score > bestScore) {
        bestScore = score;
        move = idx;
      }
    }
    return move;
  }

  function mount(container, { socket, tableCode, onScore }) {
    let mode = 'solo'; // 'solo' | 'multi'
    let difficulty = 'smart';
    let board = Array(9).fill(null);
    let turn = 'X';
    let result = null;
    let room = null;
    let openRooms = [];
    let statusMsg = 'Your turn (X) — tap a square!';

    function render() {
      const winLine = new Set(result?.line || []);
      const isMulti = mode === 'multi';
      const disabledBoard =
        Boolean(result) ||
        (isMulti && (!room || room.status !== 'playing' || room.turn !== room.yourMark)) ||
        (!isMulti && turn !== 'X');

      container.innerHTML = `
        <div class="ttt-wrap">
          <h2 style="margin:0 0 0.25rem;font-family:var(--font-display)">Table Tic-Tac-Toe</h2>
          <p style="margin:0 0 0.9rem;color:var(--text-muted);font-size:0.84rem">
            Play solo while your food sizzles, or challenge another Khalo table live!
          </p>
          <div class="seg-row" style="justify-content:center">
            <button class="seg-btn ${mode === 'solo' ? 'active' : ''}" data-mode="solo">Solo vs AI</button>
            <button class="seg-btn ${mode === 'multi' ? 'active' : ''}" data-mode="multi">Table vs Table</button>
          </div>

          ${
            !isMulti
              ? `
                <div class="seg-row" style="justify-content:center;margin-top:0">
                  <button class="chip ${difficulty === 'chill' ? 'chip-saffron' : 'chip-muted'}" data-diff="chill" style="border:0">Chill AI</button>
                  <button class="chip ${difficulty === 'smart' ? 'chip-saffron' : 'chip-muted'}" data-diff="smart" style="border:0">Smart AI</button>
                </div>
              `
              : `
                <div style="background:var(--paper-50);border:1px solid var(--paper-200);border-radius:14px;padding:0.75rem;margin-bottom:0.75rem;text-align:left">
                  ${
                    room
                      ? `
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap">
                          <span style="font-size:0.84rem">Room: <strong class="mono">${room.code}</strong> · You are <strong>${room.yourMark}</strong> (${tableCode})</span>
                          <span class="chip chip-saffron">${room.players.X} vs ${room.players.O || 'Waiting...'}</span>
                        </div>
                      `
                      : `
                        <div style="display:flex;gap:0.45rem;flex-wrap:wrap;margin-bottom:0.5rem">
                          <button class="btn btn-primary btn-sm" id="tttCreateRoom">Host New Match</button>
                          <input id="tttJoinInput" placeholder="4-letter code" maxlength="6" style="width:120px;padding:0.38rem 0.65rem;border-radius:99px;border:1px solid var(--paper-300);text-transform:uppercase;font-family:var(--font-mono)" />
                          <button class="btn btn-dark btn-sm" id="tttJoinBtn">Join</button>
                        </div>
                        ${
                          openRooms.length
                            ? `<div style="font-size:0.76rem;color:var(--text-muted)">Open tables waiting: ${openRooms
                                .map(
                                  (r) =>
                                    `<button class="chip chip-green" style="border:0;margin:2px" data-join-code="${r.code}">${r.hostTable} (${r.code})</button>`
                                )
                                .join('')}</div>`
                            : `<div style="font-size:0.76rem;color:var(--text-muted)">No open tables yet — host a match and share the code!</div>`
                        }
                      `
                  }
                </div>
              `
          }

          <div style="font-weight:700;font-size:0.9rem;color:var(--text-strong);min-height:1.4rem">${statusMsg}</div>

          <div class="ttt-grid">
            ${board
              .map((val, i) => {
                const cls = `${val ? val.toLowerCase() : ''} ${winLine.has(i) ? 'win' : ''}`;
                return `<button class="ttt-cell ${cls}" data-idx="${i}" ${val || disabledBoard ? 'disabled' : ''} aria-label="Cell ${i + 1}">${val || ''}</button>`;
              })
              .join('')}
          </div>

          <div style="display:flex;gap:0.6rem;justify-content:center">
            <button class="btn btn-ghost btn-sm" id="tttResetBtn">${isMulti ? 'Rematch' : 'New Game'}</button>
          </div>
        </div>
      `;

      container.querySelectorAll('[data-mode]').forEach((b) =>
        b.addEventListener('click', () => {
          mode = b.dataset.mode;
          if (mode === 'solo') {
            board = Array(9).fill(null);
            turn = 'X';
            result = null;
            statusMsg = 'Your turn (X) — tap a square!';
          } else {
            socket.emit('ttt:list');
            statusMsg = room ? statusMsg : 'Host or join a table challenge!';
          }
          render();
        })
      );
      container.querySelectorAll('[data-diff]').forEach((b) =>
        b.addEventListener('click', () => {
          difficulty = b.dataset.diff;
          render();
        })
      );
      container.querySelectorAll('.ttt-cell').forEach((cell) =>
        cell.addEventListener('click', () => handleCellClick(Number(cell.dataset.idx)))
      );
      const createBtn = container.querySelector('#tttCreateRoom');
      if (createBtn) {
        createBtn.addEventListener('click', () => socket.emit('ttt:create', { tableCode }));
      }
      const joinBtn = container.querySelector('#tttJoinBtn');
      if (joinBtn) {
        joinBtn.addEventListener('click', () => {
          const code = (container.querySelector('#tttJoinInput')?.value || '').trim().toUpperCase();
          if (code) socket.emit('ttt:join', { roomCode: code, tableCode });
        });
      }
      container.querySelectorAll('[data-join-code]').forEach((btn) =>
        btn.addEventListener('click', () => socket.emit('ttt:join', { roomCode: btn.dataset.joinCode, tableCode }))
      );
      const resetBtn = container.querySelector('#tttResetBtn');
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          if (mode === 'solo') {
            board = Array(9).fill(null);
            turn = 'X';
            result = null;
            statusMsg = 'Your turn (X) — tap a square!';
            render();
          } else if (room) {
            socket.emit('ttt:rematch', { roomCode: room.code });
          }
        });
      }
    }

    function handleCellClick(idx) {
      if (mode === 'solo') {
        if (board[idx] || result || turn !== 'X') return;
        board[idx] = 'X';
        result = checkWinner(board);
        if (result) {
          statusMsg = result.winner === 'draw' ? "It's a tie! Play again?" : 'You beat Khalo AI!';
          onScore && onScore({ mode: 'solo', table_x: tableCode, table_o: 'AI', winner: result.winner === 'X' ? tableCode : result.winner });
          return render();
        }
        turn = 'O';
        statusMsg = 'Khalo AI is thinking...';
        render();
        setTimeout(() => {
          const aiIdx = bestAiMove([...board], difficulty === 'smart');
          if (aiIdx >= 0) board[aiIdx] = 'O';
          result = checkWinner(board);
          if (result) {
            statusMsg = result.winner === 'draw' ? "It's a tie! Well played!" : 'Khalo AI wins this round!';
            onScore && onScore({ mode: 'solo', table_x: tableCode, table_o: 'AI', winner: result.winner === 'O' ? 'AI' : result.winner });
          } else {
            turn = 'X';
            statusMsg = 'Your turn (X)';
          }
          render();
        }, 320);
      } else if (room && room.status === 'playing' && room.turn === room.yourMark) {
        socket.emit('ttt:move', { roomCode: room.code, index: idx });
      }
    }

    // Socket events for Table vs Table
    socket.on('ttt:open_rooms', (list) => {
      openRooms = Array.isArray(list) ? list : [];
      if (mode === 'multi' && !room) render();
    });
    socket.on('ttt:state', (state) => {
      room = state;
      mode = 'multi';
      board = state.board;
      turn = state.turn;
      result = state.result;
      if (state.status === 'waiting') {
        statusMsg = `Waiting for another table to join code ${state.code}...`;
      } else if (state.status === 'finished') {
        if (state.result.winner === 'draw') statusMsg = "It's a tie between tables!";
        else if (state.result.winner === state.yourMark) statusMsg = 'Your table wins! GG!';
        else statusMsg = `Table ${state.players[state.result.winner]} wins!`;
        if (state.yourMark === 'X') {
          onScore && onScore({
            mode: 'table_vs_table',
            table_x: state.players.X,
            table_o: state.players.O,
            winner: state.result.winner === 'draw' ? 'draw' : state.players[state.result.winner],
          });
        }
      } else {
        statusMsg = state.turn === state.yourMark ? 'Your turn!' : `Waiting for ${state.players[state.turn]}...`;
      }
      render();
    });
    socket.on('ttt:error', ({ message }) => Khalo.toast(message, 'warn'));
    socket.on('ttt:opponent_left', ({ message }) => {
      room = null;
      board = Array(9).fill(null);
      result = null;
      statusMsg = message;
      render();
    });

    render();
  }

  return { mount };
})();
