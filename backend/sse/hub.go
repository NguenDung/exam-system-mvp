package sse

import (
	"context"
	"sync"

	"github.com/redis/go-redis/v9"
)

const maxConnectionsPerUser = 5

// Event represents a typed Server-Sent Event payload delivered to a user's open browser streams.
type Event struct {
	Type string `json:"type"`
	Data any    `json:"data"`
}

// Publisher is the minimal interface consumed by services to emit real-time SSE notifications
// without coupling business logic to HTTP or Gin.
type Publisher interface {
	PublishToUser(userID uint, eventType string, data any)
}

// Disconnector terminates all open SSE streams for a user upon session revocation, login
// on another device, password reset, role change, or account deactivation.
type Disconnector interface {
	DisconnectUser(userID uint)
}

// Hub manages active per-user SSE subscriber channels safely across goroutines.
// Supports optional Redis Pub/Sub bridging for horizontally scaled multi-replica deployments.
type Hub struct {
	mu          sync.RWMutex
	clients     map[uint][]chan Event
	closed      bool
	redisClient *redis.Client
	redisCancel context.CancelFunc
}

// NewHub creates an initialized SSE Hub.
func NewHub() *Hub {
	return &Hub{
		clients: make(map[uint][]chan Event),
	}
}

// Subscribe registers a new stream channel for userID and returns the receive-only channel
// alongside an idempotent unsubscribe cleanup function. Exceeding maxConnectionsPerUser
// evicts and closes the oldest stream for that user.
func (h *Hub) Subscribe(userID uint) (<-chan Event, func()) {
	ch := make(chan Event, 32)

	h.mu.Lock()
	if h.closed {
		h.mu.Unlock()
		close(ch)
		return ch, func() {}
	}
	subs := h.clients[userID]
	for len(subs) >= maxConnectionsPerUser {
		oldest := subs[0]
		subs = subs[1:]
		close(oldest)
	}
	h.clients[userID] = append(subs, ch)
	h.mu.Unlock()

	var once sync.Once
	unsubscribe := func() {
		once.Do(func() {
			h.mu.Lock()
			defer h.mu.Unlock()
			subs := h.clients[userID]
			for i, candidate := range subs {
				if candidate == ch {
					subs = append(subs[:i], subs[i+1:]...)
					close(ch)
					break
				}
			}
			if len(subs) == 0 {
				delete(h.clients, userID)
			} else {
				h.clients[userID] = subs
			}
		})
	}

	return ch, unsubscribe
}

// DisconnectUser immediately closes and removes all active SSE streams for userID
// locally and across any Redis-connected peer replicas.
func (h *Hub) DisconnectUser(userID uint) {
	if h == nil || userID == 0 {
		return
	}
	h.disconnectLocal(userID)
	_ = h.disconnectViaRedis(userID)
}

func (h *Hub) disconnectLocal(userID uint) {
	h.mu.Lock()
	defer h.mu.Unlock()
	subs, ok := h.clients[userID]
	if !ok {
		return
	}
	for _, ch := range subs {
		close(ch)
	}
	delete(h.clients, userID)
}

// PublishToUser broadcasts an SSE event non-blockingly to every active stream of userID
// (bridged through Redis Pub/Sub when attached, or directly in-memory otherwise).
func (h *Hub) PublishToUser(userID uint, eventType string, data any) {
	if h == nil || userID == 0 || eventType == "" {
		return
	}
	ev := Event{Type: eventType, Data: data}
	if h.publishViaRedis(userID, ev) {
		return
	}
	h.deliverLocal(userID, ev)
}

func (h *Hub) deliverLocal(userID uint, ev Event) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	if h.closed {
		return
	}
	for _, ch := range h.clients[userID] {
		select {
		case ch <- ev:
		default:
			// Slow consumer: drop event instead of blocking publishers.
		}
	}
}

// ActiveConnections returns the total number of open SSE client streams.
func (h *Hub) ActiveConnections() int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	total := 0
	for _, subs := range h.clients {
		total += len(subs)
	}
	return total
}

// CloseAll closes all active SSE subscriber channels so graceful HTTP shutdown completes immediately.
func (h *Hub) CloseAll() {
	if h == nil {
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.closed {
		return
	}
	h.closed = true
	if h.redisCancel != nil {
		h.redisCancel()
		h.redisCancel = nil
	}
	for userID, subs := range h.clients {
		for _, ch := range subs {
			close(ch)
		}
		delete(h.clients, userID)
	}
}
