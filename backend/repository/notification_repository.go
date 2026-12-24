package repository

import (
	"context"
	"time"

	"exam-system-mvp/models"

	"gorm.io/gorm"
)

type NotificationRepository interface {
	ListByUserID(ctx context.Context, userID uint, page, pageSize int) ([]models.Notification, int64, error)
	ListByUserIDCursor(ctx context.Context, userID uint, cursorTime *time.Time, cursorID uint, limit int) ([]models.Notification, bool, int64, error)
	CountUnreadByUserID(ctx context.Context, userID uint) (int64, error)
	FindByIDAndUserID(ctx context.Context, id, userID uint) (*models.Notification, error)
	MarkAsRead(ctx context.Context, id, userID uint) error
	MarkAllAsRead(ctx context.Context, userID uint) error
	Delete(ctx context.Context, id, userID uint) (int64, error)
	ClearRead(ctx context.Context, userID uint) error
	Create(ctx context.Context, notif *models.Notification) error
}

type gormNotificationRepository struct {
	db *gorm.DB
}

func NewNotificationRepository(db *gorm.DB) NotificationRepository {
	return &gormNotificationRepository{db: db}
}

func (r *gormNotificationRepository) ListByUserID(ctx context.Context, userID uint, page, pageSize int) ([]models.Notification, int64, error) {
	if page < 1 {
		page = 1
	}
	if pageSize < 1 {
		pageSize = 20
	}
	offset := (page - 1) * pageSize

	var total int64
	if err := r.db.WithContext(ctx).Raw(`
		SELECT COUNT(*)
		FROM notifications
		WHERE user_id = ?
	`, userID).Scan(&total).Error; err != nil {
		return nil, 0, err
	}

	notifs := make([]models.Notification, 0)
	err := r.db.WithContext(ctx).Raw(`
		SELECT id, user_id, title, message, target_url, is_read, created_at
		FROM notifications
		WHERE user_id = ?
		ORDER BY created_at DESC, id DESC
		LIMIT ? OFFSET ?
	`, userID, pageSize, offset).Scan(&notifs).Error
	return notifs, total, err
}

func (r *gormNotificationRepository) ListByUserIDCursor(ctx context.Context, userID uint, cursorTime *time.Time, cursorID uint, limit int) ([]models.Notification, bool, int64, error) {
	if limit < 1 {
		limit = 20
	}

	var total int64
	if err := r.db.WithContext(ctx).Raw(`
		SELECT COUNT(*)
		FROM notifications
		WHERE user_id = ?
	`, userID).Scan(&total).Error; err != nil {
		return nil, false, 0, err
	}

	notifs := make([]models.Notification, 0, limit+1)
	var err error
	if cursorTime != nil && cursorID > 0 {
		err = r.db.WithContext(ctx).Raw(`
			SELECT id, user_id, title, message, target_url, is_read, created_at
			FROM notifications
			WHERE user_id = ?
			  AND (created_at < ? OR (created_at = ? AND id < ?))
			ORDER BY created_at DESC, id DESC
			LIMIT ?
		`, userID, *cursorTime, *cursorTime, cursorID, limit+1).Scan(&notifs).Error
	} else {
		err = r.db.WithContext(ctx).Raw(`
			SELECT id, user_id, title, message, target_url, is_read, created_at
			FROM notifications
			WHERE user_id = ?
			ORDER BY created_at DESC, id DESC
			LIMIT ?
		`, userID, limit+1).Scan(&notifs).Error
	}
	if err != nil {
		return nil, false, 0, err
	}

	hasMore := len(notifs) > limit
	if hasMore {
		notifs = notifs[:limit]
	}
	return notifs, hasMore, total, nil
}

func (r *gormNotificationRepository) CountUnreadByUserID(ctx context.Context, userID uint) (int64, error) {
	var count int64
	err := r.db.WithContext(ctx).Raw(`
		SELECT COUNT(*)
		FROM notifications
		WHERE user_id = ? AND is_read = ?
	`, userID, false).Scan(&count).Error
	return count, err
}

func (r *gormNotificationRepository) FindByIDAndUserID(ctx context.Context, id, userID uint) (*models.Notification, error) {
	var notif models.Notification
	err := r.db.WithContext(ctx).Where("id = ? AND user_id = ?", id, userID).First(&notif).Error
	if err != nil {
		return nil, err
	}
	return &notif, nil
}

func (r *gormNotificationRepository) MarkAsRead(ctx context.Context, id, userID uint) error {
	return r.db.WithContext(ctx).Model(&models.Notification{}).
		Where("id = ? AND user_id = ?", id, userID).
		Update("is_read", true).Error
}

func (r *gormNotificationRepository) MarkAllAsRead(ctx context.Context, userID uint) error {
	return r.db.WithContext(ctx).Model(&models.Notification{}).
		Where("user_id = ? AND is_read = false", userID).
		Update("is_read", true).Error
}

func (r *gormNotificationRepository) Delete(ctx context.Context, id, userID uint) (int64, error) {
	res := r.db.WithContext(ctx).Where("id = ? AND user_id = ?", id, userID).Delete(&models.Notification{})
	return res.RowsAffected, res.Error
}

func (r *gormNotificationRepository) ClearRead(ctx context.Context, userID uint) error {
	return r.db.WithContext(ctx).Where("user_id = ? AND is_read = true", userID).Delete(&models.Notification{}).Error
}

func (r *gormNotificationRepository) Create(ctx context.Context, notif *models.Notification) error {
	return r.db.WithContext(ctx).Create(notif).Error
}
