package handlers

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"math/big"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"exam-system-mvp/apperror"
	"exam-system-mvp/config"
	"exam-system-mvp/dto"
	"exam-system-mvp/logger"
	"exam-system-mvp/mailer"
	"exam-system-mvp/models"
	"exam-system-mvp/response"
	"exam-system-mvp/sse"
	"exam-system-mvp/utils"
	"exam-system-mvp/validator"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
)

const (
	RefreshTokenCookieName = "cuni_refresh_token"
	ssoStateCookieName     = "cuni_sso_state"
	passwordResetCodeTTL   = 15 * time.Minute
	ssoExchangeTTL         = 60 * time.Second
)

type ssoPendingExchange struct {
	UserID    uint
	SessionID string
	ExpiresAt time.Time
}

// AuthV2Handler handles production auth extensions:
//   - Rotating HttpOnly; SameSite=Strict Refresh Token cookies (/api/auth/refresh, /api/auth/logout)
//   - Self-service Forgot/Reset Password via 6-digit email OTP (/api/auth/forgot-password, /api/auth/reset-password)
//   - University OAuth2/OIDC SSO (Google Workspace & Microsoft 365 / Entra ID)
type AuthV2Handler struct {
	db      *gorm.DB
	cfg     *config.Config
	mail    mailer.Mailer
	sseDisc sse.Disconnector

	ssoMu      sync.Mutex
	ssoCodes   map[string]ssoPendingExchange
	httpClient *http.Client
}

func NewAuthV2Handler(db *gorm.DB, cfg *config.Config, mail mailer.Mailer, sseDisc sse.Disconnector) *AuthV2Handler {
	if mail == nil {
		mail = mailer.New(config.SMTPConfig{})
	}
	return &AuthV2Handler{
		db:         db,
		cfg:        cfg,
		mail:       mail,
		sseDisc:    sseDisc,
		ssoCodes:   make(map[string]ssoPendingExchange),
		httpClient: &http.Client{Timeout: 10 * time.Second},
	}
}

