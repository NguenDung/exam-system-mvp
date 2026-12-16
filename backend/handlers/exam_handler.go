package handlers

import (
	"fmt"
	"net/http"

	"exam-system-mvp/dto"
	"exam-system-mvp/response"
	"exam-system-mvp/service"

	"github.com/gin-gonic/gin"
)

type ExamHandler struct {
	examService service.ExamService
}

func NewExamHandler(examService service.ExamService) *ExamHandler {
	return &ExamHandler{examService: examService}
}

// TeacherCreateExam godoc
// @Summary Giảng viên tạo đề thi mới
// @Tags Teacher Exams
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param request body dto.CreateExamRequest true "Thông tin đề thi"
// @Success 201 {object} dto.ExamEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Router /api/teacher/exams [post]
func (h *ExamHandler) TeacherCreateExam(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	var req dto.CreateExamRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	exam, err := h.examService.CreateExam(c.Request.Context(), teacherID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.Created(c, dto.ExamEnvelope{
		Message: response.T(c, "msg.exam.created"),
		Exam:    exam,
	})
}

// TeacherCloneExam godoc
// @Summary Tạo bản sao đề thi mới (nháp) kèm toàn bộ câu hỏi từ đề có sẵn
// @Tags Teacher Exams
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID đề thi gốc"
// @Param request body dto.CloneExamRequest false "Thông tin tùy chỉnh cho bản sao (tùy chọn)"
// @Success 201 {object} dto.ExamEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/exams/{id}/clone [post]
func (h *ExamHandler) TeacherCloneExam(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req dto.CloneExamRequest
	if !bindOptionalJSON(c, &req) {
		return
	}

	exam, err := h.examService.CloneExam(c.Request.Context(), teacherID, examID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.Created(c, dto.ExamEnvelope{
		Message: response.T(c, "msg.exam.cloned"),
		Exam:    exam,
	})
}

// TeacherListExams godoc
// @Summary Danh sách đề thi của giảng viên (có phân trang)
// @Tags Teacher Exams
// @Produce json
// @Security BearerAuth
// @Param page query int false "Trang (mặc định 1)"
// @Param page_size query int false "Số dòng mỗi trang (mặc định 20, tối đa 100)"
// @Param scope query string false "Phạm vi: mine (mặc định) hoặc department (mẫu chia sẻ cùng Khoa)"
// @Success 200 {object} dto.ExamsListResponse
// @Failure 400 {object} dto.ErrorResponse
// @Router /api/teacher/exams [get]
func (h *ExamHandler) TeacherListExams(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	var query dto.TeacherExamsListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		response.ValidationError(c, err)
		return
	}
	query.Normalize(20)

	exams, total, dept, err := h.examService.ListExams(c.Request.Context(), teacherID, query)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.ExamsListResponse{
		Exams:      exams,
		Department: dept,
		Pagination: dto.NewPaginationMeta(query.Page, query.EffectivePageSize(), total),
	})
}

// TeacherGetExam godoc
// @Summary Xem chi tiết đề thi và danh sách câu hỏi
// @Tags Teacher Exams
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID đề thi"
// @Success 200 {object} dto.ExamEnvelope
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/exams/{id} [get]
func (h *ExamHandler) TeacherGetExam(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	exam, err := h.examService.GetExam(c.Request.Context(), teacherID, examID)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.ExamEnvelope{Exam: exam})
}

// TeacherUpdateExam godoc
// @Summary Cập nhật thông tin đề thi
// @Tags Teacher Exams
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID đề thi"
// @Param request body dto.UpdateExamRequest true "Thông tin cập nhật"
// @Success 200 {object} dto.ExamEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Failure 422 {object} dto.ErrorResponse
// @Router /api/teacher/exams/{id} [put]
func (h *ExamHandler) TeacherUpdateExam(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req dto.UpdateExamRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	exam, err := h.examService.UpdateExam(c.Request.Context(), teacherID, examID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.ExamEnvelope{
		Message: response.T(c, "msg.exam.updated"),
		Exam:    exam,
	})
}

