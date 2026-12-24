package response

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"exam-system-mvp/apperror"
	"exam-system-mvp/i18n"
	"exam-system-mvp/validator"

	"github.com/gin-gonic/gin"
)

const (
	requestIDContextKey    = "request_id"
	traceIDContextKey      = "trace_id"
	ResponseCodeContextKey = "response_code"
	ResponseCodeHeader     = "X-Response-Code"

	// Standardized 2xx Success Response Codes
	CodeOK        = "SUCCESS_OK"
	CodeCreated   = "SUCCESS_CREATED"
	CodeAccepted  = "SUCCESS_ACCEPTED"
	CodeNoContent = "SUCCESS_NO_CONTENT"

	// Standardized 3xx Redirection / Cache Response Codes
	CodeMovedPermanently  = "REDIRECT_MOVED_PERMANENTLY"
	CodeFound             = "REDIRECT_FOUND"
	CodeSeeOther          = "REDIRECT_SEE_OTHER"
	CodeNotModified       = "REDIRECT_NOT_MODIFIED"
	CodeTemporaryRedirect = "REDIRECT_TEMPORARY"
	CodePermanentRedirect = "REDIRECT_PERMANENT"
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
	Status    int    `json:"status,omitempty"`
	Code      string `json:"code,omitempty"`
	Message   string `json:"message"`
	RequestID string `json:"request_id,omitempty"`
	TraceID   string `json:"trace_id,omitempty"`
}

// StatusClass returns the coarse HTTP status class ("1xx", "2xx", "3xx", "4xx", "5xx").
func StatusClass(status int) string {
	switch {
	case status >= 500:
		return "5xx"
	case status >= 400:
		return "4xx"
	case status >= 300:
		return "3xx"
	case status >= 200:
		return "2xx"
	default:
		return "1xx"
	}
}

// DefaultCodeForStatus maps any HTTP status code (2xx, 3xx, 4xx, 5xx) to a canonical response code.
func DefaultCodeForStatus(status int) string {
	switch status {
	case http.StatusOK:
		return CodeOK
	case http.StatusCreated:
		return CodeCreated
	case http.StatusAccepted:
		return CodeAccepted
	case http.StatusNoContent:
		return CodeNoContent
	case http.StatusMovedPermanently:
		return CodeMovedPermanently
	case http.StatusFound:
		return CodeFound
	case http.StatusSeeOther:
		return CodeSeeOther
	case http.StatusNotModified:
		return CodeNotModified
	case http.StatusTemporaryRedirect:
		return CodeTemporaryRedirect
	case http.StatusPermanentRedirect:
		return CodePermanentRedirect
	case http.StatusBadRequest:
		return apperror.ErrBadRequest.Code
	case http.StatusUnauthorized:
		return apperror.ErrUnauthorized.Code
	case http.StatusForbidden:
		return apperror.ErrForbidden.Code
	case http.StatusNotFound:
		return apperror.ErrNotFound.Code
	case http.StatusMethodNotAllowed:
		return apperror.ErrMethodNotAllowed.Code
	case http.StatusConflict:
		return apperror.ErrConflict.Code
	case http.StatusRequestEntityTooLarge:
		return apperror.ErrPayloadTooLarge.Code
	case http.StatusUnprocessableEntity:
		return apperror.ErrUnprocessableEntity.Code
	case http.StatusPreconditionRequired:
		return apperror.ErrPreconditionRequired.Code
	case http.StatusTooManyRequests:
		return apperror.ErrTooManyRequests.Code
	default:
		switch {
		case status >= 500:
			return apperror.ErrInternal.Code
		case status >= 400:
			return apperror.ErrBadRequest.Code
		case status >= 300:
			return CodeFound
		default:
			return CodeOK
		}
	}
}

