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
	ErrStudentNotInClass     = apperror.ErrStudentNotInClass
	ErrEmptyClassName        = apperror.ErrEmptyClassName
	ErrEmptyClassCode        = apperror.ErrEmptyClassCode
	ErrMissingStudentParam   = apperror.ErrMissingStudentParam
)

type ClassroomService interface {
	CreateClass(ctx context.Context, teacherID uint, req dto.CreateClassRequest) (*models.Classroom, error)
	UpdateClass(ctx context.Context, teacherID, classID uint, req dto.UpdateClassRequest) (*models.Classroom, error)
	DeleteClass(ctx context.Context, teacherID, classID uint) error
	AddMember(ctx context.Context, teacherID, classID uint, req dto.AddClassMemberRequest) (*dto.MemberInfo, error)
	RemoveMember(ctx context.Context, teacherID, classID, studentID uint) error
	JoinClass(ctx context.Context, studentID uint, req dto.JoinClassRequest) (*models.Classroom, error)
	ListClasses(ctx context.Context, userID uint, role string, query dto.PaginationQuery) ([]dto.ClassListItem, int64, error)
	GetClassDetail(ctx context.Context, userID uint, role string, classID uint) (*dto.ClassDetailResponse, error)
	GetClassGradebook(ctx context.Context, teacherID, classID uint) (*dto.ClassGradebookResponse, error)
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

func generateClassCode(ctx context.Context, repo repository.ClassroomRepository) string {
	const charset = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	for attempt := 0; attempt < 20; attempt++ {
		b := make([]byte, 6)
		for i := range b {
			n, err := rand.Int(rand.Reader, big.NewInt(int64(len(charset))))
			if err != nil {
				b[i] = charset[i%len(charset)]
			} else {
				b[i] = charset[n.Int64()]
			}
		}
		code := string(b)
		exists, err := repo.IsCodeExists(ctx, code)
		if err == nil && !exists {
			return code
		}
	}
	return fmt.Sprintf("C%05d", time.Now().UnixNano()%100000)
}

func (s *classroomService) CreateClass(ctx context.Context, teacherID uint, req dto.CreateClassRequest) (*models.Classroom, error) {
	name := strings.TrimSpace(req.Name)
	if name == "" {
		return nil, ErrEmptyClassName
	}

	class := models.Classroom{
		Name:        name,
		Code:        generateClassCode(ctx, s.classRepo),
		Description: strings.TrimSpace(req.Description),
		TeacherID:   teacherID,
	}

	if err := s.classRepo.Create(ctx, &class); err != nil {
		return nil, err
	}
	return &class, nil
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

	if len(updates) > 0 {
		if err := s.classRepo.Update(ctx, class, updates); err != nil {
			return nil, err
		}
	}

	return s.classRepo.FindByID(ctx, classID)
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
	if err == nil && existing != nil {
		return nil, ErrStudentAlreadyInClass
	}

	member := models.ClassroomMember{
		ClassroomID: class.ID,
		StudentID:   student.ID,
		JoinedAt:    time.Now(),
	}

	if err := s.classRepo.AddMember(ctx, &member); err != nil {
		return nil, err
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
		StudentCode: student.StudentCode,
		JoinedAt:    member.JoinedAt,
	}, nil
}

func (s *classroomService) RemoveMember(ctx context.Context, teacherID, classID, studentID uint) error {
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

	rows, err := s.classRepo.RemoveMember(ctx, classID, studentID)
	if err != nil {
		return err
	}
	if rows == 0 {
		return ErrStudentNotInClass
	}
	return nil
}

func (s *classroomService) JoinClass(ctx context.Context, studentID uint, req dto.JoinClassRequest) (*models.Classroom, error) {
	code := strings.ToUpper(strings.TrimSpace(req.Code))
	if code == "" {
		return nil, ErrEmptyClassCode
	}

	class, err := s.classRepo.FindByCode(ctx, code)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrClassroomCodeNotFound
		}
		return nil, fmt.Errorf("failed to lookup classroom code: %w", err)
	}

	existing, err := s.classRepo.FindMember(ctx, class.ID, studentID)
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, fmt.Errorf("failed to check classroom membership: %w", err)
	}
	if err == nil && existing != nil {
		return nil, ErrAlreadyJoinedClass
	}

	member := models.ClassroomMember{
		ClassroomID: class.ID,
		StudentID:   studentID,
		JoinedAt:    time.Now(),
	}

	if err := s.classRepo.AddMember(ctx, &member); err != nil {
		return nil, err
	}

	student, _ := s.userRepo.FindByID(ctx, studentID)
	studentName := "Sinh viên"
	if student != nil {
		studentName = student.FullName
	}

	if s.notifSvc != nil {
		s.notifSvc.CreateNotification(ctx, dto.CreateNotificationInput{
			UserID:    class.TeacherID,
			Title:     "Thành viên mới tham gia lớp",
			Message:   fmt.Sprintf("Sinh viên %s đã tham gia lớp \"%s\".", studentName, class.Name),
			TargetURL: fmt.Sprintf("/classes/%d", class.ID),
		})
	}

	return class, nil
}

