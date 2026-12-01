package handlers

import (
	"errors"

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
		ID:          user.ID,
		FullName:    user.FullName,
		Email:       user.Email,
		Role:        user.Role,
		AvatarURL:   user.AvatarURL,
		Bio:         user.Bio,
		Department:  user.Department,
		StudentCode: user.StudentCode,
		CreatedAt:   &createdAt,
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
		response.Unauthorized(c, "Unauthorized")
		return
	}
	userID := userIDVal.(uint)

	user, err := h.userService.GetProfile(userID)
	if err != nil {
		if errors.Is(err, service.ErrUserNotFound) {
			response.NotFound(c, err.Error())
			return
		}
		response.InternalError(c, err, "Failed to load user profile")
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
// @Router /api/profile [put]
func (h *UserHandler) UpdateProfile(c *gin.Context) {
	userIDVal, exists := c.Get("user_id")
	if !exists {
		response.Unauthorized(c, "Unauthorized")
		return
	}
	userID := userIDVal.(uint)

	var req dto.UpdateProfileRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	user, err := h.userService.UpdateProfile(userID, req)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrUserNotFound):
			response.NotFound(c, err.Error())
		case errors.Is(err, service.ErrEmptyFullName), errors.Is(err, service.ErrInvalidPassword):
			response.BadRequest(c, err.Error())
		default:
			response.InternalError(c, err, "Failed to update profile")
		}
		return
	}

	response.OK(c, dto.UserProfileEnvelope{
		Message: "Profile updated successfully",
		User:    toUserProfileResponse(user),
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

	users, total, err := h.userService.GetDirectory(query)
	if err != nil {
		response.InternalError(c, err, "Failed to fetch directory")
		return
	}

	response.OK(c, dto.DirectoryResponse{
		Users:      users,
		Pagination: dto.NewPaginationMeta(query.Page, query.PageSize, total),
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

	targetID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req dto.UpdateUserRoleRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	user, err := h.userService.UpdateUserRole(teacherID, targetID, req)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrCannotChangeOwnRole), errors.Is(err, service.ErrInvalidRole):
			response.BadRequest(c, err.Error())
		case errors.Is(err, service.ErrCannotDemotePrimaryTeacher):
			response.Forbidden(c, err.Error())
		case errors.Is(err, service.ErrTeacherHasOwnedResources):
			response.Conflict(c, err.Error())
		case errors.Is(err, service.ErrUserNotFound):
			response.NotFound(c, err.Error())
		default:
			response.InternalError(c, err, "Failed to update user role")
		}
		return
	}

	response.OK(c, dto.UserRoleUpdatedResponse{
		Message: "User role updated successfully",
		User: dto.UserSummaryResponse{
			ID:       user.ID,
			FullName: user.FullName,
			Email:    user.Email,
			Role:     user.Role,
		},
	})
}
