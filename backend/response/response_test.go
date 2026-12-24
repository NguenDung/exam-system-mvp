package response

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"exam-system-mvp/apperror"
	"exam-system-mvp/i18n"

	"github.com/gin-gonic/gin"
)

func TestResponseHelpers_StandardizedPayloads(t *testing.T) {
	gin.SetMode(gin.TestMode)

	r := gin.New()
	r.Use(func(c *gin.Context) {
		c.Set("request_id", "req-test-1")
		c.Next()
	})

	r.GET("/msg", func(c *gin.Context) {
		Message(c, "Done")
	})
	r.GET("/not-found", func(c *gin.Context) {
		NotFound(c, "Resource not found")
	})

	var recordedErr error
	r.GET("/internal", func(c *gin.Context) {
		InternalError(c, errors.New("connection refused"), "Failed to process")
		if len(c.Errors) > 0 {
			recordedErr = c.Errors.Last().Err
		}
	})

	// 1. Message helper
	wMsg := httptest.NewRecorder()
	r.ServeHTTP(wMsg, httptest.NewRequest(http.MethodGet, "/msg", nil))
	if wMsg.Code != http.StatusOK {
		t.Fatalf("GET /msg: want 200, got %d", wMsg.Code)
	}
	var msgResp MessageResponse
	if err := json.Unmarshal(wMsg.Body.Bytes(), &msgResp); err != nil {
		t.Fatalf("unmarshal message: %v", err)
	}
	if msgResp.Message != "Done" {
		t.Errorf("message = %q, want %q", msgResp.Message, "Done")
	}

	// 2. NotFound helper
	wNF := httptest.NewRecorder()
	r.ServeHTTP(wNF, httptest.NewRequest(http.MethodGet, "/not-found", nil))
	if wNF.Code != http.StatusNotFound {
		t.Fatalf("GET /not-found: want 404, got %d", wNF.Code)
	}
	var nfResp ErrorResponse
	if err := json.Unmarshal(wNF.Body.Bytes(), &nfResp); err != nil {
		t.Fatalf("unmarshal 404: %v", err)
	}
	if nfResp.Status != http.StatusNotFound || nfResp.Error != "Resource not found" || nfResp.RequestID != "req-test-1" || nfResp.TraceID != "req-test-1" {
		t.Errorf("unexpected 404 ErrorResponse: %+v", nfResp)
	}

	// 3. InternalError helper records underlying error without leaking it to client
	wErr := httptest.NewRecorder()
	r.ServeHTTP(wErr, httptest.NewRequest(http.MethodGet, "/internal", nil))
	if wErr.Code != http.StatusInternalServerError {
		t.Fatalf("GET /internal: want 500, got %d", wErr.Code)
	}
	var errResp ErrorResponse
	if err := json.Unmarshal(wErr.Body.Bytes(), &errResp); err != nil {
		t.Fatalf("unmarshal 500: %v", err)
	}
	if errResp.Status != http.StatusInternalServerError || errResp.Error != "Failed to process" || errResp.RequestID != "req-test-1" {
		t.Errorf("unexpected 500 ErrorResponse: %+v", errResp)
	}
	if recordedErr == nil || recordedErr.Error() != "connection refused" {
		t.Errorf("expected underlying error attached to gin.Context, got %v", recordedErr)
	}
}

