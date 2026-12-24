package middleware

import (
	"errors"
	"log/slog"
	"strings"

	"exam-system-mvp/apperror"
	"exam-system-mvp/logger"
	"exam-system-mvp/models"
	"exam-system-mvp/response"
	"exam-system-mvp/utils"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"gorm.io/gorm"
)

// Claims is an alias kept for backward compatibility with existing imports.
type Claims = utils.Claims

// AuthRequired validates JWT and injects live user info into context.
func AuthRequired(jwtSecret string, db *gorm.DB) gin.HandlerFunc {
	return func(c *gin.Context) {
		authHeader := c.GetHeader("Authorization")
		if authHeader == "" {
			response.AbortFromError(c, apperror.ErrAuthHeaderRequired)
			return
		}

		parts := strings.SplitN(authHeader, " ", 2)
		if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") {
			response.AbortFromError(c, apperror.ErrAuthHeaderInvalid)
			return
		}

		tokenStr := parts[1]

		claims := &Claims{}
		token, err := jwt.ParseWithClaims(tokenStr, claims, func(t *jwt.Token) (interface{}, error) {
			if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
				return nil, jwt.ErrSignatureInvalid
			}
			return []byte(jwtSecret), nil
		})

		if err != nil || !token.Valid {
			response.AbortFromError(c, apperror.ErrInvalidToken)
			return
		}

		role := claims.Role
		email := claims.Email
		isAdmin := false
		sidPrefix := logger.SessionPrefix(claims.SessionID)
		if db != nil {
			var user models.User
			if err := db.WithContext(c.Request.Context()).
				Select("id, email, role, is_admin, active_session_id, token_version").
				Where("id = ?", claims.UserID).
				First(&user).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					slog.WarnContext(c.Request.Context(), "Rejected token for inactive or deleted account",
						slog.String("component", "auth"),
						slog.String("event", "auth.session.rejected"),
						slog.Uint64("user_id", uint64(claims.UserID)),
						slog.String("user_email", email),
						slog.String("session_id", sidPrefix),
						slog.String("reason", "user_inactive"),
					)
					response.AbortFromError(c, apperror.ErrUserInactive)
				} else {
					response.AbortFromError(c, apperror.ErrSessionVerifyError.Wrap(err))
				}
				return
			}
			// Enforce 2A Single Active Session & token_version revocation.
			if claims.SessionID == "" || user.ActiveSessionID == "" || claims.SessionID != user.ActiveSessionID {
				slog.WarnContext(c.Request.Context(), "Rejected superseded or revoked session",
					slog.String("component", "auth"),
					slog.String("event", "auth.session.rejected"),
					slog.Uint64("user_id", uint64(user.ID)),
					slog.String("user_email", user.Email),
					slog.String("user_role", user.Role),
					slog.String("session_id", sidPrefix),
					slog.String("reason", "session_mismatch"),
				)
				response.AbortFromError(c, apperror.ErrSessionRevoked)
				return
			}
			expectedVersion := user.TokenVersion
			if expectedVersion == 0 {
				expectedVersion = 1
			}
			if claims.TokenVersion == 0 || claims.TokenVersion != expectedVersion {
				slog.WarnContext(c.Request.Context(), "Rejected outdated token version",
					slog.String("component", "auth"),
					slog.String("event", "auth.session.rejected"),
					slog.Uint64("user_id", uint64(user.ID)),
					slog.String("user_email", user.Email),
					slog.String("user_role", user.Role),
					slog.String("session_id", sidPrefix),
					slog.String("reason", "token_version_mismatch"),
				)
				response.AbortFromError(c, apperror.ErrSessionRevoked)
				return
			}
			role = user.Role
			email = user.Email
			isAdmin = user.IsAdmin
		}

		c.Set("user_id", claims.UserID)
		c.Set("email", email)
		c.Set("role", role)
		c.Set("is_admin", isAdmin)
		c.Set("session_id", sidPrefix)
		c.Request = c.Request.WithContext(logger.WithActor(c.Request.Context(), logger.Actor{
			UserID:        claims.UserID,
			Email:         email,
			Role:          role,
			SessionPrefix: sidPrefix,
		}))
		c.Next()
	}
}

// RequireAdmin restricts access to administrator accounts (is_admin == true).
func RequireAdmin() gin.HandlerFunc {
	return func(c *gin.Context) {
		if !c.GetBool("is_admin") {
			response.AbortFromError(c, apperror.ErrPermissionDenied)
			return
		}
		c.Next()
	}
}

// RequireRole returns a middleware that allows only the specified roles.
func RequireRole(roles ...string) gin.HandlerFunc {
	allowed := make(map[string]struct{}, len(roles))
	for _, r := range roles {
		allowed[r] = struct{}{}
	}

	return func(c *gin.Context) {
		role, _ := c.Get("role")
		roleStr, _ := role.(string)
		if _, ok := allowed[roleStr]; !ok {
			response.AbortFromError(c, apperror.ErrInsufficientRole)
			return
		}
		c.Next()
	}
}
