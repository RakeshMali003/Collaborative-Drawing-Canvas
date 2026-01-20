// Room Management System
class RoomManager {
    constructor() {
        // Map of roomId -> Set of users
        this.rooms = new Map();
    }

    /**
     * Add a user to a room
     * @param {string} roomId - Room identifier
     * @param {Object} user - User object {id, socketId, name, color}
     */
    addUser(roomId, user) {
        if (!this.rooms.has(roomId)) {
            this.rooms.set(roomId, new Map());
        }
        
        const room = this.rooms.get(roomId);
        room.set(user.id, {
            id: user.id,
            socketId: user.socketId,
            name: user.name,
            color: user.color,
            joinedAt: Date.now()
        });
        
        console.log(`User ${user.name} added to room ${roomId}. Room size: ${room.size}`);
    }

    /**
     * Remove a user from a room
     * @param {string} roomId - Room identifier
     * @param {string} userId - User identifier
     */
    removeUser(roomId, userId) {
        const room = this.rooms.get(roomId);
        if (!room) return false;
        
        const removed = room.delete(userId);
        
        if (removed) {
            console.log(`User ${userId} removed from room ${roomId}. Room size: ${room.size}`);
        }
        
        // Clean up empty room
        if (room.size === 0) {
            this.rooms.delete(roomId);
            console.log(`Room ${roomId} deleted (empty)`);
        }
        
        return removed;
    }

    /**
     * Get all users in a room
     * @param {string} roomId - Room identifier
     * @returns {Array} Array of user objects
     */
    getUsers(roomId) {
        const room = this.rooms.get(roomId);
        if (!room) return [];
        
        return Array.from(room.values());
    }

    /**
     * Get a specific user from a room
     * @param {string} roomId - Room identifier
     * @param {string} userId - User identifier
     * @returns {Object|null} User object or null
     */
    getUser(roomId, userId) {
        const room = this.rooms.get(roomId);
        if (!room) return null;
        
        return room.get(userId) || null;
    }

    /**
     * Check if a user is in a room
     * @param {string} roomId - Room identifier
     * @param {string} userId - User identifier
     * @returns {boolean}
     */
    hasUser(roomId, userId) {
        const room = this.rooms.get(roomId);
        if (!room) return false;
        
        return room.has(userId);
    }

    /**
     * Get the number of users in a room
     * @param {string} roomId - Room identifier
     * @returns {number}
     */
    getRoomSize(roomId) {
        const room = this.rooms.get(roomId);
        return room ? room.size : 0;
    }

    /**
     * Check if a room exists
     * @param {string} roomId - Room identifier
     * @returns {boolean}
     */
    hasRoom(roomId) {
        return this.rooms.has(roomId);
    }

    /**
     * Get all room IDs
     * @returns {Array} Array of room IDs
     */
    getAllRoomIds() {
        return Array.from(this.rooms.keys());
    }

    /**
     * Get detailed information about all rooms
     * @returns {Array} Array of room info objects
     */
    getAllRooms() {
        const roomsInfo = [];
        
        for (const [roomId, users] of this.rooms.entries()) {
            roomsInfo.push({
                id: roomId,
                userCount: users.size,
                users: Array.from(users.values()).map(u => ({
                    id: u.id,
                    name: u.name,
                    color: u.color
                }))
            });
        }
        
        return roomsInfo;
    }

    /**
     * Get total number of rooms
     * @returns {number}
     */
    getRoomCount() {
        return this.rooms.size;
    }

    /**
     * Get total number of users across all rooms
     * @returns {number}
     */
    getTotalUsers() {
        let total = 0;
        for (const room of this.rooms.values()) {
            total += room.size;
        }
        return total;
    }

    /**
     * Delete a room
     * @param {string} roomId - Room identifier
     */
    deleteRoom(roomId) {
        const deleted = this.rooms.delete(roomId);
        if (deleted) {
            console.log(`Room ${roomId} deleted`);
        }
        return deleted;
    }

    /**
     * Update user information
     * @param {string} roomId - Room identifier
     * @param {string} userId - User identifier
     * @param {Object} updates - Object with properties to update
     */
    updateUser(roomId, userId, updates) {
        const room = this.rooms.get(roomId);
        if (!room) return false;
        
        const user = room.get(userId);
        if (!user) return false;
        
        Object.assign(user, updates);
        return true;
    }

    /**
     * Get room statistics
     * @param {string} roomId - Room identifier
     * @returns {Object|null} Room statistics or null
     */
    getRoomStats(roomId) {
        const room = this.rooms.get(roomId);
        if (!room) return null;
        
        const users = Array.from(room.values());
        
        return {
            id: roomId,
            userCount: users.length,
            createdAt: users.length > 0 ? Math.min(...users.map(u => u.joinedAt)) : null,
            users: users.map(u => ({
                id: u.id,
                name: u.name,
                color: u.color,
                duration: Date.now() - u.joinedAt
            }))
        };
    }

    /**
     * Clean up stale rooms (no users for extended period)
     * @param {number} maxAge - Maximum age in milliseconds
     */
    cleanupStaleRooms(maxAge = 3600000) { // Default 1 hour
        const now = Date.now();
        const roomsToDelete = [];
        
        for (const [roomId, users] of this.rooms.entries()) {
            if (users.size === 0) {
                roomsToDelete.push(roomId);
            }
        }
        
        roomsToDelete.forEach(roomId => this.deleteRoom(roomId));
        
        return roomsToDelete.length;
    }
}

module.exports = RoomManager;