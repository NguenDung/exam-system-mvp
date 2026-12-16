package handlers

import (
	"exam-system-mvp/dto"
	"exam-system-mvp/models"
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

	class, err := h.service.CreateClass(c.Request.Context(), teacherID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.Created(c, dto.ClassEnvelope{
		Message: response.T(c, "msg.classroom.created"),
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

	class, err := h.service.UpdateClass(c.Request.Context(), teacherID, classID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.ClassEnvelope{
		Message: response.T(c, "msg.classroom.updated"),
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
// @Failure 409 {object} dto.ErrorResponse
// @Router /api/teacher/classes/{id} [delete]
func (h *ClassroomHandler) TeacherDeleteClass(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	classID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	if err := h.service.DeleteClass(c.Request.Context(), teacherID, classID); err != nil {
		response.FromError(c, err)
		return
	}

	response.MessageKey(c, "msg.classroom.deleted")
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

	member, err := h.service.AddMember(c.Request.Context(), teacherID, classID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.Created(c, dto.AddClassMemberResponse{
		Message: response.T(c, "msg.classroom.member_added"),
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
				Major:       member.Major,
				Cohort:      member.Cohort,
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
// @Failure 409 {object} dto.ErrorResponse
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

	if err := h.service.RemoveMember(c.Request.Context(), teacherID, classID, studentID); err != nil {
		response.FromError(c, err)
		return
	}

	response.MessageKey(c, "msg.classroom.member_removed")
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

	class, membershipStatus, err := h.service.JoinClass(c.Request.Context(), userID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	msgKey := "msg.classroom.joined"
	if membershipStatus == models.MemberStatusPending {
		msgKey = "msg.classroom.joined_pending"
	}

	response.OK(c, dto.ClassEnvelope{
		Message:          response.T(c, msgKey),
		Class:            class,
		MembershipStatus: membershipStatus,
	})
}

func (h *ClassroomHandler) TeacherRotateClassCode(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	classID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	class, err := h.service.RotateClassCode(c.Request.Context(), teacherID, classID)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.ClassEnvelope{
		Message: response.T(c, "msg.classroom.code_rotated"),
		Class:   class,
	})
}

func (h *ClassroomHandler) TeacherApproveClassMember(c *gin.Context) {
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

	if err := h.service.ApproveMember(c.Request.Context(), teacherID, classID, studentID); err != nil {
		response.FromError(c, err)
		return
	}

	response.MessageKey(c, "msg.classroom.member_approved")
}

func (h *ClassroomHandler) TeacherApproveAllClassMembers(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	classID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	count, err := h.service.ApproveAllMembers(c.Request.Context(), teacherID, classID)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, gin.H{
		"message":        response.T(c, "msg.classroom.members_approved_all"),
		"approved_count": count,
	})
}

func (h *ClassroomHandler) TeacherRejectClassMember(c *gin.Context) {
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

	if err := h.service.RejectMember(c.Request.Context(), teacherID, classID, studentID); err != nil {
		response.FromError(c, err)
		return
	}

	response.MessageKey(c, "msg.classroom.member_rejected")
}

func (h *ClassroomHandler) ListClassAnnouncements(c *gin.Context) {
	userIDVal, _ := c.Get("user_id")
	userID := userIDVal.(uint)
	roleVal, _ := c.Get("role")
	role := roleVal.(string)

	classID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	items, err := h.service.ListAnnouncements(c.Request.Context(), userID, role, classID)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.AnnouncementsListResponse{Announcements: items})
}

func (h *ClassroomHandler) TeacherCreateAnnouncement(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	classID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req dto.CreateAnnouncementRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	ann, err := h.service.CreateAnnouncement(c.Request.Context(), teacherID, classID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.Created(c, dto.AnnouncementEnvelope{
		Message:      response.T(c, "msg.classroom.announcement_created"),
		Announcement: ann,
	})
}

func (h *ClassroomHandler) TeacherUpdateAnnouncement(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	classID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}
	announcementID, ok := parseUintParam(c, "announcementId")
	if !ok {
		return
	}

	var req dto.UpdateAnnouncementRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	ann, err := h.service.UpdateAnnouncement(c.Request.Context(), teacherID, classID, announcementID, req)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.AnnouncementEnvelope{
		Message:      response.T(c, "msg.classroom.announcement_updated"),
		Announcement: ann,
	})
}

func (h *ClassroomHandler) TeacherDeleteAnnouncement(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	classID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}
	announcementID, ok := parseUintParam(c, "announcementId")
	if !ok {
		return
	}

	if err := h.service.DeleteAnnouncement(c.Request.Context(), teacherID, classID, announcementID); err != nil {
		response.FromError(c, err)
		return
	}

	response.MessageKey(c, "msg.classroom.announcement_deleted")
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

	items, pendingItems, total, err := h.service.ListClasses(c.Request.Context(), userID, role, query)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.ClassesListResponse{
		Classes:        items,
		PendingClasses: pendingItems,
		Pagination:     dto.NewPaginationMeta(query.Page, query.EffectivePageSize(), total),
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

	res, err := h.service.GetClassDetail(c.Request.Context(), userID, role, classID)
	if err != nil {
		response.FromError(c, err)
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

	gradebook, err := h.service.GetClassGradebook(c.Request.Context(), teacherID, classID)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, gradebook)
}
