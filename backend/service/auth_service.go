package service

import (
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"exam-system-mvp/config"
	"exam-system-mvp/dto"
	"exam-system-mvp/models"
	"exam-system-mvp/repository"
	"exam-system-mvp/utils"
	"exam-system-mvp/validator"

	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
)

var (
	ErrInvalidFullName    = errors.New("Full name must contain between 2 and 100 characters")
	ErrInvalidEmail       = errors.New("Invalid email format")
	ErrPasswordTooLong    = errors.New("Password must be at most 72 bytes")
	ErrEmailAlreadyExists = errors.New("Email already registered")
	ErrInvalidCredentials = errors.New("Invalid email or password")
	ErrFailedToHash       = errors.New("Failed to hash password")
	ErrFailedToCreateUser = errors.New("Failed to create user")
	ErrFailedToGenToken   = errors.New("Failed to generate token")
)

type AuthService interface {
	Register(req dto.RegisterRequest) (*dto.RegisterResponse, error)
	Login(req dto.LoginRequest) (*dto.LoginResponse, error)
}

type authService struct {
	userRepo repository.UserRepository
	jwtCfg   config.JWTConfig
}

func NewAuthService(userRepo repository.UserRepository, jwtCfg config.JWTConfig) AuthService {
	return &authService{
		userRepo: userRepo,
		jwtCfg:   jwtCfg,
	}
}

func (s *authService) Register(req dto.RegisterRequest) (*dto.RegisterResponse, error) {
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

	existing, err := s.userRepo.FindByEmail(email)
	if err == nil && existing != nil {
		return nil, ErrEmailAlreadyExists
	}
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, err
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		return nil, ErrFailedToHash
	}

	user := models.User{
		FullName:     fullName,
		Email:        email,
		PasswordHash: string(hash),
		Role:         models.RoleStudent,
	}

	if err := s.userRepo.Create(&user); err != nil {
		return nil, ErrFailedToCreateUser
	}

	return &dto.RegisterResponse{
		Message: "Registration successful",
		User: dto.UserSummaryResponse{
			ID:       user.ID,
			FullName: user.FullName,
			Email:    user.Email,
			Role:     user.Role,
		},
	}, nil
}

func (s *authService) Login(req dto.LoginRequest) (*dto.LoginResponse, error) {
	email := validator.NormalizeEmail(req.Email)
	if !validator.IsValidEmail(email) {
		return nil, ErrInvalidEmail
	}
	if !validator.PasswordBytesOK(req.Password) {
		return nil, ErrInvalidCredentials
	}

	user, err := s.userRepo.FindByEmail(email)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrInvalidCredentials
		}
		return nil, err
	}

	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(req.Password)); err != nil {
		return nil, ErrInvalidCredentials
	}
	if user.Role != models.RoleTeacher && user.Role != models.RoleStudent {
		return nil, ErrInvalidCredentials
	}

	token, err := utils.GenerateJWT(user.ID, user.Email, user.Role, s.jwtCfg.Secret, s.jwtCfg.Expiry)
	if err != nil {
		return nil, ErrFailedToGenToken
	}

	return &dto.LoginResponse{
		Token: token,
		User: dto.UserProfileResponse{
			ID:          user.ID,
			FullName:    user.FullName,
			Email:       user.Email,
			Role:        user.Role,
			AvatarURL:   user.AvatarURL,
			Bio:         user.Bio,
			Department:  user.Department,
			StudentCode: user.StudentCode,
		},
		ExpiresAt: time.Now().Add(s.jwtCfg.Expiry).Unix(),
	}, nil
}
