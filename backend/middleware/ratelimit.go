package middleware

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"exam-system-mvp/apperror"
	"exam-system-mvp/response"

	"github.com/gin-gonic/gin"
)

const (
	loginRateLimitPeekBytes     = 64 * 1024
	maxNormalizedEmailKeyLength = 320
	minLoginIPCeiling           = 300
	loginIPCeilingMultiplier    = 20
	rateLimiterCleanupHighWater = 4096
)

type multiReadCloser struct {
	io.Reader
	io.Closer
}

type ipRateLimiter struct {
	mu          sync.Mutex
	history     map[string][]time.Time
	limit       int
	window      time.Duration
	lastCleanup time.Time
}

func newIPRateLimiter(limit int, window time.Duration) *ipRateLimiter {
	if limit < 1 {
		limit = 1
	}
	if window <= 0 {
		window = time.Minute
	}
	return &ipRateLimiter{
		history:     make(map[string][]time.Time),
		limit:       limit,
		window:      window,
		lastCleanup: time.Now(),
	}
}

func (rl *ipRateLimiter) cleanupLocked(cutoff time.Time) {
	for key, timestamps := range rl.history {
		var valid []time.Time
		for _, t := range timestamps {
			if t.After(cutoff) {
				valid = append(valid, t)
			}
		}
		if len(valid) == 0 {
			delete(rl.history, key)
		} else {
			rl.history[key] = valid
		}
	}
}

func (rl *ipRateLimiter) allow(key string) bool {
	if allowed, ok := allowViaRedis(key, rl.limit, rl.window); ok {
		return allowed
	}

	rl.mu.Lock()
	defer rl.mu.Unlock()

	now := time.Now()
	cutoff := now.Add(-rl.window)

	// Opportunistic lazy cleanup avoids spawning immortal background goroutines
	// while keeping memory bounded over long uptimes.
	if now.Sub(rl.lastCleanup) >= 2*rl.window ||
		(len(rl.history) >= rateLimiterCleanupHighWater && now.Sub(rl.lastCleanup) >= 5*time.Second) {
		rl.cleanupLocked(cutoff)
		rl.lastCleanup = now
	}

	timestamps := rl.history[key]
	valid := make([]time.Time, 0, len(timestamps))
	for _, t := range timestamps {
		if t.After(cutoff) {
			valid = append(valid, t)
		}
	}

	if len(valid) >= rl.limit {
		rl.history[key] = valid
		return false
	}

	rl.history[key] = append(valid, now)
	return true
}

// IPRateLimit returns a middleware that limits requests per IP.
// It is exempted when running in test mode or when disabled is true.
func IPRateLimit(limit int, window time.Duration, disabled bool) gin.HandlerFunc {
	limiter := newIPRateLimiter(limit, window)

	return func(c *gin.Context) {
		if gin.Mode() == gin.TestMode || disabled {
			c.Next()
			return
		}

		clientIP := c.ClientIP()
		if !limiter.allow(clientIP) {
			response.AbortFromError(c, apperror.ErrTooManyRequests)
			return
		}
		c.Next()
	}
}

func peekNormalizedLoginEmail(c *gin.Context) (string, bool) {
	if c.Request == nil || c.Request.Body == nil {
		return "", false
	}
	origBody := c.Request.Body
	peeked, readErr := io.ReadAll(io.LimitReader(origBody, loginRateLimitPeekBytes))
	c.Request.Body = multiReadCloser{
		Reader: io.MultiReader(bytes.NewReader(peeked), origBody),
		Closer: origBody,
	}
	if readErr != nil {
		var maxBytesErr *http.MaxBytesError
		if errors.As(readErr, &maxBytesErr) {
			return "", true
		}
	}
	if len(peeked) == 0 {
		return "", false
	}
	var payload struct {
		Email string `json:"email"`
	}
	if err := json.Unmarshal(peeked, &payload); err != nil {
		return "", false
	}
	email := strings.ToLower(strings.TrimSpace(payload.Email))
	if email == "" || len(email) > maxNormalizedEmailKeyLength {
		return "", false
	}
	return email, false
}

// LoginRateLimit applies a strict per-(IP, email) limit against password brute force
// together with a higher campus-NAT-safe per-IP flood ceiling so students sharing a
// school/lab NAT gateway are not falsely blocked during simultaneous exam sign-in.
func LoginRateLimit(limitPerAccount int, window time.Duration, disabled bool) gin.HandlerFunc {
	accountLimiter := newIPRateLimiter(limitPerAccount, window)
	ipCeiling := limitPerAccount * loginIPCeilingMultiplier
	if ipCeiling < minLoginIPCeiling {
		ipCeiling = minLoginIPCeiling
	}
	ipLimiter := newIPRateLimiter(ipCeiling, window)

	return func(c *gin.Context) {
		if gin.Mode() == gin.TestMode || disabled {
			c.Next()
			return
		}

		clientIP := c.ClientIP()
		email, tooLarge := peekNormalizedLoginEmail(c)
		if tooLarge {
			response.AbortFromError(c, apperror.ErrPayloadTooLarge)
			return
		}
		accountKey := clientIP + "|<anonymous>"
		if email != "" {
			accountKey = clientIP + "|" + email
		}

		// Check account bucket first so one noisy account hammering wrong passwords
		// cannot consume the shared NAT IP quota of other students.
		if !accountLimiter.allow(accountKey) {
			response.AbortFromError(c, apperror.ErrTooManyRequests)
			return
		}
		if !ipLimiter.allow(clientIP) {
			response.AbortFromError(c, apperror.ErrTooManyRequests)
			return
		}
		c.Next()
	}
}

func rateLimitUserOrIPKey(c *gin.Context) string {
	if raw, exists := c.Get("user_id"); exists {
		switch v := raw.(type) {
		case uint:
			if v > 0 {
				return "user:" + strconv.FormatUint(uint64(v), 10)
			}
		case uint64:
			if v > 0 {
				return "user:" + strconv.FormatUint(v, 10)
			}
		case int:
			if v > 0 {
				return "user:" + strconv.Itoa(v)
			}
		case int64:
			if v > 0 {
				return "user:" + strconv.FormatInt(v, 10)
			}
		}
	}
	return "ip:" + c.ClientIP()
}

// UserOrIPRateLimit limits requests by authenticated user_id when present in context,
// falling back to client IP for unauthenticated callers. Ideal for authenticated routes
// accessed by many students behind a shared campus NAT IP.
func UserOrIPRateLimit(limit int, window time.Duration, disabled bool) gin.HandlerFunc {
	limiter := newIPRateLimiter(limit, window)

	return func(c *gin.Context) {
		if gin.Mode() == gin.TestMode || disabled {
			c.Next()
			return
		}

		if !limiter.allow(rateLimitUserOrIPKey(c)) {
			response.AbortFromError(c, apperror.ErrTooManyRequests)
			return
		}
		c.Next()
	}
}
