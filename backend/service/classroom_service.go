package service

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"time"

	"exam-system-mvp/apperror"
	"exam-system-mvp/dto"
	"exam-system-mvp/models"
	"exam-system-mvp/repository"
	"exam-system-mvp/utils"
	"exam-system-mvp/validator"

	"gorm.io/gorm"
)

var (
	ErrClassroomNotFound     = apperror.ErrClassroomNotFound
	ErrClassroomCodeNotFound = apperror.ErrClassroomCodeNotFound
	ErrAlreadyJoinedClass    = apperror.ErrAlreadyJoinedClass
	ErrClassroomAccessDenied = apperror.ErrClassroomAccessDenied
	ErrStudentNotEnrolled    = apperror.ErrStudentNotEnrolled
	ErrStudentNotFound       = apperror.ErrStudentNotFound
	ErrStudentAlreadyInClass = apperror.ErrStudentAlreadyInClass
	ErrEmptyClassName        = apperror.ErrEmptyClassName
	ErrEmptyClassCode        = apperror.ErrEmptyClassCode
	ErrMissingStudentParam   = apperror.ErrMissingStudentParam
)

type ClassroomService interface {
	CreateClass(ctx context.Context, teacherID uint, req dto.CreateClassRequest) (*models.Classroom, error)
	UpdateClass(ctx context.Context, teacherID, classID uint, req dto.UpdateClassRequest) (*models.Classroom, error)
	ArchiveClass(ctx context.Context, teacherID, classID uint, isArchived bool) (*models.Classroom, error)
	RotateClassCode(ctx context.Context, teacherID, classID uint) (*models.Classroom, error)
	DeleteClass(ctx context.Context, teacherID, classID uint) error
	AddMember(ctx context.Context, teacherID, classID uint, req dto.AddClassMemberRequest) (*dto.MemberInfo, error)
	ApproveMember(ctx context.Context, teacherID, classID, studentID uint) error
	ApproveAllMembers(ctx context.Context, teacherID, classID uint) (int, error)
	RejectMember(ctx context.Context, teacherID, classID, studentID uint) error
	RemoveMember(ctx context.Context, teacherID, classID, studentID uint) error
	JoinClass(ctx context.Context, studentID uint, req dto.JoinClassRequest) (*models.Classroom, string, error)
	ListClasses(ctx context.Context, userID uint, role string, query dto.PaginationQuery) ([]dto.ClassListItem, []dto.ClassListItem, int64, error)
	GetClassDetail(ctx context.Context, userID uint, role string, classID uint) (*dto.ClassDetailResponse, error)
	GetClassGradebook(ctx context.Context, teacherID, classID uint) (*dto.ClassGradebookResponse, error)
	ListAnnouncements(ctx context.Context, userID uint, role string, classID uint) ([]dto.ClassAnnouncementItem, error)
	CreateAnnouncement(ctx context.Context, teacherID, classID uint, req dto.CreateAnnouncementRequest) (*dto.ClassAnnouncementItem, error)
	UpdateAnnouncement(ctx context.Context, teacherID, classID, announcementID uint, req dto.UpdateAnnouncementRequest) (*dto.ClassAnnouncementItem, error)
	DeleteAnnouncement(ctx context.Context, teacherID, classID, announcementID uint) error
	GetAnnouncementAttachment(ctx context.Context, userID uint, role string, classID, announcementID uint) (storedPath string, fileName string, err error)
	IsAttachmentUnreferenced(ctx context.Context, storedPath string) bool
}

type classroomService struct {
	classRepo repository.ClassroomRepository
	userRepo  repository.UserRepository
	notifSvc  NotificationService
}

func NewClassroomService(
	classRepo repository.ClassroomRepository,
	userRepo repository.UserRepository,
	notifSvc NotificationService,
) ClassroomService {
	return &classroomService{
		classRepo: classRepo,
		userRepo:  userRepo,
		notifSvc:  notifSvc,
	}
}

// randomClassCode generates an 8-character Crockford-style Base32 code (omitting visually ambiguous 0/O and 1/I).
// Keyspace = 32^8 (~1.1 trillion combinations), keeping collision probability negligible even at >1,000,000 classrooms.
func randomClassCode() string {
	const charset = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	b := make([]byte, 8)
	for i := range b {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(charset))))
		if err != nil {
			b[i] = charset[i%len(charset)]
		} else {
			b[i] = charset[n.Int64()]
		}
	}
	return string(b)
}

func (s *classroomService) CreateClass(ctx context.Context, teacherID uint, req dto.CreateClassRequest) (*models.Classroom, error) {
	name := strings.TrimSpace(req.Name)
	if name == "" {
		return nil, ErrEmptyClassName
	}

	desc := strings.TrimSpace(req.Description)
	for attempt := 0; attempt < maxCodeGenerateAttempts; attempt++ {
		class := models.Classroom{
			Name:               name,
			Code:               randomClassCode(),
			InviteToken:        utils.GenerateUUIDv7(),
			Description:        desc,
			TeacherID:          teacherID,
			SemesterID:         req.SemesterID,
			IsEnrollmentLocked: req.IsEnrollmentLocked,
			RequireApproval:    req.RequireApproval,
		}
		if err := s.classRepo.Create(ctx, &class); err != nil {
			if isUniqueConstraintError(err) {
				continue
			}
			return nil, err
		}
		return &class, nil
	}
	return nil, apperror.ErrCodeGenerationFailed
}

