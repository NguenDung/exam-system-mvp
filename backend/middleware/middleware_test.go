package middleware

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"exam-system-mvp/logger"
	"github.com/gin-gonic/gin"
)

func TestRequestIDMiddleware_GeneratesAndPropagates(t *testing.T) {
	gin.SetMode(gin.TestMode)

	r := gin.New()
	r.Use(RequestIDMiddleware())
	r.GET("/ping", func(c *gin.Context) {
		id, _ := c.Get(RequestIDKey)
		traceID, _ := c.Get(TraceIDKey)
		ctxTrace := logger.TraceIDFromContext(c.Request.Context())
		c.JSON(http.StatusOK, gin.H{
			"request_id": id,
			"trace_id":   traceID,
			"ctx_trace":  ctxTrace,
		})
	})

	// 1. Auto-generates X-Request-ID and X-Trace-ID when absent
	w1 := httptest.NewRecorder()
	req1 := httptest.NewRequest(http.MethodGet, "/ping", nil)
	r.ServeHTTP(w1, req1)

	gotHeader := w1.Header().Get(RequestIDHeader)
	if len(gotHeader) != 32 {
		t.Fatalf("expected 32-char hex request id, got %q", gotHeader)
	}
	if w1.Header().Get(TraceIDHeader) != gotHeader {
		t.Fatalf("expected X-Trace-ID %q to equal X-Request-ID %q", w1.Header().Get(TraceIDHeader), gotHeader)
	}

	// 2. Preserves incoming X-Request-ID header and injects into context
	w2 := httptest.NewRecorder()
	req2 := httptest.NewRequest(http.MethodGet, "/ping", nil)
	req2.Header.Set(RequestIDHeader, "trace-abc-123")
	r.ServeHTTP(w2, req2)

	if w2.Header().Get(RequestIDHeader) != "trace-abc-123" || w2.Header().Get(TraceIDHeader) != "trace-abc-123" {
		t.Fatalf("expected propagated request/trace id %q, got req=%q trace=%q", "trace-abc-123", w2.Header().Get(RequestIDHeader), w2.Header().Get(TraceIDHeader))
	}
	var body2 map[string]string
	if err := json.Unmarshal(w2.Body.Bytes(), &body2); err != nil {
		t.Fatalf("unmarshal body2: %v", err)
	}
	if body2["ctx_trace"] != "trace-abc-123" || body2["trace_id"] != "trace-abc-123" {
		t.Fatalf("expected context trace_id %q, got %+v", "trace-abc-123", body2)
	}

	// 3. X-Trace-ID takes precedence over X-Request-ID
	w3 := httptest.NewRecorder()
	req3 := httptest.NewRequest(http.MethodGet, "/ping", nil)
	req3.Header.Set(RequestIDHeader, "fallback-req-id")
	req3.Header.Set(TraceIDHeader, "primary-trace-999")
	r.ServeHTTP(w3, req3)

	if w3.Header().Get(TraceIDHeader) != "primary-trace-999" || w3.Header().Get(RequestIDHeader) != "primary-trace-999" {
		t.Fatalf("expected X-Trace-ID precedence, got trace=%q req=%q", w3.Header().Get(TraceIDHeader), w3.Header().Get(RequestIDHeader))
	}
}

