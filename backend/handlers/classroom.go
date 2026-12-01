package handlers

import (
	"errors"

	"exam-system-mvp/dto"
	"exam-system-mvp/response"
	"exam-system-mvp/service"

	"github.com/gin-gonic/gin"
)

type ClassroomHandler struct {
	service service.ClassroomService
}

func NewClassroomHandler(svc service.ClassroomService) *ClassroomHandler {
	return &ClassroomHandler{service: svc}
}

// TeacherCreateClass godoc
// @Summary Giảng viên tạo lớp học phần mới
// @Tags Teacher Classrooms
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param request body dto.CreateClassRequest true "Thông tin lớp học phần"
// @Success 201 {object} dto.ClassEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Router /api/teacher/classes [post]
func (h *ClassroomHandler) TeacherCreateClass(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	var req dto.CreateClassRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	class, err := h.service.CreateClass(teacherID, req)
	if err != nil {
		if errors.Is(err, service.ErrEmptyClassName) {
			response.BadRequest(c, err.Error())
			return
		}
		response.InternalError(c, err, "Failed to create classroom")
		return
	}

	response.Created(c, dto.ClassEnvelope{
		Message: "Class created successfully",
		Class:   class,
	})
}

// TeacherUpdateClass godoc
// @Summary Cập nhật thông tin lớp học phần
// @Tags Teacher Classrooms
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID lớp học phần"
// @Param request body dto.UpdateClassRequest true "Thông tin cập nhật"
// @Success 200 {object} dto.ClassEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/classes/{id} [put]
func (h *ClassroomHandler) TeacherUpdateClass(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	classID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req dto.UpdateClassRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	class, err := h.service.UpdateClass(teacherID, classID, req)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrEmptyClassName):
			response.BadRequest(c, err.Error())
		case errors.Is(err, service.ErrClassroomNotFound):
			response.NotFound(c, err.Error())
		default:
			response.InternalError(c, err, "Failed to update classroom")
		}
		return
	}

	response.OK(c, dto.ClassEnvelope{
		Message: "Class updated successfully",
		Class:   class,
	})
}

// TeacherDeleteClass godoc
// @Summary Xóa lớp học phần
// @Tags Teacher Classrooms
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID lớp học phần"
// @Success 200 {object} dto.MessageResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/classes/{id} [delete]
func (h *ClassroomHandler) TeacherDeleteClass(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	classID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	err := h.service.DeleteClass(teacherID, classID)
	if err != nil {
		if errors.Is(err, service.ErrClassroomNotFound) {
			response.NotFound(c, err.Error())
			return
		}
		response.InternalError(c, err, "Failed to delete classroom")
		return
	}

	response.Message(c, "Classroom deleted successfully")
}

// TeacherAddClassMember godoc
// @Summary Thêm sinh viên vào lớp học phần
// @Tags Teacher Classrooms
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID lớp học phần"
// @Param request body dto.AddClassMemberRequest true "Thông tin sinh viên (student_id, email hoặc student_code)"
// @Success 201 {object} dto.AddClassMemberResponse
// @Failure 400 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/teacher/classes/{id}/members [post]
func (h *ClassroomHandler) TeacherAddClassMember(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	classID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req dto.AddClassMemberRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	member, err := h.service.AddMember(teacherID, classID, req)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrMissingStudentParam):
			response.BadRequest(c, err.Error())
		case errors.Is(err, service.ErrStudentNotFound), errors.Is(err, service.ErrClassroomNotFound):
			response.NotFound(c, err.Error())
		case errors.Is(err, service.ErrStudentAlreadyInClass):
			response.Conflict(c, err.Error())
		default:
			response.InternalError(c, err, "Failed to add member to classroom")
		}
		return
	}

	response.Created(c, dto.AddClassMemberResponse{
		Message: "Student added to class successfully",
		Member: dto.ClassMemberDetail{
			ID:          member.ID,
			ClassroomID: classID,
			StudentID:   member.StudentID,
			JoinedAt:    member.JoinedAt,
			Student: dto.ClassMemberStudentSummary{
				ID:          member.StudentID,
				FullName:    member.FullName,
				Email:       member.Email,
				StudentCode: member.StudentCode,
				Department:  member.Department,
				AvatarURL:   member.AvatarURL,
			},
		},
	})
}

