package service

import (
	"bytes"
	"encoding/csv"
	"errors"
	"fmt"
	"strings"
	"time"

	"exam-system-mvp/apperror"
	"exam-system-mvp/dto"
	"exam-system-mvp/models"
	"exam-system-mvp/repository"
	"exam-system-mvp/utils"
	"exam-system-mvp/validator"

	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
)

var (
	ErrExamNotFound        = apperror.ErrExamNotFound
	ErrQuestionNotFound    = apperror.ErrQuestionNotFound
	ErrAttemptNotFound     = apperror.ErrAttemptNotFound
	ErrPermissionDenied    = apperror.ErrPermissionDenied
	ErrEmailAlreadyInUse   = apperror.ErrEmailAlreadyInUse
	ErrExamNotDraft        = apperror.ErrExamNotDraft
	ErrInvalidTimeRange    = apperror.ErrInvalidTimeRange
	ErrNoQuestionsInExam   = apperror.ErrNoQuestionsInExam
	ErrInvalidDuration     = apperror.ErrInvalidDuration
	ErrInvalidClassroom    = apperror.ErrInvalidClassroom
	ErrInvalidExamStatus   = apperror.ErrInvalidExamStatus
	ErrInvalidExamState    = apperror.ErrInvalidExamState
	ErrInvalidTitle        = apperror.ErrInvalidTitle
	ErrEmptyQuestions      = apperror.ErrEmptyQuestions
	ErrInvalidQuestion     = apperror.ErrInvalidQuestion
	ErrInvalidCorrectOpt   = apperror.ErrInvalidCorrectOpt
	ErrInvalidScore        = apperror.ErrInvalidScore
	ErrAttemptNotCompleted = apperror.ErrAttemptNotCompleted
	ErrInvalidStudentName  = apperror.ErrInvalidStudentName
	ErrInvalidPasswordLen  = apperror.ErrInvalidPassword
)

func isValidOption(opt string) bool {
	return opt == "A" || opt == "B" || opt == "C" || opt == "D"
}

type ExamService interface {
	CreateExam(teacherID uint, req dto.CreateExamRequest) (*models.Exam, error)
	GetExam(teacherID, examID uint) (*models.Exam, error)
	ListExams(teacherID uint, query dto.PaginationQuery) ([]models.Exam, int64, error)
	UpdateExam(teacherID, examID uint, req dto.UpdateExamRequest) (*models.Exam, error)
	DeleteExam(teacherID, examID uint) error
	PublishExam(teacherID, examID uint) (*models.Exam, error)

	AddQuestions(teacherID, examID uint, questions []dto.QuestionDTO) ([]models.Question, error)
	UpdateQuestion(teacherID, questionID uint, q dto.QuestionDTO) (*models.Question, error)
	DeleteQuestion(teacherID, questionID uint) error

	GetResults(teacherID, examID uint) (*dto.ExamResultsResponse, error)
	ExportResultsCSV(teacherID, examID uint) ([]byte, string, error)

	UpdateAttemptScore(teacherID, attemptID uint, req dto.UpdateScoreRequest) (*models.ExamAttempt, error)
	ResetAttempt(teacherID, attemptID uint) error

	ListStudents(teacherID uint, query dto.StudentListQuery) ([]dto.StudentListItem, int64, error)
	CreateStudent(teacherID uint, req dto.CreateStudentRequest) (*models.User, error)
	UpdateStudent(teacherID, studentID uint, req dto.UpdateStudentRequest) (*models.User, error)
	DeleteStudent(teacherID, studentID uint) error

	GetAuditLogs(teacherID uint, query dto.PaginationQuery) ([]models.AuditLog, int64, error)
}

type examService struct {
	examRepo repository.ExamRepository
	userRepo repository.UserRepository
	notifSvc NotificationService
}

func NewExamService(
	examRepo repository.ExamRepository,
	userRepo repository.UserRepository,
	notifSvc NotificationService,
) ExamService {
	return &examService{
		examRepo: examRepo,
		userRepo: userRepo,
		notifSvc: notifSvc,
	}
}

