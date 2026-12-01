package handlers

import (
	"errors"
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

	exam, err := h.examService.CreateExam(teacherID, req)
	if err != nil {
		if errors.Is(err, service.ErrInvalidTimeRange) ||
			errors.Is(err, service.ErrInvalidDuration) ||
			errors.Is(err, service.ErrInvalidClassroom) ||
			errors.Is(err, service.ErrInvalidTitle) {
			response.BadRequest(c, err.Error())
		} else {
			response.InternalError(c, err, "Failed to create exam")
		}
		return
	}

	response.Created(c, dto.ExamEnvelope{
		Message: "Exam created successfully",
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
// @Success 200 {object} dto.ExamsListResponse
// @Failure 400 {object} dto.ErrorResponse
// @Router /api/teacher/exams [get]
func (h *ExamHandler) TeacherListExams(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	var query dto.PaginationQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		response.ValidationError(c, err)
		return
	}
	query.Normalize(20)

	exams, total, err := h.examService.ListExams(teacherID, query)
	if err != nil {
		response.InternalError(c, err, "Failed to load exams")
		return
	}

	response.OK(c, dto.ExamsListResponse{
		Exams:      exams,
		Pagination: dto.NewPaginationMeta(query.Page, query.PageSize, total),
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

	exam, err := h.examService.GetExam(teacherID, examID)
	if err != nil {
		if errors.Is(err, service.ErrExamNotFound) {
			response.NotFound(c, "Exam not found")
			return
		}
		response.InternalError(c, err, "Failed to load exam")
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

	exam, err := h.examService.UpdateExam(teacherID, examID, req)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrExamNotFound):
			response.NotFound(c, "Exam not found")
		case errors.Is(err, service.ErrInvalidTimeRange),
			errors.Is(err, service.ErrInvalidDuration),
			errors.Is(err, service.ErrInvalidClassroom),
			errors.Is(err, service.ErrInvalidExamStatus),
			errors.Is(err, service.ErrInvalidExamState),
			errors.Is(err, service.ErrNoQuestionsInExam),
			errors.Is(err, service.ErrInvalidTitle):
			response.BadRequest(c, err.Error())
		default:
			response.InternalError(c, err, "Failed to update exam")
		}
		return
	}

	response.OK(c, dto.ExamEnvelope{
		Message: "Exam updated successfully",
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
// @Router /api/teacher/exams/{id} [delete]
func (h *ExamHandler) TeacherDeleteExam(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	if err := h.examService.DeleteExam(teacherID, examID); err != nil {
		if errors.Is(err, service.ErrExamNotFound) {
			response.NotFound(c, "Exam not found")
			return
		}
		response.InternalError(c, err, "Failed to delete exam")
		return
	}

	response.Message(c, "Exam deleted successfully")
}

// TeacherPublishExam godoc
// @Summary Xuất bản đề thi cho sinh viên làm bài
// @Tags Teacher Exams
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID đề thi"
// @Success 200 {object} dto.ExamEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/exams/{id}/publish [patch]
func (h *ExamHandler) TeacherPublishExam(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	exam, err := h.examService.PublishExam(teacherID, examID)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrNoQuestionsInExam):
			response.BadRequest(c, err.Error())
		case errors.Is(err, service.ErrExamNotFound):
			response.NotFound(c, "Exam not found")
		default:
			response.InternalError(c, err, "Failed to publish exam")
		}
		return
	}

	response.OK(c, dto.ExamEnvelope{
		Message: "Exam published successfully",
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

	createdQuestions, err := h.examService.AddQuestions(teacherID, examID, req.Questions)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrExamNotFound):
			response.NotFound(c, err.Error())
		case errors.Is(err, service.ErrExamNotDraft),
			errors.Is(err, service.ErrEmptyQuestions),
			errors.Is(err, service.ErrInvalidQuestion),
			errors.Is(err, service.ErrInvalidCorrectOpt):
			response.BadRequest(c, err.Error())
		default:
			response.InternalError(c, err, "Failed to add questions")
		}
		return
	}

	response.Created(c, dto.QuestionsListResponse{
		Message:   "Questions added successfully",
		Questions: createdQuestions,
	})
}

// TeacherGetResults godoc
// @Summary Xem bảng điểm và thống kê kết quả đề thi
// @Tags Teacher Results & Audit
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID đề thi"
// @Success 200 {object} map[string]interface{}
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/exams/{id}/results [get]
func (h *ExamHandler) TeacherGetResults(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	res, err := h.examService.GetResults(teacherID, examID)
	if err != nil {
		if errors.Is(err, service.ErrExamNotFound) {
			response.NotFound(c, "Exam not found")
			return
		}
		response.InternalError(c, err, "Failed to load exam results")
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

	bytesData, fileName, err := h.examService.ExportResultsCSV(teacherID, examID)
	if err != nil {
		if errors.Is(err, service.ErrExamNotFound) {
			response.NotFound(c, "Exam not found")
			return
		}
		response.InternalError(c, err, "Failed to export exam results")
		return
	}

	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=%s", fileName))
	c.Data(http.StatusOK, "text/csv; charset=utf-8", bytesData)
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
// @Failure 404 {object} dto.ErrorResponse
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

	attempt, err := h.examService.UpdateAttemptScore(teacherID, attemptID, req)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrInvalidScore), errors.Is(err, service.ErrAttemptNotCompleted):
			response.BadRequest(c, err.Error())
		case errors.Is(err, service.ErrAttemptNotFound), errors.Is(err, service.ErrPermissionDenied):
			response.NotFound(c, err.Error())
		default:
			response.InternalError(c, err, "Failed to update attempt score")
		}
		return
	}

	response.OK(c, dto.AttemptEnvelope{
		Message: "Attempt score updated successfully",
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
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/attempts/{id} [delete]
func (h *ExamHandler) TeacherResetAttempt(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	attemptID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	if err := h.examService.ResetAttempt(teacherID, attemptID); err != nil {
		if errors.Is(err, service.ErrAttemptNotFound) || errors.Is(err, service.ErrPermissionDenied) {
			response.NotFound(c, err.Error())
			return
		}
		response.InternalError(c, err, "Failed to reset attempt")
		return
	}

	response.Message(c, "Attempt reset successfully")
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
// @Failure 404 {object} dto.ErrorResponse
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

	q, err := h.examService.UpdateQuestion(teacherID, questionID, req)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrExamNotDraft),
			errors.Is(err, service.ErrInvalidQuestion),
			errors.Is(err, service.ErrInvalidCorrectOpt):
			response.BadRequest(c, err.Error())
		case errors.Is(err, service.ErrQuestionNotFound), errors.Is(err, service.ErrPermissionDenied):
			response.NotFound(c, err.Error())
		default:
			response.InternalError(c, err, "Failed to update question")
		}
		return
	}

	response.OK(c, dto.QuestionEnvelope{
		Message:  "Question updated successfully",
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
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/questions/{question_id} [delete]
func (h *ExamHandler) TeacherDeleteQuestion(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	questionID, ok := parseUintParam(c, "question_id")
	if !ok {
		return
	}

	if err := h.examService.DeleteQuestion(teacherID, questionID); err != nil {
		switch {
		case errors.Is(err, service.ErrExamNotDraft):
			response.BadRequest(c, err.Error())
		case errors.Is(err, service.ErrQuestionNotFound), errors.Is(err, service.ErrPermissionDenied):
			response.NotFound(c, err.Error())
		default:
			response.InternalError(c, err, "Failed to delete question")
		}
		return
	}

	response.Message(c, "Question deleted successfully")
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

	students, total, err := h.examService.ListStudents(teacherID, query)
	if err != nil {
		response.InternalError(c, err, "Failed to load students")
		return
	}

	response.OK(c, dto.StudentsListResponse{
		Students:   students,
		Pagination: dto.NewPaginationMeta(query.Page, query.PageSize, total),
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

	student, err := h.examService.CreateStudent(teacherID, req)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrEmailAlreadyExists):
			response.Conflict(c, err.Error())
		case errors.Is(err, service.ErrInvalidStudentName),
			errors.Is(err, service.ErrInvalidEmail),
			errors.Is(err, service.ErrInvalidPasswordLen):
			response.BadRequest(c, err.Error())
		default:
			response.InternalError(c, err, "Failed to create student")
		}
		return
	}

	response.Created(c, dto.StudentEnvelope{
		Message: "Student created successfully",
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
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/teacher/students/{id} [put]
func (h *ExamHandler) TeacherUpdateStudent(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	studentID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req dto.UpdateStudentRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	student, err := h.examService.UpdateStudent(teacherID, studentID, req)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrEmailAlreadyInUse):
			response.Conflict(c, err.Error())
		case errors.Is(err, service.ErrInvalidEmail),
			errors.Is(err, service.ErrInvalidStudentName),
			errors.Is(err, service.ErrInvalidPasswordLen):
			response.BadRequest(c, err.Error())
		case errors.Is(err, service.ErrStudentNotFound):
			response.NotFound(c, err.Error())
		default:
			response.InternalError(c, err, "Failed to update student")
		}
		return
	}

	response.OK(c, dto.StudentEnvelope{
		Message: "Student updated successfully",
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
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/students/{id} [delete]
func (h *ExamHandler) TeacherDeleteStudent(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	studentID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	if err := h.examService.DeleteStudent(teacherID, studentID); err != nil {
		if errors.Is(err, service.ErrStudentNotFound) {
			response.NotFound(c, err.Error())
			return
		}
		response.InternalError(c, err, "Failed to delete student")
		return
	}

	response.Message(c, "Student deleted successfully")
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

	logs, total, err := h.examService.GetAuditLogs(teacherID, query)
	if err != nil {
		response.InternalError(c, err, "Failed to load audit logs")
		return
	}

	response.OK(c, dto.AuditLogsResponse{
		Data:       logs,
		Logs:       logs,
		Pagination: dto.NewPaginationMeta(query.Page, query.PageSize, total),
	})
}