func sha256Hex(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

func generateOpaqueToken(numBytes int) (string, error) {
	b := make([]byte, numBytes)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

func generateSixDigitOTP() (string, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%06d", n.Int64()), nil
}

func (h *AuthV2Handler) cookieSecure(c *gin.Context) bool {
	if c != nil && (c.Request.TLS != nil || strings.EqualFold(c.GetHeader("X-Forwarded-Proto"), "https")) {
		return true
	}
	return h.cfg != nil && h.cfg.IsProduction()
}

func (h *AuthV2Handler) setRefreshCookie(c *gin.Context, rawToken string, ttl time.Duration) {
	maxAge := int(ttl.Seconds())
	if maxAge <= 0 {
		maxAge = 7 * 24 * 3600
	}
	c.SetSameSite(http.SameSiteStrictMode)
	c.SetCookie(RefreshTokenCookieName, rawToken, maxAge, "/api/auth", "", h.cookieSecure(c), true)
}

func (h *AuthV2Handler) clearRefreshCookie(c *gin.Context) {
	c.SetSameSite(http.SameSiteStrictMode)
	c.SetCookie(RefreshTokenCookieName, "", -1, "/api/auth", "", h.cookieSecure(c), true)
}

// IssueRefreshCookie persists a hashed rotating refresh token bound to sessionID and writes the HttpOnly cookie.
func (h *AuthV2Handler) IssueRefreshCookie(c *gin.Context, userID uint, sessionID string) error {
	if h == nil || h.db == nil || userID == 0 || strings.TrimSpace(sessionID) == "" {
		return nil
	}
	ttl := 7 * 24 * time.Hour
	if h.cfg != nil && h.cfg.JWT.RefreshExpiry > 0 {
		ttl = h.cfg.JWT.RefreshExpiry
	}
	rawToken, err := generateOpaqueToken(32)
	if err != nil {
		return err
	}
	now := time.Now()
	rt := models.RefreshToken{
		UserID:    userID,
		TokenHash: sha256Hex(rawToken),
		SessionID: sessionID,
		ExpiresAt: now.Add(ttl),
		ClientIP:  c.ClientIP(),
		UserAgent: utils.TruncateRunes(c.Request.UserAgent(), 250),
		CreatedAt: now,
	}
	if err := h.db.WithContext(c.Request.Context()).Create(&rt).Error; err != nil {
		return err
	}
	h.setRefreshCookie(c, rawToken, ttl)
	return nil
}

// Refresh rotates the HttpOnly refresh cookie and issues a fresh short-lived Access JWT.
// Detects reuse of already-revoked refresh tokens and immediately revokes all sessions for that user.
func (h *AuthV2Handler) Refresh(c *gin.Context) {
	rawToken, err := c.Cookie(RefreshTokenCookieName)
	if err != nil || strings.TrimSpace(rawToken) == "" {
		h.clearRefreshCookie(c)
		response.FromError(c, apperror.ErrInvalidToken)
		return
	}

	ctx := c.Request.Context()
	tokenHash := sha256Hex(rawToken)
	now := time.Now()
	ttl := 7 * 24 * time.Hour
	if h.cfg != nil && h.cfg.JWT.RefreshExpiry > 0 {
		ttl = h.cfg.JWT.RefreshExpiry
	}

	var (
		user        models.User
		newRawToken string
		reuseThreat bool
	)

	txErr := h.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var rt models.RefreshToken
		if err := tx.Where("token_hash = ?", tokenHash).First(&rt).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrInvalidToken
			}
			return err
		}
		if rt.RevokedAt != nil {
			// Refresh token reuse detected -> possible cookie theft!
			// Persist revocation outside this rolled-back transaction below.
			reuseThreat = true
			user.ID = rt.UserID
			return apperror.ErrSessionRevoked
		}
		if now.After(rt.ExpiresAt) {
			return apperror.ErrInvalidToken
		}
		if err := tx.First(&user, rt.UserID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrUserInactive
			}
			return err
		}
		if user.ActiveSessionID == "" || user.ActiveSessionID != rt.SessionID {
			return apperror.ErrSessionRevoked
		}

		// Rotate atomically: revoke old refresh token and issue a fresh one on the same session.
		res := tx.Model(&models.RefreshToken{}).
			Where("id = ? AND revoked_at IS NULL", rt.ID).
			Update("revoked_at", &now)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return apperror.ErrSessionRevoked
		}

		var genErr error
		newRawToken, genErr = generateOpaqueToken(32)
		if genErr != nil {
			return genErr
		}
		nextRT := models.RefreshToken{
			UserID:    user.ID,
			TokenHash: sha256Hex(newRawToken),
			SessionID: user.ActiveSessionID,
			ExpiresAt: now.Add(ttl),
			ClientIP:  c.ClientIP(),
			UserAgent: utils.TruncateRunes(c.Request.UserAgent(), 250),
			CreatedAt: now,
		}
		return tx.Create(&nextRT).Error
	})

	if txErr != nil {
		h.clearRefreshCookie(c)
		if reuseThreat && user.ID > 0 {
			_ = h.db.WithContext(ctx).Transaction(func(revTx *gorm.DB) error {
				_ = revTx.Model(&models.RefreshToken{}).
					Where("user_id = ? AND revoked_at IS NULL", user.ID).
					Update("revoked_at", &now).Error
				return revTx.Model(&models.User{}).
					Where("id = ?", user.ID).
					Updates(map[string]any{
						"token_version":     gorm.Expr("COALESCE(token_version, 1) + 1"),
						"active_session_id": "",
					}).Error
			})
			if h.sseDisc != nil {
				h.sseDisc.DisconnectUser(user.ID)
			}
			slog.WarnContext(ctx, "Refresh token reuse detected; all sessions revoked",
				slog.String("component", "auth"),
				slog.String("event", "auth.refresh.reuse_detected"),
				slog.Uint64("user_id", uint64(user.ID)),
			)
		}
		response.FromError(c, txErr)
		return
	}

	tv := user.TokenVersion
	if tv == 0 {
		tv = 1
	}
	jwtToken, err := utils.GenerateJWTWithSession(user.ID, user.Email, user.Role, user.ActiveSessionID, tv, h.cfg.JWT.Secret, h.cfg.JWT.Expiry)
	if err != nil {
		response.FromError(c, apperror.ErrFailedToGenToken.Wrap(err))
		return
	}

	h.setRefreshCookie(c, newRawToken, ttl)
	sidPrefix := logger.SessionPrefix(user.ActiveSessionID)
	c.Set("user_id", user.ID)
	c.Set("email", user.Email)
	c.Set("role", user.Role)
	c.Set("session_id", sidPrefix)
	c.Request = c.Request.WithContext(logger.WithActor(ctx, logger.Actor{
		UserID:        user.ID,
		Email:         user.Email,
		Role:          user.Role,
		SessionPrefix: sidPrefix,
	}))

	slog.InfoContext(c.Request.Context(), "Access token silently refreshed",
		slog.String("component", "auth"),
		slog.String("event", "auth.refresh.success"),
	)

	response.OK(c, dto.LoginResponse{
		Token: jwtToken,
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
		ExpiresAt: time.Now().Add(h.cfg.JWT.Expiry).Unix(),
	})
}

