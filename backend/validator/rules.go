// Package validator centralizes input validation rules for the API:
// reusable rule functions, custom `binding` tags, and field-error formatting
// that reports JSON/query names instead of Go struct field names.
package validator

import (
	"encoding/base64"
	"errors"
	"net/mail"
	"net/url"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

// Limits shared by DTO tags (documented here) and rule functions.
const (
	MinPasswordRunes = 6
	MaxPasswordBytes = 72 // bcrypt only hashes the first 72 bytes

	MaxAvatarURLLen     = 2048
	MaxAvatarDataURILen = 512 * 1024 // whole "data:image/...;base64,..." string

	MaxExamDurationMinutes = 720
	MaxQuestionPoints      = 100
	MaxScore               = 10000
	MaxPage                = 10000
	MaxPageSize            = 100
	MaxQuestionsPerBatch   = 500
)

// ErrInvalidID is returned by ParseID for non-numeric, zero, negative or overflowing ids.
var ErrInvalidID = errors.New("invalid id")

var allowedAvatarMIMEs = map[string]struct{}{
	"image/png":  {},
	"image/jpeg": {},
	"image/gif":  {},
	"image/webp": {},
}

// NormalizeEmail trims and lower-cases an email address.
func NormalizeEmail(email string) string {
	return strings.ToLower(strings.TrimSpace(email))
}

// IsValidEmail reports whether email is a bare RFC 5322 address (no display name).
func IsValidEmail(email string) bool {
	addr, err := mail.ParseAddress(email)
	return err == nil && addr.Address == email
}

// IsBlank reports whether s is empty or only whitespace.
func IsBlank(s string) bool {
	return strings.TrimSpace(s) == ""
}

// PasswordBytesOK reports whether password is valid UTF-8 and fits bcrypt's 72-byte limit.
func PasswordBytesOK(password string) bool {
	return len(password) <= MaxPasswordBytes && utf8.ValidString(password)
}

// IsValidPassword enforces: not blank, at least MinPasswordRunes characters,
// at most MaxPasswordBytes bytes, valid UTF-8, and at least one non-space character.
func IsValidPassword(password string) bool {
	if IsBlank(password) || !PasswordBytesOK(password) {
		return false
	}
	return utf8.RuneCountInString(password) >= MinPasswordRunes
}

// IsValidAvatar accepts an empty value (clears the avatar), an absolute http/https URL,
// a safe bundled static brand asset path (/brand/<file>.(png|jpg|jpeg|gif|webp)),
// or a strict base64 data URI of a raster image (png/jpeg/gif/webp, no SVG).
func IsValidAvatar(raw string) bool {
	s := strings.TrimSpace(raw)
	if s == "" {
		return true
	}
	if len(s) >= 5 && strings.EqualFold(s[:5], "data:") {
		return isValidImageDataURI(s)
	}
	if strings.HasPrefix(s, "/brand/") {
		return isValidBrandAssetPath(s)
	}
	return IsValidHTTPURL(s)
}

func isValidBrandAssetPath(s string) bool {
	if len(s) > 255 {
		return false
	}
	name := strings.TrimPrefix(s, "/brand/")
	if name == "" || strings.Contains(name, "/") || strings.Contains(name, "\\") || strings.Contains(name, "..") {
		return false
	}
	for _, r := range name {
		isAlphaNum := (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9')
		if !isAlphaNum && r != '-' && r != '_' && r != '.' {
			return false
		}
	}
	lower := strings.ToLower(name)
	return strings.HasSuffix(lower, ".png") ||
		strings.HasSuffix(lower, ".jpg") ||
		strings.HasSuffix(lower, ".jpeg") ||
		strings.HasSuffix(lower, ".webp") ||
		strings.HasSuffix(lower, ".gif")
}

// IsValidHTTPURL validates an http/https URL with a non-empty host, no userinfo, and no whitespace/control chars.
func IsValidHTTPURL(s string) bool {
	if len(s) > MaxAvatarURLLen {
		return false
	}
	for _, r := range s {
		if unicode.IsSpace(r) || unicode.IsControl(r) {
			return false
		}
	}
	u, err := url.Parse(s)
	if err != nil || u.Host == "" || u.User != nil {
		return false
	}
	scheme := strings.ToLower(u.Scheme)
	return scheme == "http" || scheme == "https"
}

func isValidImageDataURI(s string) bool {
	if len(s) > MaxAvatarDataURILen {
		return false
	}
	header, payload, ok := strings.Cut(s, ",")
	if !ok || payload == "" {
		return false
	}
	header = strings.ToLower(header)
	if !strings.HasSuffix(header, ";base64") {
		return false
	}
	mime := strings.TrimSuffix(strings.TrimPrefix(header, "data:"), ";base64")
	if _, allowed := allowedAvatarMIMEs[mime]; !allowed {
		return false
	}
	_, err := base64.StdEncoding.DecodeString(payload)
	return err == nil
}

// ParseID parses a positive identifier (1 .. 2^63-1) from a path parameter.
func ParseID(raw string) (uint, error) {
	v, err := strconv.ParseUint(raw, 10, 63)
	if err != nil || v == 0 {
		return 0, ErrInvalidID
	}
	return uint(v), nil
}
