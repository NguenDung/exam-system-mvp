package response

import (
	"errors"
	"net/http"
	"strings"

	"exam-system-mvp/apperror"
	"exam-system-mvp/i18n"
	"exam-system-mvp/validator"

	"github.com/gin-gonic/gin"
)

const (
	requestIDContextKey = "request_id"
	traceIDContextKey   = "trace_id"
)

// ErrorResponse is the standardized error structure returned across all endpoints and middleware.
type ErrorResponse struct {
	Status    int      `json:"status"`
	Code      string   `json:"code,omitempty"`
	Error     string   `json:"error"`
	Details   []string `json:"details,omitempty"`
	RequestID string   `json:"request_id,omitempty"`
	TraceID   string   `json:"trace_id,omitempty"`
}

// MessageResponse is the standardized payload for simple confirmation messages.
type MessageResponse struct {
	Message string `json:"message"`
}

// RequestID extracts the correlation request_id from the Gin context.
func RequestID(c *gin.Context) string {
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

// TraceID extracts trace_id from the Gin context, falling back to request_id.
func TraceID(c *gin.Context) string {
	if c == nil {
		return ""
	}
	if val, exists := c.Get(traceIDContextKey); exists {
		if id, ok := val.(string); ok && id != "" {
			return id
		}
	}
	return RequestID(c)
}

// T translates an i18n message key using the request's Accept-Language context.
func T(c *gin.Context, key string, args ...any) string {
	return i18n.Translate(c, key, args...)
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

// MessageKey sends an HTTP 200 localized MessageResponse for the given i18n key.
func MessageKey(c *gin.Context, key string, args ...any) {
	Message(c, i18n.Translate(c, key, args...))
}

func buildErrorResponse(c *gin.Context, status int, code, msg string, details []string) ErrorResponse {
	return ErrorResponse{
		Status:    status,
		Code:      code,
		Error:     msg,
		Details:   details,
		RequestID: RequestID(c),
		TraceID:   TraceID(c),
	}
}

// Error sends a standardized ErrorResponse with the given HTTP status code.
func Error(c *gin.Context, status int, msg string) {
	c.JSON(status, buildErrorResponse(c, status, "", msg, nil))
}

// AbortError aborts middleware execution and writes a standardized ErrorResponse.
func AbortError(c *gin.Context, status int, msg string) {
	c.AbortWithStatusJSON(status, buildErrorResponse(c, status, "", msg, nil))
}

func resolveAppError(c *gin.Context, err error) (int, ErrorResponse) {
	lang := i18n.FromContext(c)

	var maxBytesErr *http.MaxBytesError
	if errors.As(err, &maxBytesErr) {
		ae := apperror.ErrPayloadTooLarge
		return ae.HTTPStatus, buildErrorResponse(c, ae.HTTPStatus, ae.Code, ae.LocalizedMessage(lang), nil)
	}

	appErr, ok := apperror.As(err)
	if !ok {
		if err != nil {
			_ = c.Error(err)
		}
		ae := apperror.ErrInternal
		return ae.HTTPStatus, buildErrorResponse(c, ae.HTTPStatus, ae.Code, ae.LocalizedMessage(lang), nil)
	}

	if appErr.Internal {
		if appErr.Cause != nil {
			_ = c.Error(appErr)
		} else {
			_ = c.Error(err)
		}
		return appErr.HTTPStatus, buildErrorResponse(c, appErr.HTTPStatus, appErr.Code, appErr.LocalizedMessage(lang), nil)
	}

	return appErr.HTTPStatus, buildErrorResponse(c, appErr.HTTPStatus, appErr.Code, appErr.LocalizedMessage(lang), nil)
}

// FromError maps any cataloged *apperror.AppError or unexpected error into a
// localized, client-safe HTTP response without leaking internal/DB details.
func FromError(c *gin.Context, err error) {
	status, payload := resolveAppError(c, err)
	c.JSON(status, payload)
}

// AbortFromError aborts middleware execution with a localized cataloged error response.
func AbortFromError(c *gin.Context, err error) {
	status, payload := resolveAppError(c, err)
	c.AbortWithStatusJSON(status, payload)
}

func BadRequest(c *gin.Context, msg string) {
	Error(c, http.StatusBadRequest, msg)
}

// ValidationError formats binding/validator errors into localized field-level messages
// without exposing internal Go struct names. Oversized request bodies return HTTP 413.
func ValidationError(c *gin.Context, err error) {
	var maxBytesErr *http.MaxBytesError
	if errors.As(err, &maxBytesErr) {
		FromError(c, apperror.ErrPayloadTooLarge)
		return
	}

	lang := i18n.FromContext(c)
	if details, ok := validator.FieldErrors(err); ok {
		ae := apperror.ErrValidationFailed
		msg := i18n.T(lang, ae.MessageKey, strings.Join(details, "; "))
		c.JSON(ae.HTTPStatus, buildErrorResponse(c, ae.HTTPStatus, ae.Code, msg, details))
		return
	}

	FromError(c, apperror.ErrInvalidPayload)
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

func UnprocessableEntity(c *gin.Context, msg string) {
	Error(c, http.StatusUnprocessableEntity, msg)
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
		msg = i18n.Translate(c, apperror.ErrInternal.MessageKey)
	}
	c.JSON(http.StatusInternalServerError, buildErrorResponse(c, http.StatusInternalServerError, apperror.ErrInternal.Code, msg, nil))
}
