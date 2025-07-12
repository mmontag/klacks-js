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
// We'll use these to keep track of our game state on the server.
const rooms = {}; // { roomId: { id, name, players: [ { id, name }, ... ] } }

function getRoomListPayload() {
  return Object.values(rooms).map(room => ({
    id: room.id,
    name: room.name,
    playerCount: room.players.length,
  }));
}

// --- Socket.IO Event Handlers ---
io.on('connection', (socket) => {
  // 1. A new player connected. Assign them a unique ID.
  const randomNames =
    ['Claymore', 'Doggerel', 'Bupkis', 'Hog', 'Tammy', 'Pliny', 'Nut', 'Cog', 'Dirt', 'P-not'];
  const playerName = randomNames[Math.floor(Math.random() * randomNames.length)];

  const playerId = `p${socket.id.slice(0, 4)}`;
  console.log(`A user connected: ${playerId}`);

  // We can store player info directly on the socket object for convenience
  socket.playerId = playerId;
  socket.playerName = playerName;

  // 2. Immediately send them the current room list.
  socket.emit('klacks-message', {
    type: 'room-list',
    rooms: getRoomListPayload()
  });

  socket.on('player-info', ({ playerName }) => {
    socket.playerName = playerName;
  });

  // --- Room Management Events ---

  // Listen for a client wanting to create a new room
  socket.on('create-room', (options, callback) => {
    const roomId = `room_${socket.id}`;
    rooms[roomId] = {
      id: roomId,
      name: `${socket.playerName}'s Game`,
      players: [], // Player list is empty until they formally join
      host: playerId,
    };
    console.log(`Room created: ${rooms[roomId].name} by ${playerId}`);
    // Automatically have the creator join the room
    handleJoinRoom(socket, roomId, callback);

    io.emit('klacks-message', {
      type: 'room-list',
      rooms: getRoomListPayload()
    });
  });

  // Listen for a client wanting to join an existing room
  socket.on('join-room', ({ roomId }, callback) => {
    if (!rooms[roomId]) {
      return callback({ error: 'Room not found.' });
    }
    handleJoinRoom(socket, roomId, callback);
  });

  socket.on('leave-room', () => {
    handleLeaveRoom(socket);
  });

  // --- In-Game Communication ---
  // Listen for game messages and broadcast them ONLY to the sender's room
  socket.on('klacks-message', (data) => {
    // Note: A client should always be in a room to send game messages.
    if (socket.roomId && rooms[socket.roomId]) {
      // Broadcast to everyone in the room except the sender
      // socket.to(socket.roomId).emit('klacks-message', data);
      io.to(socket.roomId).emit('klacks-message', data);
    }
  });

  // --- Disconnection Handling ---
  socket.on('disconnect', () => {
    console.log(`A user disconnected: ${playerId}`);
    handleLeaveRoom(socket);
  });
});

// --- Helper Functions ---
function handleJoinRoom(socket, roomId, callback) {
  const room = rooms[roomId];
  socket.join(roomId);
  socket.roomId = roomId;

  room.players.push({
    id: socket.playerId,
    name: socket.playerName
  });

  console.log(`${socket.playerId} joined room: ${room.name}`);

  socket.to(roomId).emit('klacks-message', {
    type: 'player-joined',
    playerId: socket.playerId,
    playerName: socket.playerName,
  });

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
  room.players = room.players.filter(p => p.id !== socket.playerId);

  console.log(`${socket.playerId} left room: ${room.name}`);

  if (room.players.length === 0) {
    console.log(`Room ${room.name} is empty, deleting.`);
    delete rooms[roomId];

    // TODO: move outside of this function
    io.emit('klacks-message', {
      type: 'room-list',
      rooms: getRoomListPayload()
    });
  } else {
    socket.to(roomId).emit('klacks-message', {
      type: 'player-left',
      playerId: socket.playerId,
      playerName: socket.playerName,
    });

    if (room.host === socket.playerId) {
      room.host = room.players[0].id;
      io.to(roomId).emit('klacks-message', {
        type: 'new-host',
        hostId: room.host
      });
      console.log(`Room ${room.name} new host is ${room.host}`);
    }
  }
}

server.listen(PORT, () => {
  console.log(`Socket.IO server running at localhost:${PORT}`);
});