func (s *classroomService) UpdateClass(ctx context.Context, teacherID, classID uint, req dto.UpdateClassRequest) (*models.Classroom, error) {
	class, err := s.classRepo.FindByID(ctx, classID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrClassroomNotFound
		}
		return nil, fmt.Errorf("failed to find classroom: %w", err)
	}
	if class.TeacherID != teacherID {
		return nil, ErrClassroomNotFound
	}

	updates := map[string]interface{}{}
	if req.Name != nil {
		name := strings.TrimSpace(*req.Name)
		if name == "" {
			return nil, ErrEmptyClassName
		}
		updates["name"] = name
	}
	if req.Description != nil {
		updates["description"] = strings.TrimSpace(*req.Description)
	}
	if req.IsEnrollmentLocked != nil {
		updates["is_enrollment_locked"] = *req.IsEnrollmentLocked
	}
	if req.RequireApproval != nil {
		updates["require_approval"] = *req.RequireApproval
	}
	if req.SemesterID != nil {
		if *req.SemesterID == 0 {
			updates["semester_id"] = nil
		} else {
			updates["semester_id"] = *req.SemesterID
		}
	}
	if req.IsArchived != nil {
		updates["is_archived"] = *req.IsArchived
	}

	if len(updates) > 0 {
		if err := s.classRepo.Update(ctx, class, updates); err != nil {
			return nil, err
		}
	}

	return s.classRepo.FindByIDWithTeacher(ctx, classID)
}

func (s *classroomService) ArchiveClass(ctx context.Context, teacherID, classID uint, isArchived bool) (*models.Classroom, error) {
	return s.UpdateClass(ctx, teacherID, classID, dto.UpdateClassRequest{IsArchived: &isArchived})
}

func (s *classroomService) RotateClassCode(ctx context.Context, teacherID, classID uint) (*models.Classroom, error) {
	class, err := s.classRepo.FindByID(ctx, classID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrClassroomNotFound
		}
		return nil, fmt.Errorf("failed to find classroom: %w", err)
	}
	if class.TeacherID != teacherID {
		return nil, ErrClassroomNotFound
	}

	for attempt := 0; attempt < maxCodeGenerateAttempts; attempt++ {
		nextCode := randomClassCode()
		if nextCode == class.Code {
			continue
		}
		nextInviteToken := utils.GenerateUUIDv7()
		if err := s.classRepo.Update(ctx, class, map[string]interface{}{
			"code":         nextCode,
			"invite_token": nextInviteToken,
		}); err != nil {
			if isUniqueConstraintError(err) {
				continue
			}
			return nil, err
		}
		return s.classRepo.FindByID(ctx, classID)
	}
	return nil, apperror.ErrCodeGenerationFailed
}

func (s *classroomService) DeleteClass(ctx context.Context, teacherID, classID uint) error {
	return s.classRepo.DeleteAtomic(ctx, teacherID, classID)
}

func (s *classroomService) AddMember(ctx context.Context, teacherID, classID uint, req dto.AddClassMemberRequest) (*dto.MemberInfo, error) {
	class, err := s.classRepo.FindByID(ctx, classID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrClassroomNotFound
		}
		return nil, fmt.Errorf("failed to find classroom: %w", err)
	}
	if class.TeacherID != teacherID {
		return nil, ErrClassroomNotFound
	}

	var student *models.User
	var lookupErr error

	if req.StudentID != nil && *req.StudentID > 0 {
		student, lookupErr = s.userRepo.FindByID(ctx, *req.StudentID)
	} else if req.Email != nil && strings.TrimSpace(*req.Email) != "" {
		email := strings.ToLower(strings.TrimSpace(*req.Email))
		student, lookupErr = s.userRepo.FindByEmail(ctx, email)
	} else if req.StudentCode != nil && strings.TrimSpace(*req.StudentCode) != "" {
		code := strings.TrimSpace(*req.StudentCode)
		student, lookupErr = s.userRepo.FindByStudentCode(ctx, code)
	} else {
		return nil, ErrMissingStudentParam
	}

	if lookupErr != nil {
		if errors.Is(lookupErr, gorm.ErrRecordNotFound) {
			return nil, ErrStudentNotFound
		}
		return nil, fmt.Errorf("failed to find student: %w", lookupErr)
	}
	if student == nil || student.Role != models.RoleStudent {
		return nil, ErrStudentNotFound
	}

	existing, err := s.classRepo.FindMember(ctx, class.ID, student.ID)
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, fmt.Errorf("failed to check classroom membership: %w", err)
	}
	now := time.Now()
	var member models.ClassroomMember
	if err == nil && existing != nil {
		if existing.Status == models.MemberStatusPending {
			if _, aErr := s.classRepo.ApproveMember(ctx, class.ID, student.ID, now); aErr != nil {
				return nil, aErr
			}
			member = *existing
			member.Status = models.MemberStatusApproved
			member.JoinedAt = now
		} else {
			return nil, ErrStudentAlreadyInClass
		}
	} else {
		member = models.ClassroomMember{
			ClassroomID: class.ID,
			StudentID:   student.ID,
			Status:      models.MemberStatusApproved,
			JoinedAt:    now,
		}
		if err := s.classRepo.AddMember(ctx, &member); err != nil {
			return nil, err
		}
	}

	if s.notifSvc != nil {
		s.notifSvc.CreateNotification(ctx, dto.CreateNotificationInput{
			UserID:    student.ID,
			Title:     "Đã được thêm vào lớp học",
			Message:   fmt.Sprintf("Bạn đã được thêm vào lớp học \"%s\".", class.Name),
			TargetURL: fmt.Sprintf("/classes/%d", class.ID),
		})
	}

	return &dto.MemberInfo{
		ID:          member.ID,
		StudentID:   student.ID,
		FullName:    student.FullName,
		Email:       student.Email,
		AvatarURL:   student.AvatarURL,
		Bio:         student.Bio,
		Department:  student.Department,
		Major:       student.Major,
		Cohort:      student.Cohort,
		StudentCode: student.StudentCode,
		Status:      models.MemberStatusApproved,
		JoinedAt:    member.JoinedAt,
	}, nil
}

