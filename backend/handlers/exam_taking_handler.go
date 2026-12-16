package handlers

import (
	"errors"
	"net/http"
	"time"

	"exam-system-mvp/apperror"
	"exam-system-mvp/dto"
	"exam-system-mvp/response"
	"exam-system-mvp/service"

	"github.com/gin-gonic/gin"
)

type ExamTakingHandler struct {
	takingService service.ExamTakingService
}

func NewExamTakingHandler(takingService service.ExamTakingService) *ExamTakingHandler {
	return &ExamTakingHandler{takingService: takingService}
}

// StudentGetAvailableExams godoc
// @Summary Danh sách đề thi khả dụng cho sinh viên (có phân trang)
// @Tags Student Exam
// @Produce json
// @Security BearerAuth
// @Param page query int false "Trang (mặc định 1)"
// @Param page_size query int false "Số dòng mỗi trang (mặc định 20, tối đa 100)"
// @Success 200 {object} dto.AvailableExamsResponse
// @Failure 400 {object} dto.ErrorResponse
// @Router /api/student/exams/available [get]
func (h *ExamTakingHandler) StudentGetAvailableExams(c *gin.Context) {
	userIDVal, _ := c.Get("user_id")
	userID := userIDVal.(uint)

	var query dto.PaginationQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		response.ValidationError(c, err)
		return
	}
	query.Normalize(20)

	exams, total, err := h.takingService.GetAvailableExams(c.Request.Context(), userID, query)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.AvailableExamsResponse{
		Exams:      exams,
		Pagination: dto.NewPaginationMeta(query.Page, query.EffectivePageSize(), total),
	})
}

// StudentLookupExam godoc
// @Summary Tra cứu đề thi bằng mã đề
// @Tags Student Exam
// @Produce json
// @Security BearerAuth
// @Param code query string true "Mã đề thi (VD: IT2026)"
// @Success 200 {object} dto.LookupExamResponse
// @Failure 400 {object} dto.ErrorResponse
// @Failure 403 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 429 {object} dto.ErrorResponse
// @Router /api/student/exams/lookup [get]
func (h *ExamTakingHandler) StudentLookupExam(c *gin.Context) {
	var query dto.LookupExamQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		response.ValidationError(c, err)
		return
	}

	userIDVal, exists := c.Get("user_id")
	var userID uint
	if exists {
		userID = userIDVal.(uint)
	}

	res, err := h.takingService.LookupExam(c.Request.Context(), userID, query)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, res)
}

// StudentStartExam godoc
// @Summary Bắt đầu hoặc tiếp tục làm bài thi
// @Tags Student Exam
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID đề thi"
// @Param request body dto.StartExamRequest false "Xác nhận tham gia thi"
// @Success 200 {object} dto.StartExamResponse
// @Failure 400 {object} dto.ErrorResponse
// @Failure 403 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Failure 428 {object} dto.ErrorResponse
// @Router /api/student/exams/{id}/start [post]
func (h *ExamTakingHandler) StudentStartExam(c *gin.Context) {
	userIDVal, _ := c.Get("user_id")
	userID := userIDVal.(uint)

	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var input dto.StartExamRequest
	if !bindOptionalJSON(c, &input) {
		return
	}

	res, err := h.takingService.StartExam(c.Request.Context(), userID, examID, input)
	if err != nil {
		response.FromError(c, err)
		return
	}

	if res.AutoSubmitted {
		res.Message = response.T(c, "msg.taking.exam_auto_submitted")
	}

	response.OK(c, res)
}

// StudentSaveAnswers godoc
// @Summary Tự động lưu đáp án (Atomic UPSERT)
// @Tags Student Exam
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param attempt_id path int true "ID lượt thi"
// @Param request body dto.SaveAnswersRequest true "Danh sách đáp án"
// @Success 200 {object} dto.SaveAnswersResponse
// @Failure 400 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.AutoSubmittedErrorResponse
// @Router /api/student/attempts/{attempt_id}/save [post]
func (h *ExamTakingHandler) StudentSaveAnswers(c *gin.Context) {
	userIDVal, _ := c.Get("user_id")
	userID := userIDVal.(uint)

	attemptID, ok := parseUintParam(c, "attempt_id")
	if !ok {
		return
	}

	var req dto.SaveAnswersRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	if err := h.takingService.SaveAnswers(c.Request.Context(), userID, attemptID, req); err != nil {
		if errors.Is(err, service.ErrSubmissionWindowClosed) {
			ae := apperror.ErrSubmissionWindowClosed
			response.JSON(c, http.StatusConflict, dto.AutoSubmittedErrorResponse{
				Status:        http.StatusConflict,
				Code:          ae.Code,
				Error:         response.T(c, ae.MessageKey),
				AutoSubmitted: true,
				RequestID:     response.RequestID(c),
				TraceID:       response.TraceID(c),
			})
			return
		}
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.SaveAnswersResponse{
		Message: response.T(c, "msg.taking.answers_saved"),
		SavedAt: time.Now(),
	})
}