// TeacherDeleteExam godoc
// @Summary Xóa đề thi và dữ liệu liên quan
// @Tags Teacher Exams
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID đề thi"
// @Success 200 {object} dto.MessageResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/teacher/exams/{id} [delete]
func (h *ExamHandler) TeacherDeleteExam(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	if err := h.examService.DeleteExam(c.Request.Context(), teacherID, examID); err != nil {
		response.FromError(c, err)
		return
	}

	response.MessageKey(c, "msg.exam.deleted")
}

// TeacherPublishExam godoc
// @Summary Xuất bản đề thi cho sinh viên làm bài
// @Tags Teacher Exams
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID đề thi"
// @Success 200 {object} dto.ExamEnvelope
// @Failure 404 {object} dto.ErrorResponse
// @Failure 422 {object} dto.ErrorResponse
// @Router /api/teacher/exams/{id}/publish [patch]
func (h *ExamHandler) TeacherPublishExam(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	exam, err := h.examService.PublishExam(c.Request.Context(), teacherID, examID)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.ExamEnvelope{
		Message: response.T(c, "msg.exam.published"),
		Exam:    exam,
	})
}

// TeacherSetExamShared godoc
// @Summary Bật hoặc tắt chia sẻ mẫu đề thi cho giảng viên cùng Khoa
// @Tags Teacher Exams
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID đề thi"
// @Param request body dto.SetShareRequest true "Trạng thái chia sẻ"
// @Success 200 {object} dto.ExamEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/exams/{id}/share [patch]
func (h *ExamHandler) TeacherSetExamShared(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req dto.SetShareRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	exam, err := h.examService.SetExamShared(c.Request.Context(), teacherID, examID, req.IsShared)
	if err != nil {
		response.FromError(c, err)
		return
	}

	msgKey := "msg.exam.unshared"
	if exam.IsShared {
		msgKey = "msg.exam.shared"
	}
	response.OK(c, dto.ExamEnvelope{
		Message: response.T(c, msgKey),
		Exam:    exam,
	})
}

// TeacherAddQuestions godoc
// @Summary Thêm câu hỏi vào đề thi
// @Tags Teacher Questions
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID đề thi"
// @Param request body dto.AddQuestionsRequest true "Danh sách câu hỏi"
// @Success 201 {object} dto.QuestionsListResponse
// @Failure 400 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/teacher/exams/{id}/questions [post]
func (h *ExamHandler) TeacherAddQuestions(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req dto.AddQuestionsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	createdQuestions, err := h.examService.AddQuestions(c.Request.Context(), teacherID, examID, req.Questions)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.Created(c, dto.QuestionsListResponse{
		Message:   response.T(c, "msg.exam.questions_added"),
		Questions: createdQuestions,
	})
}

// TeacherGetResults godoc
// @Summary Xem bảng điểm và thống kê kết quả đề thi
// @Tags Teacher Results & Audit
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID đề thi"
// @Success 200 {object} dto.ExamResultsResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/exams/{id}/results [get]
func (h *ExamHandler) TeacherGetResults(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	res, err := h.examService.GetResults(c.Request.Context(), teacherID, examID)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, res)
}

// TeacherExportResultsCSV godoc
// @Summary Xuất bảng điểm đề thi ra file CSV UTF-8 BOM
// @Tags Teacher Results & Audit
// @Produce text/csv
// @Security BearerAuth
// @Param id path int true "ID đề thi"
// @Success 200 {file} file
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/exams/{id}/results/export [get]
func (h *ExamHandler) TeacherExportResultsCSV(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	bytesData, fileName, err := h.examService.ExportResultsCSV(c.Request.Context(), teacherID, examID)
	if err != nil {
		response.FromError(c, err)
		return
	}

	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=%s", fileName))
	c.Data(http.StatusOK, "text/csv; charset=utf-8", bytesData)
}

