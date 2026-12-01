package response

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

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
	if nfResp.Status != http.StatusNotFound || nfResp.Error != "Resource not found" || nfResp.RequestID != "req-test-1" {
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

func TestValidationError_FormatsFieldDetails(t *testing.T) {
	gin.SetMode(gin.TestMode)

	type samplePayload struct {
		Role string `json:"role" binding:"required,oneof=teacher student"`
	}

	r := gin.New()
	r.POST("/validate", func(c *gin.Context) {
		var req samplePayload
		if err := c.ShouldBindJSON(&req); err != nil {
			ValidationError(c, err)
			return
		}
		OK(c, req)
	})

	req := httptest.NewRequest(http.MethodPost, "/validate", nil)
	wEmpty := httptest.NewRecorder()
	r.ServeHTTP(wEmpty, req)
	if wEmpty.Code != http.StatusBadRequest {
		t.Fatalf("empty body: want 400, got %d", wEmpty.Code)
	}

	var emptyResp ErrorResponse
	if err := json.Unmarshal(wEmpty.Body.Bytes(), &emptyResp); err != nil {
		t.Fatalf("unmarshal validation error: %v", err)
	}
	if emptyResp.Error != "Invalid request payload" {
		t.Errorf("empty body error = %q, want %q", emptyResp.Error, "Invalid request payload")
	}
}
