package dto

import "exam-system-mvp/models"

type CreateNotificationInput struct {
	UserID    uint
	Title     string
	Message   string
	TargetURL string
}

type NotificationListResponse struct {
	Notifications []models.Notification `json:"notifications"`
	UnreadCount   int64                 `json:"unread_count"`
	Pagination    PaginationMeta        `json:"pagination"`
}