func (s *classroomService) ApproveMember(ctx context.Context, teacherID, classID, studentID uint) error {
	class, err := s.classRepo.FindByID(ctx, classID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrClassroomNotFound
		}
		return fmt.Errorf("failed to find classroom: %w", err)
	}
	if class.TeacherID != teacherID {
		return ErrClassroomNotFound
	}

	rows, err := s.classRepo.ApproveMember(ctx, classID, studentID, time.Now())
	if err != nil {
		return err
	}
	if rows == 0 {
		return apperror.ErrPendingMemberNotFound
	}

	if s.notifSvc != nil {
		s.notifSvc.CreateNotification(ctx, dto.CreateNotificationInput{
			UserID:    studentID,
			Title:     "Yêu cầu vào lớp đã được duyệt",
			Message:   fmt.Sprintf("Giảng viên đã duyệt bạn tham gia lớp học phần \"%s\".", class.Name),
			TargetURL: fmt.Sprintf("/classes/%d", class.ID),
		})
	}
	return nil
}

func (s *classroomService) ApproveAllMembers(ctx context.Context, teacherID, classID uint) (int, error) {
	class, err := s.classRepo.FindByID(ctx, classID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return 0, ErrClassroomNotFound
		}
		return 0, fmt.Errorf("failed to find classroom: %w", err)
	}
	if class.TeacherID != teacherID {
		return 0, ErrClassroomNotFound
	}

	approvedIDs, err := s.classRepo.ApproveAllPendingMembers(ctx, classID, time.Now())
	if err != nil {
		return 0, err
	}

	if s.notifSvc != nil {
		for _, sid := range approvedIDs {
			s.notifSvc.CreateNotification(ctx, dto.CreateNotificationInput{
				UserID:    sid,
				Title:     "Yêu cầu vào lớp đã được duyệt",
				Message:   fmt.Sprintf("Giảng viên đã duyệt bạn tham gia lớp học phần \"%s\".", class.Name),
				TargetURL: fmt.Sprintf("/classes/%d", class.ID),
			})
		}
	}
	return len(approvedIDs), nil
}

func (s *classroomService) RejectMember(ctx context.Context, teacherID, classID, studentID uint) error {
	class, err := s.classRepo.FindByID(ctx, classID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrClassroomNotFound
		}
		return fmt.Errorf("failed to find classroom: %w", err)
	}
	if class.TeacherID != teacherID {
		return ErrClassroomNotFound
	}

	rows, err := s.classRepo.RejectPendingMember(ctx, classID, studentID)
	if err != nil {
		return err
	}
	if rows == 0 {
		return apperror.ErrPendingMemberNotFound
	}

	if s.notifSvc != nil {
		s.notifSvc.CreateNotification(ctx, dto.CreateNotificationInput{
			UserID:    studentID,
			Title:     "Yêu cầu vào lớp chưa được duyệt",
			Message:   fmt.Sprintf("Giảng viên đã từ chối yêu cầu tham gia lớp học phần \"%s\".", class.Name),
			TargetURL: "/classes",
		})
	}
	return nil
}

func (s *classroomService) RemoveMember(ctx context.Context, teacherID, classID, studentID uint) error {
	return s.classRepo.RemoveMemberAtomic(ctx, teacherID, classID, studentID)
}

func (s *classroomService) JoinClass(ctx context.Context, studentID uint, req dto.JoinClassRequest) (*models.Classroom, string, error) {
	code := strings.TrimSpace(req.Code)
	if code == "" {
		return nil, "", ErrEmptyClassCode
	}

	found, err := s.classRepo.FindByCode(ctx, code)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, "", ErrClassroomCodeNotFound
		}
		return nil, "", fmt.Errorf("failed to lookup classroom code: %w", err)
	}

	class, status, err := s.classRepo.JoinClassAtomic(ctx, found.ID, studentID)
	if err != nil {
		return nil, "", err
	}

	student, _ := s.userRepo.FindByID(ctx, studentID)
	studentName := "Sinh viên"
	if student != nil {
		studentName = student.FullName
	}

	if s.notifSvc != nil {
		if status == models.MemberStatusPending {
			s.notifSvc.CreateNotification(ctx, dto.CreateNotificationInput{
				UserID:    class.TeacherID,
				Title:     "Yêu cầu tham gia lớp chờ duyệt",
				Message:   fmt.Sprintf("Sinh viên %s xin tham gia lớp \"%s\" (đang chờ duyệt).", studentName, class.Name),
				TargetURL: fmt.Sprintf("/classes/%d?tab=members", class.ID),
			})
		} else {
			s.notifSvc.CreateNotification(ctx, dto.CreateNotificationInput{
				UserID:    class.TeacherID,
				Title:     "Thành viên mới tham gia lớp",
				Message:   fmt.Sprintf("Sinh viên %s đã tham gia lớp \"%s\".", studentName, class.Name),
				TargetURL: fmt.Sprintf("/classes/%d?tab=members", class.ID),
			})
		}
	}

	return class, status, nil
}