// StudentRecordViolation godoc
// @Summary Ghi nhận vi phạm chuyển tab (tự động thu bài khi đủ 3 lần)
// @Tags Anti Cheat
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param attempt_id path int true "ID lượt thi"
// @Param request body dto.ViolationRequest false "Lý do vi phạm"
// @Success 200 {object} dto.ViolationResponse
// @Failure 400 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/student/attempts/{attempt_id}/violation [post]
func (h *ExamTakingHandler) StudentRecordViolation(c *gin.Context) {
	userIDVal, _ := c.Get("user_id")
	userID := userIDVal.(uint)

	attemptID, ok := parseUintParam(c, "attempt_id")
	if !ok {
		return
	}

	var req dto.ViolationRequest
	if !bindOptionalJSON(c, &req) {
		return
	}

	res, err := h.takingService.RecordViolation(c.Request.Context(), userID, attemptID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	res.Message = response.T(c, "msg.taking.violation_recorded")
	response.OK(c, res)
}

// StudentSubmitExam godoc
// @Summary Nộp bài thi chính thức và chấm điểm tự động
// @Tags Student Exam
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param attempt_id path int true "ID lượt thi"
// @Param request body dto.SubmitExamRequest false "Đáp án cuối (tùy chọn)"
// @Success 200 {object} dto.AttemptEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/student/attempts/{attempt_id}/submit [post]
func (h *ExamTakingHandler) StudentSubmitExam(c *gin.Context) {
	userIDVal, _ := c.Get("user_id")
	userID := userIDVal.(uint)

	attemptID, ok := parseUintParam(c, "attempt_id")
	if !ok {
		return
	}

	var req dto.SubmitExamRequest
	if !bindOptionalJSON(c, &req) {
		return
	}

	res, err := h.takingService.SubmitExam(c.Request.Context(), userID, attemptID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	msgKey := "msg.taking.exam_submitted"
	if res.SubmittedAfterGrace {
		msgKey = "msg.taking.exam_submitted_late"
	}

	response.OK(c, dto.AttemptEnvelope{
		Message:               response.T(c, msgKey),
		Attempt:               res.Attempt,
		SubmittedAfterGrace:   res.SubmittedAfterGrace,
		UnappliedAnswersCount: res.UnappliedAnswersCount,
	})
}

// StudentGetAttemptStatus godoc
// @Summary Đồng bộ trạng thái lượt thi đang làm (gia hạn giờ / buộc thu bài từ giảng viên)
// @Tags Student Exam
// @Produce json
// @Security BearerAuth
// @Param attempt_id path int true "ID lượt thi"
// @Success 200 {object} dto.StudentAttemptStatusResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/student/attempts/{attempt_id}/status [get]
func (h *ExamTakingHandler) StudentGetAttemptStatus(c *gin.Context) {
	userIDVal, _ := c.Get("user_id")
	userID := userIDVal.(uint)

	attemptID, ok := parseUintParam(c, "attempt_id")
	if !ok {
		return
	}

	res, err := h.takingService.GetAttemptStatus(c.Request.Context(), userID, attemptID)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, res)
}

// StudentGetResult godoc
// @Summary Xem kết quả bài thi sau khi nộp
// @Tags Student Exam
// @Produce json
// @Security BearerAuth
// @Param attempt_id path int true "ID lượt thi"
// @Success 200 {object} dto.StudentExamResultResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/student/attempts/{attempt_id}/result [get]
func (h *ExamTakingHandler) StudentGetResult(c *gin.Context) {
	userIDVal, _ := c.Get("user_id")
	userID := userIDVal.(uint)

	attemptID, ok := parseUintParam(c, "attempt_id")
	if !ok {
		return
	}

	res, err := h.takingService.GetResult(c.Request.Context(), userID, attemptID)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, res)
}

// StudentListAttempts godoc
// @Summary Danh sách các lượt thi của sinh viên (có phân trang)
// @Tags Student Exam
// @Produce json
// @Security BearerAuth
// @Param page query int false "Trang (mặc định 1)"
// @Param page_size query int false "Số dòng mỗi trang (mặc định 20, tối đa 100)"
// @Success 200 {object} dto.StudentAttemptsResponse
// @Failure 400 {object} dto.ErrorResponse
// @Router /api/student/attempts [get]
func (h *ExamTakingHandler) StudentListAttempts(c *gin.Context) {
	userIDVal, _ := c.Get("user_id")
	userID := userIDVal.(uint)

	var query dto.PaginationQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		response.ValidationError(c, err)
		return
	}
	query.Normalize(20)

	attempts, total, err := h.takingService.ListAttempts(c.Request.Context(), userID, query)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.StudentAttemptsResponse{
		Attempts:   attempts,
		Pagination: dto.NewPaginationMeta(query.Page, query.EffectivePageSize(), total),
	})
}

// GetExamSchedule godoc
// @Summary Lấy thời khóa biểu & lịch thi phân nhóm theo thời gian
// @Tags Schedule
// @Produce json
// @Security BearerAuth
// @Success 200 {object} dto.ExamScheduleResponse
// @Router /api/exams/schedule [get]
func (h *ExamTakingHandler) GetExamSchedule(c *gin.Context) {
	userIDVal, exists := c.Get("user_id")
	if !exists {
		response.FromError(c, apperror.ErrUnauthorized)
		return
	}
	userID := userIDVal.(uint)

	roleVal, _ := c.Get("role")
	role := roleVal.(string)

	res, err := h.takingService.GetExamSchedule(c.Request.Context(), userID, role)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, res)
}
