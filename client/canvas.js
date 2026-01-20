// Canvas Drawing Logic
class CanvasManager {
    constructor(canvasElement) {
        this.canvas = canvasElement;
        this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
        this.isDrawing = false;
        this.currentPath = [];
        this.lastPoint = null;
        
        // Drawing settings
        this.tool = 'brush';
        this.color = '#000000';
        this.lineWidth = 3;
        
        // History for undo/redo
        this.history = [];
        this.redoStack = [];
        
        // Performance optimization
        this.drawQueue = [];
        this.isProcessingQueue = false;
        
        this.initCanvas();
        this.setupEventListeners();
    }

    initCanvas() {
        this.resizeCanvas();
        window.addEventListener('resize', () => this.resizeCanvas());
    }

    resizeCanvas() {
        const rect = this.canvas.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        
        // Save current drawing
        const imageData = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
        
        // Resize canvas
        this.canvas.width = rect.width * dpr;
        this.canvas.height = rect.height * dpr;
        
        // Scale context for high DPI
        this.ctx.scale(dpr, dpr);
        
        // Set canvas display size
        this.canvas.style.width = rect.width + 'px';
        this.canvas.style.height = rect.height + 'px';
        
        // Restore drawing if exists
        if (imageData.width > 0) {
            this.redrawFromHistory();
        }
    }

    setupEventListeners() {
        // Mouse events
        this.canvas.addEventListener('mousedown', (e) => this.startDrawing(e));
        this.canvas.addEventListener('mousemove', (e) => this.draw(e));
        this.canvas.addEventListener('mouseup', () => this.stopDrawing());
        this.canvas.addEventListener('mouseleave', () => this.stopDrawing());
        
        // Touch events for mobile
        this.canvas.addEventListener('touchstart', (e) => {
            e.preventDefault();
            const touch = e.touches[0];
            const mouseEvent = new MouseEvent('mousedown', {
                clientX: touch.clientX,
                clientY: touch.clientY
            });
            this.canvas.dispatchEvent(mouseEvent);
        }, { passive: false });
        
        this.canvas.addEventListener('touchmove', (e) => {
            e.preventDefault();
            const touch = e.touches[0];
            const mouseEvent = new MouseEvent('mousemove', {
                clientX: touch.clientX,
                clientY: touch.clientY
            });
            this.canvas.dispatchEvent(mouseEvent);
        }, { passive: false });
        
        this.canvas.addEventListener('touchend', (e) => {
            e.preventDefault();
            const mouseEvent = new MouseEvent('mouseup', {});
            this.canvas.dispatchEvent(mouseEvent);
        });
    }

    getCanvasPoint(e) {
        const rect = this.canvas.getBoundingClientRect();
        return {
            x: e.clientX - rect.left,
            y: e.clientY - rect.top
        };
    }

    startDrawing(e) {
        this.isDrawing = true;
        const point = this.getCanvasPoint(e);
        this.lastPoint = point;
        this.currentPath = [point];
    }

    draw(e) {
        const point = this.getCanvasPoint(e);
        
        // Emit cursor position for other users
        if (window.socketManager) {
            window.socketManager.sendCursorPosition(point.x, point.y);
        }
        
        if (!this.isDrawing) return;

        this.currentPath.push(point);
        
        // Draw line segment immediately for responsiveness
        this.drawSegment(this.lastPoint, point, this.color, this.lineWidth, this.tool);
        
        this.lastPoint = point;
    }

    stopDrawing() {
        if (!this.isDrawing) return;
        this.isDrawing = false;

        if (this.currentPath.length > 1) {
            const stroke = {
                tool: this.tool,
                color: this.color,
                lineWidth: this.lineWidth,
                points: this.currentPath,
                timestamp: Date.now()
            };

            // Add to history
            this.addToHistory(stroke);
            
            // Send to other users
            if (window.socketManager) {
                window.socketManager.sendStroke(stroke);
            }
        }

        this.currentPath = [];
        this.lastPoint = null;
    }