func (s *examService) CreateExam(teacherID uint, req dto.CreateExamRequest) (*models.Exam, error) {
	title := strings.TrimSpace(req.Title)
	if title == "" {
		return nil, ErrInvalidTitle
	}
	if !req.EndTime.After(req.StartTime) {
		return nil, ErrInvalidTimeRange
	}

	duration := req.Duration
	if duration <= 0 && req.DurationMinutes > 0 {
		duration = req.DurationMinutes
	}
	if duration <= 0 {
		return nil, ErrInvalidDuration
	}

	var classroomID *uint
	if req.ClassroomID != nil && *req.ClassroomID > 0 {
		cls, err := s.examRepo.FindClassroomByID(*req.ClassroomID)
		if err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return nil, ErrInvalidClassroom
			}
			return nil, fmt.Errorf("failed to find classroom: %w", err)
		}
		if cls.TeacherID != teacherID {
			return nil, ErrInvalidClassroom
		}
		classroomID = req.ClassroomID
	}

	var examCode string
	for {
		examCode = utils.GenerateExamCode()
		existing, err := s.examRepo.FindExamByCode(examCode)
		if err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				break
			}
			return nil, fmt.Errorf("failed to check exam code uniqueness: %w", err)
		}
		if existing == nil {
			break
		}
	}

	exam := models.Exam{
		TeacherID:   teacherID,
		ExamCode:    examCode,
		Title:       title,
		Description: strings.TrimSpace(req.Description),
		Duration:    duration,
		StartTime:   req.StartTime,
		EndTime:     req.EndTime,
		Status:      "draft",
		ClassroomID: classroomID,
	}

	if err := s.examRepo.CreateExam(&exam); err != nil {
		return nil, err
	}
	return &exam, nil
}

func (s *examService) GetExam(teacherID, examID uint) (*models.Exam, error) {
	exam, err := s.examRepo.FindExamByIDWithQuestions(examID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrExamNotFound
		}
		return nil, fmt.Errorf("failed to find exam: %w", err)
	}
	if exam.TeacherID != teacherID {
		return nil, ErrExamNotFound
	}
	return exam, nil
}

func (s *examService) ListExams(teacherID uint, query dto.PaginationQuery) ([]models.Exam, int64, error) {
	query.Normalize(20)
	return s.examRepo.ListExamsByTeacherPaginated(teacherID, query.Page, query.PageSize)
}

func (s *examService) UpdateExam(teacherID, examID uint, req dto.UpdateExamRequest) (*models.Exam, error) {
	exam, err := s.examRepo.FindExamByID(examID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrExamNotFound
		}
		return nil, fmt.Errorf("failed to find exam: %w", err)
	}
	if exam.TeacherID != teacherID {
		return nil, ErrExamNotFound
	}

	updates := map[string]interface{}{}
	if req.Title != nil {
		title := strings.TrimSpace(*req.Title)
		if title == "" {
			return nil, ErrInvalidTitle
		}
		updates["title"] = title
	}
	if req.Description != nil {
		updates["description"] = strings.TrimSpace(*req.Description)
	}
	if req.Duration != nil {
		if *req.Duration <= 0 {
			return nil, ErrInvalidDuration
		}
		updates["duration"] = *req.Duration
	} else if req.DurationMinutes != nil {
		if *req.DurationMinutes <= 0 {
			return nil, ErrInvalidDuration
		}
		updates["duration"] = *req.DurationMinutes
	}

	effectiveStart := exam.StartTime
	effectiveEnd := exam.EndTime
	if req.StartTime != nil {
		effectiveStart = *req.StartTime
		updates["start_time"] = *req.StartTime
	}
	if req.EndTime != nil {
		effectiveEnd = *req.EndTime
		updates["end_time"] = *req.EndTime
	}
	if !effectiveEnd.After(effectiveStart) {
		return nil, ErrInvalidTimeRange
	}

	if req.Status != nil {
		status := strings.ToLower(strings.TrimSpace(*req.Status))
		if status != "draft" && status != "published" {
			return nil, ErrInvalidExamStatus
		}
		if status == "published" && exam.Status != "published" {
			count, _, err := s.examRepo.GetQuestionStats(examID)
			if err != nil {
				return nil, fmt.Errorf("failed to check exam questions: %w", err)
			}
			if count == 0 {
				return nil, ErrNoQuestionsInExam
			}
			now := time.Now()
			if exam.PublishedAt == nil {
				updates["published_at"] = &now
			}
		}
		if status == "draft" && exam.Status == "published" {
			attemptCount, err := s.examRepo.CountAttemptsByExamID(examID)
			if err != nil {
				return nil, fmt.Errorf("failed to count exam attempts: %w", err)
			}
			if attemptCount > 0 {
				return nil, ErrInvalidExamState
			}
		}
		updates["status"] = status
	}
	if req.ClassroomID != nil {
		if *req.ClassroomID == 0 {
			updates["classroom_id"] = nil
		} else {
			cls, err := s.examRepo.FindClassroomByID(*req.ClassroomID)
			if err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return nil, ErrInvalidClassroom
				}
				return nil, fmt.Errorf("failed to find classroom: %w", err)
			}
			if cls.TeacherID != teacherID {
				return nil, ErrInvalidClassroom
			}
			updates["classroom_id"] = *req.ClassroomID
		}
	}

	if len(updates) == 0 {
		return exam, nil
	}
	if err := s.examRepo.UpdateExam(exam, updates); err != nil {
		return nil, err
	}
	return s.examRepo.FindExamByID(examID)
}

