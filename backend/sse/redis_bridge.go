package sse

import (
	"context"
	"encoding/json"
	"log/slog"
	"time"

	"github.com/redis/go-redis/v9"
)

const (
	redisChannelEvents     = "cuni:sse:events"
	redisChannelDisconnect = "cuni:sse:disconnect"
)

type redisEventEnvelope struct {
	UserID uint  `json:"user_id"`
	Event  Event `json:"event"`
}

type redisDisconnectEnvelope struct {
	UserID uint `json:"user_id"`
}

// AttachRedis connects the SSE Hub to Redis Pub/Sub so multi-replica backend deployments
// broadcast notifications, proctoring signals, and forced disconnects across all instances.
// When rdb is nil or unreachable, local in-memory delivery continues seamlessly.
func (h *Hub) AttachRedis(ctx context.Context, rdb *redis.Client) {
	if h == nil || rdb == nil {
		return
	}
	subCtx, cancel := context.WithCancel(ctx)
	h.mu.Lock()
	h.redisClient = rdb
	h.redisCancel = cancel
	h.mu.Unlock()

	go func() {
		pubsub := rdb.Subscribe(subCtx, redisChannelEvents, redisChannelDisconnect)
		defer func() { _ = pubsub.Close() }()

		ch := pubsub.Channel()
		for {
			select {
			case <-subCtx.Done():
				return
			case msg, ok := <-ch:
				if !ok {
					return
				}
				switch msg.Channel {
				case redisChannelEvents:
					var env redisEventEnvelope
					if err := json.Unmarshal([]byte(msg.Payload), &env); err == nil && env.UserID > 0 {
						h.deliverLocal(env.UserID, env.Event)
					}
				case redisChannelDisconnect:
					var env redisDisconnectEnvelope
					if err := json.Unmarshal([]byte(msg.Payload), &env); err == nil && env.UserID > 0 {
						h.disconnectLocal(env.UserID)
					}
				}
			}
		}
	}()
	slog.Info("SSE Hub Redis Pub/Sub bridge enabled", slog.String("component", "sse"), slog.String("event", "sse.redis.attached"))
}

func (h *Hub) publishViaRedis(userID uint, ev Event) bool {
	h.mu.RLock()
	rdb := h.redisClient
	h.mu.RUnlock()
	if rdb == nil {
		return false
	}
	raw, err := json.Marshal(redisEventEnvelope{UserID: userID, Event: ev})
	if err != nil {
		return false
	}
	ctx, cancel := context.WithTimeout(context.Background(), 500*time.Millisecond)
	defer cancel()
	if err := rdb.Publish(ctx, redisChannelEvents, raw).Err(); err != nil {
		slog.Warn("Redis SSE publish failed, falling back to local delivery", slog.String("component", "sse"), slog.Any("error", err))
		return false
	}
	return true
}

func (h *Hub) disconnectViaRedis(userID uint) bool {
	h.mu.RLock()
	rdb := h.redisClient
	h.mu.RUnlock()
	if rdb == nil {
		return false
	}
	raw, err := json.Marshal(redisDisconnectEnvelope{UserID: userID})
	if err != nil {
		return false
	}
	ctx, cancel := context.WithTimeout(context.Background(), 500*time.Millisecond)
	defer cancel()
	if err := rdb.Publish(ctx, redisChannelDisconnect, raw).Err(); err != nil {
		slog.Warn("Redis SSE disconnect publish failed, falling back to local disconnect", slog.String("component", "sse"), slog.Any("error", err))
		return false
	}
	return true
}