// TeacherGetAttemptDetail godoc
// @Summary Xem chi tiết từng câu hỏi và đáp án bài làm của sinh viên
// @Tags Teacher Results & Audit
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID lượt thi"
// @Success 200 {object} dto.TeacherAttemptDetailResponse
// @Failure 403 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/attempts/{id} [get]
func (h *ExamHandler) TeacherGetAttemptDetail(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	attemptID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	res, err := h.examService.GetAttemptDetail(c.Request.Context(), teacherID, attemptID)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, res)
}

// TeacherUpdateAttemptScore godoc
// @Summary Điều chỉnh điểm bài làm kèm ghi chú và audit log
// @Tags Teacher Results & Audit
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID lượt thi"
// @Param request body dto.UpdateScoreRequest true "Điểm mới và ghi chú"
// @Success 200 {object} dto.AttemptEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Failure 403 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Failure 422 {object} dto.ErrorResponse
// @Router /api/teacher/attempts/{id}/score [patch]
func (h *ExamHandler) TeacherUpdateAttemptScore(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	attemptID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req dto.UpdateScoreRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	attempt, err := h.examService.UpdateAttemptScore(c.Request.Context(), teacherID, attemptID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.AttemptEnvelope{
		Message: response.T(c, "msg.exam.score_updated"),
		Attempt: attempt,
	})
}

// TeacherResetAttempt godoc
// @Summary Xóa lượt làm bài để cho phép sinh viên thi lại
// @Tags Teacher Results & Audit
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID lượt thi"
// @Success 200 {object} dto.MessageResponse
// @Failure 403 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/teacher/attempts/{id} [delete]
func (h *ExamHandler) TeacherResetAttempt(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	attemptID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	if err := h.examService.ResetAttempt(c.Request.Context(), teacherID, attemptID); err != nil {
		response.FromError(c, err)
		return
	}

	response.MessageKey(c, "msg.exam.attempt_reset")
}

// TeacherBulkAddQuestions godoc
// @Summary Nhập câu hỏi hàng loạt trong một transaction
// @Tags Teacher Questions
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID đề thi"
// @Param request body dto.AddQuestionsRequest true "Danh sách câu hỏi"
// @Success 201 {object} dto.QuestionsListResponse
// @Failure 400 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/teacher/exams/{id}/questions/bulk [post]
func (h *ExamHandler) TeacherBulkAddQuestions(c *gin.Context) {
	h.TeacherAddQuestions(c)
}

// TeacherUpdateQuestion godoc
// @Summary Cập nhật câu hỏi trong đề nháp
// @Tags Teacher Questions
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID câu hỏi"
// @Param request body dto.QuestionDTO true "Thông tin câu hỏi"
// @Success 200 {object} dto.QuestionEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Failure 403 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/teacher/questions/{id} [put]
func (h *ExamHandler) TeacherUpdateQuestion(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	questionID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req dto.QuestionDTO
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	q, err := h.examService.UpdateQuestion(c.Request.Context(), teacherID, questionID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.QuestionEnvelope{
		Message:  response.T(c, "msg.exam.question_updated"),
		Question: q,
	})
}

// TeacherDeleteQuestion godoc
// @Summary Xóa câu hỏi khỏi đề nháp
// @Tags Teacher Questions
// @Produce json
// @Security BearerAuth
// @Param question_id path int true "ID câu hỏi"
// @Success 200 {object} dto.MessageResponse
// @Failure 400 {object} dto.ErrorResponse
// @Failure 403 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/teacher/questions/{question_id} [delete]
func (h *ExamHandler) TeacherDeleteQuestion(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	questionID, ok := parseUintParam(c, "question_id")
	if !ok {
		return
	}

	if err := h.examService.DeleteQuestion(c.Request.Context(), teacherID, questionID); err != nil {
		response.FromError(c, err)
		return
	}

	response.MessageKey(c, "msg.exam.question_deleted")
}