func (s *classroomService) ListClasses(ctx context.Context, userID uint, role string, query dto.PaginationQuery) ([]dto.ClassListItem, []dto.ClassListItem, int64, error) {
	query.Normalize(20)

	var classes []models.Classroom
	var pendingRaw []models.Classroom
	var total int64
	var err error

	if role == models.RoleTeacher {
		classes, total, err = s.classRepo.FindByTeacherIDPaginated(ctx, userID, query.Page, query.EffectivePageSize())
	} else {
		classes, total, err = s.classRepo.FindEnrolledByStudentIDPaginated(ctx, userID, query.Page, query.EffectivePageSize())
		if err == nil {
			pendingRaw, err = s.classRepo.FindPendingByStudentID(ctx, userID)
		}
	}
	if err != nil {
		return nil, nil, 0, err
	}

	classIDs := make([]uint, 0, len(classes)+len(pendingRaw))
	for _, cl := range classes {
		classIDs = append(classIDs, cl.ID)
	}
	for _, cl := range pendingRaw {
		classIDs = append(classIDs, cl.ID)
	}

	memberCounts, err := s.classRepo.CountMembersByClassIDs(ctx, classIDs)
	if err != nil {
		return nil, nil, 0, fmt.Errorf("failed to count classroom members: %w", err)
	}
	var examCounts map[uint]int64
	if role == models.RoleTeacher {
		examCounts, err = s.classRepo.CountExamsByClassIDs(ctx, classIDs)
	} else {
		examCounts, err = s.classRepo.CountPublishedExamsByClassIDs(ctx, classIDs)
	}
	if err != nil {
		return nil, nil, 0, fmt.Errorf("failed to count classroom exams: %w", err)
	}
	annCounts, err := s.classRepo.CountAnnouncementsByClassIDs(ctx, classIDs)
	if err != nil {
		return nil, nil, 0, fmt.Errorf("failed to count classroom announcements: %w", err)
	}

	var pendingCounts map[uint]int64
	if role == models.RoleTeacher {
		pendingCounts, err = s.classRepo.CountPendingMembersByClassIDs(ctx, classIDs)
		if err != nil {
			return nil, nil, 0, fmt.Errorf("failed to count pending classroom members: %w", err)
		}
	}

	items := make([]dto.ClassListItem, 0, len(classes))
	for _, cl := range classes {
		inviteToken := ""
		if role == models.RoleTeacher {
			inviteToken = cl.InviteToken
		}
		var semCode, semName string
		if cl.Semester != nil {
			semCode = cl.Semester.Code
			semName = cl.Semester.Name
		}
		items = append(items, dto.ClassListItem{
			ID:                 cl.ID,
			Name:               cl.Name,
			Code:               cl.Code,
			InviteToken:        inviteToken,
			Description:        cl.Description,
			TeacherID:          cl.TeacherID,
			TeacherName:        cl.Teacher.FullName,
			SemesterID:         cl.SemesterID,
			SemesterCode:       semCode,
			SemesterName:       semName,
			IsEnrollmentLocked: cl.IsEnrollmentLocked,
			RequireApproval:    cl.RequireApproval,
			IsArchived:         cl.IsArchived,
			MemberCount:        memberCounts[cl.ID],
			PendingMemberCount: pendingCounts[cl.ID],
			ExamCount:          examCounts[cl.ID],
			AnnouncementCount:  annCounts[cl.ID],
			MembershipStatus:   models.MemberStatusApproved,
			CreatedAt:          cl.CreatedAt,
		})
	}

	// Never leak active/rotated class codes or invite UUIDs to pending (unapproved) students.
	var pendingItems []dto.ClassListItem
	for _, cl := range pendingRaw {
		var semCode, semName string
		if cl.Semester != nil {
			semCode = cl.Semester.Code
			semName = cl.Semester.Name
		}
		pendingItems = append(pendingItems, dto.ClassListItem{
			ID:                 cl.ID,
			Name:               cl.Name,
			Code:               "",
			InviteToken:        "",
			Description:        cl.Description,
			TeacherID:          cl.TeacherID,
			TeacherName:        cl.Teacher.FullName,
			SemesterID:         cl.SemesterID,
			SemesterCode:       semCode,
			SemesterName:       semName,
			IsEnrollmentLocked: cl.IsEnrollmentLocked,
			RequireApproval:    cl.RequireApproval,
			IsArchived:         cl.IsArchived,
			MemberCount:        memberCounts[cl.ID],
			ExamCount:          examCounts[cl.ID],
			MembershipStatus:   models.MemberStatusPending,
			CreatedAt:          cl.CreatedAt,
		})
	}

	return items, pendingItems, total, nil
}

func mapMemberInfo(m models.ClassroomMember) dto.MemberInfo {
	status := m.Status
	if status == "" {
		status = models.MemberStatusApproved
	}
	return dto.MemberInfo{
		ID:          m.ID,
		StudentID:   m.StudentID,
		FullName:    m.Student.FullName,
		Email:       m.Student.Email,
		AvatarURL:   m.Student.AvatarURL,
		Bio:         m.Student.Bio,
		Department:  m.Student.Department,
		Major:       m.Student.Major,
		Cohort:      m.Student.Cohort,
		StudentCode: m.Student.StudentCode,
		Status:      status,
		JoinedAt:    m.JoinedAt,
	}
}