func (s *examService) DeleteExam(teacherID, examID uint) error {
	exam, err := s.examRepo.FindExamByID(examID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrExamNotFound
		}
		return fmt.Errorf("failed to find exam: %w", err)
	}
	if exam.TeacherID != teacherID {
		return ErrExamNotFound
	}
	return s.examRepo.DeleteExam(examID)
}

func (s *examService) PublishExam(teacherID, examID uint) (*models.Exam, error) {
	exam, err := s.examRepo.FindExamByID(examID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrExamNotFound
		}
		return nil, fmt.Errorf("failed to find exam: %w", err)
	}
	if exam.TeacherID != teacherID {
		return nil, ErrExamNotFound
	}

	count, _, err := s.examRepo.GetQuestionStats(examID)
	if err != nil {
		return nil, fmt.Errorf("failed to check exam questions: %w", err)
	}
	if count == 0 {
		return nil, ErrNoQuestionsInExam
	}

	now := time.Now()
	updates := map[string]interface{}{
		"status":       "published",
		"published_at": &now,
	}
	if err := s.examRepo.UpdateExam(exam, updates); err != nil {
		return nil, err
	}
	return s.examRepo.FindExamByID(examID)
}

func (s *examService) AddQuestions(teacherID, examID uint, questionsDTO []dto.QuestionDTO) ([]models.Question, error) {
	exam, err := s.examRepo.FindExamByID(examID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrExamNotFound
		}
		return nil, fmt.Errorf("failed to find exam: %w", err)
	}
	if exam.TeacherID != teacherID {
		return nil, ErrExamNotFound
	}
	if exam.Status != "draft" {
		return nil, ErrExamNotDraft
	}
	if len(questionsDTO) == 0 {
		return nil, ErrEmptyQuestions
	}

	maxOrder, _ := s.examRepo.GetMaxQuestionSortOrder(examID)
	questions := make([]models.Question, 0, len(questionsDTO))
	for i, q := range questionsDTO {
		prompt := strings.TrimSpace(q.Prompt)
		optA := strings.TrimSpace(q.OptionA)
		optB := strings.TrimSpace(q.OptionB)
		optC := strings.TrimSpace(q.OptionC)
		optD := strings.TrimSpace(q.OptionD)
		if prompt == "" || optA == "" || optB == "" || optC == "" || optD == "" {
			return nil, ErrInvalidQuestion
		}
		correctOpt := strings.ToUpper(strings.TrimSpace(q.CorrectOption))
		if !isValidOption(correctOpt) {
			return nil, ErrInvalidCorrectOpt
		}
		pts := q.Points
		if pts <= 0 {
			pts = 1.0
		}
		questions = append(questions, models.Question{
			ExamID:        examID,
			SortOrder:     maxOrder + i + 1,
			Prompt:        prompt,
			OptionA:       optA,
			OptionB:       optB,
			OptionC:       optC,
			OptionD:       optD,
			CorrectOption: correctOpt,
			Points:        pts,
		})
	}

	return s.examRepo.AddQuestions(examID, questions)
}