// TeacherListReusableQuestions godoc
// @Summary Danh sách câu hỏi từ các đề thi của giảng viên để tái sử dụng (tìm kiếm, lọc theo đề, phân trang)
// @Tags Teacher Questions
// @Produce json
// @Security BearerAuth
// @Param page query int false "Trang (mặc định 1)"
// @Param page_size query int false "Số dòng mỗi trang (mặc định 20, tối đa 100)"
// @Param q query string false "Từ khóa tìm kiếm nội dung câu hỏi hoặc tên/mã đề"
// @Param exam_id query int false "Lọc theo ID đề thi nguồn"
// @Param exclude_exam_id query int false "Loại trừ câu hỏi đang thuộc ID đề thi này"
// @Success 200 {object} dto.TeacherQuestionsListResponse
// @Failure 400 {object} dto.ErrorResponse
// @Router /api/teacher/questions [get]
func (h *ExamHandler) TeacherListReusableQuestions(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	var query dto.TeacherQuestionsListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		response.ValidationError(c, err)
		return
	}
	query.Normalize(20)

	questions, total, err := h.examService.ListReusableQuestions(c.Request.Context(), teacherID, query)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.TeacherQuestionsListResponse{
		Questions:  questions,
		Pagination: dto.NewPaginationMeta(query.Page, query.EffectivePageSize(), total),
	})
}

// TeacherCopyQuestionsToExam godoc
// @Summary Sao chép câu hỏi được chọn từ ngân hàng câu hỏi hoặc từ đề thi khác vào đề nháp
// @Tags Teacher Questions
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID đề thi đích (phải ở trạng thái nháp)"
// @Param request body dto.CopyQuestionsRequest true "Danh sách ID câu hỏi nguồn / ngân hàng"
// @Success 201 {object} dto.QuestionsListResponse
// @Failure 400 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/teacher/exams/{id}/questions/copy [post]
func (h *ExamHandler) TeacherCopyQuestionsToExam(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req dto.CopyQuestionsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	copied, err := h.examService.CopyQuestionsToExam(c.Request.Context(), teacherID, examID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.Created(c, dto.QuestionsListResponse{
		Message:   response.T(c, "msg.exam.questions_copied"),
		Questions: copied,
	})
}

// TeacherRandomDrawQuestions godoc
// @Summary Rút câu hỏi ngẫu nhiên theo ma trận độ khó từ Kho câu hỏi vào đề nháp
// @Tags Teacher Questions
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID đề thi đích (phải ở trạng thái nháp)"
// @Param request body dto.RandomDrawQuestionsRequest true "Ma trận rút câu hỏi ngẫu nhiên"
// @Success 201 {object} dto.RandomDrawQuestionsResponse
// @Failure 400 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/teacher/exams/{id}/questions/random-draw [post]
func (h *ExamHandler) TeacherRandomDrawQuestions(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req dto.RandomDrawQuestionsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	res, err := h.examService.RandomDrawQuestions(c.Request.Context(), teacherID, examID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}
	res.Message = response.T(c, "msg.exam.random_draw_success")
	response.Created(c, res)
}

// TeacherSaveExamQuestionsToBank godoc
// @Summary Lưu toàn bộ hoặc một số câu hỏi của đề thi vào ngân hàng câu hỏi cá nhân
// @Tags Teacher Question Bank
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID đề thi nguồn"
// @Param request body dto.SaveExamQuestionsToBankRequest false "Tùy chọn chọn câu hỏi, chủ đề, độ khó"
// @Success 201 {object} dto.QuestionBankBulkResponse
// @Failure 400 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/exams/{id}/questions/save-to-bank [post]
func (h *ExamHandler) TeacherSaveExamQuestionsToBank(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req dto.SaveExamQuestionsToBankRequest
	if !bindOptionalJSON(c, &req) {
		return
	}

	items, err := h.examService.SaveExamQuestionsToBank(c.Request.Context(), teacherID, examID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.Created(c, dto.QuestionBankBulkResponse{
		Message: response.T(c, "msg.exam.questions_saved_to_bank"),
		Items:   items,
		Count:   len(items),
	})
}

// TeacherListQuestionBank godoc
// @Summary Danh sách câu hỏi trong ngân hàng câu hỏi của giảng viên (tìm kiếm, lọc chủ đề/độ khó, phân trang)
// @Tags Teacher Question Bank
// @Produce json
// @Security BearerAuth
// @Param page query int false "Trang (mặc định 1)"
// @Param page_size query int false "Số dòng mỗi trang (mặc định 20, tối đa 100)"
// @Param q query string false "Từ khóa tìm kiếm"
// @Param category query string false "Lọc theo môn học / chủ đề"
// @Param difficulty query string false "Lọc theo độ khó (easy|medium|hard)"
// @Param scope query string false "Phạm vi: mine (mặc định), department (Kho chung cùng Khoa), all"
// @Success 200 {object} dto.QuestionBankListResponse
// @Failure 400 {object} dto.ErrorResponse
// @Router /api/teacher/question-bank [get]
func (h *ExamHandler) TeacherListQuestionBank(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	var query dto.QuestionBankListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		response.ValidationError(c, err)
		return
	}
	query.Normalize(20)

	items, total, categories, dept, err := h.examService.ListQuestionBank(c.Request.Context(), teacherID, query)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.QuestionBankListResponse{
		Items:      items,
		Categories: categories,
		Department: dept,
		Pagination: dto.NewPaginationMeta(query.Page, query.EffectivePageSize(), total),
	})
}

