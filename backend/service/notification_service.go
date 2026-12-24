package service

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"time"

	"exam-system-mvp/apperror"
	"exam-system-mvp/dto"
	"exam-system-mvp/models"
	"exam-system-mvp/repository"
	"exam-system-mvp/sse"

	"gorm.io/gorm"
)

var (
	ErrNotificationNotFound = apperror.ErrNotificationNotFound
)

type NotificationService interface {
	GetNotifications(ctx context.Context, userID uint, query dto.PaginationQuery) (*dto.NotificationListResponse, error)
	MarkAsRead(ctx context.Context, id, userID uint) error
	MarkAllAsRead(ctx context.Context, userID uint) error
	DeleteNotification(ctx context.Context, id, userID uint) error
	ClearReadNotifications(ctx context.Context, userID uint) error
	CreateNotification(ctx context.Context, input dto.CreateNotificationInput)
	SetEventPublisher(pub sse.Publisher)
}

type notificationService struct {
	repo   repository.NotificationRepository
	logger *slog.Logger
	ssePub sse.Publisher
}

func (s *notificationService) SetEventPublisher(pub sse.Publisher) {
	s.ssePub = pub
}

func NewNotificationService(repo repository.NotificationRepository, log ...*slog.Logger) NotificationService {
	l := slog.Default()
	if len(log) > 0 && log[0] != nil {
		l = log[0]
	}
	return &notificationService{repo: repo, logger: l}
}

func (s *notificationService) CreateNotification(ctx context.Context, input dto.CreateNotificationInput) {
	if input.UserID == 0 || input.Title == "" || input.Message == "" {
		return
	}

	defer func() {
		if r := recover(); r != nil {
			s.logger.ErrorContext(ctx, "CreateNotification panic", slog.Any("panic", r), slog.Uint64("user_id", uint64(input.UserID)))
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

	if err := s.repo.Create(ctx, &notif); err != nil {
		s.logger.ErrorContext(ctx, "CreateNotification error", slog.Any("error", err), slog.Uint64("user_id", uint64(input.UserID)))
		return
	}
	if s.ssePub != nil {
		s.ssePub.PublishToUser(input.UserID, "notification", notif)
	}
}

func (s *notificationService) GetNotifications(ctx context.Context, userID uint, query dto.PaginationQuery) (*dto.NotificationListResponse, error) {
	query.Normalize(20)
	pageSize := query.EffectivePageSize()

	var (
		notifs []models.Notification
		meta   dto.PaginationMeta
	)

	if cursorRaw := strings.TrimSpace(query.Cursor); cursorRaw != "" {
		cursorTime, cursorID, ok := dto.DecodeCursor(cursorRaw)
		if !ok {
			return nil, apperror.ErrInvalidParam.WithArgs("cursor")
		}
		items, hasMore, total, err := s.repo.ListByUserIDCursor(ctx, userID, &cursorTime, cursorID, pageSize)
		if err != nil {
			return nil, err
		}
		nextCursor := ""
		if hasMore && len(items) > 0 {
			last := items[len(items)-1]
			nextCursor = dto.EncodeCursor(last.CreatedAt, last.ID)
		}
		notifs = items
		meta = dto.NewCursorPaginationMeta(pageSize, total, nextCursor, hasMore)
	} else {
		items, total, err := s.repo.ListByUserID(ctx, userID, query.Page, pageSize)
		if err != nil {
			return nil, err
		}
		notifs = items
		meta = dto.NewPaginationMeta(query.Page, pageSize, total)
		if meta.HasMore && len(items) > 0 {
			last := items[len(items)-1]
			meta.NextCursor = dto.EncodeCursor(last.CreatedAt, last.ID)
		}
	}

	unreadCount, err := s.repo.CountUnreadByUserID(ctx, userID)
	if err != nil {
		return nil, err
	}

	return &dto.NotificationListResponse{
		Notifications: notifs,
		UnreadCount:   unreadCount,
		Pagination:    meta,
	}, nil
}

func (s *notificationService) MarkAsRead(ctx context.Context, id, userID uint) error {
	notif, err := s.repo.FindByIDAndUserID(ctx, id, userID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrNotificationNotFound
		}
		return err
	}

	if !notif.IsRead {
		return s.repo.MarkAsRead(ctx, id, userID)
	}
	return nil
}

func (s *notificationService) MarkAllAsRead(ctx context.Context, userID uint) error {
	return s.repo.MarkAllAsRead(ctx, userID)
}

func (s *notificationService) DeleteNotification(ctx context.Context, id, userID uint) error {
	rows, err := s.repo.Delete(ctx, id, userID)
	if err != nil {
		return err
	}
	if rows == 0 {
		return ErrNotificationNotFound
	}
	return nil
}

func (s *notificationService) ClearReadNotifications(ctx context.Context, userID uint) error {
	return s.repo.ClearRead(ctx, userID)
}
