'use strict';

const { verifySocketToken } = require('../middleware/auth');
const { cleanTableCode } = require('../middleware/validate');

// In-memory active Table vs Table Tic-Tac-Toe lobbies (ephemeral live games)
const tttRooms = new Map();

function checkWinner(board) {
  const lines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6],
  ];
  for (const [a, b, c] of lines) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line: [a, b, c] };
    }
  }
  if (board.every(Boolean)) return { winner: 'draw', line: [] };
  return null;
}

function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function attachSockets(io) {
  io.use(verifySocketToken);

  io.on('connection', (socket) => {
    // Table QR guest joins their table's room
    socket.on('join:table', (rawTable) => {
      const tableCode = cleanTableCode(rawTable);
      if (!tableCode) return;
      socket.tableCode = tableCode;
      socket.join(`table:${tableCode}`);
    });

    // Staff / Admin joins floor notifications room (authenticated role check)
    socket.on('join:staff', () => {
      if (socket.user && ['staff', 'admin'].includes(socket.user.role)) {
        socket.join('staff');
        socket.emit('joined', { room: 'staff' });
      }
    });

    // Kitchen / Admin joins KDS room (authenticated role check)
    socket.on('join:kitchen', () => {
      if (socket.user && ['kitchen', 'admin'].includes(socket.user.role)) {
        socket.join('kitchen');
        socket.emit('joined', { room: 'kitchen' });
      }
    });

    // ---------- Table vs Table Tic-Tac-Toe ----------
    socket.on('ttt:create', ({ tableCode }) => {
      const clean = cleanTableCode(tableCode) || socket.tableCode || 'T01';
      let code = makeRoomCode();
      while (tttRooms.has(code)) code = makeRoomCode();

      const room = {
        code,
        board: Array(9).fill(null),
        turn: 'X',
        players: {
          X: { socketId: socket.id, tableCode: clean },
          O: null,
        },
        status: 'waiting',
        result: null,
      };
      tttRooms.set(code, room);
      socket.join(`ttt:${code}`);
      socket.emit('ttt:state', { ...room, yourMark: 'X' });
      // Broadcast open challenge to other tables
      io.emit('ttt:open_rooms', getOpenRooms());
    });

    socket.on('ttt:list', () => {
      socket.emit('ttt:open_rooms', getOpenRooms());
    });

    socket.on('ttt:join', ({ roomCode, tableCode }) => {
      const code = String(roomCode || '').trim().toUpperCase().slice(0, 8);
      const clean = cleanTableCode(tableCode) || socket.tableCode || 'T02';
      const room = tttRooms.get(code);
      if (!room) {
        return socket.emit('ttt:error', { message: 'Room not found. Check the 4-letter code.' });
      }
      if (room.players.O && room.players.O.socketId !== socket.id && room.players.X.socketId !== socket.id) {
        return socket.emit('ttt:error', { message: 'This match already has two tables playing.' });
      }
      if (room.players.X.socketId !== socket.id) {
        room.players.O = { socketId: socket.id, tableCode: clean };
        room.status = 'playing';
      }
      socket.join(`ttt:${code}`);
      emitRoomState(io, room);
      io.emit('ttt:open_rooms', getOpenRooms());
    });

    socket.on('ttt:move', ({ roomCode, index }) => {
      const code = String(roomCode || '').trim().toUpperCase();
      const room = tttRooms.get(code);
      if (!room || room.status !== 'playing') return;
      const idx = Number(index);
      if (!Number.isInteger(idx) || idx < 0 || idx > 8 || room.board[idx]) return;

      const playerMark =
        room.players.X?.socketId === socket.id ? 'X' : room.players.O?.socketId === socket.id ? 'O' : null;
      if (!playerMark || playerMark !== room.turn) return;

      room.board[idx] = playerMark;
      const win = checkWinner(room.board);
      if (win) {
        room.status = 'finished';
        room.result = win;
      } else {
        room.turn = room.turn === 'X' ? 'O' : 'X';
      }
      emitRoomState(io, room);
    });

    socket.on('ttt:rematch', ({ roomCode }) => {
      const code = String(roomCode || '').trim().toUpperCase();
      const room = tttRooms.get(code);
      if (!room || !room.players.O) return;
      room.board = Array(9).fill(null);
      room.turn = 'X';
      room.status = 'playing';
      room.result = null;
      emitRoomState(io, room);
    });

    socket.on('disconnect', () => {
      let changed = false;
      for (const [code, room] of tttRooms.entries()) {
        if (room.players.X?.socketId === socket.id || room.players.O?.socketId === socket.id) {
          io.to(`ttt:${code}`).emit('ttt:opponent_left', { message: 'The other table left the match.' });
          tttRooms.delete(code);
          changed = true;
        }
      }
      if (changed) io.emit('ttt:open_rooms', getOpenRooms());
    });
  });
}

function getOpenRooms() {
  const list = [];
  for (const room of tttRooms.values()) {
    if (room.status === 'waiting') {
      list.push({ code: room.code, hostTable: room.players.X.tableCode });
    }
  }
  return list.slice(0, 8);
}

function emitRoomState(io, room) {
  if (room.players.X) {
    io.to(room.players.X.socketId).emit('ttt:state', {
      code: room.code,
      board: room.board,
      turn: room.turn,
      players: { X: room.players.X.tableCode, O: room.players.O ? room.players.O.tableCode : null },
      status: room.status,
      result: room.result,
      yourMark: 'X',
    });
  }
  if (room.players.O) {
    io.to(room.players.O.socketId).emit('ttt:state', {
      code: room.code,
      board: room.board,
      turn: room.turn,
      players: { X: room.players.X.tableCode, O: room.players.O.tableCode },
      status: room.status,
      result: room.result,
      yourMark: 'O',
    });
  }
}

module.exports = { attachSockets };
