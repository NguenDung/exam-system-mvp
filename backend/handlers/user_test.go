package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"exam-system-mvp/dto"
	"exam-system-mvp/models"
	"exam-system-mvp/response"
	"exam-system-mvp/service"
	"exam-system-mvp/sse"

	"github.com/gin-gonic/gin"
)

type stubUserService struct {
	getProfileFn func(ctx context.Context, userID uint) (*models.User, error)
}

func (s *stubUserService) GetProfile(ctx context.Context, userID uint) (*models.User, error) {
	return s.getProfileFn(ctx, userID)
}

func (s *stubUserService) UpdateProfile(ctx context.Context, userID uint, req dto.UpdateProfileRequest) (*models.User, error) {
	return nil, nil
}

func (s *stubUserService) RevokeAllSessions(ctx context.Context, userID uint) error {
	return nil
}

func (s *stubUserService) GetDirectory(ctx context.Context, query dto.DirectoryQuery) ([]dto.UserDirectoryItem, int64, error) {
	return nil, 0, nil
}

func (s *stubUserService) UpdateUserRole(ctx context.Context, actorID uint, actorIsAdmin bool, targetID uint, req dto.UpdateUserRoleRequest) (*models.User, error) {
	return nil, nil
}

func (s *stubUserService) SetSessionDisconnector(d sse.Disconnector) {}

func TestUserHandler_GetProfile_DistinguishesNotFoundFromDBError(t *testing.T) {
	gin.SetMode(gin.TestMode)

	newRouter := func(errToReturn error) *gin.Engine {
		h := NewUserHandler(&stubUserService{
			getProfileFn: func(ctx context.Context, userID uint) (*models.User, error) {
				return nil, errToReturn
			},
		})
		r := gin.New()
		r.Use(func(c *gin.Context) {
			c.Set("user_id", uint(7))
			c.Next()
		})
		r.GET("/api/profile", h.GetProfile)
		return r
	}

	// Case 1: ErrUserNotFound -> 404
	w404 := httptest.NewRecorder()
	newRouter(service.ErrUserNotFound).ServeHTTP(w404, httptest.NewRequest(http.MethodGet, "/api/profile", nil))
	if w404.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for ErrUserNotFound, got %d", w404.Code)
	}

	// Case 2: Unexpected DB/network error -> 500 (must NOT be disguised as 404 User not found)
	w500 := httptest.NewRecorder()
	newRouter(errors.New("dial tcp: database connection refused")).ServeHTTP(w500, httptest.NewRequest(http.MethodGet, "/api/profile", nil))
	if w500.Code != http.StatusInternalServerError {
		t.Fatalf("expected 500 for DB error, got %d (%s)", w500.Code, w500.Body.String())
	}
	var resp response.ErrorResponse
	if err := json.Unmarshal(w500.Body.Bytes(), &resp); err != nil {
		t.Fatalf("unmarshal 500 response: %v", err)
	}
	if resp.Code != "INTERNAL_ERROR" {
		t.Errorf("expected code INTERNAL_ERROR, got %q", resp.Code)
	}
	if resp.Error == "" || resp.Error == "dial tcp: database connection refused" {
		t.Errorf("expected generic 500 error message without leaking DB error, got %q", resp.Error)
	}
}
