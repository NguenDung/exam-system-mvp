package handlers

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"exam-system-mvp/sse"

	"github.com/gin-gonic/gin"
)

func TestSSEHandlerStreamDeliversConnectedAndPushedEvents(t *testing.T) {
	gin.SetMode(gin.TestMode)
	hub := sse.NewHub()
	h := NewSSEHandler(hub)

	r := gin.New()
	r.GET("/api/events/stream", func(c *gin.Context) {
		c.Set("user_id", uint(42))
		h.Stream(c)
	})

	ctx, cancel := context.WithCancel(context.Background())
	req := httptest.NewRequest(http.MethodGet, "/api/events/stream", nil).WithContext(ctx)
	w := httptest.NewRecorder()

	done := make(chan struct{})
	go func() {
		defer close(done)
		r.ServeHTTP(w, req)
	}()

	// Wait briefly for subscription to register, then publish an event and disconnect.
	deadline := time.Now().Add(2 * time.Second)
	for hub.ActiveConnections() == 0 && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	if hub.ActiveConnections() != 1 {
		cancel()
		<-done
		t.Fatalf("expected 1 active SSE connection for user 42, got %d", hub.ActiveConnections())
	}

	hub.PublishToUser(42, "notification", map[string]any{
		"id":    99,
		"title": "SSE Ping",
	})
	time.Sleep(30 * time.Millisecond)
	cancel()
	<-done

	if w.Code != http.StatusOK {
		t.Fatalf("expected HTTP 200, got %d", w.Code)
	}
	if ct := w.Header().Get("Content-Type"); !strings.Contains(ct, "text/event-stream") {
		t.Fatalf("expected text/event-stream Content-Type, got %q", ct)
	}
	body := w.Body.String()
	if !strings.Contains(body, "event: connected") {
		t.Fatalf("expected initial connected event in SSE stream, got:\n%s", body)
	}
	if !strings.Contains(body, "event: notification") || !strings.Contains(body, `"SSE Ping"`) {
		t.Fatalf("expected pushed notification event in SSE stream, got:\n%s", body)
	}
}
