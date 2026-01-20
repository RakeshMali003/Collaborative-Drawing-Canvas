// Drawing State Management with Undo/Redo Support
class DrawingStateManager {
    constructor() {
        // Map of roomId -> {history: [], redoStack: []}
        this.rooms = new Map();
        
        // Configuration
        this.maxHistorySize = 1000; // Maximum strokes to keep in history
        this.maxStrokePoints = 5000; // Maximum points per stroke
    }

    /**
     * Initialize a room's state
     * @param {string} roomId - Room identifier
     */
    initializeRoom(roomId) {
        if (!this.rooms.has(roomId)) {
            this.rooms.set(roomId, {
                history: [],
                redoStack: [],
                createdAt: Date.now(),
                lastModified: Date.now()
            });
        }
    }

    /**
     * Add a stroke to the drawing history
     * @param {string} roomId - Room identifier
     * @param {Object} stroke - Stroke data
     */
    addStroke(roomId, stroke) {
        this.initializeRoom(roomId);
        const room = this.rooms.get(roomId);
        
        // Validate stroke
        if (!this.validateStroke(stroke)) {
            console.warn('Invalid stroke received, skipping');
            return false;
        }
        
        // Optimize stroke by reducing points if needed
        const optimizedStroke = this.optimizeStroke(stroke);
        
        // Add to history
        room.history.push({
            ...optimizedStroke,
            timestamp: Date.now()
        });
        
        // Clear redo stack when new action is performed
        room.redoStack = [];
        
        // Enforce history size limit
        if (room.history.length > this.maxHistorySize) {
            room.history.shift(); // Remove oldest stroke
        }
        
        room.lastModified = Date.now();
        
        return true;
    }

    /**
     * Undo the last stroke
     * @param {string} roomId - Room identifier
     * @returns {boolean} Success status
     */
    undo(roomId) {
        const room = this.rooms.get(roomId);
        if (!room || room.history.length === 0) {
            return false;
        }
        
        const undoneStroke = room.history.pop();
        room.redoStack.push(undoneStroke);
        room.lastModified = Date.now();
        
        return true;
    }

    /**
     * Redo the last undone stroke
     * @param {string} roomId - Room identifier
     * @returns {Object|null} The redone stroke or null
     */
    redo(roomId) {
        const room = this.rooms.get(roomId);
        if (!room || room.redoStack.length === 0) {
            return null;
        }
        
        const redoneStroke = room.redoStack.pop();
        room.history.push(redoneStroke);
        room.lastModified = Date.now();
        
        return redoneStroke;
    }

    /**
     * Clear all strokes from a room
     * @param {string} roomId - Room identifier
     */
    clear(roomId) {
        const room = this.rooms.get(roomId);
        if (!room) return;
        
        room.history = [];
        room.redoStack = [];
        room.lastModified = Date.now();
    }

    /**
     * Get the full drawing history for a room
     * @param {string} roomId - Room identifier
     * @returns {Array} Array of strokes
     */
    getHistory(roomId) {
        this.initializeRoom(roomId);
        const room = this.rooms.get(roomId);
        return [...room.history]; // Return copy
    }

    /**
     * Get room state statistics
     * @param {string} roomId - Room identifier
     * @returns {Object|null} Room statistics
     */
    getRoomStats(roomId) {
        const room = this.rooms.get(roomId);
        if (!room) return null;
        
        return {
            strokeCount: room.history.length,
            redoStackSize: room.redoStack.length,
            createdAt: room.createdAt,
            lastModified: room.lastModified,
            totalPoints: room.history.reduce((sum, stroke) => 
                sum + (stroke.points?.length || 0), 0)
        };
    }

    /**
     * Validate stroke data
     * @param {Object} stroke - Stroke to validate
     * @returns {boolean} Validity status
     */
    validateStroke(stroke) {
        if (!stroke) return false;
        if (!stroke.points || !Array.isArray(stroke.points)) return false;
        if (stroke.points.length < 2) return false;
        if (!stroke.color || !stroke.tool) return false;
        if (typeof stroke.lineWidth !== 'number') return false;
        
        // Validate points
        for (const point of stroke.points) {
            if (typeof point.x !== 'number' || typeof point.y !== 'number') {
                return false;
            }
            if (!isFinite(point.x) || !isFinite(point.y)) {
                return false;
            }
        }
        
        return true;
    }

