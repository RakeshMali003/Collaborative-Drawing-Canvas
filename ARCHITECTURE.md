# Architecture Documentation

## Overview

This document describes the technical architecture, design decisions, and implementation details of the Collaborative Canvas application.

## System Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        Client Browser                        │
│  ┌────────────┐  ┌─────────────┐  ┌──────────────────────┐ │
│  │ index.html │  │  canvas.js  │  │   websocket.js       │ │
│  │            │──│             │──│                      │ │
│  │  UI Layer  │  │ Draw Logic  │  │ Network Layer        │ │
│  └────────────┘  └─────────────┘  └──────────────────────┘ │
│                         │                    │               │
└─────────────────────────┼────────────────────┼───────────────┘
                          │                    │
                          │    WebSocket       │
                          │    Connection      │
                          │                    │
┌─────────────────────────┼────────────────────┼───────────────┐
│                         │                    │               │
│                    Socket.io Server                          │
│  ┌─────────────────────────────────────────────────────────┐│
│  │                     server.js                            ││
│  │  ┌──────────────┐        ┌──────────────────────┐       ││
│  │  │  Room Mgmt   │        │  Drawing State Mgmt  │       ││
│  │  │  rooms.js    │        │  drawing-state.js    │       ││
│  │  │              │        │                      │       ││
│  │  │ - User List  │        │ - History Stack      │       ││
│  │  │ - Presence   │        │ - Undo/Redo          │       ││
│  │  └──────────────┘        └──────────────────────┘       ││
│  └─────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────┘
```

## Data Flow Diagram

### Drawing Event Flow

```
User Action (mousedown/move/up)
         │
         ▼
┌────────────────────┐
│  Canvas.js         │
│  - Capture points  │
│  - Draw locally    │
│  - Build stroke    │
└─────────┬──────────┘
          │
          ▼
┌────────────────────┐
│  WebSocket.js      │
│  - Serialize data  │
│  - Send to server  │
└─────────┬──────────┘
          │
          ▼ emit('draw')
┌────────────────────────────┐
│  Server.js                 │
│  - Receive stroke          │
│  - Add to DrawingState     │
│  - Broadcast to room       │
└─────────┬──────────────────┘
          │
          ▼ broadcast
┌──────────────────────────────┐
│  Other Clients               │
│  - Receive stroke            │
│  - Render on canvas          │
└──────────────────────────────┘
```

### Undo/Redo Flow

```
User clicks Undo
         │
         ▼
┌────────────────────┐
│  Canvas.js         │
│  - Pop from local  │
│  - Redraw canvas   │
└─────────┬──────────┘
          │
          ▼ emit('undo')
┌────────────────────────────┐
│  Server.js                 │
│  - DrawingState.undo()     │
│  - Pop from history        │
│  - Push to redoStack       │
└─────────┬──────────────────┘
          │
          ▼ broadcast('undo')