// Logout revokes the active refresh cookie & session and disconnects open SSE streams.
func (h *AuthV2Handler) Logout(c *gin.Context) {
	ctx := c.Request.Context()
	now := time.Now()
	var userID uint

	if rawToken, err := c.Cookie(RefreshTokenCookieName); err == nil && strings.TrimSpace(rawToken) != "" {
		var rt models.RefreshToken
		if err := h.db.WithContext(ctx).Where("token_hash = ?", sha256Hex(rawToken)).First(&rt).Error; err == nil {
			userID = rt.UserID
			_ = h.db.WithContext(ctx).Model(&models.RefreshToken{}).
				Where("user_id = ? AND revoked_at IS NULL", rt.UserID).
				Update("revoked_at", &now).Error
		}
	}
	if uidVal, exists := c.Get("user_id"); exists {
		if uid, ok := uidVal.(uint); ok && uid > 0 {
			userID = uid
		}
	}
	if userID > 0 {
		_ = h.db.WithContext(ctx).Model(&models.RefreshToken{}).
			Where("user_id = ? AND revoked_at IS NULL", userID).
			Update("revoked_at", &now).Error
		_ = h.db.WithContext(ctx).Model(&models.User{}).
			Where("id = ?", userID).
			Update("active_session_id", "").Error
		if h.sseDisc != nil {
			h.sseDisc.DisconnectUser(userID)
		}
		slog.InfoContext(ctx, "User logged out",
			slog.String("component", "auth"),
			slog.String("event", "auth.logout"),
			slog.Uint64("user_id", uint64(userID)),
		)
	}
	h.clearRefreshCookie(c)
	response.OK(c, gin.H{"logged_out": true})
}

// ForgotPassword generates a 6-digit OTP and dispatches it via SMTP (or dev outbox).
// Always returns HTTP 200 regardless of whether the email exists to prevent account enumeration.
func (h *AuthV2Handler) ForgotPassword(c *gin.Context) {
	var req dto.ForgotPasswordRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}
	email := validator.NormalizeEmail(req.Email)
	if !validator.IsValidEmail(email) {
		response.FromError(c, apperror.ErrInvalidEmail)
		return
	}

	ctx := c.Request.Context()
	var user models.User
	if err := h.db.WithContext(ctx).Where("email = ?", email).First(&user).Error; err == nil {
		code, err := generateSixDigitOTP()
		if err == nil {
			if codeHash, hErr := bcrypt.GenerateFromPassword([]byte(code), bcrypt.DefaultCost); hErr == nil {
				now := time.Now()
				_ = h.db.WithContext(ctx).Model(&models.PasswordResetToken{}).
					Where("user_id = ? AND used_at IS NULL", user.ID).
					Update("used_at", &now).Error
				_ = h.db.WithContext(ctx).Create(&models.PasswordResetToken{
					UserID:    user.ID,
					CodeHash:  string(codeHash),
					ExpiresAt: now.Add(passwordResetCodeTTL),
					CreatedAt: now,
				}).Error

				subject := "[CUni Exam] Mã xác nhận đặt lại mật khẩu"
				body := fmt.Sprintf(
					"Xin chào %s,\n\nMã OTP đặt lại mật khẩu tài khoản CUni Exam của bạn là: %s\nMã có hiệu lực trong 15 phút.\n\nNếu bạn không yêu cầu đặt lại mật khẩu, vui lòng bỏ qua email này.",
					user.FullName, code,
				)
				_ = h.mail.Send(ctx, user.Email, subject, body)

				slog.InfoContext(ctx, "Password reset OTP issued",
					slog.String("component", "auth"),
					slog.String("event", "auth.password_reset.requested"),
					slog.Uint64("user_id", uint64(user.ID)),
					slog.String("user_email", user.Email),
					slog.String("mail_mode", h.mail.Mode()),
				)
			}
		}
	}

	response.OK(c, gin.H{
		"message":   "Nếu email tồn tại trong hệ thống, mã xác nhận OTP (6 chữ số) đã được gửi tới hộp thư của bạn.",
		"mail_mode": h.mail.Mode(),
	})
}