func (s *examService) UpdateQuestion(teacherID, questionID uint, qDTO dto.QuestionDTO) (*models.Question, error) {
	q, err := s.examRepo.FindQuestionByID(questionID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrQuestionNotFound
		}
		return nil, fmt.Errorf("failed to find question: %w", err)
	}

	exam, err := s.examRepo.FindExamByID(q.ExamID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrPermissionDenied
		}
		return nil, fmt.Errorf("failed to find exam: %w", err)
	}
	if exam.TeacherID != teacherID {
		return nil, ErrPermissionDenied
	}
	if exam.Status != "draft" {
		return nil, ErrExamNotDraft
	}

	prompt := strings.TrimSpace(qDTO.Prompt)
	optA := strings.TrimSpace(qDTO.OptionA)
	optB := strings.TrimSpace(qDTO.OptionB)
	optC := strings.TrimSpace(qDTO.OptionC)
	optD := strings.TrimSpace(qDTO.OptionD)
	if prompt == "" || optA == "" || optB == "" || optC == "" || optD == "" {
		return nil, ErrInvalidQuestion
	}
	correctOpt := strings.ToUpper(strings.TrimSpace(qDTO.CorrectOption))
	if !isValidOption(correctOpt) {
		return nil, ErrInvalidCorrectOpt
	}

	q.Prompt = prompt
	q.OptionA = optA
	q.OptionB = optB
	q.OptionC = optC
	q.OptionD = optD
	q.CorrectOption = correctOpt
	if qDTO.Points > 0 {
		q.Points = qDTO.Points
	}

	if err := s.examRepo.UpdateQuestion(q); err != nil {
		return nil, err
	}
	return q, nil
}

func (s *examService) DeleteQuestion(teacherID, questionID uint) error {
	q, err := s.examRepo.FindQuestionByID(questionID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrQuestionNotFound
		}
		return fmt.Errorf("failed to find question: %w", err)
	}

	exam, err := s.examRepo.FindExamByID(q.ExamID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrPermissionDenied
		}
		return fmt.Errorf("failed to find exam: %w", err)
	}
	if exam.TeacherID != teacherID {
		return ErrPermissionDenied
	}
	if exam.Status != "draft" {
		return ErrExamNotDraft
	}

	return s.examRepo.DeleteQuestion(questionID)
}

func (s *examService) GetResults(teacherID, examID uint) (*dto.ExamResultsResponse, error) {
	exam, err := s.examRepo.FindExamByID(examID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrExamNotFound
		}
		return nil, fmt.Errorf("failed to find exam: %w", err)
	}
	if exam.TeacherID != teacherID {
		return nil, ErrExamNotFound
	}

	attempts, err := s.examRepo.ListAttemptsByExamID(examID)
	if err != nil {
		return nil, err
	}

	stats := dto.ExamResultsStatistics{TotalStudents: len(attempts)}
	resultsList := make([]dto.ExamResultItem, 0, len(attempts))
	var completed []models.ExamAttempt
	for _, a := range attempts {
		if a.Status == "completed" {
			completed = append(completed, a)
		}

		resultsList = append(resultsList, dto.ExamResultItem{
			AttemptID:      a.ID,
			UserID:         a.UserID,
			StudentID:      a.UserID,
			FullName:       a.User.FullName,
			StudentName:    a.User.FullName,
			Email:          a.User.Email,
			StudentEmail:   a.User.Email,
			Status:         a.Status,
			Score:          a.Score,
			TeacherNote:    a.TeacherNote,
			ViolationCount: a.ViolationCount,
			CorrectCount:   a.CorrectCount,
			WrongCount:     a.WrongCount,
			StartedAt:      a.StartedAt,
			SubmittedAt:    a.SubmittedAt,
		})
	}

	if len(completed) > 0 {
		sum := 0.0
		stats.MaxScore = completed[0].Score
		stats.MinScore = completed[0].Score
		for _, r := range completed {
			sum += r.Score
			if r.Score > stats.MaxScore {
				stats.MaxScore = r.Score
			}
			if r.Score < stats.MinScore {
				stats.MinScore = r.Score
			}
		}
		stats.AvgScore = sum / float64(len(completed))
	}

	return &dto.ExamResultsResponse{
		Exam:       exam,
		Statistics: stats,
		Stats: dto.ExamResultsStatsSummary{
			TotalAttempts: len(attempts),
			Completed:     len(completed),
			AverageScore:  stats.AvgScore,
			HighestScore:  stats.MaxScore,
			LowestScore:   stats.MinScore,
		},
		Results: resultsList,
	}, nil
}