func mapAnnouncementItem(a models.ClassAnnouncement) dto.ClassAnnouncementItem {
	return dto.ClassAnnouncementItem{
		ID:                 a.ID,
		ClassroomID:        a.ClassroomID,
		TeacherID:          a.TeacherID,
		TeacherName:        a.Teacher.FullName,
		TeacherAvatarURL:   a.Teacher.AvatarURL,
		Title:              a.Title,
		Content:            a.Content,
		AttachmentURL:      a.AttachmentURL,
		AttachmentFileName: a.AttachmentFileName,
		AttachmentFileSize: a.AttachmentFileSize,
		HasAttachmentFile:  strings.TrimSpace(a.AttachmentFilePath) != "",
		IsPinned:           a.IsPinned,
		CreatedAt:          a.CreatedAt,
		UpdatedAt:          a.UpdatedAt,
	}
}

func (s *classroomService) GetClassDetail(ctx context.Context, userID uint, role string, classID uint) (*dto.ClassDetailResponse, error) {
	class, err := s.classRepo.FindByIDWithTeacher(ctx, classID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrClassroomNotFound
		}
		return nil, fmt.Errorf("failed to load classroom detail: %w", err)
	}

	if role == models.RoleTeacher {
		if class.TeacherID != userID {
			return nil, ErrClassroomAccessDenied
		}
	} else {
		member, err := s.classRepo.FindMember(ctx, classID, userID)
		if err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return nil, ErrStudentNotEnrolled
			}
			return nil, fmt.Errorf("failed to verify classroom enrollment: %w", err)
		}
		if member == nil || member.Status != models.MemberStatusApproved {
			return nil, ErrStudentNotEnrolled
		}
	}

	rawMembers, err := s.classRepo.GetMembersWithStudent(ctx, classID)
	if err != nil {
		return nil, err
	}

	members := make([]dto.MemberInfo, 0, len(rawMembers))
	for _, m := range rawMembers {
		members = append(members, mapMemberInfo(m))
	}

	var pendingMembers []dto.MemberInfo
	if role == models.RoleTeacher {
		rawPending, pErr := s.classRepo.GetPendingMembersWithStudent(ctx, classID)
		if pErr == nil && len(rawPending) > 0 {
			pendingMembers = make([]dto.MemberInfo, 0, len(rawPending))
			for _, m := range rawPending {
				pendingMembers = append(pendingMembers, mapMemberInfo(m))
			}
		}
	}

	rawAnnouncements, err := s.classRepo.ListAnnouncements(ctx, classID)
	if err != nil {
		return nil, fmt.Errorf("failed to load classroom announcements: %w", err)
	}
	announcements := make([]dto.ClassAnnouncementItem, 0, len(rawAnnouncements))
	for _, a := range rawAnnouncements {
		announcements = append(announcements, mapAnnouncementItem(a))
	}

	exams, err := s.classRepo.GetClassExams(ctx, classID)
	if err != nil {
		return nil, fmt.Errorf("failed to load classroom exams: %w", err)
	}
	var examsPayload interface{}
	if role != models.RoleTeacher {
		publishedExams := make([]models.Exam, 0, len(exams))
		pubExamIDs := make([]uint, 0, len(exams))
		for _, ex := range exams {
			if ex.Status == "published" {
				publishedExams = append(publishedExams, ex)
				pubExamIDs = append(pubExamIDs, ex.ID)
			}
		}
		attemptMap, aErr := s.classRepo.GetStudentAttemptsByExamIDs(ctx, pubExamIDs, userID)
		if aErr != nil {
			return nil, fmt.Errorf("failed to load student class attempts: %w", aErr)
		}
		qStatsMap, qErr := s.classRepo.GetExamQuestionStats(ctx, pubExamIDs)
		if qErr != nil {
			return nil, fmt.Errorf("failed to load class exam question stats: %w", qErr)
		}
		now := time.Now()
		studentExams := make([]dto.ClassDetailStudentExam, 0, len(publishedExams))
		for _, ex := range publishedExams {
			stats := qStatsMap[ex.ID]
			item := dto.ClassDetailStudentExam{
				ID:                   ex.ID,
				ExamCode:             ex.ExamCode,
				Title:                ex.Title,
				Description:          ex.Description,
				Duration:             ex.Duration,
				StartTime:            ex.StartTime,
				EndTime:              ex.EndTime,
				Status:               ex.Status,
				ExamMode:             models.SafeExamMode(ex.ExamMode),
				MaxAttempts:          ex.MaxAttempts,
				ShuffleOptions:       ex.ShuffleOptions,
				DynamicQuestionCount: ex.DynamicQuestionCount,
				RequiresPassword:     strings.TrimSpace(ex.AccessPassword) != "",
				ClassroomID:          ex.ClassroomID,
				QuestionCount:        stats.Count,
				TotalPoints:          stats.Points,
				AttemptStatus:        "not_attempted",
			}
			if att, hasAtt := attemptMap[ex.ID]; hasAtt {
				attID := att.ID
				score := att.Score
				item.AttemptID = &attID
				item.Score = &score
				item.AttemptsUsed = att.AttemptNumber
				if item.AttemptsUsed < 1 {
					item.AttemptsUsed = 1
				}
				if att.Status == "completed" {
					item.AttemptStatus = "submitted"
					if models.SafeExamMode(ex.ExamMode) == models.ExamModePractice && !now.After(ex.EndTime) && (ex.MaxAttempts == 0 || item.AttemptsUsed < ex.MaxAttempts) {
						item.CanRetake = true
					}
				} else {
					deadline := models.AttemptDeadlineWithExtra(att.StartedAt, ex.Duration, att.ExtraMinutes, ex.EndTime)
					if !now.Before(deadline) {
						item.AttemptStatus = "time_up"
					} else {
						item.AttemptStatus = "in_progress"
					}
				}
			}
			studentExams = append(studentExams, item)
		}
		examsPayload = studentExams
	} else {
		for i := range exams {
			exams[i].ExposePasswordForTeacher()
		}
		examsPayload = exams
	}

	inviteToken := ""
	if role == models.RoleTeacher {
		inviteToken = class.InviteToken
	}

	var detailSemCode, detailSemName string
	if class.Semester != nil {
		detailSemCode = class.Semester.Code
		detailSemName = class.Semester.Name
	}

	return &dto.ClassDetailResponse{
		Class: dto.ClassDetailClass{
			ID:                 class.ID,
			Name:               class.Name,
			Code:               class.Code,
			InviteToken:        inviteToken,
			Description:        class.Description,
			TeacherID:          class.TeacherID,
			SemesterID:         class.SemesterID,
			SemesterCode:       detailSemCode,
			SemesterName:       detailSemName,
			IsEnrollmentLocked: class.IsEnrollmentLocked,
			RequireApproval:    class.RequireApproval,
			IsArchived:         class.IsArchived,
			CreatedAt:          class.CreatedAt,
		},
		Teacher: dto.ClassDetailTeacher{
			ID:         class.Teacher.ID,
			FullName:   class.Teacher.FullName,
			Email:      class.Teacher.Email,
			AvatarURL:  class.Teacher.AvatarURL,
			Bio:        class.Teacher.Bio,
			Department: class.Teacher.Department,
			Major:      class.Teacher.Major,
		},
		Members:        members,
		PendingMembers: pendingMembers,
		Announcements:  announcements,
		Exams:          examsPayload,
	}, nil
}

