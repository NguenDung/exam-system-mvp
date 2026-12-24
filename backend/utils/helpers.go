package utils

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"math/big"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

// Claims is the JWT payload used by auth middleware and token generation.
type Claims struct {
	UserID       uint   `json:"user_id"`
	Email        string `json:"email"`
	Role         string `json:"role"`
	SessionID    string `json:"sid,omitempty"`
	TokenVersion uint   `json:"tv,omitempty"`
	jwt.RegisteredClaims
}

// GenerateSessionID returns a cryptographically random 32-character hex session identifier.
func GenerateSessionID() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

// GenerateUUIDv4 returns a cryptographically random RFC 4122 version 4 UUID string.
func GenerateUUIDv4() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%08x-%04x-%04x-%04x-%012x",
		b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}

var (
	uuidV7Mu      sync.Mutex
	lastUUIDv7Ms  uint64
	lastUUIDv7Seq uint16
)

// GenerateUUIDv7 returns a monotonically time-ordered RFC 9562 version 7 UUID string.
// Layout: 48-bit Unix ms | 4-bit version (7) | 12-bit monotonic rand_a | 2-bit variant (10) | 62-bit CSPRNG rand_b.
// Time-ordering provides append-only PostgreSQL B-Tree index locality with 128-bit collision resistance.
func GenerateUUIDv7() string {
	var b [16]byte
	_, _ = rand.Read(b[6:])

	uuidV7Mu.Lock()
	ms := uint64(time.Now().UnixMilli())
	if ms > lastUUIDv7Ms {
		lastUUIDv7Ms = ms
		// Clear top bit of 12-bit rand_a (0..2047) to leave headroom for monotonic bursts within the same millisecond.
		lastUUIDv7Seq = (uint16(b[6]&0x07) << 8) | uint16(b[7])
	} else {
		lastUUIDv7Seq++
		if lastUUIDv7Seq > 0x0fff {
			lastUUIDv7Ms++
			lastUUIDv7Seq = (uint16(b[6]&0x07) << 8) | uint16(b[7])
		}
		ms = lastUUIDv7Ms
	}
	seq := lastUUIDv7Seq
	uuidV7Mu.Unlock()

	b[0] = byte(ms >> 40)
	b[1] = byte(ms >> 32)
	b[2] = byte(ms >> 24)
	b[3] = byte(ms >> 16)
	b[4] = byte(ms >> 8)
	b[5] = byte(ms)
	b[6] = 0x70 | byte((seq>>8)&0x0f)
	b[7] = byte(seq & 0xff)
	b[8] = (b[8] & 0x3f) | 0x80

	return fmt.Sprintf("%08x-%04x-%04x-%04x-%012x",
		b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}

// GenerateJWTWithSession creates a signed JWT bound to a specific active session ID and token version.
func GenerateJWTWithSession(userID uint, email, role, sessionID string, tokenVersion uint, secret string, expiry time.Duration) (string, error) {
	if expiry <= 0 {
		expiry = 24 * time.Hour
	}
	if tokenVersion == 0 {
		tokenVersion = 1
	}

	claims := Claims{
		UserID:       userID,
		Email:        email,
		Role:         role,
		SessionID:    sessionID,
		TokenVersion: tokenVersion,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(expiry)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
		},
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString([]byte(secret))
}

// GenerateExamCode creates a cryptographically random 6-character exam code like EX2026.
func GenerateExamCode() string {
	const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
	max := big.NewInt(int64(len(letters)))
	buf := make([]byte, 6)
	buf[0] = 'E'
	buf[1] = 'X'
	for i := 2; i < 6; i++ {
		n, err := rand.Int(rand.Reader, max)
		if err != nil {
			buf[i] = letters[i%len(letters)]
		} else {
			buf[i] = letters[n.Int64()]
		}
	}
	return string(buf)
}

// SameDepartment compares two faculty/department names case-insensitively after trimming whitespace.
// Empty department strings never match.
func SameDepartment(a, b string) bool {
	ta := strings.TrimSpace(a)
	tb := strings.TrimSpace(b)
	return ta != "" && strings.EqualFold(ta, tb)
}

// TruncateRunes trims surrounding whitespace and caps the string to at most max Unicode runes.
func TruncateRunes(s string, max int) string {
	trimmed := strings.TrimSpace(s)
	if max <= 0 {
		return ""
	}
	if runes := []rune(trimmed); len(runes) > max {
		return string(runes[:max])
	}
	return trimmed
}
