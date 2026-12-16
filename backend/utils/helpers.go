package utils

import (
	"crypto/rand"
	"encoding/hex"
	"math/big"
	"strings"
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
