package handlers

import (
	"errors"

	"exam-system-mvp/dto"
	"exam-system-mvp/response"
	"exam-system-mvp/service"

	"github.com/gin-gonic/gin"
)

type AppealHandler struct {
	appealService service.AppealService
}

func NewAppealHandler(svc service.AppealService) *AppealHandler {
	return &AppealHandler{appealService: svc}
}

// StudentGetHistory godoc
// @Summary Lịch sử các bài thi đã làm của sinh viên
// @Tags Student Appeals & History
// @Produce json
// @Security BearerAuth
// @Param page query int false "Trang (mặc định 1)"
// @Param page_size query int false "Số dòng mỗi trang (mặc định 10)"
// @Param q query string false "Từ khóa tìm kiếm"
// @Param appeal_status query string false "Trạng thái phúc khảo (PENDING|REPLIED|REJECTED|RESOLVED)"
// @Success 200 {object} dto.StudentHistoryResponse
// @Failure 400 {object} dto.ErrorResponse
// @Router /api/student/history [get]
func (h *AppealHandler) StudentGetHistory(c *gin.Context) {
	userIDVal, _ := c.Get("user_id")
	studentID := userIDVal.(uint)

	var query dto.StudentHistoryQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		response.ValidationError(c, err)
		return
	}
	query.Normalize(10)

	items, total, err := h.appealService.GetHistory(studentID, query)
	if err != nil {
		response.InternalError(c, err, "Failed to load exam history")
		return
	}

	response.OK(c, dto.StudentHistoryResponse{
		Items:      items,
		History:    items,
		Pagination: dto.NewPaginationMeta(query.Page, query.PageSize, total),
	})
}

// StudentGetHistoryDetail godoc
// @Summary Xem chi tiết bài làm trong lịch sử (chỉ hiện đáp án đúng sau khi đóng ca thi)
// @Tags Student Appeals & History
// @Produce json
// @Security BearerAuth
// @Param submissionId path int true "ID lượt thi"
// @Success 200 {object} map[string]interface{}
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/student/history/{submissionId} [get]
func (h *AppealHandler) StudentGetHistoryDetail(c *gin.Context) {
	userIDVal, _ := c.Get("user_id")
	studentID := userIDVal.(uint)

	submissionID, ok := parseUintParam(c, "submissionId")
	if !ok {
		return
	}

	res, err := h.appealService.GetHistoryDetail(submissionID, studentID)
	if err != nil {
		if errors.Is(err, service.ErrSubmissionNotFound) {
			response.NotFound(c, err.Error())
			return
		}
		response.InternalError(c, err, "Failed to load submission detail")
		return
	}

	response.OK(c, res)
}

// StudentCreateAppeal godoc
// @Summary Gửi đơn phúc khảo điểm bài thi
// @Tags Student Appeals & History
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param request body dto.CreateAppealRequest true "Nội dung đơn phúc khảo"
// @Success 201 {object} dto.AppealEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/student/appeals [post]
func (h *AppealHandler) StudentCreateAppeal(c *gin.Context) {
	userIDVal, _ := c.Get("user_id")
	studentID := userIDVal.(uint)

	var req dto.CreateAppealRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}
	if req.SubmissionID == 0 && req.SubmissionId != 0 {
		req.SubmissionID = req.SubmissionId
	}
	if req.SubmissionID == 0 {
		response.BadRequest(c, "submissionId is required")
		return
	}

	appeal, err := h.appealService.CreateAppeal(studentID, req)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrAppealPendingExists):
			response.Conflict(c, err.Error())
		case errors.Is(err, service.ErrSubmissionNotFound), errors.Is(err, service.ErrExamNotFound):
			response.NotFound(c, err.Error())
		case errors.Is(err, service.ErrAppealContentLength),
			errors.Is(err, service.ErrAppealTitleTooLong),
			errors.Is(err, service.ErrSubmissionNotCompleted),
			errors.Is(err, service.ErrAppealWindowExpired):
			response.BadRequest(c, err.Error())
		default:
			response.InternalError(c, err, "Failed to create appeal")
		}
		return
	}

	response.Created(c, dto.AppealEnvelope{
		Message: "Appeal submitted successfully",
		Appeal:  appeal,
	})
}

