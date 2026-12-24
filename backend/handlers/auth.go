package handlers

import (
	"exam-system-mvp/dto"
	"exam-system-mvp/logger"
	"exam-system-mvp/response"
	"exam-system-mvp/service"

	"github.com/gin-gonic/gin"
)

type AuthHandler struct {
	authService service.AuthService
	v2          *AuthV2Handler
}

func NewAuthHandler(authService service.AuthService) *AuthHandler {
	return &AuthHandler{authService: authService}
}

// SetV2Handler attaches AuthV2Handler so Login automatically issues rotating HttpOnly refresh cookies.
func (h *AuthHandler) SetV2Handler(v2 *AuthV2Handler) {
	h.v2 = v2
}

// Register godoc
// @Summary Đăng ký tài khoản sinh viên
// @Tags Auth
// @Accept json
// @Produce json
// @Param request body dto.RegisterRequest true "Thông tin đăng ký"
// @Success 201 {object} dto.RegisterResponse
// @Failure 400 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/auth/register [post]
func (h *AuthHandler) Register(c *gin.Context) {
	var req dto.RegisterRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	res, err := h.authService.Register(c.Request.Context(), req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	c.Set("user_id", res.User.ID)
	c.Set("email", res.User.Email)
	c.Set("role", res.User.Role)
	c.Request = c.Request.WithContext(logger.WithActor(c.Request.Context(), logger.Actor{
		UserID: res.User.ID,
		Email:  res.User.Email,
		Role:   res.User.Role,
	}))

	res.Message = response.T(c, "msg.auth.register_success")
	response.Created(c, res)
}

// Login godoc
// @Summary Đăng nhập hệ thống và nhận JWT token
// @Tags Auth
// @Accept json
// @Produce json
// @Param request body dto.LoginRequest true "Thông tin đăng nhập"
// @Success 200 {object} dto.LoginResponse
// @Failure 400 {object} dto.ErrorResponse
// @Failure 401 {object} dto.ErrorResponse
// @Failure 429 {object} dto.ErrorResponse
// @Router /api/auth/login [post]
func (h *AuthHandler) Login(c *gin.Context) {
	var req dto.LoginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	res, err := h.authService.Login(c.Request.Context(), req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	if h.v2 != nil && res.SessionID != "" {
		_ = h.v2.IssueRefreshCookie(c, res.User.ID, res.SessionID)
	}

	c.Set("user_id", res.User.ID)
	c.Set("email", res.User.Email)
	c.Set("role", res.User.Role)
	c.Set("session_id", logger.SessionPrefix(res.SessionID))
	c.Request = c.Request.WithContext(logger.WithActor(c.Request.Context(), logger.Actor{
		UserID:        res.User.ID,
		Email:         res.User.Email,
		Role:          res.User.Role,
		SessionPrefix: res.SessionID,
	}))

	response.OK(c, res)
}
