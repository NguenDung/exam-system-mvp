package middleware

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"runtime"
	"strconv"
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
	r.GET("/redirect", func(c *gin.Context) {
		c.Redirect(http.StatusFound, "/swagger/index.html")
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
	if entry["response_class"] != "2xx" || entry["response_code"] != "SUCCESS_OK" {
		t.Errorf("200 log expected response_class=2xx & SUCCESS_OK, got %+v", entry)
	}
	if entry["component"] != "http" || entry["event"] != "http.request" {
		t.Errorf("200 log expected component=http & event=http.request, got %+v", entry)
	}

	// Sensitive query parameters must be redacted in HTTP access logs.
	wRedacted := httptest.NewRecorder()
	r.ServeHTTP(wRedacted, httptest.NewRequest(http.MethodGet, "/ok?tab=2&token=secret-jwt-val&access_password=pass123", nil))
	entry = parseLastLog()
	if entry["query"] != "tab=2&token=[REDACTED]&access_password=[REDACTED]" {
		t.Errorf("expected redacted query string, got %v", entry["query"])
	}

	// 302 -> INFO with response_class=3xx, REDIRECT_FOUND and redirect_location
	wRedir := httptest.NewRecorder()
	r.ServeHTTP(wRedir, httptest.NewRequest(http.MethodGet, "/redirect", nil))
	entry = parseLastLog()
	if entry["level"] != "INFO" || entry["response_class"] != "3xx" || entry["response_code"] != "REDIRECT_FOUND" || entry["redirect_location"] != "/swagger/index.html" {
		t.Errorf("302 log expected INFO/3xx/REDIRECT_FOUND/redirect_location, got %+v", entry)
	}

	// 400 -> WARN
	wBad := httptest.NewRecorder()
	r.ServeHTTP(wBad, httptest.NewRequest(http.MethodGet, "/bad", nil))
	entry = parseLastLog()
	if entry["level"] != "WARN" || entry["status"] != float64(http.StatusBadRequest) || entry["response_class"] != "4xx" {
		t.Errorf("400 log expected WARN/400/4xx, got %+v", entry)
	}

	// 500 -> ERROR with gin error string
	wFail := httptest.NewRecorder()
	r.ServeHTTP(wFail, httptest.NewRequest(http.MethodGet, "/fail", nil))
	entry = parseLastLog()
	if entry["level"] != "ERROR" || entry["status"] != float64(http.StatusInternalServerError) || entry["response_class"] != "5xx" {
		t.Errorf("500 log expected ERROR/500/5xx, got %+v", entry)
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

func TestLoginRateLimit_SharedNATAllowsDistinctStudentsAndBlocksBruteForce(t *testing.T) {
	gin.SetMode(gin.ReleaseMode)
	defer gin.SetMode(gin.TestMode)

	r := gin.New()
	r.POST("/login", LoginRateLimit(2, time.Minute, false), func(c *gin.Context) {
		var body struct {
			Email    string `json:"email"`
			Password string `json:"password"`
		}
		if err := c.ShouldBindJSON(&body); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		c.JSON(http.StatusOK, gin.H{"email": body.Email, "password": body.Password})
	})

	natAddr := "203.0.113.10:50000"

	// 1. 30 distinct students behind the same campus NAT IP all pass and body stays intact.
	for i := 1; i <= 30; i++ {
		email := fmt.Sprintf("student%d@school.edu", i)
		payload := fmt.Sprintf(`{"email":%q,"password":"secret-%d"}`, email, i)
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/login", strings.NewReader(payload))
		req.Header.Set("Content-Type", "application/json")
		req.RemoteAddr = natAddr
		r.ServeHTTP(w, req)

		if w.Code != http.StatusOK {
			t.Fatalf("student %d behind shared NAT got %d, want 200", i, w.Code)
		}
		var resp map[string]string
		if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
			t.Fatalf("student %d invalid json response: %v", i, err)
		}
		if resp["email"] != email || resp["password"] != fmt.Sprintf("secret-%d", i) {
			t.Fatalf("student %d body was corrupted by rate limiter: %+v", i, resp)
		}
	}

	// 2. Repeated brute-force against a single email (case/whitespace variants) hits 429 on #3.
	variants := []string{"Victim@School.EDU", " victim@school.edu ", "victim@school.edu"}
	for i, v := range variants {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/login", strings.NewReader(fmt.Sprintf(`{"email":%q,"password":"bad"}`, v)))
		req.Header.Set("Content-Type", "application/json")
		req.RemoteAddr = natAddr
		r.ServeHTTP(w, req)
		if i < 2 && w.Code != http.StatusOK {
			t.Fatalf("attempt %d for victim got %d, want 200", i+1, w.Code)
		}
		if i == 2 && w.Code != http.StatusTooManyRequests {
			t.Fatalf("attempt 3 for victim got %d, want 429", w.Code)
		}
	}

	// 3. Another student on the same NAT IP is still unaffected after victim is rate-limited.
	wInnocent := httptest.NewRecorder()
	reqInnocent := httptest.NewRequest(http.MethodPost, "/login", strings.NewReader(`{"email":"innocent@school.edu","password":"ok"}`))
	reqInnocent.Header.Set("Content-Type", "application/json")
	reqInnocent.RemoteAddr = natAddr
	r.ServeHTTP(wInnocent, reqInnocent)
	if wInnocent.Code != http.StatusOK {
		t.Fatalf("innocent student behind same NAT got %d, want 200", wInnocent.Code)
	}

	// 4. Requests without a valid email fall back to strict per-IP limit (2 allowed, 3rd -> 429).
	for i := 0; i < 3; i++ {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/login", strings.NewReader(`not-json`))
		req.Header.Set("Content-Type", "application/json")
		req.RemoteAddr = "203.0.113.11:50001"
		r.ServeHTTP(w, req)
		if i < 2 && w.Code == http.StatusTooManyRequests {
			t.Fatalf("malformed req %d unexpectedly rate-limited", i+1)
		}
		if i == 2 && w.Code != http.StatusTooManyRequests {
			t.Fatalf("malformed req 3 expected 429, got %d", w.Code)
		}
	}
}

func TestUserOrIPRateLimit_IsolatesUsersBehindSharedNAT(t *testing.T) {
	gin.SetMode(gin.ReleaseMode)
	defer gin.SetMode(gin.TestMode)

	r := gin.New()
	r.Use(func(c *gin.Context) {
		if raw := c.GetHeader("X-Test-User-ID"); raw != "" {
			if uid, err := strconv.ParseUint(raw, 10, 64); err == nil {
				c.Set("user_id", uint(uid))
			}
		}
		c.Next()
	})
	r.GET("/lookup", UserOrIPRateLimit(2, time.Minute, false), func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"ok": true})
	})

	natAddr := "198.51.100.20:40000"

	// User 101 hits 429 on 3rd request
	for i := 0; i < 3; i++ {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "/lookup?code=EXAM1", nil)
		req.RemoteAddr = natAddr
		req.Header.Set("X-Test-User-ID", "101")
		r.ServeHTTP(w, req)
		if i < 2 && w.Code != http.StatusOK {
			t.Fatalf("user 101 req %d got %d, want 200", i+1, w.Code)
		}
		if i == 2 && w.Code != http.StatusTooManyRequests {
			t.Fatalf("user 101 req 3 got %d, want 429", w.Code)
		}
	}

	// User 102 behind the exact same NAT IP still gets full quota of 2
	for i := 0; i < 2; i++ {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "/lookup?code=EXAM1", nil)
		req.RemoteAddr = natAddr
		req.Header.Set("X-Test-User-ID", "102")
		r.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("user 102 req %d behind same NAT got %d, want 200", i+1, w.Code)
		}
	}

	// Unauthenticated requests fall back to IP bucket
	for i := 0; i < 3; i++ {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "/lookup?code=EXAM1", nil)
		req.RemoteAddr = "198.51.100.21:40001"
		r.ServeHTTP(w, req)
		if i < 2 && w.Code != http.StatusOK {
			t.Fatalf("anon req %d got %d, want 200", i+1, w.Code)
		}
		if i == 2 && w.Code != http.StatusTooManyRequests {
			t.Fatalf("anon req 3 got %d, want 429", w.Code)
		}
	}
}