func (s *classroomService) GetClassGradebook(ctx context.Context, teacherID, classID uint) (*dto.ClassGradebookResponse, error) {
	class, err := s.classRepo.FindByID(ctx, classID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrClassroomNotFound
		}
		return nil, fmt.Errorf("failed to find classroom: %w", err)
	}
	if class.TeacherID != teacherID {
		return nil, ErrClassroomNotFound
	}

	rawMembers, err := s.classRepo.GetMembersWithStudent(ctx, classID)
	if err != nil {
		return nil, err
	}

	exams, err := s.classRepo.GetClassExams(ctx, classID)
	if err != nil {
		return nil, fmt.Errorf("failed to load classroom exams: %w", err)
	}

	examIDs := make([]uint, 0, len(exams))
	for _, ex := range exams {
		examIDs = append(examIDs, ex.ID)
	}
	maxPointsMap, err := s.classRepo.GetExamMaxPoints(ctx, examIDs)
	if err != nil {
		return nil, fmt.Errorf("failed to compute exam max points: %w", err)
	}

	gradebookExams := make([]dto.ClassGradebookExam, 0, len(exams))
	for _, ex := range exams {
		gradebookExams = append(gradebookExams, dto.ClassGradebookExam{
			ID:        ex.ID,
			ExamCode:  ex.ExamCode,
			Title:     ex.Title,
			Duration:  ex.Duration,
			MaxPoints: maxPointsMap[ex.ID],
			StartTime: ex.StartTime,
			EndTime:   ex.EndTime,
			Status:    ex.Status,
		})
	}

	attempts, err := s.classRepo.GetClassAttempts(ctx, examIDs)
	if err != nil {
		return nil, fmt.Errorf("failed to load classroom attempts: %w", err)
	}

	attemptMap := make(map[uint]map[uint]models.ExamAttempt)
	for _, a := range attempts {
		if _, ok := attemptMap[a.UserID]; !ok {
			attemptMap[a.UserID] = make(map[uint]models.ExamAttempt)
		}
		attemptMap[a.UserID][a.ExamID] = a
	}

	students := make([]dto.StudentGradebookRow, 0, len(rawMembers))
	var totalScoresSum float64
	var totalScoresCount int
	highestAvg := 0.0
	lowestAvg := 0.0
	atRiskCount := 0

	for _, m := range rawMembers {
		userAttempts := attemptMap[m.StudentID]
		examScores := make(map[uint]dto.StudentGradeEntry)
		var studentScaledSum float64
		var studentCompleted int

		for _, ex := range exams {
			maxPts := maxPointsMap[ex.ID]
			if att, exists := userAttempts[ex.ID]; exists {
				scoreVal := att.Score
				var scaledPtr *float64
				if att.Status == "completed" {
					scaledVal := scoreVal
					if maxPts > 0 {
						scaledVal = (scoreVal / maxPts) * 10.0
					}
					scaledPtr = &scaledVal
					studentScaledSum += scaledVal
					studentCompleted++
				}
				examScores[ex.ID] = dto.StudentGradeEntry{
					AttemptID:      &att.ID,
					Score:          &scoreVal,
					ScaledScore:    scaledPtr,
					MaxPoints:      maxPts,
					Status:         att.Status,
					ViolationCount: att.ViolationCount,
					SubmittedAt:    att.SubmittedAt,
				}
			} else {
				examScores[ex.ID] = dto.StudentGradeEntry{
					AttemptID:      nil,
					Score:          nil,
					MaxPoints:      maxPts,
					Status:         "not_attempted",
					ViolationCount: 0,
					SubmittedAt:    nil,
				}
			}
		}

		var avgScore float64
		if studentCompleted > 0 {
			avgScore = studentScaledSum / float64(studentCompleted)
		}

		var rank string
		switch {
		case studentCompleted == 0:
			rank = "Chưa có điểm"
		case avgScore >= 8.5:
			rank = "Xuất sắc"
		case avgScore >= 7.0:
			rank = "Giỏi"
		case avgScore >= 5.5:
			rank = "Khá"
		case avgScore >= 4.0:
			rank = "Trung bình"
		default:
			rank = "Yếu / Cảnh báo"
		}

		if studentCompleted > 0 {
			totalScoresSum += avgScore
			totalScoresCount++
			if totalScoresCount == 1 {
				highestAvg = avgScore
				lowestAvg = avgScore
			} else {
				if avgScore > highestAvg {
					highestAvg = avgScore
				}
				if avgScore < lowestAvg {
					lowestAvg = avgScore
				}
			}
			if avgScore < 4.0 {
				atRiskCount++
			}
		}

		students = append(students, dto.StudentGradebookRow{
			StudentID:      m.StudentID,
			FullName:       m.Student.FullName,
			Email:          m.Student.Email,
			StudentCode:    m.Student.StudentCode,
			Department:     m.Student.Department,
			Major:          m.Student.Major,
			Cohort:         m.Student.Cohort,
			AvatarURL:      m.Student.AvatarURL,
			ExamScores:     examScores,
			AverageScore:   avgScore,
			CompletedCount: studentCompleted,
			AcademicRank:   rank,
		})
	}

	classAvg := 0.0
	if totalScoresCount > 0 {
		classAvg = totalScoresSum / float64(totalScoresCount)
	}

	summary := dto.ClassGradebookSummary{
		TotalStudents:  len(rawMembers),
		TotalExams:     len(exams),
		ClassAverage:   classAvg,
		HighestAverage: highestAvg,
		LowestAverage:  lowestAvg,
		AtRiskCount:    atRiskCount,
	}

	return &dto.ClassGradebookResponse{
		ClassID:   class.ID,
		ClassName: class.Name,
		ClassCode: class.Code,
		Exams:     gradebookExams,
		Students:  students,
		Summary:   summary,
	}, nil
}

