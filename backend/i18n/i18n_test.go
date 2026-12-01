package i18n

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestParseAcceptLanguage(t *testing.T) {
	cases := []struct {
		header string
		want   string
	}{
		{"", LangVI},
		{"vi", LangVI},
		{"vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7", LangVI},
		{"en", LangEN},
		{"en-US,en;q=0.9", LangEN},
		{"en-GB,en;q=0.9,vi;q=0.5", LangEN},
		{"fr-FR,en;q=0.8,vi;q=0.9", LangVI},
		{"fr-FR,vi;q=0.4,en-US;q=0.8", LangEN},
		{"fr-FR,de;q=0.9", LangVI},
		{"en;q=0,vi;q=0.5", LangVI},
		{"vi;q=0,en;q=0.5", LangEN},
	}

	for _, tc := range cases {
		if got := ParseAcceptLanguage(tc.header); got != tc.want {
			t.Errorf("ParseAcceptLanguage(%q) = %q, want %q", tc.header, got, tc.want)
		}
	}
}

func TestCatalogKeyParity(t *testing.T) {
	viMap := catalog[LangVI]
	enMap := catalog[LangEN]

	for key, val := range viMap {
		if val == "" {
			t.Errorf("vi catalog key %q has empty value", key)
		}
		if enVal, ok := enMap[key]; !ok || enVal == "" {
			t.Errorf("key %q exists in vi catalog but missing/empty in en catalog", key)
		}
	}
	for key := range enMap {
		if _, ok := viMap[key]; !ok {
			t.Errorf("key %q exists in en catalog but missing in vi catalog", key)
		}
	}
}

func TestMiddlewareAndFromContext(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(Middleware())
	r.GET("/ping", func(c *gin.Context) {
		c.String(http.StatusOK, Translate(c, "msg.auth.register_success"))
	})

	// Default -> vi
	wDefault := httptest.NewRecorder()
	r.ServeHTTP(wDefault, httptest.NewRequest(http.MethodGet, "/ping", nil))
	if wDefault.Header().Get("Content-Language") != LangVI {
		t.Errorf("default Content-Language = %q, want %q", wDefault.Header().Get("Content-Language"), LangVI)
	}
	if wDefault.Body.String() != T(LangVI, "msg.auth.register_success") {
		t.Errorf("default body = %q, want Vietnamese message", wDefault.Body.String())
	}

	// Accept-Language: en -> en
	wEN := httptest.NewRecorder()
	reqEN := httptest.NewRequest(http.MethodGet, "/ping", nil)
	reqEN.Header.Set("Accept-Language", "en-US,en;q=0.9")
	r.ServeHTTP(wEN, reqEN)
	if wEN.Header().Get("Content-Language") != LangEN {
		t.Errorf("en Content-Language = %q, want %q", wEN.Header().Get("Content-Language"), LangEN)
	}
	if wEN.Body.String() != T(LangEN, "msg.auth.register_success") {
		t.Errorf("en body = %q, want English message", wEN.Body.String())
	}
}