// TeacherCreateQuestionBankItem godoc
// @Summary Thêm một câu hỏi mới vào ngân hàng câu hỏi cá nhân
// @Tags Teacher Question Bank
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param request body dto.QuestionBankItemDTO true "Thông tin câu hỏi"
// @Success 201 {object} dto.QuestionBankItemEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Router /api/teacher/question-bank [post]
func (h *ExamHandler) TeacherCreateQuestionBankItem(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	var req dto.QuestionBankItemDTO
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	item, err := h.examService.CreateQuestionBankItem(c.Request.Context(), teacherID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.Created(c, dto.QuestionBankItemEnvelope{
		Message: response.T(c, "msg.exam.bank_item_created"),
		Item:    item,
	})
}

// TeacherBulkCreateQuestionBankItems godoc
// @Summary Nhập hàng loạt câu hỏi vào ngân hàng câu hỏi cá nhân
// @Tags Teacher Question Bank
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param request body dto.BulkCreateQuestionBankRequest true "Danh sách câu hỏi"
// @Success 201 {object} dto.QuestionBankBulkResponse
// @Failure 400 {object} dto.ErrorResponse
// @Router /api/teacher/question-bank/bulk [post]
func (h *ExamHandler) TeacherBulkCreateQuestionBankItems(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	var req dto.BulkCreateQuestionBankRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	items, err := h.examService.BulkCreateQuestionBankItems(c.Request.Context(), teacherID, req.Questions)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.Created(c, dto.QuestionBankBulkResponse{
		Message: response.T(c, "msg.exam.bank_items_created"),
		Items:   items,
		Count:   len(items),
	})
}

// TeacherUpdateQuestionBankItem godoc
// @Summary Cập nhật câu hỏi trong ngân hàng câu hỏi cá nhân
// @Tags Teacher Question Bank
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID câu hỏi trong ngân hàng"
// @Param request body dto.QuestionBankItemDTO true "Thông tin cập nhật"
// @Success 200 {object} dto.QuestionBankItemEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Failure 403 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/question-bank/{id} [put]
func (h *ExamHandler) TeacherUpdateQuestionBankItem(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	itemID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req dto.QuestionBankItemDTO
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	item, err := h.examService.UpdateQuestionBankItem(c.Request.Context(), teacherID, itemID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.QuestionBankItemEnvelope{
		Message: response.T(c, "msg.exam.bank_item_updated"),
		Item:    item,
	})
}

// TeacherSetQuestionBankItemShared godoc
// @Summary Bật hoặc tắt chia sẻ câu hỏi trong Kho cho giảng viên cùng Khoa
// @Tags Teacher Question Bank
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID câu hỏi trong ngân hàng"
// @Param request body dto.SetShareRequest true "Trạng thái chia sẻ"
// @Success 200 {object} dto.QuestionBankItemEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Failure 403 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/question-bank/{id}/share [patch]
func (h *ExamHandler) TeacherSetQuestionBankItemShared(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	itemID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req dto.SetShareRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	item, err := h.examService.SetQuestionBankItemShared(c.Request.Context(), teacherID, itemID, req.IsShared)
	if err != nil {
		response.FromError(c, err)
		return
	}

	msgKey := "msg.exam.bank_item_unshared"
	if item.IsShared {
		msgKey = "msg.exam.bank_item_shared"
	}
	response.OK(c, dto.QuestionBankItemEnvelope{
		Message: response.T(c, msgKey),
		Item:    item,
	})
}

// TeacherDeleteQuestionBankItem godoc
// @Summary Xóa câu hỏi khỏi ngân hàng câu hỏi cá nhân
// @Tags Teacher Question Bank
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID câu hỏi trong ngân hàng"
// @Success 200 {object} dto.MessageResponse
// @Failure 403 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/question-bank/{id} [delete]
func (h *ExamHandler) TeacherDeleteQuestionBankItem(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	itemID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	if err := h.examService.DeleteQuestionBankItem(c.Request.Context(), teacherID, itemID); err != nil {
		response.FromError(c, err)
		return
	}

	response.MessageKey(c, "msg.exam.bank_item_deleted")
}

// TeacherListStudents godoc
// @Summary Danh sách sinh viên (hỗ trợ tìm kiếm ?q= và phân trang)
// @Tags Teacher Users
// @Produce json
// @Security BearerAuth
// @Param page query int false "Trang (mặc định 1)"
// @Param page_size query int false "Số dòng mỗi trang (mặc định 20, tối đa 100)"
// @Param q query string false "Từ khóa tìm kiếm"
// @Success 200 {object} dto.StudentsListResponse
// @Failure 400 {object} dto.ErrorResponse
// @Router /api/teacher/students [get]
func (h *ExamHandler) TeacherListStudents(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	var query dto.StudentListQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		response.ValidationError(c, err)
		return
	}
	query.Normalize(20)

	students, total, err := h.examService.ListStudents(c.Request.Context(), teacherID, query)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.StudentsListResponse{
		Students:   students,
		Pagination: dto.NewPaginationMeta(query.Page, query.EffectivePageSize(), total),
	})
}

