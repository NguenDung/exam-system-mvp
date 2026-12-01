package handlers

import (
	"exam-system-mvp/apperror"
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

	items, total, err := h.appealService.GetHistory(c.Request.Context(), studentID, query)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.StudentHistoryResponse{
		Items:      items,
		History:    items,
		Pagination: dto.NewPaginationMeta(query.Page, query.EffectivePageSize(), total),
	})
}

// StudentGetHistoryDetail godoc
// @Summary Xem chi tiết bài làm trong lịch sử (chỉ hiện đáp án đúng sau khi đóng ca thi)
// @Tags Student Appeals & History
// @Produce json
// @Security BearerAuth
// @Param submissionId path int true "ID lượt thi"
// @Success 200 {object} dto.StudentHistoryDetailResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/student/history/{submissionId} [get]
func (h *AppealHandler) StudentGetHistoryDetail(c *gin.Context) {
	userIDVal, _ := c.Get("user_id")
	studentID := userIDVal.(uint)

	submissionID, ok := parseUintParam(c, "submissionId")
	if !ok {
		return
	}

	res, err := h.appealService.GetHistoryDetail(c.Request.Context(), submissionID, studentID)
	if err != nil {
		response.FromError(c, err)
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
// @Failure 422 {object} dto.ErrorResponse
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
		response.FromError(c, apperror.ErrSubmissionIDRequired)
		return
	}

	appeal, err := h.appealService.CreateAppeal(c.Request.Context(), studentID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.Created(c, dto.AppealEnvelope{
		Message: response.T(c, "msg.appeal.submitted"),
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

	appeals, total, err := h.appealService.ListExamAppeals(c.Request.Context(), examID, teacherID, query)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.TeacherAppealsResponse{
		Items:      appeals,
		Appeals:    appeals,
		Pagination: dto.NewPaginationMeta(query.Page, query.EffectivePageSize(), total),
	})
}

// TeacherGetAppeal godoc
// @Summary Xem chi tiết đơn phúc khảo và bài làm liên quan
// @Tags Teacher Appeals
// @Produce json
// @Security BearerAuth
// @Param appealId path int true "ID đơn phúc khảo"
// @Success 200 {object} dto.TeacherAppealDetailResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/appeals/{appealId} [get]
func (h *AppealHandler) TeacherGetAppeal(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	appealID, ok := parseUintParam(c, "appealId")
	if !ok {
		return
	}

	detail, err := h.appealService.GetAppealDetail(c.Request.Context(), appealID, teacherID)
	if err != nil {
		response.FromError(c, err)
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

	appeal, err := h.appealService.ReplyAppeal(c.Request.Context(), appealID, teacherID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.AppealEnvelope{
		Message: response.T(c, "msg.appeal.replied"),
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

	appeal, err := h.appealService.RejectAppeal(c.Request.Context(), appealID, teacherID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.AppealEnvelope{
		Message: response.T(c, "msg.appeal.rejected"),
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

	appeal, err := h.appealService.ResolveAppeal(c.Request.Context(), appealID, teacherID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.AppealEnvelope{
		Message: response.T(c, "msg.appeal.resolved"),
		Appeal:  appeal,
	})
}
