package service

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"exam-system-mvp/apperror"
	"exam-system-mvp/dto"
	"exam-system-mvp/models"
	"exam-system-mvp/repository"
	"exam-system-mvp/sse"
	"exam-system-mvp/validator"

	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
)

var (
	ErrUserNotFound               = apperror.ErrUserNotFound
	ErrEmptyFullName              = apperror.ErrEmptyFullName
	ErrInvalidPassword            = apperror.ErrInvalidPassword
	ErrInvalidCurrentPassword     = apperror.ErrInvalidCurrentPassword
	ErrCannotChangeOwnRole        = apperror.ErrCannotChangeOwnRole
	ErrCannotDemotePrimaryTeacher = apperror.ErrCannotDemotePrimaryTeacher
	ErrTeacherHasOwnedResources   = apperror.ErrTeacherHasOwnedResources
	ErrInvalidRole                = apperror.ErrInvalidRole
)

type UserService interface {
	GetProfile(ctx context.Context, userID uint) (*models.User, error)
	UpdateProfile(ctx context.Context, userID uint, req dto.UpdateProfileRequest) (*models.User, error)
	RevokeAllSessions(ctx context.Context, userID uint) error
	GetDirectory(ctx context.Context, query dto.DirectoryQuery) ([]dto.UserDirectoryItem, int64, error)
	UpdateUserRole(ctx context.Context, actorID uint, actorIsAdmin bool, targetID uint, req dto.UpdateUserRoleRequest) (*models.User, error)
	SetSessionDisconnector(d sse.Disconnector)
}

type userService struct {
	userRepo repository.UserRepository
	notifSvc NotificationService
	sseDisc  sse.Disconnector
}

func (s *userService) SetSessionDisconnector(d sse.Disconnector) {
	s.sseDisc = d
}

func NewUserService(userRepo repository.UserRepository, notifSvc ...NotificationService) UserService {
	var ns NotificationService
	if len(notifSvc) > 0 {
		ns = notifSvc[0]
	}
	return &userService{
		userRepo: userRepo,
		notifSvc: ns,
	}
}

func (s *userService) GetProfile(ctx context.Context, userID uint) (*models.User, error) {
	user, err := s.userRepo.FindByID(ctx, userID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrUserNotFound
		}
		return nil, fmt.Errorf("failed to fetch user profile: %w", err)
	}
	return user, nil
}

func (s *userService) UpdateProfile(ctx context.Context, userID uint, req dto.UpdateProfileRequest) (*models.User, error) {
	user, err := s.userRepo.FindByID(ctx, userID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrUserNotFound
		}
		return nil, fmt.Errorf("failed to fetch user for update: %w", err)
	}

	updates := map[string]interface{}{}

	if req.FullName != nil {
		name := strings.TrimSpace(*req.FullName)
		if name == "" {
			return nil, ErrEmptyFullName
		}
		updates["full_name"] = name
	}
	if req.AvatarURL != nil {
		updates["avatar_url"] = strings.TrimSpace(*req.AvatarURL)
	}
	if req.Bio != nil {
		updates["bio"] = strings.TrimSpace(*req.Bio)
	}
	if req.Department != nil {
		nextDept := strings.TrimSpace(*req.Department)
		curDept := strings.TrimSpace(user.Department)
		// Prevent teachers from freely switching department to snoop on another faculty's shared question bank/exams.
		if user.Role == models.RoleTeacher && !user.IsAdmin && curDept != "" && !strings.EqualFold(nextDept, curDept) {
			return nil, apperror.ErrDepartmentSelfChangeForbidden
		}
		updates["department"] = nextDept
	}
	if req.Major != nil {
		updates["major"] = strings.TrimSpace(*req.Major)
	}
	if req.Cohort != nil {
		updates["cohort"] = strings.TrimSpace(*req.Cohort)
	}
	if req.StudentCode != nil {
		nextCode := strings.TrimSpace(*req.StudentCode)
		curCode := strings.TrimSpace(user.StudentCode)
		if !user.IsAdmin && curCode != "" && !strings.EqualFold(nextCode, curCode) {
			return nil, apperror.ErrStudentCodeSelfChangeForbidden
		}
		if nextCode != "" && !strings.EqualFold(nextCode, curCode) {
			exists, err := s.userRepo.ExistsStudentCode(ctx, nextCode, userID)
			if err != nil {
				return nil, fmt.Errorf("failed to check student code uniqueness: %w", err)
			}
			if exists {
				return nil, apperror.ErrStudentCodeAlreadyExists
			}
		}
		updates["student_code"] = nextCode
	}
	passwordChanged := false
	if req.Password != nil && strings.TrimSpace(*req.Password) != "" {
		// Unconditionally require and verify current_password whenever changing password.
		if req.CurrentPassword == nil || strings.TrimSpace(*req.CurrentPassword) == "" ||
			bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(*req.CurrentPassword)) != nil {
			return nil, ErrInvalidCurrentPassword
		}
		pass := *req.Password
		if !validator.IsValidPassword(pass) {
			return nil, ErrInvalidPassword
		}
		hash, err := bcrypt.GenerateFromPassword([]byte(pass), bcrypt.DefaultCost)
		if err != nil {
			return nil, fmt.Errorf("failed to hash password: %w", err)
		}
		updates["password_hash"] = string(hash)
		updates["must_change_password"] = false
		// Revoke all existing sessions on password change (2A).
		updates["token_version"] = gorm.Expr("token_version + 1")
		updates["active_session_id"] = ""
		passwordChanged = true
	}

	if len(updates) > 0 {
		if err := s.userRepo.UpdateFields(ctx, user, updates); err != nil {
			return nil, fmt.Errorf("failed to update profile: %w", err)
		}
		if passwordChanged && s.sseDisc != nil {
			s.sseDisc.DisconnectUser(userID)
		}
	}

	return s.GetProfile(ctx, userID)
}

