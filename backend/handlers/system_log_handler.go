package handlers

import (
	"errors"
	"strings"

	"exam-system-mvp/apperror"
	"exam-system-mvp/logger"
	"exam-system-mvp/response"

	"github.com/gin-gonic/gin"
)

// SystemLogHandler exposes read-only structured log querying & user-trace inspection
// exclusively for system administrators (is_admin == true).
type SystemLogHandler struct {
	baseDir         string
	fallbackAppFile string
}

// NewSystemLogHandler constructs a handler backed by the configured log file path.
func NewSystemLogHandler(logFilePath string) *SystemLogHandler {
	trimmed := strings.TrimSpace(logFilePath)
	if trimmed == "" {
		trimmed = "logs/app.log"
	}
	return &SystemLogHandler{
		baseDir:         logger.ResolveLogBaseDir(trimmed),
		fallbackAppFile: trimmed,
	}
}

type systemLogsQuery struct {
	Date          string `form:"date" binding:"omitempty,max=16"`
	Stream        string `form:"stream" binding:"omitempty,oneof=app error"`
	UserID        uint   `form:"user_id"`
	UserEmail     string `form:"user_email" binding:"omitempty,max=120"`
	TraceID       string `form:"trace_id" binding:"omitempty,max=128"`
	SessionID     string `form:"session_id" binding:"omitempty,max=64"`
	Level         string `form:"level" binding:"omitempty,oneof=DEBUG INFO WARN ERROR debug info warn error"`
	Component     string `form:"component" binding:"omitempty,max=32"`
	Event         string `form:"event" binding:"omitempty,max=64"`
	ResponseClass string `form:"response_class" binding:"omitempty,oneof=2xx 3xx 4xx 5xx"`
	ResponseCode  string `form:"response_code" binding:"omitempty,max=64"`
	Search        string `form:"q" binding:"omitempty,max=120"`
	Limit         int    `form:"limit" binding:"omitempty,min=1,max=200"`
}

// QuerySystemLogs godoc
// @Summary Tra cứu nhật ký hệ thống & truy vết theo người dùng / trace_id (chỉ Admin)
// @Tags Admin System Logs
// @Produce json
// @Security BearerAuth
// @Param date query string false "Ngày log (YYYY-MM-DD, mặc định ngày mới nhất)"
// @Param stream query string false "Luồng log: app | error (mặc định app)"
// @Param user_id query int false "Lọc theo ID người dùng"
// @Param user_email query string false "Lọc theo email người dùng"
// @Param trace_id query string false "Truy vết trọn chuỗi theo trace_id"
// @Param session_id query string false "Lọc theo tiền tố phiên đăng nhập (sid_...)"
// @Param level query string false "Mức độ: DEBUG | INFO | WARN | ERROR"
// @Param component query string false "Thành phần: http | auth | exam | gorm | sse | worker | system"
// @Param event query string false "Tên sự kiện nghiệp vụ"
// @Param response_class query string false "Nhóm mã HTTP: 2xx | 3xx | 4xx | 5xx"
// @Param response_code query string false "Mã phản hồi chuẩn hóa (VD: SUCCESS_OK, SESSION_REVOKED)"
// @Param q query string false "Tìm kiếm tự do trong nội dung log, path, SQL, lỗi"
// @Param limit query int false "Số dòng tối đa trả về (mặc định 50, tối đa 200)"
// @Success 200 {object} logger.LogQueryResult
// @Failure 400 {object} dto.ErrorResponse
// @Failure 403 {object} dto.ErrorResponse
// @Router /api/admin/system-logs [get]
func (h *SystemLogHandler) QuerySystemLogs(c *gin.Context) {
	var q systemLogsQuery
	if err := c.ShouldBindQuery(&q); err != nil {
		response.ValidationError(c, err)
		return
	}

	res, err := logger.QueryLogs(h.baseDir, h.fallbackAppFile, logger.LogQuery{
		Date:          q.Date,
		Stream:        q.Stream,
		UserID:        q.UserID,
		UserEmail:     q.UserEmail,
		TraceID:       q.TraceID,
		SessionID:     q.SessionID,
		Level:         q.Level,
		Component:     q.Component,
		Event:         q.Event,
		ResponseClass: q.ResponseClass,
		ResponseCode:  q.ResponseCode,
		Search:        q.Search,
		Limit:         q.Limit,
	})
	if err != nil {
		if errors.Is(err, logger.ErrInvalidLogParam) {
			response.FromError(c, apperror.ErrInvalidParam.WithArgs("date/stream"))
			return
		}
		response.FromError(c, apperror.ErrInternal.Wrap(err))
		return
	}

	response.OK(c, res)
}
