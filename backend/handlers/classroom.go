package handlers

import (
	"exam-system-mvp/apperror"
	"exam-system-mvp/dto"
	"exam-system-mvp/models"
	"exam-system-mvp/response"
	"exam-system-mvp/service"

	"github.com/gin-gonic/gin"
)

type ClassroomHandler struct {
	service       service.ClassroomService
	uploadHandler *UploadHandler
}

func NewClassroomHandler(svc service.ClassroomService, upload ...*UploadHandler) *ClassroomHandler {
	var uh *UploadHandler
	if len(upload) > 0 {
		uh = upload[0]
	}
	return &ClassroomHandler{service: svc, uploadHandler: uh}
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

// TeacherArchiveClass godoc
// @Summary Lưu trữ hoặc khôi phục lớp học phần (Archive / Unarchive)
// @Tags Teacher Classrooms
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID lớp học phần"
// @Param request body dto.ArchiveClassRequest true "Trạng thái lưu trữ"
// @Success 200 {object} dto.ClassEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/classes/{id}/archive [patch]
func (h *ClassroomHandler) TeacherArchiveClass(c *gin.Context) {
	teacherIDVal, _ := c.Get("user_id")
	teacherID := teacherIDVal.(uint)

	classID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req dto.ArchiveClassRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	class, err := h.service.ArchiveClass(c.Request.Context(), teacherID, classID, req.IsArchived)
	if err != nil {
		response.FromError(c, err)
		return
	}

	response.OK(c, dto.ClassEnvelope{
		Message: response.T(c, "msg.classroom.updated"),
		Class:   class,
	})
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

// TeacherRotateClassCode godoc
// @Summary Đổi mã tham gia lớp học phần mới
// @Tags Classrooms
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID lớp học"
// @Success 200 {object} dto.ClassEnvelope
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/classes/{id}/rotate-code [post]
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

// TeacherApproveClassMember godoc
// @Summary Phê duyệt sinh viên đang chờ tham gia lớp
// @Tags Classrooms
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID lớp học"
// @Param studentId path int true "ID sinh viên"
// @Success 200 {object} dto.MessageResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/classes/{id}/members/{studentId}/approve [patch]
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

// TeacherApproveAllClassMembers godoc
// @Summary Phê duyệt toàn bộ sinh viên đang chờ tham gia lớp
// @Tags Classrooms
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID lớp học"
// @Success 200 {object} map[string]interface{}
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/classes/{id}/members/approve-all [post]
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

// TeacherRejectClassMember godoc
// @Summary Từ chối yêu cầu tham gia lớp của sinh viên
// @Tags Classrooms
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID lớp học"
// @Param studentId path int true "ID sinh viên"
// @Success 200 {object} dto.MessageResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/classes/{id}/members/{studentId}/reject [delete]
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

// ListClassAnnouncements godoc
// @Summary Danh sách thông báo & tài liệu của lớp học phần
// @Tags Classrooms
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID lớp học"
// @Success 200 {object} dto.AnnouncementsListResponse
// @Failure 403 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/classes/{id}/announcements [get]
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

// TeacherCreateAnnouncement godoc
// @Summary Đăng thông báo lớp học kèm liên kết hoặc tài liệu đính kèm
// @Tags Classrooms
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID lớp học"
// @Param request body dto.CreateAnnouncementRequest true "Nội dung thông báo"
// @Success 201 {object} dto.AnnouncementEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/classes/{id}/announcements [post]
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

// TeacherUpdateAnnouncement godoc
// @Summary Cập nhật thông báo lớp học
// @Tags Classrooms
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID lớp học"
// @Param announcementId path int true "ID thông báo"
// @Param request body dto.UpdateAnnouncementRequest true "Nội dung cập nhật"
// @Success 200 {object} dto.AnnouncementEnvelope
// @Failure 400 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/classes/{id}/announcements/{announcementId} [put]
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

// TeacherDeleteAnnouncement godoc
// @Summary Xóa thông báo lớp học và tệp đính kèm (nếu có)
// @Tags Classrooms
// @Produce json
// @Security BearerAuth
// @Param id path int true "ID lớp học"
// @Param announcementId path int true "ID thông báo"
// @Success 200 {object} dto.MessageResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/teacher/classes/{id}/announcements/{announcementId} [delete]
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

	storedPath, _, _ := h.service.GetAnnouncementAttachment(c.Request.Context(), teacherID, models.RoleTeacher, classID, announcementID)

	if err := h.service.DeleteAnnouncement(c.Request.Context(), teacherID, classID, announcementID); err != nil {
		response.FromError(c, err)
		return
	}
	if h.uploadHandler != nil && storedPath != "" && h.service.IsAttachmentUnreferenced(c.Request.Context(), storedPath) {
		h.uploadHandler.RemoveClassAttachmentFile(storedPath)
	}

	response.MessageKey(c, "msg.classroom.announcement_deleted")
}

// DownloadAnnouncementAttachment godoc
// @Summary Tải tệp tài liệu đính kèm trong thông báo lớp học (kiểm tra quyền thành viên)
// @Tags Classrooms
// @Produce octet-stream
// @Security BearerAuth
// @Param id path int true "ID lớp học"
// @Param announcementId path int true "ID thông báo"
// @Param inline query int false "1 để xem trực tiếp trên trình duyệt (PDF/Ảnh)"
// @Success 200 {file} file
// @Failure 403 {object} dto.ErrorResponse
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/classes/{id}/announcements/{announcementId}/download [get]
func (h *ClassroomHandler) DownloadAnnouncementAttachment(c *gin.Context) {
	userIDVal, _ := c.Get("user_id")
	userID := userIDVal.(uint)
	roleVal, _ := c.Get("role")
	role := roleVal.(string)

	classID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}
	announcementID, ok := parseUintParam(c, "announcementId")
	if !ok {
		return
	}

	storedPath, displayName, err := h.service.GetAnnouncementAttachment(c.Request.Context(), userID, role, classID, announcementID)
	if err != nil {
		response.FromError(c, err)
		return
	}
	if h.uploadHandler == nil {
		response.FromError(c, apperror.ErrAttachmentNotFound)
		return
	}
	h.uploadHandler.ServeClassAttachmentFile(c, storedPath, displayName)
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
