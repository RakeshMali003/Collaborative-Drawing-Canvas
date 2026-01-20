// Main Application Initialization
let canvasManager;
let socketManager;

document.addEventListener('DOMContentLoaded', () => {
    initializeApp();
});

function initializeApp() {
    // Initialize canvas
    const canvas = document.getElementById('canvas');
    canvasManager = new CanvasManager(canvas);
    window.canvasManager = canvasManager; // Make globally available
    
    // Initialize WebSocket
    socketManager = new SocketManager();
    window.socketManager = socketManager; // Make globally available
    socketManager.connect();
    
    // Setup UI controls
    setupToolbar();
    setupKeyboardShortcuts();
}

function setupToolbar() {
    // Tool selection
    const brushBtn = document.getElementById('brush-btn');
    const eraserBtn = document.getElementById('eraser-btn');
    
    brushBtn?.addEventListener('click', () => {
        setActiveTool('brush');
    });
    
    eraserBtn?.addEventListener('click', () => {
        setActiveTool('eraser');
    });
    
    // Color picker
    const colorPicker = document.getElementById('color-picker');
    colorPicker?.addEventListener('input', (e) => {
        canvasManager.setColor(e.target.value);
    });
    
    // Color presets
    const colorPresets = document.querySelectorAll('.color-preset');
    colorPresets.forEach(preset => {
        preset.addEventListener('click', () => {
            const color = preset.dataset.color;
            canvasManager.setColor(color);
            colorPicker.value = color;
        });
    });
    
    // Line width
    const lineWidthSlider = document.getElementById('line-width');
    const lineWidthValue = document.getElementById('line-width-value');
    
    lineWidthSlider?.addEventListener('input', (e) => {
        const width = parseInt(e.target.value);
        canvasManager.setLineWidth(width);
        if (lineWidthValue) {
            lineWidthValue.textContent = width + 'px';
        }
    });
    
    // Undo/Redo
    const undoBtn = document.getElementById('undo-btn');
    const redoBtn = document.getElementById('redo-btn');
    
    undoBtn?.addEventListener('click', () => {
        const undoneStroke = canvasManager.undo();
        if (undoneStroke && socketManager) {
            socketManager.sendUndo();
        }
    });
    
    redoBtn?.addEventListener('click', () => {
        const redoneStroke = canvasManager.redo();
        if (redoneStroke && socketManager) {
            socketManager.sendRedo();
        }
    });
    
    // Clear canvas
    const clearBtn = document.getElementById('clear-btn');
    clearBtn?.addEventListener('click', () => {
        if (confirm('Are you sure you want to clear the canvas? This will affect all users.')) {
            canvasManager.clearCanvas();
            socketManager.sendClear();
        }
    });
    
    // Download
    const downloadBtn = document.getElementById('download-btn');
    downloadBtn?.addEventListener('click', () => {
        canvasManager.downloadCanvas();
    });
}

function setActiveTool(tool) {
    canvasManager.setTool(tool);
    
    // Update UI
    const toolButtons = document.querySelectorAll('.tool-btn[data-tool]');
    toolButtons.forEach(btn => {
        if (btn.dataset.tool === tool) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
    
    // Update cursor style
    const canvas = document.getElementById('canvas');
    if (tool === 'eraser') {
        canvas.style.cursor = 'grab';
    } else {
        canvas.style.cursor = 'crosshair';
    }
}

function setupKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
        // Prevent shortcuts when typing in input fields
        if (e.target.tagName === 'INPUT') return;
        
        // Tool shortcuts
        if (e.key.toLowerCase() === 'b') {
            setActiveTool('brush');
            e.preventDefault();
        } else if (e.key.toLowerCase() === 'e') {
            setActiveTool('eraser');
            e.preventDefault();
        }
        
        // Undo/Redo shortcuts
        if (e.ctrlKey || e.metaKey) {
            if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
                const undoneStroke = canvasManager.undo();
                if (undoneStroke && socketManager) {
                    socketManager.sendUndo();
                }
                e.preventDefault();
            } else if (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey)) {
                const redoneStroke = canvasManager.redo();
                if (redoneStroke && socketManager) {
                    socketManager.sendRedo();
                }
                e.preventDefault();
            }
        }
        
        // Clear shortcut (Ctrl+K)
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
            if (confirm('Clear canvas? This affects all users.')) {
                canvasManager.clearCanvas();
                socketManager.sendClear();
            }
            e.preventDefault();
        }
    });
}

// Cleanup on page unload
window.addEventListener('beforeunload', () => {
    if (socketManager) {
        socketManager.disconnect();
    }
});