┌──────────────────────────────┐
│  All Clients (inc. sender)   │
│  - Redraw from history       │
│  - Update UI buttons         │
└──────────────────────────────┘
```

## WebSocket Protocol

### Message Types

#### Client → Server

**1. join-room**
```javascript
{
  roomId: string,
  userName: string,
  userColor: string
}
```

**2. draw**
```javascript
{
  userId: string,
  stroke: {
    tool: 'brush' | 'eraser',
    color: string,
    lineWidth: number,
    points: [{ x: number, y: number }],
    timestamp: number
  }
}
```

**3. cursor-move**
```javascript
{
  userId: string,
  x: number,
  y: number
}
```

**4. undo**
```javascript
// No payload
```

**5. redo**
```javascript
// No payload
```

**6. clear**
```javascript
// No payload
```

#### Server → Client

**1. user-joined**
```javascript
{
  userId: string,
  userName: string,
  userColor: string,
  users: [{ id, name, color }],
  history: [{ stroke }]
}
```

**2. user-list-update**
```javascript
[{ id, name, color, joinedAt }]
```

**3. stroke**
```javascript
{
  userId: string,
  stroke: { /* stroke data */ }
}
```

**4. cursor-move**
```javascript
{
  userId: string,
  x: number,
  y: number
}
```

**5. undo / redo / clear**
```javascript
// Triggers redraw on all clients
```

## Canvas Rendering Strategy

### Drawing Pipeline

1. **Event Capture**: Mouse/touch events captured at ~60fps
2. **Point Collection**: Points buffered during stroke
3. **Immediate Feedback**: Local rendering for zero-latency UX
4. **Optimization**: Quadratic curves for smooth rendering
5. **Broadcast**: Complete stroke sent on mouseup

### Optimization Techniques

**1. Quadratic Curves**
```javascript
// Instead of line segments, use smooth curves
ctx.quadraticCurveTo(controlX, controlY, endX, endY);
```

**2. Point Downsampling**
```javascript
// Limit strokes to 5000 points maximum
if (points.length > 5000) {
  points = downsample(points, 5000);
}
```

**3. Efficient Redrawing**
```javascript
// Clear and redraw from history
ctx.clearRect(0, 0, width, height);
history.forEach(stroke => drawStroke(stroke));
```

**4. Cursor Throttling**
```javascript
// Limit cursor updates to 20/second
if (now - lastUpdate < 50ms) return;
```

## Conflict Resolution Strategy

### Global Undo/Redo

**Problem**: When User A undoes while User B is drawing, how do we maintain consistency?

**Solution**: Server-authoritative undo/redo
- Server maintains single source of truth (history stack)
- Undo removes last stroke from server history
- All clients redraw from server history
- Last-action-wins for concurrent undos

**Example Scenario**:
```
Time 0: History = [stroke1, stroke2, stroke3]
Time 1: User A sends undo
Time 2: Server pops stroke3, broadcasts undo
Time 3: All clients redraw: [stroke1, stroke2]
Time 4: User B sends new stroke4
Time 5: History = [stroke1, stroke2, stroke4]
```

### Concurrent Drawing

**Problem**: Two users drawing at same location simultaneously

**Solution**: Layer-based composition
- Each stroke is independent
- Canvas uses `source-over` composition
- Natural layering: last stroke appears on top
- No explicit conflict resolution needed

### Race Conditions

**Prevention**:
1. **Atomic Operations**: Server processes events sequentially
2. **Timestamping**: Each stroke has timestamp for ordering
3. **Event Ordering**: Socket.io guarantees message order per connection

## Performance Decisions

### Why Socket.io over Native WebSocket?

**Pros**:
- Automatic reconnection handling
- Fallback to HTTP long-polling
- Built-in room management
- Event-based API (cleaner than message passing)
- Binary data support

**Cons**:
- Slightly larger bundle size (~30KB)
- Additional abstraction layer

**Decision**: Socket.io chosen for production-ready features and ease of use.

### Why No Drawing Libraries?

**Requirement**: Use raw Canvas API to demonstrate understanding

**Benefits**:
- Full control over rendering pipeline
- No external dependencies
- Smaller bundle size
- Better performance (no abstraction overhead)

### Why In-Memory State?

**Current**: All state stored in server memory

**Pros**:
- Simple implementation
- Fast access
- No database setup

**Cons**:
- Data lost on server restart
- Limited scalability
- No persistence

**Future**: Add Redis for distributed state + PostgreSQL for persistence

### Point Optimization Algorithm

**Problem**: Strokes can have 1000+ points, causing memory issues

**Solution**: Adaptive downsampling
```javascript
// Keep every Nth point
const step = Math.ceil(points.length / maxPoints);
const optimized = points.filter((p, i) => i % step === 0);
// Always include last point
optimized.push(points[points.length - 1]);
```

**Better Alternative** (future): Douglas-Peucker algorithm for intelligent simplification

## State Synchronization

### Client-Side Prediction

**Strategy**: Optimistic UI updates
1. User draws → immediate local rendering
2. Send to server
3. Receive confirmation
4. Server broadcast to others

**Benefits**:
- Zero-latency feel for local user
- Smooth drawing experience
- Network delays hidden

### State Consistency

**Challenge**: Keep all clients synchronized

**Mechanisms**:
1. **Join Sync**: New users receive full history
2. **Incremental Updates**: Broadcast each stroke
3. **Undo/Redo Sync**: Server-driven state changes
4. **Clear Sync**: Broadcast to all clients

### Handling Network Issues

**Disconnect Scenarios**:
1. **Temporary**: Socket.io auto-reconnects
2. **Extended**: User reconnects, receives full state
3. **Permanent**: User removed from room, cursor cleared

**Data Loss Prevention**:
- Server maintains authoritative state
- Clients can request full resync
- Connection status indicator in UI

## Scalability Considerations

### Current Limits

- **Single Server**: No horizontal scaling
- **Memory-Based**: Limited to server RAM
- **Single Room**: All users in same namespace

### Scaling Strategy

**For 1000 Concurrent Users**:

1. **Horizontal Scaling**
   - Use Redis pub/sub for cross-server communication
   - Session affinity with sticky sessions
   - Load balancer distribution

2. **State Management**
   - Move to Redis for shared state
   - Implement state sharding by room
   - Add PostgreSQL for persistence

3. **Optimization**
   - Implement delta compression
   - Use binary protocol (MessagePack)
   - Add CDN for static assets

**Architecture**:
```
        Load Balancer
             │
    ┌────────┼────────┐
    │        │        │
  Server1  Server2  Server3
    │        │        │
    └────────┼────────┘
             │
        Redis Pub/Sub
             │
      PostgreSQL DB
