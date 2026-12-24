// Package logger provides trace- and user-aware structured logging (slog),
// secret/PII redaction, daily + size rotating app/error log files, retention
// cleanup, a bounded JSON log query reader, and a GORM slog adapter.
package logger

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"strings"
	"time"
)

type traceIDContextKey struct{}
type actorContextKey struct{}

// Actor holds safe, non-sensitive identity attributes propagated through context.Context
// so every downstream log (HTTP, Auth, Service, GORM, SSE, Panic Recovery) can be traced
// directly by user_id, user_email, user_role, or masked session_id.
type Actor struct {
	UserID        uint
	Email         string
	Role          string
	SessionPrefix string
}

// SessionPrefix converts a raw session ID into a safe, non-reversible tracing prefix
// (e.g. "sid_a1b2c3d4") so operators can correlate actions within one login session
// without ever writing the full active_session_id into log files.
func SessionPrefix(sessionID string) string {
	s := strings.TrimSpace(sessionID)
	if s == "" {
		return ""
	}
	if strings.HasPrefix(s, "sid_") {
		return s
	}
	if len(s) > 8 {
		s = s[:8]
	}
	return "sid_" + s
}

// WithTraceID returns a derived context carrying traceID so all downstream logs
// (handlers, services, repositories, GORM queries) are grouped under the same trace_id.
func WithTraceID(ctx context.Context, traceID string) context.Context {
	if ctx == nil {
		ctx = context.Background()
	}
	if traceID == "" {
		return ctx
	}
	return context.WithValue(ctx, traceIDContextKey{}, traceID)
}

// TraceIDFromContext extracts the trace_id stored in ctx, or "" if absent.
func TraceIDFromContext(ctx context.Context) string {
	if ctx == nil {
		return ""
	}
	if id, ok := ctx.Value(traceIDContextKey{}).(string); ok {
		return id
	}
	return ""
}

// WithActor attaches authenticated user identity metadata to ctx for automatic
// enrichment across all layers (HTTP, service, repository, GORM, SSE, recovery).
func WithActor(ctx context.Context, actor Actor) context.Context {
	if ctx == nil {
		ctx = context.Background()
	}
	actor.Email = strings.TrimSpace(actor.Email)
	actor.Role = strings.TrimSpace(actor.Role)
	actor.SessionPrefix = SessionPrefix(actor.SessionPrefix)
	if actor.UserID == 0 && actor.Email == "" && actor.Role == "" && actor.SessionPrefix == "" {
		return ctx
	}
	return context.WithValue(ctx, actorContextKey{}, actor)
}

// ActorFromContext extracts the Actor stored in ctx, if any.
func ActorFromContext(ctx context.Context) (Actor, bool) {
	if ctx == nil {
		return Actor{}, false
	}
	actor, ok := ctx.Value(actorContextKey{}).(Actor)
	return actor, ok
}

// NewTraceID generates a 32-character hex correlation ID.
func NewTraceID() string {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return fmt.Sprintf("%d", time.Now().UnixNano())
	}
	return hex.EncodeToString(b[:])
}
