package middleware

import (
	"io"
	"log/slog"
	"net/http"
	"runtime/debug"
	"strings"
	"time"

	"exam-system-mvp/apperror"
	"exam-system-mvp/logger"
	"exam-system-mvp/response"

	"github.com/gin-gonic/gin"
)

const (
	RequestIDKey     = "request_id"
	RequestIDHeader  = "X-Request-ID"
	TraceIDKey       = "trace_id"
	TraceIDHeader    = "X-Trace-ID"
	ServerTimeHeader = "X-Server-Time"
)

// NewLogger creates a trace-aware structured slog.Logger configured by level (debug|info|warn|error)
// and format (json|text). If w is nil, logs are written to os.Stdout.
func NewLogger(level, format string, w io.Writer) *slog.Logger {
	return logger.NewFromWriter(level, format, w)
}

// RequestIDMiddleware attaches a unique trace/correlation ID to every request and response
// (reusing an incoming X-Trace-ID or X-Request-ID header if present) and injects it into
// c.Request.Context() so all downstream service/repository/DB logs share the same trace_id.
func RequestIDMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		traceID := strings.TrimSpace(c.GetHeader(TraceIDHeader))
		if traceID == "" || len(traceID) > 128 {
			traceID = strings.TrimSpace(c.GetHeader(RequestIDHeader))
		}
		if traceID == "" || len(traceID) > 128 {
			traceID = logger.NewTraceID()
		}

		c.Set(TraceIDKey, traceID)
		c.Set(RequestIDKey, traceID)
		c.Header(TraceIDHeader, traceID)
		c.Header(RequestIDHeader, traceID)
		c.Header(ServerTimeHeader, time.Now().UTC().Format(time.RFC3339Nano))
		c.Request = c.Request.WithContext(logger.WithTraceID(c.Request.Context(), traceID))
		c.Next()
	}
}

// LoggerMiddleware records structured HTTP request/response logs with status-based severity
// (INFO for 2xx/3xx, WARN for 4xx, ERROR for 5xx) to aid debugging and auditing.
func LoggerMiddleware(log *slog.Logger) gin.HandlerFunc {
	if log == nil {
		log = slog.Default()
	}

	return func(c *gin.Context) {
		start := time.Now()
		path := c.Request.URL.Path
		rawQuery := c.Request.URL.RawQuery

		c.Next()

		latency := time.Since(start)
		status := c.Writer.Status()

		// Suppress repetitive 200 OK healthcheck polling noise unless debug logging is explicitly enabled.
		if path == "/health" && status == http.StatusOK && !log.Enabled(c.Request.Context(), slog.LevelDebug) {
			return
		}

		bytesOut := c.Writer.Size()
		if bytesOut < 0 {
			bytesOut = 0
		}

		reqID, _ := c.Get(RequestIDKey)
		reqIDStr, _ := reqID.(string)
		traceID := logger.TraceIDFromContext(c.Request.Context())
		if traceID == "" {
			traceID = reqIDStr
		}

		responseClass := response.StatusClass(status)
		responseCode := strings.TrimSpace(c.GetString(response.ResponseCodeContextKey))
		if responseCode == "" {
			responseCode = response.DefaultCodeForStatus(status)
		}

		attrs := []slog.Attr{
			slog.String("component", "http"),
			slog.String("event", "http.request"),
			slog.String("trace_id", traceID),
			slog.String("request_id", reqIDStr),
			slog.String("method", c.Request.Method),
			slog.String("path", path),
			slog.Int("status", status),
			slog.String("response_class", responseClass),
			slog.String("response_code", responseCode),
			slog.Float64("latency_ms", float64(latency.Microseconds())/1000.0),
			slog.String("client_ip", c.ClientIP()),
			slog.Int("bytes_out", bytesOut),
		}

		if status >= http.StatusMultipleChoices && status < http.StatusBadRequest {
			if loc := strings.TrimSpace(c.Writer.Header().Get("Location")); loc != "" {
				attrs = append(attrs, slog.String("redirect_location", loc))
			}
		}
		if route := c.FullPath(); route != "" {
			attrs = append(attrs, slog.String("route", route))
		}
		if safeQuery := logger.RedactQueryString(rawQuery); safeQuery != "" {
			attrs = append(attrs, slog.String("query", safeQuery))
		}
		if ua := c.Request.UserAgent(); ua != "" {
			attrs = append(attrs, slog.String("user_agent", ua))
		}
		if userID, exists := c.Get("user_id"); exists {
			attrs = append(attrs, slog.Any("user_id", userID))
		}
		if email, exists := c.Get("email"); exists {
			if emailStr, ok := email.(string); ok && emailStr != "" {
				attrs = append(attrs, slog.String("user_email", emailStr))
			}
		}
		if role, exists := c.Get("role"); exists {
			if roleStr, ok := role.(string); ok && roleStr != "" {
				attrs = append(attrs, slog.String("user_role", roleStr))
			}
		}
		if sid, exists := c.Get("session_id"); exists {
			if sidStr, ok := sid.(string); ok && sidStr != "" {
				attrs = append(attrs, slog.String("session_id", sidStr))
			}
		}
		if len(c.Errors) > 0 {
			attrs = append(attrs, slog.String("errors", c.Errors.ByType(gin.ErrorTypeAny).String()))
		}

		level := slog.LevelInfo
		msg := "HTTP 2xx success"
		switch {
		case status >= http.StatusInternalServerError:
			level = slog.LevelError
			msg = "HTTP 5xx server error"
		case status >= http.StatusBadRequest:
			level = slog.LevelWarn
			msg = "HTTP 4xx client error"
		case status >= http.StatusMultipleChoices:
			level = slog.LevelInfo
			msg = "HTTP 3xx redirect"
		}

		log.LogAttrs(c.Request.Context(), level, msg, attrs...)
	}
}

