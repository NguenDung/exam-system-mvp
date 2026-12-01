package middleware

import (
	"errors"
	"net/http"
	"strings"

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
			response.AbortError(c, http.StatusUnauthorized, "Authorization header required")
			return
		}

		parts := strings.SplitN(authHeader, " ", 2)
		if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") {
			response.AbortError(c, http.StatusUnauthorized, "Invalid Authorization header format")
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
			response.AbortError(c, http.StatusUnauthorized, "Invalid or expired token")
			return
		}

		role := claims.Role
		email := claims.Email
		if db != nil {
			var user models.User
			if err := db.Select("id, email, role").Where("id = ?", claims.UserID).First(&user).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					response.AbortError(c, http.StatusUnauthorized, "User account not found or deactivated")
				} else {
					_ = c.Error(err)
					response.AbortError(c, http.StatusInternalServerError, "Failed to verify user session")
				}
				return
			}
			role = user.Role
			email = user.Email
		}

		c.Set("user_id", claims.UserID)
		c.Set("email", email)
		c.Set("role", role)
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
			response.AbortError(c, http.StatusForbidden, "Access denied: insufficient role")
			return
		}
		c.Next()
	}
}
