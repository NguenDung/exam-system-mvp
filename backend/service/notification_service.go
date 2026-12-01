package service

import (
	"errors"
	"log"
	"time"

	"exam-system-mvp/apperror"
	"exam-system-mvp/dto"
	"exam-system-mvp/models"
	"exam-system-mvp/repository"

	"gorm.io/gorm"
)

var (
	ErrNotificationNotFound = apperror.ErrNotificationNotFound
)

type NotificationService interface {
	GetNotifications(userID uint, query dto.PaginationQuery) (*dto.NotificationListResponse, error)
	MarkAsRead(id, userID uint) error
	MarkAllAsRead(userID uint) error
	DeleteNotification(id, userID uint) error
	ClearReadNotifications(userID uint) error
	CreateNotification(input dto.CreateNotificationInput)
}

type notificationService struct {
	repo repository.NotificationRepository
}

func NewNotificationService(repo repository.NotificationRepository) NotificationService {
	return &notificationService{repo: repo}
}

func (s *notificationService) CreateNotification(input dto.CreateNotificationInput) {
	if input.UserID == 0 || input.Title == "" || input.Message == "" {
		return
	}

	defer func() {
		if r := recover(); r != nil {
			log.Printf("CreateNotification panic: %v", r)
		}
	}()

	notif := models.Notification{
		UserID:    input.UserID,
		Title:     input.Title,
		Message:   input.Message,
		TargetURL: input.TargetURL,
		IsRead:    false,
		CreatedAt: time.Now(),
	}

	if err := s.repo.Create(&notif); err != nil {
		log.Printf("CreateNotification error: %v", err)
	}
}

func (s *notificationService) GetNotifications(userID uint, query dto.PaginationQuery) (*dto.NotificationListResponse, error) {
	query.Normalize(20)
	notifs, total, err := s.repo.ListByUserID(userID, query.Page, query.PageSize)
	if err != nil {
		return nil, err
	}

	unreadCount, err := s.repo.CountUnreadByUserID(userID)
	if err != nil {
		return nil, err
	}

	return &dto.NotificationListResponse{
		Notifications: notifs,
		UnreadCount:   unreadCount,
		Pagination:    dto.NewPaginationMeta(query.Page, query.PageSize, total),
	}, nil
}

func (s *notificationService) MarkAsRead(id, userID uint) error {
	notif, err := s.repo.FindByIDAndUserID(id, userID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrNotificationNotFound
		}
		return err
	}

	if !notif.IsRead {
		return s.repo.MarkAsRead(id, userID)
	}
	return nil
}

func (s *notificationService) MarkAllAsRead(userID uint) error {
	return s.repo.MarkAllAsRead(userID)
}

func (s *notificationService) DeleteNotification(id, userID uint) error {
	rows, err := s.repo.Delete(id, userID)
	if err != nil {
		return err
	}
	if rows == 0 {
		return ErrNotificationNotFound
	}
	return nil
}

func (s *notificationService) ClearReadNotifications(userID uint) error {
	return s.repo.ClearRead(userID)
}