func isValidAttachmentURL(raw string) bool {
	if raw == "" {
		return true
	}
	return validator.IsValidHTTPURL(raw)
}

func (s *classroomService) ListAnnouncements(ctx context.Context, userID uint, role string, classID uint) ([]dto.ClassAnnouncementItem, error) {
	class, err := s.classRepo.FindByID(ctx, classID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrClassroomNotFound
		}
		return nil, err
	}
	if role == models.RoleTeacher {
		if class.TeacherID != userID {
			return nil, ErrClassroomAccessDenied
		}
	} else {
		member, err := s.classRepo.FindMember(ctx, classID, userID)
		if err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return nil, ErrStudentNotEnrolled
			}
			return nil, err
		}
		if member == nil || member.Status != models.MemberStatusApproved {
			return nil, ErrStudentNotEnrolled
		}
	}

	list, err := s.classRepo.ListAnnouncements(ctx, classID)
	if err != nil {
		return nil, err
	}
	items := make([]dto.ClassAnnouncementItem, 0, len(list))
	for _, a := range list {
		items = append(items, mapAnnouncementItem(a))
	}
	return items, nil
}

func (s *classroomService) CreateAnnouncement(ctx context.Context, teacherID, classID uint, req dto.CreateAnnouncementRequest) (*dto.ClassAnnouncementItem, error) {
	class, err := s.classRepo.FindByID(ctx, classID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrClassroomNotFound
		}
		return nil, err
	}
	if class.TeacherID != teacherID {
		return nil, ErrClassroomNotFound
	}

	title := strings.TrimSpace(req.Title)
	content := strings.TrimSpace(req.Content)
	if title == "" || content == "" {
		return nil, apperror.ErrInvalidAnnouncement
	}
	attURL := strings.TrimSpace(req.AttachmentURL)
	if !isValidAttachmentURL(attURL) {
		return nil, apperror.ErrInvalidAttachmentURL
	}

	attFilePath := strings.ToLower(strings.TrimSpace(req.AttachmentFilePath))
	attFileName := strings.TrimSpace(req.AttachmentFileName)
	attFileSize := req.AttachmentFileSize
	if attFilePath != "" {
		if !models.IsSafeStoredFilename(attFilePath) {
			return nil, apperror.ErrInvalidUploadFile
		}
		owned, ownErr := s.classRepo.VerifyUploadedAttachmentOwner(ctx, attFilePath, teacherID)
		if ownErr != nil {
			return nil, ownErr
		}
		if !owned {
			return nil, apperror.ErrAttachmentNotOwned
		}
		if attFileName == "" {
			attFileName = attFilePath
		}
	} else {
		attFileName = ""
		attFileSize = 0
	}

	ann := models.ClassAnnouncement{
		ClassroomID:        class.ID,
		TeacherID:          teacherID,
		Title:              title,
		Content:            content,
		AttachmentURL:      attURL,
		AttachmentFilePath: attFilePath,
		AttachmentFileName: attFileName,
		AttachmentFileSize: attFileSize,
		IsPinned:           req.IsPinned,
	}
	if err := s.classRepo.CreateAnnouncement(ctx, &ann); err != nil {
		return nil, err
	}

	loaded, err := s.classRepo.FindAnnouncementByID(ctx, ann.ID)
	if err == nil && loaded != nil {
		ann = *loaded
	}

	if s.notifSvc != nil {
		if studentIDs, idErr := s.classRepo.GetApprovedStudentIDs(ctx, class.ID); idErr == nil {
			for _, sid := range studentIDs {
				s.notifSvc.CreateNotification(ctx, dto.CreateNotificationInput{
					UserID:    sid,
					Title:     fmt.Sprintf("Thông báo mới · %s", class.Name),
					Message:   ann.Title,
					TargetURL: fmt.Sprintf("/classes/%d?tab=announcements", class.ID),
				})
			}
		}
	}

	item := mapAnnouncementItem(ann)
	return &item, nil
}

