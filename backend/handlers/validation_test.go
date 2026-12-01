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

func TestUserHandler_GetDirectory_ValidatesQueryDTO(t *testing.T) {
	gin.SetMode(gin.TestMode)

	h := NewUserHandler(&stubUserService{})
	r := gin.New()
	r.GET("/api/users/directory", h.GetDirectory)

	// Invalid role query param -> 400
	wBad := httptest.NewRecorder()
	r.ServeHTTP(wBad, httptest.NewRequest(http.MethodGet, "/api/users/directory?role=admin", nil))
	if wBad.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid role query, got %d (%s)", wBad.Code, wBad.Body.String())
	}

	// Valid query params -> 200
	wOK := httptest.NewRecorder()
	r.ServeHTTP(wOK, httptest.NewRequest(http.MethodGet, "/api/users/directory?q=nguyen&role=student", nil))
	if wOK.Code != http.StatusOK {
		t.Fatalf("expected 200 for valid query, got %d (%s)", wOK.Code, wOK.Body.String())
	}
}

func TestBindOptionalJSON_HandlesEmptyAndRejectsMalformed(t *testing.T) {
	gin.SetMode(gin.TestMode)

	r := gin.New()
	r.POST("/start", func(c *gin.Context) {
		var req dto.StartExamRequest
		if !bindOptionalJSON(c, &req) {
			return
		}
		response.OK(c, req)
	})

	// 1. Empty body -> 200
	wEmpty := httptest.NewRecorder()
	r.ServeHTTP(wEmpty, httptest.NewRequest(http.MethodPost, "/start", nil))
	if wEmpty.Code != http.StatusOK {
		t.Fatalf("empty body: want 200, got %d", wEmpty.Code)
	}

	// 2. Valid JSON -> 200
	wValid := httptest.NewRecorder()
	reqValid := httptest.NewRequest(http.MethodPost, "/start", strings.NewReader(`{"confirmed":true}`))
	reqValid.Header.Set("Content-Type", "application/json")
	r.ServeHTTP(wValid, reqValid)
	if wValid.Code != http.StatusOK {
		t.Fatalf("valid json: want 200, got %d", wValid.Code)
	}

	// 3. Malformed JSON -> 400
	wMalformed := httptest.NewRecorder()
	reqMalformed := httptest.NewRequest(http.MethodPost, "/start", strings.NewReader(`{"confirmed":`))
	reqMalformed.Header.Set("Content-Type", "application/json")
	r.ServeHTTP(wMalformed, reqMalformed)
	if wMalformed.Code != http.StatusBadRequest {
		t.Fatalf("malformed json: want 400, got %d", wMalformed.Code)
	}

	// 4. Wrong field type -> 400
	wWrongType := httptest.NewRecorder()
	reqWrongType := httptest.NewRequest(http.MethodPost, "/start", strings.NewReader(`{"confirmed":"yes"}`))
	reqWrongType.Header.Set("Content-Type", "application/json")
	r.ServeHTTP(wWrongType, reqWrongType)
	if wWrongType.Code != http.StatusBadRequest {
		t.Fatalf("wrong field type: want 400, got %d", wWrongType.Code)
	}
}
