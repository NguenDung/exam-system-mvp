package handlers

import (
	"exam-system-mvp/apperror"
	"exam-system-mvp/dto"
	"exam-system-mvp/response"
	"exam-system-mvp/service"

	"github.com/gin-gonic/gin"
)

type NotificationHandler struct {
	service service.NotificationService
}

func NewNotificationHandler(svc service.NotificationService) *NotificationHandler {
	return &NotificationHandler{service: svc}
}

// GetNotifications godoc
// @Summary Lấy danh sách thông báo và số lượng chưa đọc (hỗ trợ phân trang offset & keyset cursor)
// @Tags Notifications
// @Produce json
// @Security BearerAuth
// @Param page query int false "Trang (mặc định 1, bỏ qua khi truyền cursor)"
// @Param page_size query int false "Số dòng mỗi trang (mặc định 20, tối đa 100)"
// @Param cursor query string false "Keyset cursor từ pagination.next_cursor để tải trang kế tiếp O(log N)"
// @Success 200 {object} dto.NotificationListResponse
// @Failure 400 {object} dto.ErrorResponse
// @Failure 401 {object} dto.ErrorResponse
// @Router /api/notifications [get]
func (h *NotificationHandler) GetNotifications(c *gin.Context) {
	userIDVal, exists := c.Get("user_id")
	if !exists {
		response.FromError(c, apperror.ErrUnauthorized)
		return
	}
	userID := userIDVal.(uint)

	var query dto.PaginationQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		response.ValidationError(c, err)
		return
	}
	query.Normalize(20)

	res, err := h.service.GetNotifications(c.Request.Context(), userID, query)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, res)
}

// MarkNotificationAsRead godoc
// @Summary Đánh dấu một thông báo là đã đọc
// @Tags Notifications
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID thông báo"
// @Success 200 {object} dto.MessageResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/notifications/{id}/read [patch]
func (h *NotificationHandler) MarkNotificationAsRead(c *gin.Context) {
	userIDVal, exists := c.Get("user_id")
	if !exists {
		response.FromError(c, apperror.ErrUnauthorized)
		return
	}
	userID := userIDVal.(uint)

	notifID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	if err := h.service.MarkAsRead(c.Request.Context(), notifID, userID); err != nil {
		response.FromError(c, err)
		return
	}

	response.MessageKey(c, "msg.notification.marked_read")
}

// MarkAllNotificationsAsRead godoc
// @Summary Đánh dấu toàn bộ thông báo là đã đọc
// @Tags Notifications
// @Produce json
// @Security BearerAuth
// @Success 200 {object} dto.MessageResponse
// @Router /api/notifications/read-all [patch]
func (h *NotificationHandler) MarkAllNotificationsAsRead(c *gin.Context) {
	userIDVal, exists := c.Get("user_id")
	if !exists {
		response.FromError(c, apperror.ErrUnauthorized)
		return
	}
	userID := userIDVal.(uint)

	if err := h.service.MarkAllAsRead(c.Request.Context(), userID); err != nil {
		response.FromError(c, err)
		return
	}

	response.MessageKey(c, "msg.notification.all_marked_read")
}

// DeleteNotification godoc
// @Summary Xóa một thông báo
// @Tags Notifications
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID thông báo"
// @Success 200 {object} dto.MessageResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/notifications/{id} [delete]
func (h *NotificationHandler) DeleteNotification(c *gin.Context) {
	userIDVal, exists := c.Get("user_id")
	if !exists {
		response.FromError(c, apperror.ErrUnauthorized)
		return
	}
	userID := userIDVal.(uint)

	notifID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	if err := h.service.DeleteNotification(c.Request.Context(), notifID, userID); err != nil {
		response.FromError(c, err)
		return
	}

	response.MessageKey(c, "msg.notification.deleted")
}

// ClearReadNotifications godoc
// @Summary Xóa toàn bộ thông báo đã đọc
// @Tags Notifications
// @Produce json
// @Security BearerAuth
// @Success 200 {object} dto.MessageResponse
// @Router /api/notifications/clear-read [delete]
func (h *NotificationHandler) ClearReadNotifications(c *gin.Context) {
	userIDVal, exists := c.Get("user_id")
	if !exists {
		response.FromError(c, apperror.ErrUnauthorized)
		return
	}
	userID := userIDVal.(uint)

	if err := h.service.ClearReadNotifications(c.Request.Context(), userID); err != nil {
		response.FromError(c, err)
		return
	}

	response.MessageKey(c, "msg.notification.cleared_read")
}