// RecoveryMiddleware catches unhandled panics, logs structured error details with a stack trace,
// and returns a safe 500 JSON response without leaking internal details to clients.
func RecoveryMiddleware(log *slog.Logger) gin.HandlerFunc {
	if log == nil {
		log = slog.Default()
	}

	return func(c *gin.Context) {
		defer func() {
			if rec := recover(); rec != nil {
				reqID, _ := c.Get(RequestIDKey)
				reqIDStr, _ := reqID.(string)
				traceID := logger.TraceIDFromContext(c.Request.Context())
				if traceID == "" {
					traceID = reqIDStr
				}

				panicAttrs := []slog.Attr{
					slog.String("component", "http"),
					slog.String("event", "http.panic"),
					slog.String("trace_id", traceID),
					slog.String("request_id", reqIDStr),
					slog.String("method", c.Request.Method),
					slog.String("path", c.Request.URL.Path),
					slog.String("client_ip", c.ClientIP()),
					slog.Any("panic", rec),
					slog.String("stack", string(debug.Stack())),
				}
				if userID, exists := c.Get("user_id"); exists {
					panicAttrs = append(panicAttrs, slog.Any("user_id", userID))
				}
				if email, exists := c.Get("email"); exists {
					if emailStr, ok := email.(string); ok && emailStr != "" {
						panicAttrs = append(panicAttrs, slog.String("user_email", emailStr))
					}
				}
				if role, exists := c.Get("role"); exists {
					if roleStr, ok := role.(string); ok && roleStr != "" {
						panicAttrs = append(panicAttrs, slog.String("user_role", roleStr))
					}
				}
				if sid, exists := c.Get("session_id"); exists {
					if sidStr, ok := sid.(string); ok && sidStr != "" {
						panicAttrs = append(panicAttrs, slog.String("session_id", sidStr))
					}
				}

				log.LogAttrs(c.Request.Context(), slog.LevelError, "HTTP panic recovered", panicAttrs...)

				response.AbortFromError(c, apperror.ErrInternal)
			}
		}()

		c.Next()
	}
}
