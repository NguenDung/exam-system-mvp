package handlers

import (
	"exam-system-mvp/apperror"
	"exam-system-mvp/dto"
	"exam-system-mvp/models"
	"exam-system-mvp/response"
	"exam-system-mvp/service"

	"github.com/gin-gonic/gin"
)

type UserHandler struct {
	userService service.UserService
}

func NewUserHandler(svc service.UserService) *UserHandler {
	return &UserHandler{userService: svc}
}

func toUserProfileResponse(user *models.User) dto.UserProfileResponse {
	createdAt := user.CreatedAt
	return dto.UserProfileResponse{
		ID:                 user.ID,
		FullName:           user.FullName,
		Email:              user.Email,
		Role:               user.Role,
		IsAdmin:            user.IsAdmin,
		MustChangePassword: user.MustChangePassword,
		AuthProvider:       user.AuthProvider,
		AvatarURL:          user.AvatarURL,
		Bio:                user.Bio,
		Department:         user.Department,
		Major:              user.Major,
		Cohort:             user.Cohort,
		StudentCode:        user.StudentCode,
		CreatedAt:          &createdAt,
	}
}

// GetProfile godoc
// @Summary Xem hồ sơ cá nhân hiện tại
// @Tags Profile & Directory
// @Produce json
// @Security BearerAuth
// @Success 200 {object} dto.UserProfileEnvelope
// @Failure 401 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/profile [get]
func (h *UserHandler) GetProfile(c *gin.Context) {
	userIDVal, exists := c.Get("user_id")
	if !exists {
		response.FromError(c, apperror.ErrUnauthorized)
		return
	}
	userID := userIDVal.(uint)

	user, err := h.userService.GetProfile(c.Request.Context(), userID)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.UserProfileEnvelope{
		User: toUserProfileResponse(user),
	})
}

// UpdateProfile godoc
// @Summary Cập nhật hồ sơ cá nhân hoặc đổi mật khẩu
// @Tags Profile & Directory
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param request body dto.UpdateProfileRequest true "Thông tin cập nhật"
// @Success 200 {object} dto.UserProfileEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 413 {object} dto.ErrorResponse
// @Router /api/profile [put]
func (h *UserHandler) UpdateProfile(c *gin.Context) {
	userIDVal, exists := c.Get("user_id")
	if !exists {
		response.FromError(c, apperror.ErrUnauthorized)
		return
	}
	userID := userIDVal.(uint)

	var req dto.UpdateProfileRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	user, err := h.userService.UpdateProfile(c.Request.Context(), userID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.UserProfileEnvelope{
		Message: response.T(c, "msg.user.profile_updated"),
		User:    toUserProfileResponse(user),
	})
}

// RevokeSessions godoc
// @Summary Đăng xuất tài khoản khỏi toàn bộ thiết bị
// @Tags Profile & Directory
// @Produce json
// @Security BearerAuth
// @Success 200 {object} dto.MessageResponse
// @Failure 401 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/profile/revoke-sessions [post]
func (h *UserHandler) RevokeSessions(c *gin.Context) {
	userIDVal, exists := c.Get("user_id")
	if !exists {
		response.FromError(c, apperror.ErrUnauthorized)
		return
	}
	userID := userIDVal.(uint)

	if err := h.userService.RevokeAllSessions(c.Request.Context(), userID); err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.MessageResponse{
		Message: response.T(c, "msg.user.sessions_revoked"),
	})
}

// GetDirectory godoc
// @Summary Tra cứu danh bạ người dùng toàn hệ thống (có phân trang)
// @Tags Profile & Directory
// @Produce json
// @Security BearerAuth
// @Param page query int false "Trang (mặc định 1)"
// @Param page_size query int false "Số dòng mỗi trang (mặc định 20, tối đa 100)"
// @Param q query string false "Từ khóa tìm kiếm (tên, email, mã SV)"
// @Param role query string false "Lọc vai trò (teacher | student)"
// @Param department query string false "Lọc theo khoa/bộ môn"
// @Param major query string false "Lọc theo chuyên ngành"
// @Param cohort query string false "Lọc theo khóa (VD: K68)"
// @Success 200 {object} dto.DirectoryResponse
// @Failure 400 {object} dto.ErrorResponse
// @Failure 500 {object} dto.ErrorResponse
// @Router /api/users/directory [get]
func (h *UserHandler) GetDirectory(c *gin.Context) {
	var query dto.DirectoryQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		response.ValidationError(c, err)
		return
	}
	query.Normalize(20)

	users, total, err := h.userService.GetDirectory(c.Request.Context(), query)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.DirectoryResponse{
		Users:      users,
		Pagination: dto.NewPaginationMeta(query.Page, query.EffectivePageSize(), total),
	})
}

// TeacherUpdateUserRole godoc
// @Summary Giảng viên chuyển đổi vai trò người dùng
// @Tags Teacher Users
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID người dùng"
// @Param request body dto.UpdateUserRoleRequest true "Vai trò mới"
// @Success 200 {object} dto.UserRoleUpdatedResponse
// @Failure 400 {object} dto.ErrorResponse
// @Failure 403 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/teacher/users/{id}/role [patch]
func (h *UserHandler) TeacherUpdateUserRole(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)
	isAdmin := c.GetBool("is_admin")

	targetID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req dto.UpdateUserRoleRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	user, err := h.userService.UpdateUserRole(c.Request.Context(), teacherID, isAdmin, targetID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.UserRoleUpdatedResponse{
		Message: response.T(c, "msg.user.role_updated"),
		User: dto.UserSummaryResponse{
			ID:       user.ID,
			FullName: user.FullName,
			Email:    user.Email,
			Role:     user.Role,
			IsAdmin:  user.IsAdmin,
		},
	})
}
