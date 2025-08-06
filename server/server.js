const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*', // For simplicity
    methods: ['GET', 'POST'],
  },
});

const PORT = 3206;

// --- Data Structures ---
/*
{
  r1234: {
    id,
    name,
    config: {
      seed: 123
    },
    players: [
      { id, name },
       ...
    ],
    currentMatchResults: {
      p123: {
        ...
      },
      p456: {
        ...
      },
    },
  }
}
 */
const rooms = {};


function getRoomListPayload() {
  return Object.values(rooms)
    // The presence of config indicates that a game is in progress.
    .filter(room => room.config === null)
    .map(room => ({
      id: room.id,
      name: room.name,
      playerCount: room.players.length,
    }));
}

// --- Socket.IO Event Handlers ---
io.on('connection', (socket) => {
  // 1. A new player connected. Assign them a unique ID and a random name.
  const randomNames =
    ['Claymore', 'Doggerel', 'Bupkis', 'Hog', 'Tammy', 'Pliny', 'Nut', 'Cog', 'Dirt', 'P-not'];
  const playerName = randomNames[Math.floor(Math.random() * randomNames.length)];

  const playerId = `p${socket.id.slice(0, 4)}`;

  // We store player info directly on the socket object for convenience
  socket.playerId = playerId;
  socket.playerName = playerName;

  // 2. Immediately send them the current room list.
  socket.emit('room-list', getRoomListPayload());

  // This won't be received if the server crashes and the player reconnects.
  // The player will end up with a random name like Bupkis.
  socket.on('player-info', ({ playerName }) => {
    socket.playerName = playerName;
    console.log(`A user connected: ${playerName}`);
  });

  // --- Room Management Events ---

  socket.on('create-room', (options, callback) => {
    const roomId = `room_${socket.id}`;
    rooms[roomId] = {
      id: roomId,
      name: `${socket.playerName}'s Game`,
      players: [],
      host: playerId,
      config: null,
    };
    console.log(`Room created: ${rooms[roomId].name} by ${playerId}`);
    // Automatically have the creator join the room
    handleJoinRoom(socket, roomId, callback);

    // Broadcast the updated room list to all clients
    io.emit('room-list', getRoomListPayload());
  });

  socket.on('join-room', ({ roomId }, callback) => {
    if (!rooms[roomId]) {
      return callback({ error: 'Room not found.' });
    }
    handleJoinRoom(socket, roomId, callback);
    // Broadcast updated room list
    io.emit('room-list', getRoomListPayload());
  });

  socket.on('leave-room', () => {
    handleLeaveRoom(socket);
  });

  // --- In-Game Communication ---

  // Listen for the host starting the game
  socket.on('start-game', (data) => {
    if (socket.roomId && rooms[socket.roomId]) {
      rooms[socket.roomId].config = data.config; // Store game config
      // Broadcast to everyone in the room (including the host)
      io.to(socket.roomId).emit('start-game', data);
      // Broadcast updated room list - room can't be joined once game starts
      io.emit('room-list', getRoomListPayload());
    }
  });

  // Listen for player input and broadcast it to the sender's room
  socket.on('input', (data) => {
    if (socket.roomId && rooms[socket.roomId]) {
      // Broadcast to everyone in the room EXCEPT the sender
      socket.to(socket.roomId).emit('input', {
        ...data,
        playerId: socket.playerId, // Add player ID for clients to identify source
      });
    }
  });

  socket.on('game-event', (event) => {
    const room = rooms[socket.roomId];
    if (!room) return;

    if (event.type === 'klax' && event.size >= 4) {
      const targets = room.players
        .filter(p => p.id !== socket.playerId)
        .map(p => p.id);

      if (targets.length > 0) {
        const targetTick = event.tick + 90; // Add buffer time. 3/4 second
        const message = {
          type: 'POISON_TILE',
          targets: targets,
          tick: targetTick,
        };
        console.log('Emitting game-command:', message);
        io.to(socket.roomId).emit('game-command', message);
      }
    }
  });

  // The server waits to receive an 'end-game' event from all players before emitting the winner event
  socket.on('end-game', (data) => {
    const room = rooms[socket.roomId];
    if (!room) return;
    room.currentMatchResults = room.currentMatchResults || {};
    room.currentMatchResults[socket.playerId] = data;

    endGameIfAllPlayersFinished(room, socket.roomId);
  });

  // --- Disconnection Handling ---
  socket.on('disconnect', () => {
    console.log(`A user disconnected: ${playerId}`);
    handleLeaveRoom(socket);
  });
});

