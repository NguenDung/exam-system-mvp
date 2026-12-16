package server

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"exam-system-mvp/config"

	"github.com/gin-gonic/gin"
)

func TestNewServer_HealthAndWorkerLifecycle(t *testing.T) {
	t.Setenv("UPLOAD_DIR", t.TempDir())
	gin.SetMode(gin.TestMode)

	cfg := config.LoadFromEnv()
	cfg.Server.Port = "8089"
	cfg.Worker.AutoSubmitInterval = 10 * time.Millisecond

	srv := New(cfg, nil)
	if srv.Engine() == nil {
		t.Fatal("expected non-nil Gin engine")
	}
	if srv.httpServer == nil || srv.httpServer.Addr != ":8089" {
		t.Fatalf("expected httpServer Addr :8089, got %+v", srv.httpServer)
	}
	if srv.httpServer.ReadHeaderTimeout != cfg.Server.ReadHeaderTimeout ||
		srv.httpServer.ReadTimeout != cfg.Server.ReadTimeout ||
		srv.httpServer.WriteTimeout != cfg.Server.WriteTimeout ||
		srv.httpServer.IdleTimeout != cfg.Server.IdleTimeout {
		t.Fatalf("expected httpServer timeouts from cfg.Server, got %+v", srv.httpServer)
	}

	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	w := httptest.NewRecorder()
	srv.Engine().ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("GET /health: want 200, got %d", w.Code)
	}

	// Unknown route -> standardized 404 JSON
	w404 := httptest.NewRecorder()
	srv.Engine().ServeHTTP(w404, httptest.NewRequest(http.MethodGet, "/api/unknown-route", nil))
	if w404.Code != http.StatusNotFound {
		t.Fatalf("unknown route: want 404, got %d", w404.Code)
	}
	if w404.Header().Get("X-Request-ID") == "" || w404.Header().Get("X-Trace-ID") == "" {
		t.Error("expected X-Request-ID and X-Trace-ID headers on 404 response")
	}

	// Wrong HTTP method -> standardized 405 JSON
	w405 := httptest.NewRecorder()
	srv.Engine().ServeHTTP(w405, httptest.NewRequest(http.MethodDelete, "/health", nil))
	if w405.Code != http.StatusMethodNotAllowed {
		t.Fatalf("DELETE /health: want 405, got %d", w405.Code)
	}

	ctx, cancel := context.WithCancel(context.Background())
	srv.StartWorkers(ctx)
	time.Sleep(25 * time.Millisecond)
	cancel()

	// P1-1: Shutdown waits for background workers before closing log handles.
	shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer shutdownCancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		t.Fatalf("Shutdown failed: %v", err)
	}
}
