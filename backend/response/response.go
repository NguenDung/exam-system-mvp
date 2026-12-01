package response

import (
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/go-playground/validator/v10"
)

const requestIDContextKey = "request_id"

// ErrorResponse is the standardized error structure returned across all endpoints and middleware.
type ErrorResponse struct {
	Status    int      `json:"status"`
	Error     string   `json:"error"`
	Details   []string `json:"details,omitempty"`
	RequestID string   `json:"request_id,omitempty"`
}

// MessageResponse is the standardized payload for simple confirmation messages.
type MessageResponse struct {
	Message string `json:"message"`
}

func requestID(c *gin.Context) string {
	if c == nil {
		return ""
	}
	if val, exists := c.Get(requestIDContextKey); exists {
		if id, ok := val.(string); ok {
			return id
		}
	}
	return ""
}

// JSON sends a typed response struct with the given HTTP status code.
func JSON(c *gin.Context, status int, payload interface{}) {
	c.JSON(status, payload)
}

// OK sends an HTTP 200 JSON response.
func OK(c *gin.Context, payload interface{}) {
	c.JSON(http.StatusOK, payload)
}

// Created sends an HTTP 201 JSON response.
func Created(c *gin.Context, payload interface{}) {
	c.JSON(http.StatusCreated, payload)
}

// Message sends an HTTP 200 response containing a standardized MessageResponse.
func Message(c *gin.Context, msg string) {
	c.JSON(http.StatusOK, MessageResponse{Message: msg})
}

// Error sends a standardized ErrorResponse with the given HTTP status code.
func Error(c *gin.Context, status int, msg string) {
	c.JSON(status, ErrorResponse{
		Status:    status,
		Error:     msg,
		RequestID: requestID(c),
	})
}

// AbortError aborts middleware execution and writes a standardized ErrorResponse.
func AbortError(c *gin.Context, status int, msg string) {
	c.AbortWithStatusJSON(status, ErrorResponse{
		Status:    status,
		Error:     msg,
		RequestID: requestID(c),
	})
}

func BadRequest(c *gin.Context, msg string) {
	Error(c, http.StatusBadRequest, msg)
}

// ValidationError formats validator.ValidationErrors into clean field-level messages
// without exposing internal Go struct names.
func ValidationError(c *gin.Context, err error) {
	var validationErrs validator.ValidationErrors
	if errors.As(err, &validationErrs) && len(validationErrs) > 0 {
		details := make([]string, 0, len(validationErrs))
		for _, fe := range validationErrs {
			if fe.Param() != "" {
				details = append(details, fmt.Sprintf("%s failed '%s=%s' validation", fe.Field(), fe.Tag(), fe.Param()))
			} else {
				details = append(details, fmt.Sprintf("%s failed '%s' validation", fe.Field(), fe.Tag()))
			}
		}
		c.JSON(http.StatusBadRequest, ErrorResponse{
			Status:    http.StatusBadRequest,
			Error:     "Validation failed: " + strings.Join(details, "; "),
			Details:   details,
			RequestID: requestID(c),
		})
		return
	}

	Error(c, http.StatusBadRequest, "Invalid request payload")
}

func Unauthorized(c *gin.Context, msg string) {
	Error(c, http.StatusUnauthorized, msg)
}

func Forbidden(c *gin.Context, msg string) {
	Error(c, http.StatusForbidden, msg)
}

func NotFound(c *gin.Context, msg string) {
	Error(c, http.StatusNotFound, msg)
}

func Conflict(c *gin.Context, msg string) {
	Error(c, http.StatusConflict, msg)
}

func PreconditionRequired(c *gin.Context, msg string) {
	Error(c, http.StatusPreconditionRequired, msg)
}

// InternalError attaches the underlying error to gin.Context (so LoggerMiddleware logs it at ERROR level)
// and responds with a safe HTTP 500 ErrorResponse without leaking internal details.
func InternalError(c *gin.Context, err error, msg string) {
	if err != nil {
		_ = c.Error(err)
	}
	if msg == "" {
		msg = "Internal server error"
	}
	Error(c, http.StatusInternalServerError, msg)
}