func markResponseCode(c *gin.Context, status int, code string) string {
	resolved := strings.TrimSpace(code)
	if resolved == "" {
		resolved = DefaultCodeForStatus(status)
	}
	if c != nil {
		c.Set(ResponseCodeContextKey, resolved)
		c.Header(ResponseCodeHeader, resolved)
	}
	return resolved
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

// enrichSuccessPayload attaches unified response metadata (code, status/http_status, request_id, trace_id)
// to JSON object payloads without clobbering any existing domain fields (such as a string "status" field).
func enrichSuccessPayload(c *gin.Context, status int, code string, payload interface{}) interface{} {
	if payload == nil {
		out := gin.H{
			"status": status,
			"code":   code,
		}
		if reqID := RequestID(c); reqID != "" {
			out["request_id"] = reqID
		}
		if traceID := TraceID(c); traceID != "" {
			out["trace_id"] = traceID
		}
		return out
	}

	raw, err := json.Marshal(payload)
	if err != nil {
		return payload
	}
	trimmed := strings.TrimSpace(string(raw))
	if !strings.HasPrefix(trimmed, "{") {
		return payload
	}

	var obj map[string]interface{}
	if err := json.Unmarshal(raw, &obj); err != nil {
		return payload
	}

	if existingCode, ok := obj["code"]; !ok || existingCode == "" || existingCode == nil {
		obj["code"] = code
	}
	if _, hasStatus := obj["status"]; !hasStatus {
		obj["status"] = status
	} else {
		obj["http_status"] = status
	}
	if reqID := RequestID(c); reqID != "" {
		if _, exists := obj["request_id"]; !exists {
			obj["request_id"] = reqID
		}
	}
	if traceID := TraceID(c); traceID != "" {
		if _, exists := obj["trace_id"]; !exists {
			obj["trace_id"] = traceID
		}
	}
	return obj
}

// JSONWithCode sends a standardized JSON response with an explicit status and response code.
func JSONWithCode(c *gin.Context, status int, code string, payload interface{}) {
	resolved := markResponseCode(c, status, code)
	if status >= 200 && status < 300 {
		c.JSON(status, enrichSuccessPayload(c, status, resolved, payload))
		return
	}
	c.JSON(status, payload)
}

// JSON sends a typed response struct with the given HTTP status code and canonical response code.
func JSON(c *gin.Context, status int, payload interface{}) {
	JSONWithCode(c, status, DefaultCodeForStatus(status), payload)
}

// OK sends an HTTP 200 JSON response with SUCCESS_OK metadata.
func OK(c *gin.Context, payload interface{}) {
	JSONWithCode(c, http.StatusOK, CodeOK, payload)
}

// OKWithCode sends an HTTP 200 JSON response with a custom domain success code.
func OKWithCode(c *gin.Context, code string, payload interface{}) {
	JSONWithCode(c, http.StatusOK, code, payload)
}

// Created sends an HTTP 201 JSON response with SUCCESS_CREATED metadata.
func Created(c *gin.Context, payload interface{}) {
	JSONWithCode(c, http.StatusCreated, CodeCreated, payload)
}

// CreatedWithCode sends an HTTP 201 JSON response with a custom domain created code.
func CreatedWithCode(c *gin.Context, code string, payload interface{}) {
	JSONWithCode(c, http.StatusCreated, code, payload)
}

// Accepted sends an HTTP 202 JSON response with SUCCESS_ACCEPTED metadata.
func Accepted(c *gin.Context, payload interface{}) {
	JSONWithCode(c, http.StatusAccepted, CodeAccepted, payload)
}

// NoContent sends an HTTP 204 response with SUCCESS_NO_CONTENT response code metadata.
func NoContent(c *gin.Context) {
	markResponseCode(c, http.StatusNoContent, CodeNoContent)
	c.Status(http.StatusNoContent)
}

// Redirect sends a 3xx HTTP redirect (301/302/303/307/308) with standardized response code metadata.
func Redirect(c *gin.Context, status int, location string) {
	if status < 300 || status >= 400 {
		status = http.StatusFound
	}
	markResponseCode(c, status, DefaultCodeForStatus(status))
	c.Redirect(status, location)
}

// NotModified sends an HTTP 304 response with REDIRECT_NOT_MODIFIED metadata.
func NotModified(c *gin.Context) {
	markResponseCode(c, http.StatusNotModified, CodeNotModified)
	c.Status(http.StatusNotModified)
}

// Message sends an HTTP 200 response containing a standardized MessageResponse with SUCCESS_OK metadata.
func Message(c *gin.Context, msg string) {
	resolved := markResponseCode(c, http.StatusOK, CodeOK)
	c.JSON(http.StatusOK, MessageResponse{
		Status:    http.StatusOK,
		Code:      resolved,
		Message:   msg,
		RequestID: RequestID(c),
		TraceID:   TraceID(c),
	})
}

// MessageKey sends an HTTP 200 localized MessageResponse for the given i18n key.
func MessageKey(c *gin.Context, key string, args ...any) {
	Message(c, i18n.Translate(c, key, args...))
}

func buildErrorResponse(c *gin.Context, status int, code, msg string, details []string) ErrorResponse {
	resolved := markResponseCode(c, status, code)
	return ErrorResponse{
		Status:    status,
		Code:      resolved,
		Error:     msg,
		Details:   details,
		RequestID: RequestID(c),
		TraceID:   TraceID(c),
	}
}

// Error sends a standardized ErrorResponse with the given HTTP status code.
func Error(c *gin.Context, status int, msg string) {
	c.JSON(status, buildErrorResponse(c, status, DefaultCodeForStatus(status), msg, nil))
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

func NotFound(c *gin.Context, msg string) {
	Error(c, http.StatusNotFound, msg)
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