func (s *examService) ExportResultsCSV(teacherID, examID uint) ([]byte, string, error) {
	exam, err := s.examRepo.FindExamByID(examID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, "", ErrExamNotFound
		}
		return nil, "", fmt.Errorf("failed to find exam: %w", err)
	}
	if exam.TeacherID != teacherID {
		return nil, "", ErrExamNotFound
	}

	attempts, err := s.examRepo.ListAttemptsByExamID(examID)
	if err != nil {
		return nil, "", err
	}

	var buf bytes.Buffer
	buf.Write([]byte{0xEF, 0xBB, 0xBF}) // UTF-8 BOM
	writer := csv.NewWriter(&buf)
	_ = writer.Write([]string{"Họ tên", "Email", "Điểm số", "Trạng thái", "Số lần vi phạm", "Thời gian nộp"})

	for _, a := range attempts {
		statusStr := "Đang làm"
		if a.Status == "completed" {
			statusStr = "Đã nộp"
		}
		submittedAtStr := ""
		if a.SubmittedAt != nil {
			submittedAtStr = a.SubmittedAt.Format("2006-01-02 15:04:05")
		}
		_ = writer.Write([]string{
			a.User.FullName,
			a.User.Email,
			fmt.Sprintf("%.2f", a.Score),
			statusStr,
			fmt.Sprintf("%d", a.ViolationCount),
			submittedAtStr,
		})
	}
	writer.Flush()

	fileName := fmt.Sprintf("bang-diem-%s-%s.csv", exam.ExamCode, time.Now().Format("20060102-150405"))
	return buf.Bytes(), fileName, nil
}

func (s *examService) UpdateAttemptScore(teacherID, attemptID uint, req dto.UpdateScoreRequest) (*models.ExamAttempt, error) {
	if req.Score == nil || *req.Score < 0 {
		return nil, ErrInvalidScore
	}

	attempt, err := s.examRepo.FindAttemptByID(attemptID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrAttemptNotFound
		}
		return nil, fmt.Errorf("failed to find attempt: %w", err)
	}

	exam, err := s.examRepo.FindExamByID(attempt.ExamID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrPermissionDenied
		}
		return nil, fmt.Errorf("failed to find exam: %w", err)
	}
	if exam.TeacherID != teacherID {
		return nil, ErrPermissionDenied
	}
	if attempt.Status != "completed" {
		return nil, ErrAttemptNotCompleted
	}

	newScore := *req.Score
	oldScore := attempt.Score
	attempt.Score = newScore
	note := strings.TrimSpace(req.TeacherNote)
	if note == "" {
		note = strings.TrimSpace(req.Note)
	}
	attempt.TeacherNote = note

	if err := s.examRepo.UpdateAttempt(attempt); err != nil {
		return nil, err
	}

	s.examRepo.CreateAuditLog(&models.AuditLog{
		ActorID:   teacherID,
		Action:    "UPDATE_SCORE",
		TargetID:  attempt.ID,
		Details:   fmt.Sprintf("Changed score from %.2f to %.2f. Note: %s", oldScore, newScore, note),
		CreatedAt: time.Now(),
	})

	if s.notifSvc != nil {
		s.notifSvc.CreateNotification(dto.CreateNotificationInput{
			UserID:    attempt.UserID,
			Title:     "Cập nhật điểm thi",
			Message:   fmt.Sprintf("Giảng viên đã hiệu chỉnh điểm thi của bạn trên đề thi \"%s\" thành %.2f điểm.", exam.Title, newScore),
			TargetURL: fmt.Sprintf("/student/history/%d", attempt.ID),
		})
	}

	return attempt, nil
}

func (s *examService) ResetAttempt(teacherID, attemptID uint) error {
	attempt, err := s.examRepo.FindAttemptByID(attemptID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrAttemptNotFound
		}
		return fmt.Errorf("failed to find attempt: %w", err)
	}

	exam, err := s.examRepo.FindExamByID(attempt.ExamID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrPermissionDenied
		}
		return fmt.Errorf("failed to find exam: %w", err)
	}
	if exam.TeacherID != teacherID {
		return ErrPermissionDenied
	}

	if err := s.examRepo.DeleteAttempt(attemptID); err != nil {
		return err
	}

	s.examRepo.CreateAuditLog(&models.AuditLog{
		ActorID:   teacherID,
		Action:    "RESET_ATTEMPT",
		TargetID:  attemptID,
		Details:   fmt.Sprintf("Reset attempt for student ID %d on exam %s", attempt.UserID, exam.ExamCode),
		CreatedAt: time.Now(),
	})

	if s.notifSvc != nil {
		s.notifSvc.CreateNotification(dto.CreateNotificationInput{
			UserID:    attempt.UserID,
			Title:     "Được phép thi lại",
			Message:   fmt.Sprintf("Lượt thi của bạn trên đề thi \"%s\" đã được giảng viên thiết lập lại. Bạn có thể bắt đầu thi lại từ đầu.", exam.Title),
			TargetURL: "/student",
		})
	}

	return nil
}