func (s *classroomService) UpdateAnnouncement(ctx context.Context, teacherID, classID, announcementID uint, req dto.UpdateAnnouncementRequest) (*dto.ClassAnnouncementItem, error) {
	class, err := s.classRepo.FindByID(ctx, classID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrClassroomNotFound
		}
		return nil, err
	}
	if class.TeacherID != teacherID {
		return nil, ErrClassroomNotFound
	}

	ann, err := s.classRepo.FindAnnouncementByID(ctx, announcementID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, apperror.ErrAnnouncementNotFound
		}
		return nil, err
	}
	if ann.ClassroomID != classID || ann.TeacherID != teacherID {
		return nil, apperror.ErrAnnouncementNotFound
	}

	updates := map[string]interface{}{}
	if req.Title != nil {
		t := strings.TrimSpace(*req.Title)
		if t == "" {
			return nil, apperror.ErrInvalidAnnouncement
		}
		updates["title"] = t
	}
	if req.Content != nil {
		c := strings.TrimSpace(*req.Content)
		if c == "" {
			return nil, apperror.ErrInvalidAnnouncement
		}
		updates["content"] = c
	}
	if req.AttachmentURL != nil {
		u := strings.TrimSpace(*req.AttachmentURL)
		if !isValidAttachmentURL(u) {
			return nil, apperror.ErrInvalidAttachmentURL
		}
		updates["attachment_url"] = u
	}
	if req.ClearAttachmentFile != nil && *req.ClearAttachmentFile {
		updates["attachment_file_path"] = ""
		updates["attachment_file_name"] = ""
		updates["attachment_file_size"] = int64(0)
	} else if req.AttachmentFilePath != nil {
		p := strings.ToLower(strings.TrimSpace(*req.AttachmentFilePath))
		if p == "" {
			updates["attachment_file_path"] = ""
			updates["attachment_file_name"] = ""
			updates["attachment_file_size"] = int64(0)
		} else {
			if !models.IsSafeStoredFilename(p) {
				return nil, apperror.ErrInvalidUploadFile
			}
			// Allow preserving the announcement's existing attachment path (including seeded files),
			// while requiring verified upload ownership for any newly referenced file.
			if p != strings.ToLower(strings.TrimSpace(ann.AttachmentFilePath)) {
				owned, ownErr := s.classRepo.VerifyUploadedAttachmentOwner(ctx, p, teacherID)
				if ownErr != nil {
					return nil, ownErr
				}
				if !owned {
					return nil, apperror.ErrAttachmentNotOwned
				}
			}
			name := p
			if req.AttachmentFileName != nil && strings.TrimSpace(*req.AttachmentFileName) != "" {
				name = strings.TrimSpace(*req.AttachmentFileName)
			}
			var size int64
			if req.AttachmentFileSize != nil && *req.AttachmentFileSize > 0 {
				size = *req.AttachmentFileSize
			}
			updates["attachment_file_path"] = p
			updates["attachment_file_name"] = name
			updates["attachment_file_size"] = size
		}
	}
	if req.IsPinned != nil {
		updates["is_pinned"] = *req.IsPinned
	}

	if len(updates) > 0 {
		if err := s.classRepo.UpdateAnnouncement(ctx, ann, updates); err != nil {
			return nil, err
		}
	}

	loaded, err := s.classRepo.FindAnnouncementByID(ctx, announcementID)
	if err != nil {
		return nil, err
	}
	item := mapAnnouncementItem(*loaded)
	return &item, nil
}

func (s *classroomService) DeleteAnnouncement(ctx context.Context, teacherID, classID, announcementID uint) error {
	class, err := s.classRepo.FindByID(ctx, classID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrClassroomNotFound
		}
		return err
	}
	if class.TeacherID != teacherID {
		return ErrClassroomNotFound
	}

	rows, err := s.classRepo.DeleteAnnouncement(ctx, classID, announcementID)
	if err != nil {
		return err
	}
	if rows == 0 {
		return apperror.ErrAnnouncementNotFound
	}
	return nil
}

func (s *classroomService) IsAttachmentUnreferenced(ctx context.Context, storedPath string) bool {
	clean := strings.ToLower(strings.TrimSpace(storedPath))
	if clean == "" {
		return false
	}
	cnt, err := s.classRepo.CountAttachmentReferences(ctx, clean)
	return err == nil && cnt == 0
}

func (s *classroomService) GetAnnouncementAttachment(ctx context.Context, userID uint, role string, classID, announcementID uint) (string, string, error) {
	class, err := s.classRepo.FindByID(ctx, classID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return "", "", ErrClassroomNotFound
		}
		return "", "", err
	}
	if role == models.RoleTeacher {
		if class.TeacherID != userID {
			return "", "", ErrClassroomAccessDenied
		}
	} else {
		member, err := s.classRepo.FindMember(ctx, classID, userID)
		if err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return "", "", ErrStudentNotEnrolled
			}
			return "", "", err
		}
		if member == nil || member.Status != models.MemberStatusApproved {
			return "", "", ErrStudentNotEnrolled
		}
	}

	ann, err := s.classRepo.FindAnnouncementByID(ctx, announcementID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return "", "", apperror.ErrAnnouncementNotFound
		}
		return "", "", err
	}
	if ann.ClassroomID != classID {
		return "", "", apperror.ErrAnnouncementNotFound
	}
	if strings.TrimSpace(ann.AttachmentFilePath) == "" {
		return "", "", apperror.ErrAttachmentNotFound
	}
	return ann.AttachmentFilePath, ann.AttachmentFileName, nil
}