func (s *classroomService) ListClasses(ctx context.Context, userID uint, role string, query dto.PaginationQuery) ([]dto.ClassListItem, int64, error) {
	query.Normalize(20)

	var classes []models.Classroom
	var total int64
	var err error

	if role == models.RoleTeacher {
		classes, total, err = s.classRepo.FindByTeacherIDPaginated(ctx, userID, query.Page, query.EffectivePageSize())
	} else {
		classes, total, err = s.classRepo.FindEnrolledByStudentIDPaginated(ctx, userID, query.Page, query.EffectivePageSize())
	}
	if err != nil {
		return nil, 0, err
	}

	items := make([]dto.ClassListItem, 0, len(classes))
	for _, cl := range classes {
		memberCount, _ := s.classRepo.CountMembers(ctx, cl.ID)
		examCount, _ := s.classRepo.CountExams(ctx, cl.ID)

		items = append(items, dto.ClassListItem{
			ID:          cl.ID,
			Name:        cl.Name,
			Code:        cl.Code,
			Description: cl.Description,
			TeacherID:   cl.TeacherID,
			TeacherName: cl.Teacher.FullName,
			MemberCount: memberCount,
			ExamCount:   examCount,
			CreatedAt:   cl.CreatedAt,
		})
	}
	return items, total, nil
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
		if member == nil {
			return nil, ErrStudentNotEnrolled
		}
	}

	rawMembers, err := s.classRepo.GetMembersWithStudent(ctx, classID)
	if err != nil {
		return nil, err
	}

	members := make([]dto.MemberInfo, 0, len(rawMembers))
	for _, m := range rawMembers {
		members = append(members, dto.MemberInfo{
			ID:          m.ID,
			StudentID:   m.StudentID,
			FullName:    m.Student.FullName,
			Email:       m.Student.Email,
			AvatarURL:   m.Student.AvatarURL,
			Bio:         m.Student.Bio,
			Department:  m.Student.Department,
			StudentCode: m.Student.StudentCode,
			JoinedAt:    m.JoinedAt,
		})
	}

	exams, err := s.classRepo.GetClassExams(ctx, classID)
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		exams = []models.Exam{}
	}
	if role != models.RoleTeacher {
		publishedExams := make([]models.Exam, 0, len(exams))
		for _, ex := range exams {
			if ex.Status == "published" {
				publishedExams = append(publishedExams, ex)
			}
		}
		exams = publishedExams
	}

	return &dto.ClassDetailResponse{
		Class: dto.ClassDetailClass{
			ID:          class.ID,
			Name:        class.Name,
			Code:        class.Code,
			Description: class.Description,
			TeacherID:   class.TeacherID,
			CreatedAt:   class.CreatedAt,
		},
		Teacher: dto.ClassDetailTeacher{
			ID:         class.Teacher.ID,
			FullName:   class.Teacher.FullName,
			Email:      class.Teacher.Email,
			AvatarURL:  class.Teacher.AvatarURL,
			Bio:        class.Teacher.Bio,
			Department: class.Teacher.Department,
		},
		Members: members,
		Exams:   exams,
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
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		exams = []models.Exam{}
	}

	examIDs := make([]uint, 0, len(exams))
	for _, ex := range exams {
		examIDs = append(examIDs, ex.ID)
	}
	maxPointsMap, err := s.classRepo.GetExamMaxPoints(ctx, examIDs)
	if err != nil {
		maxPointsMap = make(map[uint]float64)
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
		attempts = []models.ExamAttempt{}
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
