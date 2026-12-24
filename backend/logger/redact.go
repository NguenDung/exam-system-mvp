package logger

import (
	"log/slog"
	"net/url"
	"strings"
)

const RedactedValue = "[REDACTED]"

var exactSensitiveAttrKeys = map[string]struct{}{
	"password":         {},
	"passwd":           {},
	"current_password": {},
	"new_password":     {},
	"access_password":  {},
	"password_hash":    {},
	"secret":           {},
	"jwt_secret":       {},
	"token":            {},
	"access_token":     {},
	"refresh_token":    {},
	"id_token":         {},
	"jwt":              {},
	"authorization":    {},
	"cookie":           {},
	"set-cookie":       {},
	"api_key":          {},
	"apikey":           {},
	"private_key":      {},
	"credential":       {},
	"credentials":      {},
}

func isSensitiveAttrKey(key string) bool {
	k := strings.ToLower(strings.TrimSpace(key))
	if k == "" {
		return false
	}
	if _, ok := exactSensitiveAttrKeys[k]; ok {
		return true
	}
	return strings.HasSuffix(k, "_password") ||
		strings.HasSuffix(k, "_secret") ||
		strings.HasSuffix(k, "_token") ||
		strings.HasSuffix(k, "_apikey") ||
		strings.HasSuffix(k, "_api_key")
}

func isSensitiveQueryKey(key string) bool {
	k := strings.ToLower(strings.TrimSpace(key))
	if k == "" {
		return false
	}
	if isSensitiveAttrKey(k) {
		return true
	}
	for _, needle := range []string{"password", "passwd", "secret", "token", "jwt", "auth", "apikey", "api_key", "cookie", "credential"} {
		if strings.Contains(k, needle) {
			return true
		}
	}
	return false
}

// RedactAttr is a slog.HandlerOptions.ReplaceAttr function that masks sensitive
// credentials/secrets so they can never be written to log files in plaintext.
func RedactAttr(_ []string, a slog.Attr) slog.Attr {
	if isSensitiveAttrKey(a.Key) {
		return slog.String(a.Key, RedactedValue)
	}
	return a
}

// RedactQueryString preserves safe query parameters verbatim while masking values
// of sensitive keys (token, password, access_password, secret, auth, etc.).
func RedactQueryString(rawQuery string) string {
	trimmed := strings.TrimSpace(rawQuery)
	if trimmed == "" {
		return ""
	}
	parts := strings.Split(trimmed, "&")
	changed := false
	for i, part := range parts {
		if part == "" {
			continue
		}
		key, _, _ := strings.Cut(part, "=")
		decodedKey, err := url.QueryUnescape(key)
		if err != nil {
			decodedKey = key
		}
		if isSensitiveQueryKey(decodedKey) {
			changed = true
			parts[i] = key + "=" + RedactedValue
		}
	}
	if !changed {
		return trimmed
	}
	return strings.Join(parts, "&")
}
