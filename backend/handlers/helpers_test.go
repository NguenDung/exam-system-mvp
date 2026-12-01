package handlers

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"exam-system-mvp/dto"
	"exam-system-mvp/response"

	"github.com/gin-gonic/gin"
)

func TestParseUintParam_RejectsZeroNegativeAndGarbage(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.GET("/items/:id", func(c *gin.Context) {
		id, ok := parseUintParam(c, "id")
		if !ok {
			return
		}
		response.OK(c, gin.H{"id": id})
	})

	cases := []struct {
		path string
		code int
	}{
		{"/items/1", http.StatusOK},
		{"/items/9223372036854775807", http.StatusOK},
		{"/items/0", http.StatusBadRequest},
		{"/items/-1", http.StatusBadRequest},
		{"/items/abc", http.StatusBadRequest},
		{"/items/1.5", http.StatusBadRequest},
		{"/items/9223372036854775808", http.StatusBadRequest},
	}
	for _, tc := range cases {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, tc.path, nil))
		if w.Code != tc.code {
			t.Errorf("%s: want %d, got %d (%s)", tc.path, tc.code, w.Code, w.Body.String())
		}
	}
}

func TestPaginationQuery_EndpointSpecificDefaultsAndBounds(t *testing.T) {
	gin.SetMode(gin.TestMode)

	bind := func(rawQuery string, defaultSize int) (dto.PaginationQuery, int) {
		var got dto.PaginationQuery
		code := http.StatusOK
		r := gin.New()
		r.GET("/list", func(c *gin.Context) {
			var q dto.PaginationQuery
			if err := c.ShouldBindQuery(&q); err != nil {
				response.ValidationError(c, err)
				code = http.StatusBadRequest
				return
			}
			q.Normalize(defaultSize)
			got = q
			c.Status(http.StatusOK)
		})
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/list?"+rawQuery, nil))
		return got, code
	}

	// Omitted params: history/appeals default 10, others default 20 (previously always 20).
	if q, code := bind("", 10); code != http.StatusOK || q.Page != 1 || q.EffectivePageSize() != 10 {
		t.Errorf("default(10): got %+v (page_size=%d) code=%d", q, q.EffectivePageSize(), code)
	}
	if q, code := bind("", 20); code != http.StatusOK || q.Page != 1 || q.EffectivePageSize() != 20 {
		t.Errorf("default(20): got %+v (page_size=%d) code=%d", q, q.EffectivePageSize(), code)
	}
	if q, code := bind("page=3&page_size=50", 10); code != http.StatusOK || q.Page != 3 || q.EffectivePageSize() != 50 {
		t.Errorf("explicit values: got %+v (page_size=%d) code=%d", q, q.EffectivePageSize(), code)
	}
	for _, raw := range []string{"page=0", "page=-1", "page_size=0", "page_size=-1", "page_size=-5", "page_size=101", "page=10001"} {
		if _, code := bind(raw, 10); code != http.StatusBadRequest {
			t.Errorf("%q: want 400, got %d", raw, code)
		}
	}

	// Embedded PaginationQuery (P1-2 & P1-3): must NOT leak "PaginationQuery." or malformed "=1=1".
	r := gin.New()
	r.GET("/dir", func(c *gin.Context) {
		var q dto.DirectoryQuery
		if err := c.ShouldBindQuery(&q); err != nil {
			response.ValidationError(c, err)
			return
		}
		c.Status(http.StatusOK)
	})
	for _, raw := range []string{"page=0", "page_size=-1", "page_size=0"} {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/dir?"+raw, nil))
		if w.Code != http.StatusBadRequest {
			t.Fatalf("/dir?%s: want 400, got %d (%s)", raw, w.Code, w.Body.String())
		}
		body := w.Body.String()
		if strings.Contains(body, "PaginationQuery") {
			t.Errorf("/dir?%s leaked Go struct name PaginationQuery: %s", raw, body)
		}
		if strings.Contains(body, "=1=1") || strings.Contains(body, "eq=-1") {
			t.Errorf("/dir?%s formatted malformed tag detail: %s", raw, body)
		}
	}
}
