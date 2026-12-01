// Package i18n provides lightweight English/Vietnamese localization driven by the
// HTTP Accept-Language header, defaulting to Vietnamese ("vi").
package i18n

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
)

const (
	LangVI      = "vi"
	LangEN      = "en"
	DefaultLang = LangVI
	ContextKey  = "lang"
)

// ParseAcceptLanguage resolves an HTTP Accept-Language header into "vi" or "en".
// It respects quality weights (q=...) and falls back to DefaultLang ("vi").
func ParseAcceptLanguage(header string) string {
	header = strings.TrimSpace(header)
	if header == "" {
		return DefaultLang
	}

	bestLang := ""
	bestQ := -1.0

	for _, part := range strings.Split(header, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}

		segments := strings.Split(part, ";")
		tag := strings.ToLower(strings.TrimSpace(segments[0]))
		q := 1.0
		for _, param := range segments[1:] {
			param = strings.TrimSpace(param)
			if strings.HasPrefix(strings.ToLower(param), "q=") {
				if parsed, err := strconv.ParseFloat(strings.TrimSpace(param[2:]), 64); err == nil {
					q = parsed
				}
			}
		}
		if q <= 0 {
			continue
		}

		var candidate string
		switch {
		case tag == LangVI || strings.HasPrefix(tag, LangVI+"-"):
			candidate = LangVI
		case tag == LangEN || strings.HasPrefix(tag, LangEN+"-"):
			candidate = LangEN
		default:
			continue
		}

		if q > bestQ {
			bestQ = q
			bestLang = candidate
		}
	}

	if bestLang == "" {
		return DefaultLang
	}
	return bestLang
}

// Middleware resolves the request language from Accept-Language, stores it in the
// Gin context, and exposes Content-Language on the response.
func Middleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		lang := ParseAcceptLanguage(c.GetHeader("Accept-Language"))
		c.Set(ContextKey, lang)
		c.Header("Content-Language", lang)
		c.Next()
	}
}

// FromContext returns the active language for the current request, falling back
// to parsing Accept-Language directly when the middleware is not mounted.
func FromContext(c *gin.Context) string {
	if c == nil {
		return DefaultLang
	}
	if val, ok := c.Get(ContextKey); ok {
		if lang, ok := val.(string); ok && (lang == LangVI || lang == LangEN) {
			return lang
		}
	}
	if c.Request != nil {
		return ParseAcceptLanguage(c.GetHeader("Accept-Language"))
	}
	return DefaultLang
}

// T translates key for lang (with fallback to DefaultLang, then LangEN, then key).
func T(lang, key string, args ...any) string {
	if lang != LangVI && lang != LangEN {
		lang = DefaultLang
	}

	tmpl, ok := catalog[lang][key]
	if !ok {
		if fallback, exists := catalog[DefaultLang][key]; exists {
			tmpl = fallback
		} else if fallbackEN, exists := catalog[LangEN][key]; exists {
			tmpl = fallbackEN
		} else {
			return key
		}
	}

	if len(args) > 0 {
		return fmt.Sprintf(tmpl, args...)
	}
	return tmpl
}

// Translate translates key using the language attached to the Gin context.
func Translate(c *gin.Context, key string, args ...any) string {
	return T(FromContext(c), key, args...)
}