// --- Helper Functions ---

function endGameIfAllPlayersFinished(room, roomId) {
  if (!room || !room.currentMatchResults) return;

  const numFinished = Object.keys(room.currentMatchResults).length;
  const totalPlayers = room.players.length;

  if (numFinished >= totalPlayers) {
    // All players have finished, determine the winner
    const results = room.currentMatchResults;
    let winner = null;
    let maxScore = -1;
    let maxBestChainScore = 0;
    let maxBestChain = 0;
    let bestChainPlayer = null;

    for (const playerId in results) {
      const result = results[playerId];
      if (result.score > maxScore) {
        maxScore = result.score;
        winner = playerId;
      }
      if (result.bestChain * result.bestChainScore > maxBestChain * maxBestChainScore) {
        maxBestChainScore = result.bestChainScore;
        maxBestChain = result.bestChain;
        bestChainPlayer = playerId;
      }
    }

    // Update the running totals for each player
    room.players.forEach(player => {
      if (winner === player.id) {
        player.wins = (player.wins || 0) + 1;
      } else {
        player.losses = (player.losses || 0) + 1;
      }
    });

    const summary = {
      lastGame: {
        winner: winner,
        score: maxScore,
        bestChainPlayer: bestChainPlayer,
        bestChain: maxBestChain,
        bestChainScore: maxBestChainScore,
      },
      totals: room.players.map(p => ({
        id: p.id,
        name: p.name,
        wins: p.wins || 0,
        losses: p.losses || 0,
      })),
    };
    console.log('Emitting game summary...');
    console.log(summary);

    // Clear current match results for next game
    room.currentMatchResults = {};
    // Broadcast the winner to all players in the room, along with current running totals
    io.to(roomId).emit('game-summary', summary);
    // Clear config to allow rejoining
    room.config = null;
    // Broadcast updated room list
    io.emit('room-list', getRoomListPayload());
  }
}

function handleJoinRoom(socket, roomId, callback) {
  const room = rooms[roomId];
  socket.join(roomId);
  socket.roomId = roomId;

  room.players.push({
    id: socket.playerId,
    name: socket.playerName
  });

  console.log(`${socket.playerId} joined room: ${room.name}`);

  // Notify others in the room that a new player has joined
  socket.to(roomId).emit('player-joined', {
    playerId: socket.playerId,
    playerName: socket.playerName,
  });

  // Acknowledge the join, sending back the current room state
  callback({
    roomId: room.id,
    players: room.players,
    hostId: room.host,
    playerId: socket.playerId
  });
}

function handleLeaveRoom(socket) {
  const roomId = socket.roomId;
  if (!roomId || !rooms[roomId]) return;

  const room = rooms[roomId];
  const initialHost = room.host;
  room.players = room.players.filter(p => p.id !== socket.playerId);

  console.log(`${socket.playerId} left room: ${room.name}`);
  socket.leave(roomId);
  socket.roomId = null;

  if (room.players.length === 0) {
    console.log(`Room ${room.name} is empty, deleting.`);
    delete rooms[roomId];
    // Broadcast the updated room list
    io.emit('room-list', getRoomListPayload());
  } else {
    // Notify remaining players who left
    socket.to(roomId).emit('player-left', {
      playerId: socket.playerId,
      playerName: socket.playerName,
    });

    // If the host left, assign a new host
    if (initialHost === socket.playerId) {
      room.host = room.players[0].id;
      io.to(roomId).emit('new-host', {
        hostId: room.host
      });
      console.log(`Room ${room.name} new host is ${room.host}`);
    }
    // Broadcast updated room list as player count changed
    io.emit('room-list', getRoomListPayload());
  }
}

server.listen(PORT, () => {
  console.log(`Socket.IO server running at localhost:${PORT}`);
});