// ResetPassword verifies the 6-digit OTP, sets the new password, clears must_change_password,
// and revokes all existing JWT & refresh sessions.
func (h *AuthV2Handler) ResetPassword(c *gin.Context) {
	var req dto.ResetPasswordRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}
	email := validator.NormalizeEmail(req.Email)
	if !validator.IsValidEmail(email) {
		response.FromError(c, apperror.ErrInvalidEmail)
		return
	}
	if !validator.PasswordBytesOK(req.NewPassword) || !validator.IsValidPassword(req.NewPassword) {
		response.FromError(c, apperror.ErrInvalidPassword)
		return
	}

	ctx := c.Request.Context()
	now := time.Now()
	var targetUser models.User

	txErr := h.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("email = ?", email).First(&targetUser).Error; err != nil {
			return apperror.ErrInvalidCredentials
		}
		var tokenRow models.PasswordResetToken
		if err := tx.Where("user_id = ? AND used_at IS NULL AND expires_at > ?", targetUser.ID, now).
			Order("id DESC").
			First(&tokenRow).Error; err != nil {
			return apperror.ErrInvalidCredentials
		}
		if err := bcrypt.CompareHashAndPassword([]byte(tokenRow.CodeHash), []byte(strings.TrimSpace(req.Code))); err != nil {
			return apperror.ErrInvalidCredentials
		}
		newHash, err := bcrypt.GenerateFromPassword([]byte(req.NewPassword), bcrypt.DefaultCost)
		if err != nil {
			return apperror.ErrFailedToHash.Wrap(err)
		}
		if err := tx.Model(&models.PasswordResetToken{}).Where("id = ?", tokenRow.ID).Update("used_at", &now).Error; err != nil {
			return err
		}
		if err := tx.Model(&models.RefreshToken{}).Where("user_id = ? AND revoked_at IS NULL", targetUser.ID).Update("revoked_at", &now).Error; err != nil {
			return err
		}
		return tx.Model(&models.User{}).Where("id = ?", targetUser.ID).Updates(map[string]any{
			"password_hash":        string(newHash),
			"must_change_password": false,
			"token_version":        gorm.Expr("COALESCE(token_version, 1) + 1"),
			"active_session_id":    "",
		}).Error
	})
	if txErr != nil {
		slog.WarnContext(ctx, "Password reset verification failed",
			slog.String("component", "auth"),
			slog.String("event", "auth.password_reset.failed"),
			slog.String("attempted_email", email),
		)
		response.FromError(c, txErr)
		return
	}

	if h.sseDisc != nil {
		h.sseDisc.DisconnectUser(targetUser.ID)
	}
	slog.InfoContext(ctx, "Password reset completed via OTP",
		slog.String("component", "auth"),
		slog.String("event", "auth.password_reset.success"),
		slog.Uint64("user_id", uint64(targetUser.ID)),
		slog.String("user_email", targetUser.Email),
	)
	h.clearRefreshCookie(c)
	response.OK(c, gin.H{"message": "Đặt lại mật khẩu thành công. Vui lòng đăng nhập lại bằng mật khẩu mới."})
}

