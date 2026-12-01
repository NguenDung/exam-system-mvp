package handlers

import (
	"errors"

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
// @Summary Lấy danh sách thông báo và số lượng chưa đọc (có phân trang)
// @Tags Notifications
// @Produce json
// @Security BearerAuth
// @Param page query int false "Trang (mặc định 1)"
// @Param page_size query int false "Số dòng mỗi trang (mặc định 20, tối đa 100)"
// @Success 200 {object} dto.NotificationListResponse
// @Failure 400 {object} dto.ErrorResponse
// @Failure 401 {object} dto.ErrorResponse
// @Router /api/notifications [get]
func (h *NotificationHandler) GetNotifications(c *gin.Context) {
	userIDVal, exists := c.Get("user_id")
	if !exists {
		response.Unauthorized(c, "Unauthorized")
		return
	}
	userID := userIDVal.(uint)

	var query dto.PaginationQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		response.ValidationError(c, err)
		return
	}
	query.Normalize(20)

	res, err := h.service.GetNotifications(userID, query)
	if err != nil {
		response.InternalError(c, err, "Failed to load notifications")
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
		response.Unauthorized(c, "Unauthorized")
		return
	}
	userID := userIDVal.(uint)

	notifID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	err := h.service.MarkAsRead(notifID, userID)
	if err != nil {
		if errors.Is(err, service.ErrNotificationNotFound) {
			response.NotFound(c, err.Error())
			return
		}
		response.InternalError(c, err, "Failed to update notification")
		return
	}

	response.Message(c, "Notification marked as read")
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
		response.Unauthorized(c, "Unauthorized")
		return
	}
	userID := userIDVal.(uint)

	if err := h.service.MarkAllAsRead(userID); err != nil {
		response.InternalError(c, err, "Failed to mark notifications as read")
		return
	}

	response.Message(c, "All notifications marked as read")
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
		response.Unauthorized(c, "Unauthorized")
		return
	}
	userID := userIDVal.(uint)

	notifID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	err := h.service.DeleteNotification(notifID, userID)
	if err != nil {
		if errors.Is(err, service.ErrNotificationNotFound) {
			response.NotFound(c, err.Error())
			return
		}
		response.InternalError(c, err, "Failed to delete notification")
		return
	}

	response.Message(c, "Notification deleted successfully")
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
		response.Unauthorized(c, "Unauthorized")
		return
	}
	userID := userIDVal.(uint)

	if err := h.service.ClearReadNotifications(userID); err != nil {
		response.InternalError(c, err, "Failed to clear read notifications")
		return
	}

	response.Message(c, "Read notifications cleared successfully")
}
