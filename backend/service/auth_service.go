package service

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"time"
	"unicode/utf8"

	"exam-system-mvp/apperror"
	"exam-system-mvp/config"
	"exam-system-mvp/dto"
	"exam-system-mvp/logger"
	"exam-system-mvp/models"
	"exam-system-mvp/repository"
	"exam-system-mvp/sse"
	"exam-system-mvp/utils"
	"exam-system-mvp/validator"

	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
)

var (
	ErrInvalidFullName    = apperror.ErrInvalidFullName
	ErrInvalidEmail       = apperror.ErrInvalidEmail
	ErrPasswordTooLong    = apperror.ErrPasswordTooLong
	ErrEmailAlreadyExists = apperror.ErrEmailAlreadyExists
	ErrInvalidCredentials = apperror.ErrInvalidCredentials
	ErrFailedToHash       = apperror.ErrFailedToHash
	ErrFailedToCreateUser = apperror.ErrFailedToCreateUser
	ErrFailedToGenToken   = apperror.ErrFailedToGenToken
)

type AuthService interface {
	Register(ctx context.Context, req dto.RegisterRequest) (*dto.RegisterResponse, error)
	Login(ctx context.Context, req dto.LoginRequest) (*dto.LoginResponse, error)
	SetSessionDisconnector(d sse.Disconnector)
}

type authService struct {
	userRepo repository.UserRepository
	jwtCfg   config.JWTConfig
	sseDisc  sse.Disconnector
}

func (s *authService) SetSessionDisconnector(d sse.Disconnector) {
	s.sseDisc = d
}

func NewAuthService(userRepo repository.UserRepository, jwtCfg config.JWTConfig) AuthService {
	return &authService{
		userRepo: userRepo,
		jwtCfg:   jwtCfg,
	}
}

func (s *authService) Register(ctx context.Context, req dto.RegisterRequest) (*dto.RegisterResponse, error) {
	fullName := strings.TrimSpace(req.FullName)
	nameLen := utf8.RuneCountInString(fullName)
	if nameLen < 2 || nameLen > 100 {
		return nil, ErrInvalidFullName
	}

	email := validator.NormalizeEmail(req.Email)
	if !validator.IsValidEmail(email) {
		return nil, ErrInvalidEmail
	}
	if !validator.PasswordBytesOK(req.Password) {
		return nil, ErrPasswordTooLong
	}
	if !validator.IsValidPassword(req.Password) {
		return nil, ErrInvalidPassword
	}

	existing, err := s.userRepo.FindByEmailUnscoped(ctx, email)
	if err == nil && existing != nil {
		return nil, ErrEmailAlreadyExists
	}
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, err
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		return nil, ErrFailedToHash.Wrap(err)
	}

	user := models.User{
		FullName:     fullName,
		Email:        email,
		PasswordHash: string(hash),
		Role:         models.RoleStudent,
		TokenVersion: 1,
	}

	if err := s.userRepo.Create(ctx, &user); err != nil {
		return nil, ErrFailedToCreateUser.Wrap(err)
	}

	actorCtx := logger.WithActor(ctx, logger.Actor{
		UserID: user.ID,
		Email:  user.Email,
		Role:   user.Role,
	})
	slog.InfoContext(actorCtx, "User registered",
		slog.String("component", "auth"),
		slog.String("event", "auth.register.success"),
	)

	return &dto.RegisterResponse{
		Message: "Registration successful",
		User: dto.UserSummaryResponse{
			ID:       user.ID,
			FullName: user.FullName,
			Email:    user.Email,
			Role:     user.Role,
			IsAdmin:  user.IsAdmin,
		},
	}, nil
}

func (s *authService) Login(ctx context.Context, req dto.LoginRequest) (*dto.LoginResponse, error) {
	email := validator.NormalizeEmail(req.Email)
	if !validator.IsValidEmail(email) {
		return nil, ErrInvalidEmail
	}
	if !validator.PasswordBytesOK(req.Password) {
		return nil, ErrInvalidCredentials
	}

	user, err := s.userRepo.FindByEmail(ctx, email)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			slog.WarnContext(ctx, "Login failed",
				slog.String("component", "auth"),
				slog.String("event", "auth.login.failed"),
				slog.String("attempted_email", email),
				slog.String("reason", "user_not_found"),
			)
			return nil, ErrInvalidCredentials
		}
		return nil, err
	}

	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(req.Password)); err != nil {
		slog.WarnContext(ctx, "Login failed",
			slog.String("component", "auth"),
			slog.String("event", "auth.login.failed"),
			slog.Uint64("user_id", uint64(user.ID)),
			slog.String("user_email", user.Email),
			slog.String("user_role", user.Role),
			slog.String("reason", "invalid_password"),
		)
		return nil, ErrInvalidCredentials
	}
	if user.Role != models.RoleTeacher && user.Role != models.RoleStudent {
		return nil, ErrInvalidCredentials
	}

	sessionID, err := utils.GenerateSessionID()
	if err != nil {
		return nil, ErrFailedToGenToken.Wrap(err)
	}
	tokenVersion := user.TokenVersion
	if tokenVersion == 0 {
		tokenVersion = 1
	}
	rows, err := s.userRepo.UpdateSession(ctx, user.ID, sessionID, tokenVersion)
	if err != nil {
		return nil, ErrFailedToGenToken.Wrap(err)
	}
	if rows == 0 {
		// Password was changed (token_version incremented) or account soft-deleted concurrently.
		return nil, ErrInvalidCredentials
	}
	if s.sseDisc != nil {
		// Terminate any open SSE stream belonging to the previously signed-in device (Rule 2A).
		s.sseDisc.DisconnectUser(user.ID)
	}

	token, err := utils.GenerateJWTWithSession(user.ID, user.Email, user.Role, sessionID, tokenVersion, s.jwtCfg.Secret, s.jwtCfg.Expiry)
	if err != nil {
		return nil, ErrFailedToGenToken.Wrap(err)
	}

	actorCtx := logger.WithActor(ctx, logger.Actor{
		UserID:        user.ID,
		Email:         user.Email,
		Role:          user.Role,
		SessionPrefix: sessionID,
	})
	slog.InfoContext(actorCtx, "User logged in",
		slog.String("component", "auth"),
		slog.String("event", "auth.login.success"),
	)

	return &dto.LoginResponse{
		Token: token,
		User: dto.UserProfileResponse{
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
		},
		ExpiresAt: time.Now().Add(s.jwtCfg.Expiry).Unix(),
		SessionID: sessionID,
	}, nil
}