// SSOProviders reports which university OAuth2/OIDC providers are enabled on the server.
func (h *AuthV2Handler) SSOProviders(c *gin.Context) {
	googleEnabled := h.cfg != nil && h.cfg.SSO.GoogleClientID != "" && h.cfg.SSO.GoogleClientSecret != ""
	msEnabled := h.cfg != nil && h.cfg.SSO.MicrosoftClientID != "" && h.cfg.SSO.MicrosoftClientSecret != ""
	var domains []string
	if h.cfg != nil {
		domains = h.cfg.SSO.AllowedDomains
	}
	response.OK(c, gin.H{
		"providers": []gin.H{
			{"id": "google", "name": "Google Workspace", "enabled": googleEnabled},
			{"id": "microsoft", "name": "Microsoft 365", "enabled": msEnabled},
		},
		"allowed_domains": domains,
	})
}

func (h *AuthV2Handler) signSSOState(provider, nonce string) string {
	mac := hmac.New(sha256.New, []byte(h.cfg.JWT.Secret))
	mac.Write([]byte(provider + "|" + nonce))
	sig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	return provider + "." + nonce + "." + sig
}

func (h *AuthV2Handler) verifySSOState(expectedProvider, raw string) bool {
	parts := strings.Split(raw, ".")
	if len(parts) != 3 || parts[0] != expectedProvider {
		return false
	}
	expected := h.signSSOState(expectedProvider, parts[1])
	return hmac.Equal([]byte(expected), []byte(raw))
}

// SSOLogin redirects the browser to Google Workspace or Microsoft 365 OAuth2 authorization screen.
func (h *AuthV2Handler) SSOLogin(c *gin.Context) {
	provider := strings.ToLower(strings.TrimSpace(c.Param("provider")))
	nonce, err := generateOpaqueToken(16)
	if err != nil {
		response.FromError(c, apperror.ErrInternal.Wrap(err))
		return
	}
	state := h.signSSOState(provider, nonce)
	redirectURI := fmt.Sprintf("%s/api/auth/sso/%s/callback", h.cfg.SSO.BackendPublicURL, provider)

	var authURL string
	switch provider {
	case "google":
		if h.cfg.SSO.GoogleClientID == "" || h.cfg.SSO.GoogleClientSecret == "" {
			response.FromError(c, apperror.ErrBadRequest)
			return
		}
		v := url.Values{}
		v.Set("client_id", h.cfg.SSO.GoogleClientID)
		v.Set("redirect_uri", redirectURI)
		v.Set("response_type", "code")
		v.Set("scope", "openid email profile")
		v.Set("state", state)
		v.Set("prompt", "select_account")
		authURL = "https://accounts.google.com/o/oauth2/v2/auth?" + v.Encode()
	case "microsoft":
		if h.cfg.SSO.MicrosoftClientID == "" || h.cfg.SSO.MicrosoftClientSecret == "" {
			response.FromError(c, apperror.ErrBadRequest)
			return
		}
		tenant := h.cfg.SSO.MicrosoftTenantID
		if tenant == "" {
			tenant = "common"
		}
		v := url.Values{}
		v.Set("client_id", h.cfg.SSO.MicrosoftClientID)
		v.Set("redirect_uri", redirectURI)
		v.Set("response_type", "code")
		v.Set("scope", "openid email profile User.Read")
		v.Set("state", state)
		authURL = fmt.Sprintf("https://login.microsoftonline.com/%s/oauth2/v2.0/authorize?%s", tenant, v.Encode())
	default:
		response.FromError(c, apperror.ErrNotFound)
		return
	}

	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(ssoStateCookieName, state, 600, "/api/auth/sso", "", h.cookieSecure(c), true)
	response.Redirect(c, http.StatusFound, authURL)
}

