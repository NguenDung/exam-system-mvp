package handlers

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"exam-system-mvp/response"
	"exam-system-mvp/sse"

	"github.com/gin-gonic/gin"
)

// SSEHandler serves authenticated Server-Sent Events streams for real-time notifications,
// live proctoring console updates, and instant exam-room time extension / force-submit signals.
type SSEHandler struct {
	hub *sse.Hub
}

func NewSSEHandler(hub *sse.Hub) *SSEHandler {
	return &SSEHandler{hub: hub}
}

// Stream opens a persistent SSE stream (`text/event-stream`) scoped to the authenticated user.
func (h *SSEHandler) Stream(c *gin.Context) {
	userID := c.GetUint("user_id")
	if userID == 0 || h.hub == nil {
		response.Error(c, http.StatusUnauthorized, "Unauthorized")
		return
	}

	// Disable per-request WriteTimeout so long-lived SSE streams stay open cleanly
	// while standard REST endpoints retain strict server write timeouts.
	rc := http.NewResponseController(c.Writer)
	_ = rc.SetWriteDeadline(time.Time{})

	c.Set(response.ResponseCodeContextKey, "SUCCESS_SSE_STREAM")
	c.Header("Content-Type", "text/event-stream; charset=utf-8")
	c.Header("Cache-Control", "no-cache, no-transform")
	c.Header("Connection", "keep-alive")
	c.Header("X-Accel-Buffering", "no")
	c.Header(response.ResponseCodeHeader, "SUCCESS_SSE_STREAM")
	c.Status(http.StatusOK)

	ch, unsubscribe := h.hub.Subscribe(userID)
	connectedAt := time.Now()
	slog.InfoContext(c.Request.Context(), "SSE stream connected",
		slog.String("component", "sse"),
		slog.String("event", "sse.connected"),
	)
	defer func() {
		unsubscribe()
		slog.InfoContext(c.Request.Context(), "SSE stream disconnected",
			slog.String("component", "sse"),
			slog.String("event", "sse.disconnected"),
			slog.Float64("duration_ms", float64(time.Since(connectedAt).Microseconds())/1000.0),
		)
	}()

	writeEvent := func(eventType string, data any) bool {
		raw, err := json.Marshal(data)
		if err != nil {
			return false
		}
		if _, err := fmt.Fprintf(c.Writer, "event: %s\ndata: %s\n\n", eventType, raw); err != nil {
			return false
		}
		c.Writer.Flush()
		return true
	}

	if !writeEvent("connected", gin.H{
		"user_id":    userID,
		"status":     "connected",
		"code":       "SUCCESS_SSE_CONNECTED",
		"server_now": time.Now().UTC().Format(time.RFC3339),
	}) {
		return
	}

	keepalive := time.NewTicker(25 * time.Second)
	defer keepalive.Stop()

	ctxDone := c.Request.Context().Done()
	for {
		select {
		case <-ctxDone:
			return
		case ev, ok := <-ch:
			if !ok {
				return
			}
			if !writeEvent(ev.Type, ev.Data) {
				return
			}
		case <-keepalive.C:
			if _, err := fmt.Fprint(c.Writer, ": keepalive\n\n"); err != nil {
				return
			}
			c.Writer.Flush()
		}
	}
}