func TestValidationError_FormatsFieldDetailsAndMaxBytes413(t *testing.T) {
	gin.SetMode(gin.TestMode)

	type samplePayload struct {
		Role string `json:"role" binding:"required,oneof=teacher student"`
	}

	r := gin.New()
	r.Use(func(c *gin.Context) {
		c.Set("request_id", "req-val-1")
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 64)
		c.Next()
	})
	r.POST("/validate", func(c *gin.Context) {
		var req samplePayload
		if err := c.ShouldBindJSON(&req); err != nil {
			ValidationError(c, err)
			return
		}
		OK(c, req)
	})

	// 1. Default Accept-Language (vi) empty body -> 400 with Vietnamese message
	wEmptyVI := httptest.NewRecorder()
	r.ServeHTTP(wEmptyVI, httptest.NewRequest(http.MethodPost, "/validate", nil))
	if wEmptyVI.Code != http.StatusBadRequest {
		t.Fatalf("empty body vi: want 400, got %d", wEmptyVI.Code)
	}
	var emptyVI ErrorResponse
	if err := json.Unmarshal(wEmptyVI.Body.Bytes(), &emptyVI); err != nil {
		t.Fatalf("unmarshal vi: %v", err)
	}
	if emptyVI.Code != apperror.ErrInvalidPayload.Code || emptyVI.Error != i18n.T(i18n.LangVI, "err.invalid_payload") {
		t.Errorf("unexpected vi empty body response: %+v", emptyVI)
	}

	// 2. Accept-Language: en empty body -> 400 with English message
	reqEmptyEN := httptest.NewRequest(http.MethodPost, "/validate", nil)
	reqEmptyEN.Header.Set("Accept-Language", "en")
	wEmptyEN := httptest.NewRecorder()
	r.ServeHTTP(wEmptyEN, reqEmptyEN)
	var emptyEN ErrorResponse
	if err := json.Unmarshal(wEmptyEN.Body.Bytes(), &emptyEN); err != nil {
		t.Fatalf("unmarshal en: %v", err)
	}
	if emptyEN.Error != i18n.T(i18n.LangEN, "err.invalid_payload") {
		t.Errorf("en empty body error = %q, want %q", emptyEN.Error, i18n.T(i18n.LangEN, "err.invalid_payload"))
	}

	// 3. Oversized valid JSON payload -> 413 Payload Too Large
	bigBody := []byte(`{"role":"` + strings.Repeat("a", 128) + `"}`)
	reqBig := httptest.NewRequest(http.MethodPost, "/validate", bytes.NewReader(bigBody))
	reqBig.Header.Set("Content-Type", "application/json")
	reqBig.Header.Set("Accept-Language", "en")
	wBig := httptest.NewRecorder()
	r.ServeHTTP(wBig, reqBig)
	if wBig.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("oversized body: want 413, got %d (%s)", wBig.Code, wBig.Body.String())
	}
	var bigResp ErrorResponse
	if err := json.Unmarshal(wBig.Body.Bytes(), &bigResp); err != nil {
		t.Fatalf("unmarshal 413: %v", err)
	}
	if bigResp.Code != apperror.ErrPayloadTooLarge.Code || bigResp.RequestID != "req-val-1" || bigResp.TraceID != "req-val-1" {
		t.Errorf("unexpected 413 response: %+v", bigResp)
	}
}

func TestFromError_DistinguishesClientAndInternalErrors_WithI18n(t *testing.T) {
	gin.SetMode(gin.TestMode)

	var lastCtxErr error
	r := gin.New()
	r.Use(i18n.Middleware())
	r.Use(func(c *gin.Context) {
		c.Set("request_id", "req-err-1")
		c.Next()
	})
	r.GET("/forbidden", func(c *gin.Context) {
		FromError(c, apperror.ErrPermissionDenied)
	})
	r.GET("/db-fail", func(c *gin.Context) {
		FromError(c, apperror.ErrDatabase.Wrap(errors.New("ERROR: relation exams does not exist")))
		if len(c.Errors) > 0 {
			lastCtxErr = c.Errors.Last().Err
		}
	})
	r.GET("/raw-fail", func(c *gin.Context) {
		FromError(c, errors.New("secret postgres password=1234"))
	})

	// 1. Client error in VI (default) vs EN
	wVI := httptest.NewRecorder()
	r.ServeHTTP(wVI, httptest.NewRequest(http.MethodGet, "/forbidden", nil))
	if wVI.Code != http.StatusForbidden {
		t.Fatalf("want 403, got %d", wVI.Code)
	}
	var respVI ErrorResponse
	_ = json.Unmarshal(wVI.Body.Bytes(), &respVI)
	if respVI.Code != "PERMISSION_DENIED" || respVI.Error != i18n.T(i18n.LangVI, "err.permission_denied") {
		t.Errorf("unexpected VI forbidden response: %+v", respVI)
	}

	reqEN := httptest.NewRequest(http.MethodGet, "/forbidden", nil)
	reqEN.Header.Set("Accept-Language", "en-US")
	wEN := httptest.NewRecorder()
	r.ServeHTTP(wEN, reqEN)
	var respEN ErrorResponse
	_ = json.Unmarshal(wEN.Body.Bytes(), &respEN)
	if respEN.Error != i18n.T(i18n.LangEN, "err.permission_denied") {
		t.Errorf("unexpected EN forbidden response: %+v", respEN)
	}

	// 2. Internal catalog error: logs full cause, hides DB details from client
	wDB := httptest.NewRecorder()
	r.ServeHTTP(wDB, httptest.NewRequest(http.MethodGet, "/db-fail", nil))
	if wDB.Code != http.StatusInternalServerError {
		t.Fatalf("want 500, got %d", wDB.Code)
	}
	var respDB ErrorResponse
	_ = json.Unmarshal(wDB.Body.Bytes(), &respDB)
	if respDB.Code != "DATABASE_ERROR" || strings.Contains(respDB.Error, "relation exams") || respDB.TraceID != "req-err-1" {
		t.Errorf("unexpected DB error response: %+v", respDB)
	}
	if lastCtxErr == nil || !strings.Contains(lastCtxErr.Error(), "relation exams") {
		t.Errorf("expected full DB error logged to gin.Context, got %v", lastCtxErr)
	}

	// 3. Raw unexpected error: never leaked
	wRaw := httptest.NewRecorder()
	r.ServeHTTP(wRaw, httptest.NewRequest(http.MethodGet, "/raw-fail", nil))
	if wRaw.Code != http.StatusInternalServerError {
		t.Fatalf("want 500, got %d", wRaw.Code)
	}
	if strings.Contains(wRaw.Body.String(), "password=1234") {
		t.Fatalf("raw internal error leaked to client: %s", wRaw.Body.String())
	}
}

