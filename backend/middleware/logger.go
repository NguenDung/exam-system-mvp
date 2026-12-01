package middleware

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"runtime/debug"
	"strings"
	"time"

	"exam-system-mvp/response"

	"github.com/gin-gonic/gin"
)

const (
	RequestIDKey    = "request_id"
	RequestIDHeader = "X-Request-ID"
)

// NewLogger creates a structured slog.Logger configured by level (debug|info|warn|error)
// and format (json|text). If w is nil, logs are written to os.Stdout.
func NewLogger(level, format string, w io.Writer) *slog.Logger {
	if w == nil {
		w = os.Stdout
	}

	opts := &slog.HandlerOptions{
		Level: parseLogLevel(level),
	}

	var handler slog.Handler
	if strings.EqualFold(strings.TrimSpace(format), "text") {
		handler = slog.NewTextHandler(w, opts)
	} else {
		handler = slog.NewJSONHandler(w, opts)
	}
	return slog.New(handler)
}

func parseLogLevel(level string) slog.Level {
	switch strings.ToLower(strings.TrimSpace(level)) {
	case "debug":
		return slog.LevelDebug
	case "warn", "warning":
		return slog.LevelWarn
	case "error":
		return slog.LevelError
	default:
		return slog.LevelInfo
	}
}

func generateRequestID() string {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return fmt.Sprintf("%d", time.Now().UnixNano())
	}
	return hex.EncodeToString(b[:])
}

// RequestIDMiddleware attaches a unique correlation ID to every request and response
// (reusing an incoming X-Request-ID header if present) so logs can be traced end-to-end.
func RequestIDMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		reqID := strings.TrimSpace(c.GetHeader(RequestIDHeader))
		if reqID == "" || len(reqID) > 128 {
			reqID = generateRequestID()
		}

		c.Set(RequestIDKey, reqID)
		c.Header(RequestIDHeader, reqID)
		c.Next()
	}
}

// LoggerMiddleware records structured HTTP request/response logs with status-based severity
// (INFO for 2xx/3xx, WARN for 4xx, ERROR for 5xx) to aid debugging and auditing.
func LoggerMiddleware(logger *slog.Logger) gin.HandlerFunc {
	if logger == nil {
		logger = slog.Default()
	}

	return func(c *gin.Context) {
		start := time.Now()
		path := c.Request.URL.Path
		rawQuery := c.Request.URL.RawQuery

		c.Next()

		latency := time.Since(start)
		status := c.Writer.Status()
		bytesOut := c.Writer.Size()
		if bytesOut < 0 {
			bytesOut = 0
		}

		reqID, _ := c.Get(RequestIDKey)
		reqIDStr, _ := reqID.(string)

		attrs := []slog.Attr{
			slog.String("request_id", reqIDStr),
			slog.String("method", c.Request.Method),
			slog.String("path", path),
			slog.Int("status", status),
			slog.Float64("latency_ms", float64(latency.Microseconds())/1000.0),
			slog.String("client_ip", c.ClientIP()),
			slog.Int("bytes_out", bytesOut),
		}

		if route := c.FullPath(); route != "" {
			attrs = append(attrs, slog.String("route", route))
		}
		if rawQuery != "" {
			attrs = append(attrs, slog.String("query", rawQuery))
		}
		if ua := c.Request.UserAgent(); ua != "" {
			attrs = append(attrs, slog.String("user_agent", ua))
		}
		if userID, exists := c.Get("user_id"); exists {
			attrs = append(attrs, slog.Any("user_id", userID))
		}
		if role, exists := c.Get("role"); exists {
			if roleStr, ok := role.(string); ok && roleStr != "" {
				attrs = append(attrs, slog.String("user_role", roleStr))
			}
		}
		if len(c.Errors) > 0 {
			attrs = append(attrs, slog.String("errors", c.Errors.ByType(gin.ErrorTypeAny).String()))
		}

		level := slog.LevelInfo
		msg := "HTTP request"
		switch {
		case status >= http.StatusInternalServerError:
			level = slog.LevelError
			msg = "HTTP request failed"
		case status >= http.StatusBadRequest:
			level = slog.LevelWarn
			msg = "HTTP request warning"
		}

		logger.LogAttrs(c.Request.Context(), level, msg, attrs...)
	}
}

// RecoveryMiddleware catches unhandled panics, logs structured error details with a stack trace,
// and returns a safe 500 JSON response without leaking internal details to clients.
func RecoveryMiddleware(logger *slog.Logger) gin.HandlerFunc {
	if logger == nil {
		logger = slog.Default()
	}

	return func(c *gin.Context) {
		defer func() {
			if rec := recover(); rec != nil {
				reqID, _ := c.Get(RequestIDKey)
				reqIDStr, _ := reqID.(string)

				logger.LogAttrs(c.Request.Context(), slog.LevelError, "HTTP panic recovered",
					slog.String("request_id", reqIDStr),
					slog.String("method", c.Request.Method),
					slog.String("path", c.Request.URL.Path),
					slog.String("client_ip", c.ClientIP()),
					slog.Any("panic", rec),
					slog.String("stack", string(debug.Stack())),
				)

				response.AbortError(c, http.StatusInternalServerError, "Internal server error")
			}
		}()

		c.Next()
	}
}