// TeacherCreateStudent godoc
// @Summary Giảng viên tạo tài khoản sinh viên mới
// @Tags Teacher Users
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param request body dto.CreateStudentRequest true "Thông tin sinh viên"
// @Success 201 {object} dto.StudentEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/teacher/students [post]
func (h *ExamHandler) TeacherCreateStudent(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	var req dto.CreateStudentRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	student, err := h.examService.CreateStudent(c.Request.Context(), teacherID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.Created(c, dto.StudentEnvelope{
		Message: response.T(c, "msg.exam.student_created"),
		Student: student,
	})
}

// TeacherUpdateStudent godoc
// @Summary Cập nhật thông tin hoặc đặt lại mật khẩu sinh viên
// @Tags Teacher Users
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID sinh viên"
// @Param request body dto.UpdateStudentRequest true "Thông tin cập nhật"
// @Success 200 {object} dto.StudentEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Failure 403 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/teacher/students/{id} [put]
func (h *ExamHandler) TeacherUpdateStudent(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)
	isAdmin := c.GetBool("is_admin")

	studentID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req dto.UpdateStudentRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	student, err := h.examService.UpdateStudent(c.Request.Context(), teacherID, isAdmin, studentID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.StudentEnvelope{
		Message: response.T(c, "msg.exam.student_updated"),
		Student: student,
	})
}

// TeacherDeleteStudent godoc
// @Summary Xóa tài khoản sinh viên
// @Tags Teacher Users
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID sinh viên"
// @Success 200 {object} dto.MessageResponse
// @Failure 403 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/students/{id} [delete]
func (h *ExamHandler) TeacherDeleteStudent(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)
	isAdmin := c.GetBool("is_admin")

	studentID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	if err := h.examService.DeleteStudent(c.Request.Context(), teacherID, isAdmin, studentID); err != nil {
		response.FromError(c, err)
		return
	}

	response.MessageKey(c, "msg.exam.student_deleted")
}