// TeacherListExamAppeals godoc
// @Summary Danh sách đơn phúc khảo của một đề thi
// @Tags Teacher Appeals
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID đề thi"
// @Param page query int false "Trang"
// @Param page_size query int false "Số dòng mỗi trang"
// @Param status query string false "Lọc trạng thái"
// @Param q query string false "Từ khóa tìm kiếm"
// @Success 200 {object} dto.TeacherAppealsResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/exams/{id}/appeals [get]
func (h *AppealHandler) TeacherListExamAppeals(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var query dto.ExamAppealsQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		response.ValidationError(c, err)
		return
	}
	query.Normalize(10)

	appeals, total, err := h.appealService.ListExamAppeals(examID, teacherID, query)
	if err != nil {
		if errors.Is(err, service.ErrExamNotFound) {
			response.NotFound(c, "Exam not found")
			return
		}
		response.InternalError(c, err, "Failed to load exam appeals")
		return
	}

	response.OK(c, dto.TeacherAppealsResponse{
		Items:      appeals,
		Appeals:    appeals,
		Pagination: dto.NewPaginationMeta(query.Page, query.PageSize, total),
	})
}

// TeacherGetAppeal godoc
// @Summary Xem chi tiết đơn phúc khảo và bài làm liên quan
// @Tags Teacher Appeals
// @Produce json
// @Security BearerAuth
// @Param appealId path int true "ID đơn phúc khảo"
// @Success 200 {object} map[string]interface{}
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/appeals/{appealId} [get]
func (h *AppealHandler) TeacherGetAppeal(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	appealID, ok := parseUintParam(c, "appealId")
	if !ok {
		return
	}

	detail, err := h.appealService.GetAppealDetail(appealID, teacherID)
	if err != nil {
		if errors.Is(err, service.ErrAppealNotFound) {
			response.NotFound(c, err.Error())
			return
		}
		response.InternalError(c, err, "Failed to load appeal detail")
		return
	}

	response.OK(c, detail)
}

// TeacherReplyAppeal godoc
// @Summary Giảng viên phản hồi đơn phúc khảo
// @Tags Teacher Appeals
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param appealId path int true "ID đơn phúc khảo"
// @Param request body dto.ReplyAppealRequest true "Nội dung phản hồi"
// @Success 200 {object} dto.AppealEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/teacher/appeals/{appealId}/reply [patch]
func (h *AppealHandler) TeacherReplyAppeal(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	appealID, ok := parseUintParam(c, "appealId")
	if !ok {
		return
	}

	var req dto.ReplyAppealRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	appeal, err := h.appealService.ReplyAppeal(appealID, teacherID, req)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrAppealClosed):
			response.Conflict(c, err.Error())
		case errors.Is(err, service.ErrAppealNotFound):
			response.NotFound(c, err.Error())
		default:
			response.InternalError(c, err, "Failed to submit appeal response")
		}
		return
	}

	response.OK(c, dto.AppealEnvelope{
		Message: "Response submitted",
		Appeal:  appeal,
	})
}

// TeacherRejectAppeal godoc
// @Summary Giảng viên từ chối đơn phúc khảo
// @Tags Teacher Appeals
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param appealId path int true "ID đơn phúc khảo"
// @Param request body dto.ActionAppealRequest false "Lý do từ chối (tùy chọn)"
// @Success 200 {object} dto.AppealEnvelope
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/teacher/appeals/{appealId}/reject [patch]
func (h *AppealHandler) TeacherRejectAppeal(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	appealID, ok := parseUintParam(c, "appealId")
	if !ok {
		return
	}

	var req dto.ActionAppealRequest
	if !bindOptionalJSON(c, &req) {
		return
	}

	appeal, err := h.appealService.RejectAppeal(appealID, teacherID, req)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrAppealClosed):
			response.Conflict(c, err.Error())
		case errors.Is(err, service.ErrAppealNotFound):
			response.NotFound(c, err.Error())
		default:
			response.InternalError(c, err, "Failed to reject appeal")
		}
		return
	}

	response.OK(c, dto.AppealEnvelope{
		Message: "Appeal rejected",
		Appeal:  appeal,
	})
}

// TeacherResolveAppeal godoc
// @Summary Giảng viên chấp thuận đơn phúc khảo
// @Tags Teacher Appeals
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param appealId path int true "ID đơn phúc khảo"
// @Param request body dto.ActionAppealRequest false "Ghi chú xử lý (tùy chọn)"
// @Success 200 {object} dto.AppealEnvelope
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/teacher/appeals/{appealId}/resolve [patch]
func (h *AppealHandler) TeacherResolveAppeal(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	appealID, ok := parseUintParam(c, "appealId")
	if !ok {
		return
	}

	var req dto.ActionAppealRequest
	if !bindOptionalJSON(c, &req) {
		return
	}

	appeal, err := h.appealService.ResolveAppeal(appealID, teacherID, req)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrAppealClosed):
			response.Conflict(c, err.Error())
		case errors.Is(err, service.ErrAppealNotFound):
			response.NotFound(c, err.Error())
		default:
			response.InternalError(c, err, "Failed to resolve appeal")
		}
		return
	}

	response.OK(c, dto.AppealEnvelope{
		Message: "Appeal resolved",
		Appeal:  appeal,
	})
}