func (s *examService) ListStudents(teacherID uint, query dto.StudentListQuery) ([]dto.StudentListItem, int64, error) {
	query.Normalize(20)
	users, total, err := s.userRepo.FindDirectory(repository.UserDirectoryFilter{
		Query:    strings.ToLower(strings.TrimSpace(query.Query)),
		Role:     models.RoleStudent,
		Page:     query.Page,
		PageSize: query.PageSize,
	})
	if err != nil {
		return nil, 0, err
	}

	res := make([]dto.StudentListItem, 0, len(users))
	for _, u := range users {
		attempts, _ := s.examRepo.ListAttemptsByUserID(u.ID)
		res = append(res, dto.StudentListItem{
			ID:          u.ID,
			FullName:    u.FullName,
			Email:       u.Email,
			StudentCode: u.StudentCode,
			Department:  u.Department,
			AvatarURL:   u.AvatarURL,
			ExamsTaken:  len(attempts),
			CreatedAt:   u.CreatedAt,
		})
	}
	return res, total, nil
}

func (s *examService) CreateStudent(teacherID uint, req dto.CreateStudentRequest) (*models.User, error) {
	fullName := strings.TrimSpace(req.FullName)
	if fullName == "" {
		return nil, ErrInvalidStudentName
	}
	email := validator.NormalizeEmail(req.Email)
	if !validator.IsValidEmail(email) {
		return nil, ErrInvalidEmail
	}
	if !validator.IsValidPassword(req.Password) {
		return nil, ErrInvalidPasswordLen
	}

	existing, err := s.userRepo.FindByEmail(email)
	if err == nil && existing != nil {
		return nil, ErrEmailAlreadyExists
	}
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, fmt.Errorf("failed to check email uniqueness: %w", err)
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		return nil, fmt.Errorf("failed to hash password: %w", err)
	}

	user := models.User{
		FullName:     fullName,
		Email:        email,
		PasswordHash: string(hash),
		Role:         models.RoleStudent,
	}

	if err := s.userRepo.Create(&user); err != nil {
		return nil, err
	}
	return &user, nil
}

func (s *examService) UpdateStudent(teacherID, studentID uint, req dto.UpdateStudentRequest) (*models.User, error) {
	student, err := s.userRepo.FindByID(studentID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrStudentNotFound
		}
		return nil, fmt.Errorf("failed to find student: %w", err)
	}
	if student.Role != models.RoleStudent {
		return nil, ErrStudentNotFound
	}

	updates := map[string]interface{}{}
	if req.FullName != "" {
		fullName := strings.TrimSpace(req.FullName)
		if fullName == "" {
			return nil, ErrInvalidStudentName
		}
		updates["full_name"] = fullName
	}
	if req.Email != "" {
		email := validator.NormalizeEmail(req.Email)
		if !validator.IsValidEmail(email) {
			return nil, ErrInvalidEmail
		}
		if email != student.Email {
			ex, err := s.userRepo.FindByEmail(email)
			if err == nil && ex != nil {
				return nil, ErrEmailAlreadyInUse
			}
			if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
				return nil, fmt.Errorf("failed to check email uniqueness: %w", err)
			}
			updates["email"] = email
		}
	}
	if req.Password != nil && strings.TrimSpace(*req.Password) != "" {
		pass := *req.Password
		if !validator.IsValidPassword(pass) {
			return nil, ErrInvalidPasswordLen
		}
		hash, err := bcrypt.GenerateFromPassword([]byte(pass), bcrypt.DefaultCost)
		if err != nil {
			return nil, fmt.Errorf("failed to hash password: %w", err)
		}
		updates["password_hash"] = string(hash)
	}

	if len(updates) > 0 {
		if err := s.userRepo.UpdateFields(student, updates); err != nil {
			return nil, err
		}
	}

	return s.userRepo.FindByID(studentID)
}

func (s *examService) DeleteStudent(teacherID, studentID uint) error {
	student, err := s.userRepo.FindByID(studentID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrStudentNotFound
		}
		return fmt.Errorf("failed to find student: %w", err)
	}
	if student.Role != models.RoleStudent {
		return ErrStudentNotFound
	}
	return s.userRepo.UpdateFields(student, map[string]interface{}{"deleted_at": time.Now()})
}

func (s *examService) GetAuditLogs(teacherID uint, query dto.PaginationQuery) ([]models.AuditLog, int64, error) {
	query.Normalize(20)
	return s.examRepo.ListAuditLogs(query.Page, query.PageSize)
}