    /**
     * Optimize stroke by reducing points using Douglas-Peucker algorithm
     * @param {Object} stroke - Stroke to optimize
     * @returns {Object} Optimized stroke
     */
    optimizeStroke(stroke) {
        if (!stroke.points || stroke.points.length <= this.maxStrokePoints) {
            return stroke;
        }
        
        // Simple downsampling if too many points
        const step = Math.ceil(stroke.points.length / this.maxStrokePoints);
        const optimizedPoints = [];
        
        for (let i = 0; i < stroke.points.length; i += step) {
            optimizedPoints.push(stroke.points[i]);
        }
        
        // Always include last point
        if (optimizedPoints[optimizedPoints.length - 1] !== stroke.points[stroke.points.length - 1]) {
            optimizedPoints.push(stroke.points[stroke.points.length - 1]);
        }
        
        return {
            ...stroke,
            points: optimizedPoints
        };
    }

    /**
     * Clean up a room's state
     * @param {string} roomId - Room identifier
     */
    cleanupRoom(roomId) {
        const deleted = this.rooms.delete(roomId);
        if (deleted) {
            console.log(`Drawing state for room ${roomId} cleaned up`);
        }
        return deleted;
    }

    /**
     * Get all room IDs with active state
     * @returns {Array} Array of room IDs
     */
    getAllRoomIds() {
        return Array.from(this.rooms.keys());
    }

    /**
     * Get total number of rooms
     * @returns {number}
     */
    getRoomCount() {
        return this.rooms.size;
    }

    /**
     * Clean up old inactive rooms
     * @param {number} maxAge - Maximum age in milliseconds
     * @returns {number} Number of rooms cleaned up
     */
    cleanupInactiveRooms(maxAge = 3600000) { // Default 1 hour
        const now = Date.now();
        const roomsToDelete = [];
        
        for (const [roomId, room] of this.rooms.entries()) {
            if (now - room.lastModified > maxAge && room.history.length === 0) {
                roomsToDelete.push(roomId);
            }
        }
        
        roomsToDelete.forEach(roomId => this.cleanupRoom(roomId));
        
        return roomsToDelete.length;
    }

    /**
     * Export room state for persistence
     * @param {string} roomId - Room identifier
     * @returns {Object|null} Serialized room state
     */
    exportRoomState(roomId) {
        const room = this.rooms.get(roomId);
        if (!room) return null;
        
        return {
            roomId,
            history: room.history,
            createdAt: room.createdAt,
            lastModified: room.lastModified,
            exportedAt: Date.now()
        };
    }

    /**
     * Import room state from persistence
     * @param {Object} state - Serialized room state
     * @returns {boolean} Success status
     */
    importRoomState(state) {
        if (!state || !state.roomId || !Array.isArray(state.history)) {
            return false;
        }
        
        this.rooms.set(state.roomId, {
            history: state.history,
            redoStack: [],
            createdAt: state.createdAt || Date.now(),
            lastModified: Date.now()
        });
        
        return true;
    }

    /**
     * Get memory usage statistics
     * @returns {Object} Memory statistics
     */
    getMemoryStats() {
        let totalStrokes = 0;
        let totalPoints = 0;
        
        for (const room of this.rooms.values()) {
            totalStrokes += room.history.length + room.redoStack.length;
            
            for (const stroke of room.history) {
                totalPoints += stroke.points?.length || 0;
            }
            
            for (const stroke of room.redoStack) {
                totalPoints += stroke.points?.length || 0;
            }
        }
        
        return {
            roomCount: this.rooms.size,
            totalStrokes,
            totalPoints,
            avgPointsPerStroke: totalStrokes > 0 ? Math.round(totalPoints / totalStrokes) : 0
        };
    }
}

module.exports = DrawingStateManager;