func TestSuccessAndRedirectResponseCodes(t *testing.T) {
	gin.SetMode(gin.TestMode)

	r := gin.New()
	r.Use(func(c *gin.Context) {
		c.Set("request_id", "req-2xx-3xx")
		c.Next()
	})
	r.GET("/ok", func(c *gin.Context) {
		OK(c, gin.H{"item": "exam"})
	})
	r.GET("/health-like", func(c *gin.Context) {
		OK(c, gin.H{"status": "ok", "service": "exam-system-mvp"})
	})
	r.POST("/created", func(c *gin.Context) {
		Created(c, gin.H{"id": 99})
	})
	r.GET("/redirect", func(c *gin.Context) {
		Redirect(c, http.StatusFound, "/swagger/index.html")
	})
	r.GET("/cached", func(c *gin.Context) {
		NotModified(c)
	})

	// 1. 200 OK includes SUCCESS_OK, status=200, request_id, trace_id
	wOK := httptest.NewRecorder()
	r.ServeHTTP(wOK, httptest.NewRequest(http.MethodGet, "/ok", nil))
	if wOK.Code != http.StatusOK || wOK.Header().Get(ResponseCodeHeader) != CodeOK {
		t.Fatalf("GET /ok: status=%d header=%q", wOK.Code, wOK.Header().Get(ResponseCodeHeader))
	}
	var okBody map[string]interface{}
	_ = json.Unmarshal(wOK.Body.Bytes(), &okBody)
	if okBody["code"] != CodeOK || okBody["status"] != float64(200) || okBody["item"] != "exam" || okBody["trace_id"] != "req-2xx-3xx" {
		t.Fatalf("unexpected 200 enriched payload: %+v", okBody)
	}

	// 2. Domain string "status" is preserved while injecting http_status=200 & code=SUCCESS_OK
	wHealth := httptest.NewRecorder()
	r.ServeHTTP(wHealth, httptest.NewRequest(http.MethodGet, "/health-like", nil))
	var healthBody map[string]interface{}
	_ = json.Unmarshal(wHealth.Body.Bytes(), &healthBody)
	if healthBody["status"] != "ok" || healthBody["http_status"] != float64(200) || healthBody["code"] != CodeOK {
		t.Fatalf("expected domain status preserved: %+v", healthBody)
	}

	// 3. 201 Created includes SUCCESS_CREATED
	wCreated := httptest.NewRecorder()
	r.ServeHTTP(wCreated, httptest.NewRequest(http.MethodPost, "/created", nil))
	var createdBody map[string]interface{}
	_ = json.Unmarshal(wCreated.Body.Bytes(), &createdBody)
	if wCreated.Code != http.StatusCreated || createdBody["code"] != CodeCreated || createdBody["status"] != float64(201) {
		t.Fatalf("unexpected 201 payload: %+v", createdBody)
	}

	// 4. 302 Redirect sets REDIRECT_FOUND header + Location
	wRedir := httptest.NewRecorder()
	r.ServeHTTP(wRedir, httptest.NewRequest(http.MethodGet, "/redirect", nil))
	if wRedir.Code != http.StatusFound || wRedir.Header().Get(ResponseCodeHeader) != CodeFound || wRedir.Header().Get("Location") != "/swagger/index.html" {
		t.Fatalf("unexpected 302 redirect: code=%d hdr=%q loc=%q", wRedir.Code, wRedir.Header().Get(ResponseCodeHeader), wRedir.Header().Get("Location"))
	}

	// 5. 304 Not Modified sets REDIRECT_NOT_MODIFIED
	wCache := httptest.NewRecorder()
	r.ServeHTTP(wCache, httptest.NewRequest(http.MethodGet, "/cached", nil))
	if wCache.Code != http.StatusNotModified || wCache.Header().Get(ResponseCodeHeader) != CodeNotModified {
		t.Fatalf("unexpected 304 response: code=%d hdr=%q", wCache.Code, wCache.Header().Get(ResponseCodeHeader))
	}
}