    drawSegment(from, to, color, lineWidth, tool) {
        this.ctx.save();
        this.ctx.lineCap = 'round';
        this.ctx.lineJoin = 'round';
        this.ctx.lineWidth = lineWidth;
        
        if (tool === 'eraser') {
            this.ctx.globalCompositeOperation = 'destination-out';
            this.ctx.strokeStyle = 'rgba(0,0,0,1)';
        } else {
            this.ctx.globalCompositeOperation = 'source-over';
            this.ctx.strokeStyle = color;
        }

        this.ctx.beginPath();
        this.ctx.moveTo(from.x, from.y);
        this.ctx.lineTo(to.x, to.y);
        this.ctx.stroke();
        
        this.ctx.restore();
    }

    drawStroke(stroke, addToHistory = false) {
        if (!stroke || !stroke.points || stroke.points.length < 2) return;

        this.ctx.save();
        this.ctx.lineCap = 'round';
        this.ctx.lineJoin = 'round';
        this.ctx.lineWidth = stroke.lineWidth;
        
        if (stroke.tool === 'eraser') {
            this.ctx.globalCompositeOperation = 'destination-out';
            this.ctx.strokeStyle = 'rgba(0,0,0,1)';
        } else {
            this.ctx.globalCompositeOperation = 'source-over';
            this.ctx.strokeStyle = stroke.color;
        }

        this.ctx.beginPath();
        this.ctx.moveTo(stroke.points[0].x, stroke.points[0].y);

        // Use quadratic curves for smooth drawing
        for (let i = 1; i < stroke.points.length - 1; i++) {
            const xc = (stroke.points[i].x + stroke.points[i + 1].x) / 2;
            const yc = (stroke.points[i].y + stroke.points[i + 1].y) / 2;
            this.ctx.quadraticCurveTo(stroke.points[i].x, stroke.points[i].y, xc, yc);
        }

        // Draw last segment
        const lastIdx = stroke.points.length - 1;
        if (lastIdx > 0) {
            this.ctx.quadraticCurveTo(
                stroke.points[lastIdx - 1].x,
                stroke.points[lastIdx - 1].y,
                stroke.points[lastIdx].x,
                stroke.points[lastIdx].y
            );
        }

        this.ctx.stroke();
        this.ctx.restore();

        if (addToHistory) {
            this.addToHistory(stroke);
        }
    }

    addToHistory(stroke) {
        this.history.push(stroke);
        this.redoStack = []; // Clear redo stack on new action
        this.updateUndoRedoButtons();
    }

    redrawFromHistory() {
        this.clearCanvas(false);
        this.history.forEach(stroke => this.drawStroke(stroke, false));
    }

    undo() {
        if (this.history.length === 0) return null;
        
        const undoneStroke = this.history.pop();
        this.redoStack.push(undoneStroke);
        this.redrawFromHistory();
        this.updateUndoRedoButtons();
        
        return undoneStroke;
    }

    redo() {
        if (this.redoStack.length === 0) return null;
        
        const redoneStroke = this.redoStack.pop();
        this.history.push(redoneStroke);
        this.drawStroke(redoneStroke, false);
        this.updateUndoRedoButtons();
        
        return redoneStroke;
    }

    updateUndoRedoButtons() {
        const undoBtn = document.getElementById('undo-btn');
        const redoBtn = document.getElementById('redo-btn');
        
        if (undoBtn) undoBtn.disabled = this.history.length === 0;
        if (redoBtn) redoBtn.disabled = this.redoStack.length === 0;
    }

    clearCanvas(updateHistory = true) {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        
        if (updateHistory) {
            this.history = [];
            this.redoStack = [];
            this.updateUndoRedoButtons();
        }
    }

    downloadCanvas() {
        const link = document.createElement('a');
        link.download = `drawing-${Date.now()}.png`;
        link.href = this.canvas.toDataURL('image/png');
        link.click();
    }

    setTool(tool) {
        this.tool = tool;
    }

    setColor(color) {
        this.color = color;
    }

    setLineWidth(width) {
        this.lineWidth = width;
    }

    // Receive stroke from remote user
    receiveStroke(stroke) {
        this.drawStroke(stroke, true);
    }

    // Handle remote undo
    receiveUndo() {
        if (this.history.length > 0) {
            this.history.pop();
            this.redrawFromHistory();
        }
    }

    // Handle remote redo
    receiveRedo(stroke) {
        this.drawStroke(stroke, true);
    }

    // Handle remote clear
    receiveClear() {
        this.clearCanvas(true);
    }

    // Load initial state
    loadHistory(historyData) {
        this.history = historyData || [];
        this.redrawFromHistory();
    }
}