func (s *userService) RevokeAllSessions(ctx context.Context, userID uint) error {
	user, err := s.userRepo.FindByID(ctx, userID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrUserNotFound
		}
		return fmt.Errorf("failed to fetch user for session revocation: %w", err)
	}

	updates := map[string]interface{}{
		"token_version":     gorm.Expr("token_version + 1"),
		"active_session_id": "",
	}
	if err := s.userRepo.UpdateFields(ctx, user, updates); err != nil {
		return fmt.Errorf("failed to revoke user sessions: %w", err)
	}
	if s.sseDisc != nil {
		s.sseDisc.DisconnectUser(userID)
	}

	if err := s.userRepo.CreateAuditLog(ctx, &models.AuditLog{
		ActorID:   userID,
		Action:    "REVOKE_ALL_SESSIONS",
		TargetID:  userID,
		Details:   fmt.Sprintf("User %s revoked all active sessions", user.Email),
		CreatedAt: time.Now(),
	}); err != nil {
		slog.WarnContext(ctx, "Failed to write REVOKE_ALL_SESSIONS audit log", slog.Uint64("user_id", uint64(userID)), slog.Any("error", err))
	}

	return nil
}

func (s *userService) GetDirectory(ctx context.Context, query dto.DirectoryQuery) ([]dto.UserDirectoryItem, int64, error) {
	query.Normalize(20)
	users, total, err := s.userRepo.FindDirectory(ctx, repository.UserDirectoryFilter{
		Query:      strings.ToLower(strings.TrimSpace(query.Query)),
		Role:       strings.TrimSpace(query.Role),
		Department: strings.ToLower(strings.TrimSpace(query.Department)),
		Major:      strings.ToLower(strings.TrimSpace(query.Major)),
		Cohort:     strings.ToLower(strings.TrimSpace(query.Cohort)),
		Page:       query.Page,
		PageSize:   query.EffectivePageSize(),
	})
	if err != nil {
		return nil, 0, fmt.Errorf("failed to load directory: %w", err)
	}

	items := make([]dto.UserDirectoryItem, 0, len(users))
	for _, u := range users {
		items = append(items, dto.UserDirectoryItem{
			ID:          u.ID,
			FullName:    u.FullName,
			Email:       u.Email,
			Role:        u.Role,
			IsAdmin:     u.IsAdmin,
			AvatarURL:   u.AvatarURL,
			Bio:         u.Bio,
			Department:  u.Department,
			Major:       u.Major,
			Cohort:      u.Cohort,
			StudentCode: u.StudentCode,
		})
	}
	return items, total, nil
}

func (s *userService) UpdateUserRole(ctx context.Context, actorID uint, actorIsAdmin bool, targetID uint, req dto.UpdateUserRoleRequest) (*models.User, error) {
	if !actorIsAdmin {
		return nil, apperror.ErrPermissionDenied
	}
	if actorID == targetID {
		return nil, ErrCannotChangeOwnRole
	}

	newRole := strings.TrimSpace(req.Role)
	if newRole != models.RoleTeacher && newRole != models.RoleStudent {
		return nil, ErrInvalidRole
	}

	targetUser, oldRole, err := s.userRepo.UpdateRoleAtomic(ctx, actorID, targetID, newRole)
	if err != nil {
		return nil, err
	}
	if oldRole == newRole {
		return targetUser, nil
	}

	if s.sseDisc != nil {
		s.sseDisc.DisconnectUser(targetID)
	}

	if s.notifSvc != nil {
		roleLabel := "Sinh viên"
		targetURL := "/student"
		if newRole == models.RoleTeacher {
			roleLabel = "Giảng viên"
			targetURL = "/teacher"
		}
		s.notifSvc.CreateNotification(ctx, dto.CreateNotificationInput{
			UserID:    targetID,
			Title:     "Vai trò tài khoản đã được thay đổi",
			Message:   fmt.Sprintf("Vai trò tài khoản của bạn đã được cập nhật thành %s. Phiên đăng nhập trước đó đã được thu hồi để áp dụng quyền mới.", roleLabel),
			TargetURL: targetURL,
		})
	}

	return targetUser, nil
}
