/**
 * gameSockets.js — Real-time game state, rooms, reconnection, categories, and Quick Match
 */

function levenshtein(a, b) {
  const matrix = [];
  for (let i = 0; i <= b.length; i++) matrix[i] = [i];
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  return matrix[b.length][a.length];
}

const WRITE_TIME = 30;
const RECONNECT_GRACE_MS = 20000;
const CATEGORIES = ['Free', 'Movies', 'Food', 'Tech'];
const BOT_WORDS_BY_CATEGORY = {
  Free: ['ocean', 'coffee', 'music', 'pizza', 'sunset', 'dream', 'forest', 'rocket', 'cat', 'star'],
  Movies: ['avatar', 'titanic', 'matrix', 'inception', 'shrek', 'joker', 'interstellar', 'alien'],
  Food: ['pizza', 'sushi', 'tacos', 'pasta', 'burger', 'paella', 'ramen', 'gelato'],
  Tech: ['react', 'docker', 'python', 'linux', 'cloud', 'github', 'socket', 'typescript'],
};

module.exports = function setupSockets(io) {
  const rooms = {};

  const clearRoomTimers = (room) => {
    if (!room) return;
    if (room.writeTimer) { clearInterval(room.writeTimer); room.writeTimer = null; }
    if (room.countdownTimer) { clearInterval(room.countdownTimer); room.countdownTimer = null; }
    if (room.nextPhaseTimeout) { clearTimeout(room.nextPhaseTimeout); room.nextPhaseTimeout = null; }
    if (room.botTimer) { clearTimeout(room.botTimer); room.botTimer = null; }
    if (room.quickStartTimer) { clearTimeout(room.quickStartTimer); room.quickStartTimer = null; }
  };

  const getClientPlayers = (room) => {
    return room.players.map(p => ({
      ...p,
      disconnectTimeout: undefined,
      currentWord: (room.phase === 'writing' || room.phase === 'countdown') ? null : p.currentWord,
      isReady: !!p.currentWord,
      previousWords: p.previousWords || []
    }));
  };

  const getRoomMeta = (room) => ({
    category: room.category,
    streak: room.streak,
    bestRounds: room.bestRounds,
    isPublic: !!room.isPublic,
  });

  const removePlayerFromRoom = (socketId, roomCode) => {
    const room = rooms[roomCode];
    if (!room) return;

    const playerIndex = room.players.findIndex(p => p.id === socketId);
    if (playerIndex === -1) return;

    const player = room.players[playerIndex];
    if (player.disconnectTimeout) {
      clearTimeout(player.disconnectTimeout);
      player.disconnectTimeout = null;
    }
    room.players.splice(playerIndex, 1);

    console.log(`👤 ${player.username} left room ${roomCode}`);

    if (room.players.length === 0 || room.players.every(p => p.isBot)) {
      clearRoomTimers(room);
      delete rooms[roomCode];
      return;
    }

    if (player.isHost) {
      const nextHuman = room.players.find(p => !p.isBot) || room.players[0];
      nextHuman.isHost = true;
    }

    if (room.isPublic && room.players.length < 2 && room.quickStartTimer) {
      clearTimeout(room.quickStartTimer);
      room.quickStartTimer = null;
    }

    io.to(roomCode).emit('roomUpdated', getClientPlayers(room));
  };

  const startCountdown = (roomCode) => {
    const room = rooms[roomCode];
    if (!room) return;

    if (room.countdownTimer) clearInterval(room.countdownTimer);
    room.phase = 'countdown';
    io.to(roomCode).emit('gameStateUpdated', { players: getClientPlayers(room), phase: room.phase, round: room.round });

    let count = 3;
    io.to(roomCode).emit('countdownTimer', count);
    count--;

    room.countdownTimer = setInterval(() => {
      if (!rooms[roomCode]) {
        clearInterval(room.countdownTimer);
        return;
      }
      io.to(roomCode).emit('countdownTimer', count);
      count--;

      if (count < 0) {
        clearInterval(room.countdownTimer);
        room.countdownTimer = null;
        revealWordsAndCheckWin(roomCode);
      }
    }, 1000);
  };

  const scheduleBotWords = (roomCode) => {
    const room = rooms[roomCode];
    if (!room || !room.players.some(p => p.isBot)) return;

    room.botTimer = setTimeout(() => {
      const currentRoom = rooms[roomCode];
      if (!currentRoom || currentRoom.status !== 'playing' || currentRoom.phase !== 'writing') return;

      const pool = BOT_WORDS_BY_CATEGORY[currentRoom.category] || BOT_WORDS_BY_CATEGORY.Free;
      const humanLastWords = currentRoom.players
        .filter(p => !p.isBot && p.previousWords.length > 0)
        .map(p => p.previousWords[p.previousWords.length - 1]);

      currentRoom.players.forEach(p => {
        if (p.isBot && !p.currentWord) {
          // On round > 1, 50% chance the bot converges on a human's previous word so solo demo players can win.
          const pickFromHuman = humanLastWords.length > 0 && Math.random() < 0.5;
          p.currentWord = pickFromHuman
            ? humanLastWords[Math.floor(Math.random() * humanLastWords.length)]
            : pool[Math.floor(Math.random() * pool.length)];
        }
      });
      checkRoundCompletion(roomCode);
    }, 2000);
  };

  const startWriteTimer = (roomCode) => {
    const room = rooms[roomCode];
    if (!room) return;

    if (room.writeTimer) clearInterval(room.writeTimer);
    room.writeTimeLeft = WRITE_TIME;
    io.to(roomCode).emit('writeTimer', room.writeTimeLeft);
    scheduleBotWords(roomCode);

    room.writeTimer = setInterval(() => {
      room.writeTimeLeft--;
      io.to(roomCode).emit('writeTimer', room.writeTimeLeft);

      if (room.writeTimeLeft <= 0) {
        clearInterval(room.writeTimer);
        room.writeTimer = null;

        room.players.forEach(p => {
          if (!p.currentWord || p.currentWord.trim() === '') {
            p.currentWord = '...';
          }
        });

        startCountdown(roomCode);
      }
    }, 1000);
  };

  const checkRoundCompletion = (roomCode) => {
    const room = rooms[roomCode];
    if (!room || room.status !== 'playing') return;

    const allReady = room.players.every(p => p.currentWord && p.currentWord.trim() !== '');

    if (allReady && room.phase === 'writing') {
      if (room.writeTimer) {
        clearInterval(room.writeTimer);
        room.writeTimer = null;
      }
      startCountdown(roomCode);
    } else {
      io.to(roomCode).emit('gameStateUpdated', { players: getClientPlayers(room), phase: room.phase, round: room.round });
    }
  };

  const revealWordsAndCheckWin = (roomCode) => {
    const room = rooms[roomCode];
    if (!room || room.players.length === 0) return;

    room.phase = 'reveal';
    const firstWord = room.players[0].currentWord;
    const normalize = (word) => word.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const allMatch = room.players.every(p => normalize(p.currentWord) === normalize(firstWord));

    let closeMatch = false;
    if (!allMatch) {
      const words = room.players.map(p => normalize(p.currentWord));
      let totalDist = 0;
      let comparisons = 0;
      for (let i = 0; i < words.length; i++) {
        for (let j = i + 1; j < words.length; j++) {
          totalDist += levenshtein(words[i], words[j]);
          comparisons++;
        }
      }
      const avgDist = comparisons > 0 ? totalDist / comparisons : 999;
      closeMatch = avgDist <= 2 && avgDist > 0;
    }

    io.to(roomCode).emit('gameStateUpdated', {
      players: getClientPlayers(room),
      phase: room.phase,
      round: room.round,
      closeMatch
    });

    if (allMatch) {
      room.status = 'finished';
      room.streak += 1;
      room.bestRounds = room.bestRounds ? Math.min(room.bestRounds, room.round) : room.round;

      room.nextPhaseTimeout = setTimeout(() => {
        if (!rooms[roomCode]) return;
        io.to(roomCode).emit('gameWon', {
          winningWord: firstWord,
          players: getClientPlayers(room),
          rounds: room.round,
          streak: room.streak,
          bestRounds: room.bestRounds
        });
      }, 2000);
    } else {
      room.players.forEach(p => {
        p.previousWords.push(p.currentWord);
        p.currentWord = '';
      });

      room.nextPhaseTimeout = setTimeout(() => {
        if (!rooms[roomCode] || rooms[roomCode].players.length < 2) return;
        room.round++;
        room.phase = 'writing';
        io.to(roomCode).emit('gameStateUpdated', { players: getClientPlayers(room), phase: room.phase, round: room.round });
        startWriteTimer(roomCode);
      }, 4000);
    }
  };

  const beginGame = (roomCode) => {
    const room = rooms[roomCode];
    if (!room || room.players.length < 2) return false;

    clearRoomTimers(room);
    room.status = 'playing';
    room.phase = 'writing';
    room.round = 1;
    room.players.forEach(p => {
      p.currentWord = '';
      p.previousWords = [];
    });

    io.to(roomCode).emit('gameStarted', {
      players: getClientPlayers(room),
      round: room.round,
      ...getRoomMeta(room)
    });
    startWriteTimer(roomCode);
    return true;
  };

  const generateRoomCode = () => {
    let code;
    do {
      code = Math.random().toString(36).substring(2, 7).toUpperCase();
    } while (rooms[code]);
    return code;
  };

  io.on('connection', (socket) => {
    socket.on('createRoom', ({ username, playerId }, callback) => {
      const roomCode = generateRoomCode();
      rooms[roomCode] = {
        status: 'waiting',
        phase: 'lobby',
        round: 1,
        category: 'Free',
        streak: 0,
        bestRounds: null,
        isPublic: false,
        players: [{ id: socket.id, playerId, username, isHost: true, currentWord: '', previousWords: [] }],
      };

      socket.join(roomCode);
      socket.data.roomCode = roomCode;
      callback({ success: true, roomCode, ...getRoomMeta(rooms[roomCode]), players: getClientPlayers(rooms[roomCode]) });
    });

    socket.on('joinRoom', ({ roomCode, username, playerId }, callback) => {
      const code = typeof roomCode === 'string' ? roomCode.trim().toUpperCase() : '';
      const room = rooms[code];
      if (!room) return callback({ success: false, message: 'Room does not exist' });

      const existing = playerId ? room.players.find(p => p.playerId === playerId) : null;
      if (existing) {
        if (existing.disconnectTimeout) {
          clearTimeout(existing.disconnectTimeout);
          existing.disconnectTimeout = null;
        }
        existing.id = socket.id;
        existing.disconnected = false;
        socket.join(code);
        socket.data.roomCode = code;
        io.to(code).emit('roomUpdated', getClientPlayers(room));
        return callback({ success: true, roomCode: code, ...getRoomMeta(room), players: getClientPlayers(room), phase: room.phase, round: room.round });
      }

      if (room.players.length >= 8) return callback({ success: false, message: 'Room is full' });
      if (room.status !== 'waiting') return callback({ success: false, message: 'Game has already started' });

      room.players.push({ id: socket.id, playerId, username, isHost: false, currentWord: '', previousWords: [] });
      socket.join(code);
      socket.data.roomCode = code;

      io.to(code).emit('roomUpdated', getClientPlayers(room));
      callback({ success: true, roomCode: code, ...getRoomMeta(room), players: getClientPlayers(room) });
    });

    socket.on('quickMatch', ({ username, playerId }, callback) => {
      // Find an open public room with < 4 players
      const entry = Object.entries(rooms).find(
        ([, r]) => r.isPublic && r.status === 'waiting' && r.players.length < 4 && !r.players.some(p => p.playerId === playerId)
      );

      if (entry) {
        const [roomCode, room] = entry;
        room.players.push({ id: socket.id, playerId, username, isHost: false, currentWord: '', previousWords: [] });
        socket.join(roomCode);
        socket.data.roomCode = roomCode;
        io.to(roomCode).emit('roomUpdated', getClientPlayers(room));

        if (room.players.length >= 2 && !room.quickStartTimer) {
          room.quickStartTimer = setTimeout(() => {
            if (rooms[roomCode] && rooms[roomCode].status === 'waiting' && rooms[roomCode].players.length >= 2) {
              beginGame(roomCode);
            }
          }, 5000);
        }

        return callback({ success: true, roomCode, ...getRoomMeta(room), players: getClientPlayers(room) });
      }

      const roomCode = generateRoomCode();
      rooms[roomCode] = {
        status: 'waiting',
        phase: 'lobby',
        round: 1,
        category: 'Free',
        streak: 0,
        bestRounds: null,
        isPublic: true,
        players: [{ id: socket.id, playerId, username, isHost: true, currentWord: '', previousWords: [] }],
      };
      socket.join(roomCode);
      socket.data.roomCode = roomCode;
      callback({ success: true, roomCode, ...getRoomMeta(rooms[roomCode]), players: getClientPlayers(rooms[roomCode]) });
    });

    socket.on('rejoinRoom', ({ roomCode, playerId }, callback) => {
      const code = typeof roomCode === 'string' ? roomCode.trim().toUpperCase() : '';
      const room = rooms[code];
      if (!room || !playerId) return callback?.({ success: false });

      const player = room.players.find(p => p.playerId === playerId);
      if (!player) return callback?.({ success: false });

      if (player.disconnectTimeout) {
        clearTimeout(player.disconnectTimeout);
        player.disconnectTimeout = null;
      }
      player.id = socket.id;
      player.disconnected = false;
      socket.join(code);
      socket.data.roomCode = code;

      if (room.status === 'waiting') {
        io.to(code).emit('roomUpdated', getClientPlayers(room));
      } else {
        io.to(code).emit('gameStateUpdated', { players: getClientPlayers(room), phase: room.phase, round: room.round });
      }

      callback?.({
        success: true,
        roomCode: code,
        status: room.status,
        phase: room.phase,
        round: room.round,
        writeTimeLeft: room.writeTimeLeft || WRITE_TIME,
        players: getClientPlayers(room),
        ...getRoomMeta(room)
      });
    });

    socket.on('setCategory', ({ roomCode, category }, callback) => {
      const room = rooms[roomCode];
      if (!room || room.status !== 'waiting' || !CATEGORIES.includes(category)) return;
      const host = room.players.find(p => p.id === socket.id);
      if (!host || !host.isHost) return;

      room.category = category;
      io.to(roomCode).emit('roomMetaUpdated', getRoomMeta(room));
      callback?.({ success: true });
    });

    socket.on('addBot', ({ roomCode }, callback) => {
      const room = rooms[roomCode];
      if (!room || room.status !== 'waiting' || room.players.length >= 8) {
        callback?.({ success: false });
        return;
      }
      const host = room.players.find(p => p.id === socket.id);
      if (!host || !host.isHost) {
        callback?.({ success: false });
        return;
      }

      room.players.push({
        id: `bot-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        playerId: `bot-${Date.now()}`,
        username: 'MindBot 🤖',
        isHost: false,
        isBot: true,
        currentWord: '',
        previousWords: []
      });
      io.to(roomCode).emit('roomUpdated', getClientPlayers(room));
      callback?.({ success: true });
    });

    socket.on('leaveRoom', ({ roomCode }, callback) => {
      socket.leave(roomCode);
      removePlayerFromRoom(socket.id, roomCode);
      socket.data.roomCode = null;
      callback?.({ success: true });
    });

    socket.on('kickPlayer', ({ roomCode, targetSocketId }, callback) => {
      const room = rooms[roomCode];
      if (!room) return;

      const host = room.players.find(p => p.id === socket.id);
      if (!host || !host.isHost) return;

      removePlayerFromRoom(targetSocketId, roomCode);
      io.to(targetSocketId).emit('kicked');

      const targetSocket = io.sockets.sockets.get(targetSocketId);
      if (targetSocket) {
        targetSocket.leave(roomCode);
        targetSocket.data.roomCode = null;
      }

      callback?.({ success: true });
    });

    socket.on('startGame', ({ roomCode }, callback) => {
      const room = rooms[roomCode];
      if (!room) return callback({ success: false });

      const player = room.players.find(p => p.id === socket.id);
      if (!player || !player.isHost) return callback({ success: false });

      const started = beginGame(roomCode);
      callback({ success: started });
    });

    socket.on('submitWord', ({ roomCode, word }, callback) => {
      const room = rooms[roomCode];
      if (!room || room.status !== 'playing' || room.phase !== 'writing') return;
      if (typeof word !== 'string' || !word.trim() || word.length > 50) return;

      const player = room.players.find(p => p.id === socket.id);
      if (player) {
        player.currentWord = word.trim();
        checkRoundCompletion(roomCode);
        callback?.({ success: true });
      }
    });

    socket.on('resetGame', ({ roomCode }, callback) => {
      const room = rooms[roomCode];
      if (!room) return;
      const player = room.players.find(p => p.id === socket.id);
      if (!player || !player.isHost) return;

      clearRoomTimers(room);

      room.status = 'waiting';
      room.phase = 'lobby';
      room.round = 1;
      room.players.forEach(p => {
        p.currentWord = '';
        p.previousWords = [];
      });
      io.to(roomCode).emit('gameReset', getRoomMeta(room));
      io.to(roomCode).emit('roomUpdated', getClientPlayers(room));
      callback?.({ success: true });
    });

    socket.on('disconnect', () => {
      const roomCode = socket.data.roomCode;
      if (!roomCode || !rooms[roomCode]) return;

      const room = rooms[roomCode];
      const player = room.players.find(p => p.id === socket.id);
      if (!player || player.isBot) return;

      // Keep player slot for 20s so mobile Wi-Fi/4G switches or page reloads can rejoin seamlessly.
      player.disconnected = true;
      if (room.status === 'waiting') {
        io.to(roomCode).emit('roomUpdated', getClientPlayers(room));
      } else {
        io.to(roomCode).emit('gameStateUpdated', { players: getClientPlayers(room), phase: room.phase, round: room.round });
      }

      player.disconnectTimeout = setTimeout(() => {
        removePlayerFromRoom(player.id, roomCode);
      }, RECONNECT_GRACE_MS);
    });
  });
};