```

## Security Measures

### Current Implementation

- Basic input validation
- Stroke point limits
- History size limits
- No authentication (demo only)

### Production Requirements

1. **Authentication**: JWT tokens, OAuth
2. **Rate Limiting**: Max strokes per second
3. **Input Sanitization**: Validate all coordinates
4. **CORS Configuration**: Whitelist origins
5. **WebSocket Auth**: Token-based connection
6. **Room Permissions**: Owner/editor/viewer roles

## Testing Strategy

### Unit Tests (Future)
- Canvas drawing functions
- Point optimization algorithms
- State management logic

### Integration Tests
- WebSocket message flow
- Undo/redo consistency
- Multi-user synchronization

### Performance Tests
- Stress test with 100+ concurrent users
- Measure latency under load
- Memory leak detection

### Manual Testing Checklist
- [x] Multi-tab synchronization
- [x] Undo/redo across users
- [x] Cursor tracking
- [x] Connection resilience
- [x] Mobile touch support
- [x] Keyboard shortcuts

## Code Quality Principles

### Separation of Concerns

- **canvas.js**: Pure drawing logic, no network code
- **websocket.js**: Network layer, no rendering
- **main.js**: UI orchestration and event binding

### Error Handling

- Try-catch in all async operations
- Validation before processing
- Graceful degradation on errors
- User-friendly error messages

### Performance Best Practices

- Event throttling/debouncing
- Efficient canvas operations
- Minimal DOM manipulation
- Memory leak prevention

## Future Enhancements

### Short-term
- [ ] Rectangular/circular shape tools
- [ ] Multiple rooms with URL routing
- [ ] Drawing export (SVG, PDF)
- [ ] Basic persistence (localStorage)

### Medium-term
- [ ] User authentication
- [ ] Database integration
- [ ] Advanced tools (text, images)
- [ ] Layer support

### Long-term
- [ ] Video chat integration
- [ ] AI-powered features
- [ ] Mobile apps (React Native)
- [ ] Collaborative permissions system

## Conclusion

This architecture prioritizes:
1. **Real-time performance** through optimistic updates
2. **State consistency** via server-authoritative model
3. **Code maintainability** through clear separation of concerns
4. **Scalability** with clear upgrade path

The design allows for incremental enhancement while maintaining core functionality.