func TestLoggerMiddleware_StructuredLevelsAndFields(t *testing.T) {
	gin.SetMode(gin.TestMode)

	var buf bytes.Buffer
	logger := NewLogger("debug", "json", &buf)

	r := gin.New()
	r.Use(RequestIDMiddleware())
	r.Use(LoggerMiddleware(logger))
	r.GET("/ok", func(c *gin.Context) {
		c.Set("user_id", uint(42))
		c.Set("role", "student")
		c.JSON(http.StatusOK, gin.H{"ok": true})
	})
	r.GET("/bad", func(c *gin.Context) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid input"})
	})
	r.GET("/fail", func(c *gin.Context) {
		_ = c.Error(errors.New("db connection lost"))
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
	})

	parseLastLog := func() map[string]interface{} {
		t.Helper()
		lines := strings.Split(strings.TrimSpace(buf.String()), "\n")
		var entry map[string]interface{}
		if err := json.Unmarshal([]byte(lines[len(lines)-1]), &entry); err != nil {
			t.Fatalf("failed to parse json log line %q: %v", lines[len(lines)-1], err)
		}
		return entry
	}

	// 200 -> INFO with user_id, user_role, request_id
	wOK := httptest.NewRecorder()
	reqOK := httptest.NewRequest(http.MethodGet, "/ok?tab=1", nil)
	reqOK.Header.Set(RequestIDHeader, "req-ok-1")
	r.ServeHTTP(wOK, reqOK)

	entry := parseLastLog()
	if entry["level"] != "INFO" {
		t.Errorf("200 log level = %v, want INFO", entry["level"])
	}
	if entry["request_id"] != "req-ok-1" || entry["path"] != "/ok" || entry["query"] != "tab=1" {
		t.Errorf("unexpected 200 log fields: %+v", entry)
	}
	if entry["user_id"] != float64(42) || entry["user_role"] != "student" {
		t.Errorf("expected user_id=42 and user_role=student, got %+v", entry)
	}

	// 400 -> WARN
	wBad := httptest.NewRecorder()
	r.ServeHTTP(wBad, httptest.NewRequest(http.MethodGet, "/bad", nil))
	entry = parseLastLog()
	if entry["level"] != "WARN" || entry["status"] != float64(http.StatusBadRequest) {
		t.Errorf("400 log expected WARN/400, got %+v", entry)
	}

	// 500 -> ERROR with gin error string
	wFail := httptest.NewRecorder()
	r.ServeHTTP(wFail, httptest.NewRequest(http.MethodGet, "/fail", nil))
	entry = parseLastLog()
	if entry["level"] != "ERROR" || entry["status"] != float64(http.StatusInternalServerError) {
		t.Errorf("500 log expected ERROR/500, got %+v", entry)
	}
	errStr, _ := entry["errors"].(string)
	if !strings.Contains(errStr, "db connection lost") {
		t.Errorf("expected errors field to contain %q, got %q", "db connection lost", errStr)
	}
}

func TestRecoveryMiddleware_LogsPanicAndReturns500(t *testing.T) {
	gin.SetMode(gin.TestMode)

	var buf bytes.Buffer
	logger := NewLogger("info", "json", &buf)

	r := gin.New()
	r.Use(RequestIDMiddleware())
	r.Use(RecoveryMiddleware(logger))
	r.GET("/panic", func(c *gin.Context) {
		panic("unexpected nil dereference")
	})

	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/panic", nil)
	req.Header.Set(RequestIDHeader, "req-panic-1")
	r.ServeHTTP(w, req)

	if w.Code != http.StatusInternalServerError {
		t.Fatalf("panic status = %d, want 500", w.Code)
	}

	var resp map[string]interface{}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("parse 500 body: %v", err)
	}
	if resp["code"] != "INTERNAL_ERROR" || resp["request_id"] != "req-panic-1" || resp["trace_id"] != "req-panic-1" {
		t.Fatalf("unexpected 500 body: %+v", resp)
	}
	if errMsg, _ := resp["error"].(string); errMsg == "" || strings.Contains(errMsg, "nil dereference") {
		t.Fatalf("unexpected or leaking panic error message: %q", errMsg)
	}

	var logEntry map[string]interface{}
	if err := json.Unmarshal(bytes.TrimSpace(buf.Bytes()), &logEntry); err != nil {
		t.Fatalf("parse panic log: %v", err)
	}
	if logEntry["level"] != "ERROR" || logEntry["panic"] != "unexpected nil dereference" {
		t.Errorf("unexpected panic log entry: %+v", logEntry)
	}
	if stack, _ := logEntry["stack"].(string); stack == "" {
		t.Error("expected non-empty stack trace in panic log")
	}
}

func TestIPRateLimit_DisabledBypassesLimit(t *testing.T) {
	r := gin.New()
	r.GET("/open", IPRateLimit(1, time.Minute, true), func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"ok": true})
	})

	gin.SetMode(gin.ReleaseMode)
	defer gin.SetMode(gin.TestMode)

	for i := 0; i < 3; i++ {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "/open", nil)
		req.RemoteAddr = "192.0.2.50:12345"
		r.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("req %d expected 200 when disabled=true, got %d", i+1, w.Code)
		}
	}
}