// TeacherRemoveClassMember godoc
// @Summary Xóa sinh viên khỏi lớp học phần
// @Tags Teacher Classrooms
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID lớp học phần"
// @Param studentId path int true "ID sinh viên"
// @Success 200 {object} dto.MessageResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/classes/{id}/members/{studentId} [delete]
func (h *ClassroomHandler) TeacherRemoveClassMember(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	classID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}
	studentID, ok := parseUintParam(c, "studentId")
	if !ok {
		return
	}

	err := h.service.RemoveMember(teacherID, classID, studentID)
	if err != nil {
		if errors.Is(err, service.ErrClassroomNotFound) || errors.Is(err, service.ErrStudentNotInClass) {
			response.NotFound(c, err.Error())
			return
		}
		response.InternalError(c, err, "Failed to remove member")
		return
	}

	response.Message(c, "Member removed from class successfully")
}

// StudentJoinClass godoc
// @Summary Sinh viên tham gia lớp học phần bằng mã lớp
// @Tags Classrooms
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param request body dto.JoinClassRequest true "Mã lớp học phần"
// @Success 200 {object} dto.ClassEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/student/classes/join [post]
func (h *ClassroomHandler) StudentJoinClass(c *gin.Context) {
	userIDVal, _ := c.Get("user_id")
	userID := userIDVal.(uint)

	var req dto.JoinClassRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	class, err := h.service.JoinClass(userID, req)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrEmptyClassCode):
			response.BadRequest(c, err.Error())
		case errors.Is(err, service.ErrClassroomCodeNotFound):
			response.NotFound(c, err.Error())
		case errors.Is(err, service.ErrAlreadyJoinedClass):
			response.Conflict(c, err.Error())
		default:
			response.InternalError(c, err, "Failed to join classroom")
		}
		return
	}

	response.OK(c, dto.ClassEnvelope{
		Message: "Joined classroom successfully",
		Class:   class,
	})
}

// ListClasses godoc
// @Summary Danh sách lớp học phần của người dùng hiện tại (có phân trang)
// @Tags Classrooms
// @Produce json
// @Security BearerAuth
// @Param page query int false "Trang (mặc định 1)"
// @Param page_size query int false "Số dòng mỗi trang (mặc định 20, tối đa 100)"
// @Success 200 {object} dto.ClassesListResponse
// @Failure 400 {object} dto.ErrorResponse
// @Router /api/classes [get]
func (h *ClassroomHandler) ListClasses(c *gin.Context) {
	userIDVal, _ := c.Get("user_id")
	userID := userIDVal.(uint)
	roleVal, _ := c.Get("role")
	role := roleVal.(string)

	var query dto.PaginationQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		response.ValidationError(c, err)
		return
	}
	query.Normalize(20)

	items, total, err := h.service.ListClasses(userID, role, query)
	if err != nil {
		response.InternalError(c, err, "Failed to fetch classes")
		return
	}

	response.OK(c, dto.ClassesListResponse{
		Classes:    items,
		Pagination: dto.NewPaginationMeta(query.Page, query.PageSize, total),
	})
}

// GetClassDetail godoc
// @Summary Xem chi tiết lớp học phần
// @Tags Classrooms
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID lớp học phần"
// @Success 200 {object} dto.ClassDetailResponse
// @Failure 403 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/classes/{id} [get]
func (h *ClassroomHandler) GetClassDetail(c *gin.Context) {
	userIDVal, _ := c.Get("user_id")
	userID := userIDVal.(uint)
	roleVal, _ := c.Get("role")
	role := roleVal.(string)

	classID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	res, err := h.service.GetClassDetail(userID, role, classID)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrClassroomNotFound):
			response.NotFound(c, "Classroom not found")
		case errors.Is(err, service.ErrClassroomAccessDenied), errors.Is(err, service.ErrStudentNotEnrolled):
			response.Forbidden(c, err.Error())
		default:
			response.InternalError(c, err, "Failed to load class detail")
		}
		return
	}

	response.OK(c, res)
}

// TeacherGetClassGradebook godoc
// @Summary Lấy sổ điểm tổng hợp của lớp học phần
// @Tags Teacher Classrooms
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID lớp học phần"
// @Success 200 {object} dto.ClassGradebookResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/classes/{id}/gradebook [get]
func (h *ClassroomHandler) TeacherGetClassGradebook(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	classID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	gradebook, err := h.service.GetClassGradebook(teacherID, classID)
	if err != nil {
		if errors.Is(err, service.ErrClassroomNotFound) {
			response.NotFound(c, "Classroom not found or permission denied")
			return
		}
		response.InternalError(c, err, "Failed to load class gradebook")
		return
	}

	response.OK(c, gradebook)
}