// SSOCallback validates the OAuth2 callback, exchanges the authorization code, matches or provisions
// the university user, and redirects to the frontend with a one-time short-lived sso_code.
func (h *AuthV2Handler) SSOCallback(c *gin.Context) {
	provider := strings.ToLower(strings.TrimSpace(c.Param("provider")))
	state := c.Query("state")
	code := c.Query("code")
	cookieState, cookieErr := c.Cookie(ssoStateCookieName)
	c.SetCookie(ssoStateCookieName, "", -1, "/api/auth/sso", "", h.cookieSecure(c), true)

	failRedirect := func(reason string) {
		response.Redirect(c, http.StatusFound, fmt.Sprintf("%s/login?sso_error=%s", h.cfg.SSO.FrontendURL, url.QueryEscape(reason)))
	}

	if cookieErr != nil || state == "" || code == "" || state != cookieState || !h.verifySSOState(provider, state) {
		failRedirect("invalid_state")
		return
	}

	email, fullName, err := h.fetchSSOUserInfo(c.Request.Context(), provider, code)
	if err != nil || !validator.IsValidEmail(email) {
		failRedirect("provider_auth_failed")
		return
	}
	email = validator.NormalizeEmail(email)

	if len(h.cfg.SSO.AllowedDomains) > 0 && !domainAllowed(email, h.cfg.SSO.AllowedDomains) {
		failRedirect("domain_not_allowed")
		return
	}

	var user models.User
	if err := h.db.WithContext(c.Request.Context()).Where("email = ?", email).First(&user).Error; err != nil {
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			failRedirect("server_error")
			return
		}
		if strings.TrimSpace(fullName) == "" {
			fullName = strings.SplitN(email, "@", 2)[0]
		}
		randomPwd, _ := generateOpaqueToken(24)
		hash, _ := bcrypt.GenerateFromPassword([]byte(randomPwd), bcrypt.DefaultCost)
		user = models.User{
			Email:        email,
			PasswordHash: string(hash),
			FullName:     utils.TruncateRunes(fullName, 100),
			Role:         models.RoleStudent,
			AuthProvider: provider,
			TokenVersion: 1,
		}
		if err := h.db.WithContext(c.Request.Context()).Create(&user).Error; err != nil {
			failRedirect("provision_failed")
			return
		}
	}

	sessionID, err := utils.GenerateSessionID()
	if err != nil {
		failRedirect("session_error")
		return
	}
	if err := h.db.WithContext(c.Request.Context()).Model(&models.User{}).Where("id = ?", user.ID).Updates(map[string]any{
		"active_session_id": sessionID,
		"auth_provider":     provider,
	}).Error; err != nil {
		failRedirect("session_error")
		return
	}
	if h.sseDisc != nil {
		h.sseDisc.DisconnectUser(user.ID)
	}

	exchangeCode, err := generateOpaqueToken(24)
	if err != nil {
		failRedirect("session_error")
		return
	}
	h.ssoMu.Lock()
	now := time.Now()
	for k, v := range h.ssoCodes {
		if now.After(v.ExpiresAt) {
			delete(h.ssoCodes, k)
		}
	}
	h.ssoCodes[exchangeCode] = ssoPendingExchange{
		UserID:    user.ID,
		SessionID: sessionID,
		ExpiresAt: now.Add(ssoExchangeTTL),
	}
	h.ssoMu.Unlock()

	response.Redirect(c, http.StatusFound, fmt.Sprintf("%s/login?sso_code=%s", h.cfg.SSO.FrontendURL, url.QueryEscape(exchangeCode)))
}

// SSOExchange consumes a one-time sso_code, sets the HttpOnly refresh cookie, and returns LoginResponse.
func (h *AuthV2Handler) SSOExchange(c *gin.Context) {
	var req dto.SSOExchangeRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}
	h.ssoMu.Lock()
	entry, ok := h.ssoCodes[req.Code]
	if ok {
		delete(h.ssoCodes, req.Code)
	}
	h.ssoMu.Unlock()
	if !ok || time.Now().After(entry.ExpiresAt) {
		response.FromError(c, apperror.ErrInvalidToken)
		return
	}

	var user models.User
	if err := h.db.WithContext(c.Request.Context()).First(&user, entry.UserID).Error; err != nil {
		response.FromError(c, apperror.ErrUserInactive)
		return
	}
	tv := user.TokenVersion
	if tv == 0 {
		tv = 1
	}
	jwtToken, err := utils.GenerateJWTWithSession(user.ID, user.Email, user.Role, entry.SessionID, tv, h.cfg.JWT.Secret, h.cfg.JWT.Expiry)
	if err != nil {
		response.FromError(c, apperror.ErrFailedToGenToken.Wrap(err))
		return
	}
	_ = h.IssueRefreshCookie(c, user.ID, entry.SessionID)

	slog.InfoContext(c.Request.Context(), "User signed in via university SSO",
		slog.String("component", "auth"),
		slog.String("event", "auth.sso.success"),
		slog.Uint64("user_id", uint64(user.ID)),
		slog.String("user_email", user.Email),
		slog.String("provider", user.AuthProvider),
	)

	response.OK(c, dto.LoginResponse{
		Token: jwtToken,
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
		ExpiresAt: time.Now().Add(h.cfg.JWT.Expiry).Unix(),
	})
}

