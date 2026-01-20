// Express + Socket.io Server
const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');
const RoomManager = require('./rooms');
const DrawingStateManager = require('./drawing-state');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

const PORT = process.env.PORT || 3000;

// Serve static files from client directory
app.use(express.static(path.join(__dirname, '../client')));

// Initialize managers
const roomManager = new RoomManager();
const drawingStateManager = new DrawingStateManager();

// Socket.io connection handling
io.on('connection', (socket) => {
    console.log(`User connected: ${socket.id}`);
    
    let currentRoom = null;
    let userId = socket.id;
    let userName = null;
    let userColor = null;

    // Join room
    socket.on('join-room', (data) => {
        currentRoom = data.roomId || 'default';
        userName = data.userName;
        userColor = data.userColor;
        
        // Join Socket.io room
        socket.join(currentRoom);
        
        // Add user to room
        roomManager.addUser(currentRoom, {
            id: userId,
            socketId: socket.id,
            name: userName,
            color: userColor
        });
        
        // Get room's drawing history
        const history = drawingStateManager.getHistory(currentRoom);
        
        // Send current state to joining user
        socket.emit('user-joined', {
            userId: userId,
            userName: userName,
            userColor: userColor,
            users: roomManager.getUsers(currentRoom),
            history: history
        });
        
        // Notify others in room
        socket.to(currentRoom).emit('user-list-update', roomManager.getUsers(currentRoom));
        
        console.log(`User ${userName} (${userId}) joined room: ${currentRoom}`);
    });

    // Handle drawing strokes
    socket.on('draw', (data) => {
        if (!currentRoom) return;
        
        // Add to drawing history
        drawingStateManager.addStroke(currentRoom, data.stroke);
        
        // Broadcast to other users in room
        socket.to(currentRoom).emit('stroke', {
            userId: data.userId,
            stroke: data.stroke
        });
    });

    // Handle cursor movements
    socket.on('cursor-move', (data) => {
        if (!currentRoom) return;
        
        // Broadcast cursor position to others
        socket.to(currentRoom).emit('cursor-move', {
            userId: data.userId,
            x: data.x,
            y: data.y
        });
    });

    // Handle undo
    socket.on('undo', () => {
        if (!currentRoom) return;
        
        const success = drawingStateManager.undo(currentRoom);
        
        if (success) {
            // Broadcast undo to all users including sender
            io.to(currentRoom).emit('undo');
        }
    });

    // Handle redo
    socket.on('redo', () => {
        if (!currentRoom) return;
        
        const redoneStroke = drawingStateManager.redo(currentRoom);
        
        if (redoneStroke) {
            // Broadcast redo to all users including sender
            io.to(currentRoom).emit('redo', redoneStroke);
        }
    });

    // Handle clear canvas
    socket.on('clear', () => {
        if (!currentRoom) return;
        
        drawingStateManager.clear(currentRoom);
        
        // Broadcast clear to all users including sender
        io.to(currentRoom).emit('clear');
    });

    // Handle disconnect
    socket.on('disconnect', () => {
        console.log(`User disconnected: ${socket.id}`);
        
        if (currentRoom) {
            roomManager.removeUser(currentRoom, userId);
            
            // Notify remaining users
            socket.to(currentRoom).emit('user-left', userId);
            socket.to(currentRoom).emit('user-list-update', roomManager.getUsers(currentRoom));
            
            // Clean up empty rooms
            if (roomManager.getRoomSize(currentRoom) === 0) {
                console.log(`Room ${currentRoom} is empty, cleaning up...`);
                drawingStateManager.cleanupRoom(currentRoom);
                roomManager.deleteRoom(currentRoom);
            }
        }
    });

    // Handle errors
    socket.on('error', (error) => {
        console.error('Socket error:', error);
    });
});

// Health check endpoint
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        rooms: roomManager.getRoomCount(),
        timestamp: new Date().toISOString()
    });
});

// Stats endpoint
app.get('/stats', (req, res) => {
    res.json({
        rooms: roomManager.getAllRooms(),
        totalUsers: roomManager.getTotalUsers()
    });
});

// Start server
server.listen(PORT, () => {
    console.log(`
╔════════════════════════════════════════╗
║  Collaborative Canvas Server Running   ║
║  Port: ${PORT}                            ║
║  URL: http://localhost:${PORT}            ║
╚════════════════════════════════════════╝
    `);
});

// Graceful shutdown
process.on('SIGTERM', () => {
    console.log('SIGTERM received, closing server...');
    server.close(() => {
        console.log('Server closed');
        process.exit(0);
    });
});

process.on('SIGINT', () => {
    console.log('\nSIGINT received, closing server...');
    server.close(() => {
        console.log('Server closed');
        process.exit(0);
    });
});