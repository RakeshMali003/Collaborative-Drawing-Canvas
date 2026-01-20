// WebSocket Communication Manager
class SocketManager {
    constructor() {
        this.socket = null;
        this.userId = null;
        this.userName = null;
        this.userColor = null;
        this.users = new Map();
        this.remoteCursors = new Map();
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        this.reconnectDelay = 1000;
        
        // Throttle cursor updates
        this.lastCursorUpdate = 0;
        this.cursorUpdateInterval = 50; // 20 updates per second max
    }

    connect() {
        // Connect to Socket.io server
        this.socket = io({
            reconnection: true,
            reconnectionDelay: 1000,
            reconnectionDelayMax: 5000,
            reconnectionAttempts: this.maxReconnectAttempts
        });

        this.setupEventHandlers();
    }

    setupEventHandlers() {
        // Connection events
        this.socket.on('connect', () => {
            console.log('Connected to server');
            this.reconnectAttempts = 0;
            this.updateConnectionStatus(true);
            this.joinRoom();
        });

        this.socket.on('disconnect', () => {
            console.log('Disconnected from server');
            this.updateConnectionStatus(false);
        });

        this.socket.on('connect_error', (error) => {
            console.error('Connection error:', error);
            this.reconnectAttempts++;
            
            if (this.reconnectAttempts >= this.maxReconnectAttempts) {
                this.updateConnectionStatus(false, 'Connection failed');
            }
        });

        // Room events
        this.socket.on('user-joined', (data) => {
            this.userId = data.userId;
            this.userName = data.userName;
            this.userColor = data.userColor;
            this.users = new Map(data.users.map(u => [u.id, u]));
            
            // Load drawing history
            if (window.canvasManager && data.history) {
                window.canvasManager.loadHistory(data.history);
            }
            
            this.updateUsersList();
        });

        this.socket.on('user-list-update', (users) => {
            this.users = new Map(users.map(u => [u.id, u]));
            this.updateUsersList();
        });

        this.socket.on('user-left', (userId) => {
            this.users.delete(userId);
            this.removeCursor(userId);
            this.updateUsersList();
        });

        // Drawing events
        this.socket.on('stroke', (data) => {
            if (data.userId !== this.userId && window.canvasManager) {
                window.canvasManager.receiveStroke(data.stroke);
            }
        });

        this.socket.on('cursor-move', (data) => {
            if (data.userId !== this.userId) {
                this.updateRemoteCursor(data.userId, data.x, data.y);
            }
        });

        this.socket.on('undo', () => {
            if (window.canvasManager) {
                window.canvasManager.receiveUndo();
            }
        });

        this.socket.on('redo', (stroke) => {
            if (window.canvasManager) {
                window.canvasManager.receiveRedo(stroke);
            }
        });

        this.socket.on('clear', () => {
            if (window.canvasManager) {
                window.canvasManager.receiveClear();
            }
        });
    }

    joinRoom(roomId = 'default') {
        const userName = this.generateUserName();
        const userColor = this.generateUserColor();
        
        this.socket.emit('join-room', {
            roomId,
            userName,
            userColor
        });
    }

    sendStroke(stroke) {
        if (!this.socket || !this.socket.connected) return;
        
        this.socket.emit('draw', {
            userId: this.userId,
            stroke: stroke
        });
    }

    sendCursorPosition(x, y) {
        if (!this.socket || !this.socket.connected) return;
        
        // Throttle cursor updates
        const now = Date.now();
        if (now - this.lastCursorUpdate < this.cursorUpdateInterval) return;
        
        this.lastCursorUpdate = now;
        
        this.socket.emit('cursor-move', {
            userId: this.userId,
            x,
            y
        });
    }

    sendUndo() {
        if (!this.socket || !this.socket.connected) return;
        this.socket.emit('undo');
    }

    sendRedo() {
        if (!this.socket || !this.socket.connected) return;
        this.socket.emit('redo');
    }

    sendClear() {
        if (!this.socket || !this.socket.connected) return;
        this.socket.emit('clear');
    }

    updateRemoteCursor(userId, x, y) {
        const container = document.getElementById('cursors-container');
        if (!container) return;

        let cursor = this.remoteCursors.get(userId);
        
        if (!cursor) {
            cursor = document.createElement('div');
            cursor.className = 'remote-cursor';
            
            const label = document.createElement('div');
            label.className = 'cursor-label';
            
            cursor.appendChild(label);
            container.appendChild(cursor);
            this.remoteCursors.set(userId, cursor);
        }

        const user = this.users.get(userId);
        if (user) {
            cursor.style.backgroundColor = user.color;
            const label = cursor.querySelector('.cursor-label');
            if (label) {
                label.textContent = user.name;
                label.style.backgroundColor = user.color;
            }
        }

        cursor.style.left = x + 'px';
        cursor.style.top = y + 'px';
    }

    removeCursor(userId) {
        const cursor = this.remoteCursors.get(userId);
        if (cursor) {
            cursor.remove();
            this.remoteCursors.delete(userId);
        }
    }

    updateUsersList() {
        const userCount = document.getElementById('user-count');
        const userAvatars = document.getElementById('user-avatars');
        
        if (userCount) {
            userCount.textContent = `${this.users.size} online`;
        }

        if (userAvatars) {
            userAvatars.innerHTML = '';
            
            // Show up to 5 users
            const usersArray = Array.from(this.users.values()).slice(0, 5);
            
            usersArray.forEach(user => {
                const avatar = document.createElement('div');
                avatar.className = 'user-avatar';
                avatar.style.backgroundColor = user.color;
                avatar.textContent = user.name.charAt(0).toUpperCase();
                avatar.title = user.name;
                userAvatars.appendChild(avatar);
            });
        }
    }

    updateConnectionStatus(connected, message = null) {
        const statusElement = document.getElementById('connection-status');
        const statusText = statusElement?.querySelector('.status-text');
        
        if (!statusElement) return;

        if (connected) {
            statusElement.className = 'connection-status connected';
            if (statusText) statusText.textContent = 'Connected';
        } else {
            statusElement.className = 'connection-status disconnected';
            if (statusText) statusText.textContent = message || 'Disconnected';
        }
    }

    generateUserName() {
        const adjectives = ['Quick', 'Clever', 'Bright', 'Swift', 'Keen', 'Bold', 'Wise'];
        const nouns = ['Artist', 'Painter', 'Creator', 'Drawer', 'Sketcher', 'Designer'];
        
        const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
        const noun = nouns[Math.floor(Math.random() * nouns.length)];
        const num = Math.floor(Math.random() * 100);
        
        return `${adj} ${noun} ${num}`;
    }

    generateUserColor() {
        const colors = [
            '#FF6B6B', '#4ECDC4', '#45B7D1', '#FFA07A', 
            '#98D8C8', '#F7DC6F', '#BB8FCE', '#85C1E2'
        ];
        return colors[Math.floor(Math.random() * colors.length)];
    }

    disconnect() {
        if (this.socket) {
            this.socket.disconnect();
        }
    }
}