func (h *AuthV2Handler) fetchSSOUserInfo(ctx context.Context, provider, code string) (string, string, error) {
	redirectURI := fmt.Sprintf("%s/api/auth/sso/%s/callback", h.cfg.SSO.BackendPublicURL, provider)
	form := url.Values{}
	form.Set("code", code)
	form.Set("redirect_uri", redirectURI)
	form.Set("grant_type", "authorization_code")

	var tokenEndpoint, userInfoEndpoint string
	switch provider {
	case "google":
		form.Set("client_id", h.cfg.SSO.GoogleClientID)
		form.Set("client_secret", h.cfg.SSO.GoogleClientSecret)
		tokenEndpoint = "https://oauth2.googleapis.com/token"
		userInfoEndpoint = "https://www.googleapis.com/oauth2/v2/userinfo"
	case "microsoft":
		tenant := h.cfg.SSO.MicrosoftTenantID
		if tenant == "" {
			tenant = "common"
		}
		form.Set("client_id", h.cfg.SSO.MicrosoftClientID)
		form.Set("client_secret", h.cfg.SSO.MicrosoftClientSecret)
		tokenEndpoint = fmt.Sprintf("https://login.microsoftonline.com/%s/oauth2/v2.0/token", tenant)
		userInfoEndpoint = "https://graph.microsoft.com/v1.0/me"
	default:
		return "", "", errors.New("unsupported provider")
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, tokenEndpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return "", "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := h.httpClient.Do(req)
	if err != nil {
		return "", "", err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return "", "", fmt.Errorf("token exchange status %d", resp.StatusCode)
	}
	var tokenPayload struct {
		AccessToken string `json:"access_token"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&tokenPayload); err != nil || tokenPayload.AccessToken == "" {
		return "", "", errors.New("missing access_token")
	}

	uReq, err := http.NewRequestWithContext(ctx, http.MethodGet, userInfoEndpoint, nil)
	if err != nil {
		return "", "", err
	}
	uReq.Header.Set("Authorization", "Bearer "+tokenPayload.AccessToken)
	uResp, err := h.httpClient.Do(uReq)
	if err != nil {
		return "", "", err
	}
	defer func() { _ = uResp.Body.Close() }()
	if uResp.StatusCode != http.StatusOK {
		return "", "", fmt.Errorf("userinfo status %d", uResp.StatusCode)
	}
	var profile map[string]any
	if err := json.NewDecoder(io.LimitReader(uResp.Body, 1<<20)).Decode(&profile); err != nil {
		return "", "", err
	}

	email, _ := profile["email"].(string)
	if email == "" {
		email, _ = profile["mail"].(string)
	}
	if email == "" {
		email, _ = profile["userPrincipalName"].(string)
	}
	name, _ := profile["name"].(string)
	if name == "" {
		name, _ = profile["displayName"].(string)
	}
	return email, name, nil
}

func domainAllowed(email string, allowed []string) bool {
	parts := strings.SplitN(strings.ToLower(strings.TrimSpace(email)), "@", 2)
	if len(parts) != 2 {
		return false
	}
	dom := parts[1]
	for _, a := range allowed {
		if strings.EqualFold(strings.TrimSpace(a), dom) {
			return true
		}
	}
	return false
}