// TeacherGetAuditLogs godoc
// @Summary Xem nhật ký kiểm toán các thao tác điểm số và phòng thi (có phân trang)
// @Tags Teacher Results & Audit
// @Produce json
// @Security BearerAuth
// @Param page query int false "Trang (mặc định 1)"
// @Param page_size query int false "Số dòng mỗi trang (mặc định 20, tối đa 100)"
// @Success 200 {object} dto.AuditLogsResponse
// @Failure 400 {object} dto.ErrorResponse
// @Router /api/teacher/audit-logs [get]
func (h *ExamHandler) TeacherGetAuditLogs(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	var query dto.PaginationQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		response.ValidationError(c, err)
		return
	}
	query.Normalize(20)

	logs, total, err := h.examService.GetAuditLogs(c.Request.Context(), teacherID, query)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.AuditLogsResponse{
		Data:       logs,
		Logs:       logs,
		Pagination: dto.NewPaginationMeta(query.Page, query.EffectivePageSize(), total),
	})
}

// TeacherGetLiveMonitor godoc
// @Summary Giám sát phòng thi trực tiếp (Live Proctoring)
// @Tags Teacher Results & Audit
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID đề thi"
// @Success 200 {object} dto.ExamLiveMonitorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/exams/{id}/live [get]
func (h *ExamHandler) TeacherGetLiveMonitor(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	res, err := h.examService.GetLiveMonitor(c.Request.Context(), teacherID, examID)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, res)
}

// TeacherExtendAttemptTime godoc
// @Summary Gia hạn thêm thời gian làm bài cho một lượt thi đang diễn ra
// @Tags Teacher Results & Audit
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID lượt thi"
// @Param request body dto.ExtendAttemptTimeRequest true "Số phút gia hạn"
// @Success 200 {object} dto.ExtendAttemptTimeResponse
// @Failure 400 {object} dto.ErrorResponse
// @Failure 403 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/teacher/attempts/{id}/extend [post]
func (h *ExamHandler) TeacherExtendAttemptTime(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	attemptID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req dto.ExtendAttemptTimeRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	res, err := h.examService.ExtendAttemptTime(c.Request.Context(), teacherID, attemptID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}
	res.Message = response.T(c, "msg.exam.attempt_extended")
	response.OK(c, res)
}

// TeacherForceSubmitAttempt godoc
// @Summary Giảng viên buộc thu bài và chấm điểm tức thì một lượt thi đang làm
// @Tags Teacher Results & Audit
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID lượt thi"
// @Param request body dto.ForceSubmitAttemptRequest false "Lý do thu bài (tùy chọn)"
// @Success 200 {object} dto.AttemptEnvelope
// @Failure 403 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/teacher/attempts/{id}/force-submit [post]
func (h *ExamHandler) TeacherForceSubmitAttempt(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	attemptID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req dto.ForceSubmitAttemptRequest
	if !bindOptionalJSON(c, &req) {
		return
	}

	attempt, err := h.examService.ForceSubmitAttempt(c.Request.Context(), teacherID, attemptID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.AttemptEnvelope{
		Message: response.T(c, "msg.exam.attempt_force_submitted"),
		Attempt: attempt,
	})
}

// TeacherResetStudentPassword godoc
// @Summary Đặt lại mật khẩu tạm thời 1-click cho sinh viên và thu hồi phiên cũ
// @Tags Teacher Users
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID sinh viên"
// @Success 200 {object} dto.ResetStudentPasswordResponse
// @Failure 403 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/students/{id}/reset-password [post]
func (h *ExamHandler) TeacherResetStudentPassword(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)
	isAdmin := c.GetBool("is_admin")

	studentID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	res, err := h.examService.ResetStudentPassword(c.Request.Context(), teacherID, isAdmin, studentID)
	if err != nil {
		response.FromError(c, err)
		return
	}
	res.Message = response.T(c, "msg.exam.student_password_reset")
	response.OK(c, res)
}
