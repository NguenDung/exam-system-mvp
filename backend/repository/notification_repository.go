package repository

import (
	"context"

	"exam-system-mvp/models"

	"gorm.io/gorm"
)

type NotificationRepository interface {
	ListByUserID(ctx context.Context, userID uint, page, pageSize int) ([]models.Notification, int64, error)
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
	db := r.db.WithContext(ctx).Model(&models.Notification{}).Where("user_id = ?", userID)

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	var notifs []models.Notification
	err := db.Order("created_at DESC, id DESC").
		Offset((page - 1) * pageSize).
		Limit(pageSize).
		Find(&notifs).Error
	return notifs, total, err
}

func (r *gormNotificationRepository) CountUnreadByUserID(ctx context.Context, userID uint) (int64, error) {
	var count int64
	err := r.db.WithContext(ctx).Model(&models.Notification{}).
		Where("user_id = ? AND is_read = false", userID).
		Count(&count).Error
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