func TestRateLimiter_NoGoroutineLeakAndLazyCleanup(t *testing.T) {
	before := runtime.NumGoroutine()
	for i := 0; i < 50; i++ {
		_ = IPRateLimit(10, time.Minute, false)
		_ = LoginRateLimit(10, time.Minute, false)
		_ = UserOrIPRateLimit(10, time.Minute, false)
	}
	after := runtime.NumGoroutine()
	if after > before+5 {
		t.Fatalf("constructing rate limiters leaked goroutines: before=%d after=%d", before, after)
	}

	rl := newIPRateLimiter(2, 20*time.Millisecond)
	if !rl.allow("stale-key") {
		t.Fatal("expected first call for stale-key to pass")
	}
	time.Sleep(50 * time.Millisecond)
	if !rl.allow("fresh-key") {
		t.Fatal("expected first call for fresh-key to pass")
	}

	rl.mu.Lock()
	_, staleExists := rl.history["stale-key"]
	_, freshExists := rl.history["fresh-key"]
	rl.mu.Unlock()

	if staleExists {
		t.Fatal("expected lazy cleanup to evict expired stale-key")
	}
	if !freshExists {
		t.Fatal("expected fresh-key to remain in history")
	}
}

func TestLoginRateLimit_OversizedBodyReturns413(t *testing.T) {
	gin.SetMode(gin.ReleaseMode)
	defer gin.SetMode(gin.TestMode)

	r := gin.New()
	r.Use(SecurityMiddleware(64))
	r.POST("/login", LoginRateLimit(5, time.Minute, false), func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"ok": true})
	})

	oversized := fmt.Sprintf(`{"email":"user@test.com","password":"%s"}`, strings.Repeat("a", 256))
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/login", strings.NewReader(oversized))
	req.Header.Set("Content-Type", "application/json")
	req.RemoteAddr = "198.51.100.77:12345"
	r.ServeHTTP(w, req)

	if w.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("oversized body with SecurityMiddleware + LoginRateLimit: want 413, got %d (%s)", w.Code, w.Body.String())
	}
	var resp map[string]interface{}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("parse 413 body: %v", err)
	}
	if resp["code"] != "PAYLOAD_TOO_LARGE" {
		t.Fatalf("expected code PAYLOAD_TOO_LARGE, got %+v", resp)
	}
}
