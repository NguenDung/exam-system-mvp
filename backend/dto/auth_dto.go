package dto

import "time"

type RegisterRequest struct {
	FullName string `json:"full_name" binding:"required,max=100"`
	Email    string `json:"email" binding:"required,max=255"`
	Password string `json:"password" binding:"required,password"`
}

type UserSummaryResponse struct {
	ID       uint   `json:"id"`
	FullName string `json:"full_name"`
	Email    string `json:"email"`
	Role     string `json:"role"`
	IsAdmin  bool   `json:"is_admin"`
}

type RegisterResponse struct {
	Message string              `json:"message"`
	User    UserSummaryResponse `json:"user"`
}

type LoginRequest struct {
	Email    string `json:"email" binding:"required,max=255"`
	Password string `json:"password" binding:"required,max=72"`
}

type UserProfileResponse struct {
	ID                 uint       `json:"id"`
	FullName           string     `json:"full_name"`
	Email              string     `json:"email"`
	Role               string     `json:"role"`
	IsAdmin            bool       `json:"is_admin"`
	MustChangePassword bool       `json:"must_change_password"`
	AuthProvider       string     `json:"auth_provider,omitempty"`
	AvatarURL          string     `json:"avatar_url"`
	Bio                string     `json:"bio"`
	Department         string     `json:"department"`
	Major              string     `json:"major"`
	Cohort             string     `json:"cohort"`
	StudentCode        string     `json:"student_code"`
	CreatedAt          *time.Time `json:"created_at,omitempty"`
}

type LoginResponse struct {
	Token     string              `json:"token"`
	User      UserProfileResponse `json:"user"`
	ExpiresAt int64               `json:"expires_at"`
	SessionID string              `json:"-"`
}

type ForgotPasswordRequest struct {
	Email string `json:"email" binding:"required,max=255"`
}

type ResetPasswordRequest struct {
	Email       string `json:"email" binding:"required,max=255"`
	Code        string `json:"code" binding:"required,min=4,max=16"`
	NewPassword string `json:"new_password" binding:"required,password"`
}

type SSOExchangeRequest struct {
	Code string `json:"code" binding:"required,max=128"`
}
