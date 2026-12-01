package service

import (
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"exam-system-mvp/dto"
	"exam-system-mvp/models"
	"exam-system-mvp/repository"

	"gorm.io/gorm"
)

var (
	ErrAppealClosed           = errors.New("appeal is already closed")
	ErrAppealNotFound         = errors.New("Appeal not found")
	ErrSubmissionNotFound     = errors.New("Submission not found")
	ErrAppealContentLength    = errors.New("content must contain between 10 and 1000 characters")
	ErrAppealTitleTooLong     = errors.New("title must be at most 255 characters")
	ErrSubmissionNotCompleted = errors.New("Can only appeal a completed submission")
	ErrAppealPendingExists    = errors.New("Bạn đã có khiếu nại đang chờ xử lý cho bài thi này.")
	ErrAppealWindowExpired    = errors.New("Thời hạn nhận đơn phúc khảo cho kỳ thi này đã kết thúc (tối đa 14 ngày sau khi kết thúc kỳ thi).")
)

type AppealService interface {
	GetHistory(studentID uint, query dto.StudentHistoryQuery) ([]map[string]interface{}, int64, error)
	GetHistoryDetail(submissionID, studentID uint) (map[string]interface{}, error)
	CreateAppeal(studentID uint, req dto.CreateAppealRequest) (*models.Appeal, error)

	ListExamAppeals(examID, teacherID uint, query dto.ExamAppealsQuery) ([]dto.TeacherAppealItem, int64, error)
	GetAppeal(appealID, teacherID uint) (*models.Appeal, error)
	GetAppealDetail(appealID, teacherID uint) (map[string]interface{}, error)
	ReplyAppeal(appealID, teacherID uint, req dto.ReplyAppealRequest) (*models.Appeal, error)
	RejectAppeal(appealID, teacherID uint, req dto.ActionAppealRequest) (*models.Appeal, error)
	ResolveAppeal(appealID, teacherID uint, req dto.ActionAppealRequest) (*models.Appeal, error)
}

type appealService struct {
	appealRepo repository.AppealRepository
	examRepo   repository.ExamRepository
	notifSvc   NotificationService
}

func NewAppealService(
	appealRepo repository.AppealRepository,
	examRepo repository.ExamRepository,
	notifSvc NotificationService,
) AppealService {
	return &appealService{
		appealRepo: appealRepo,
		examRepo:   examRepo,
		notifSvc:   notifSvc,
	}
}

func (s *appealService) GetHistory(studentID uint, query dto.StudentHistoryQuery) ([]map[string]interface{}, int64, error) {
	query.Normalize(10)
	return s.appealRepo.GetStudentHistory(repository.StudentHistoryFilter{
		StudentID: studentID,
		Search:    strings.TrimSpace(query.Query),
		Status:    strings.TrimSpace(query.AppealStatus),
		Page:      query.Page,
		PageSize:  query.PageSize,
	})
}

func (s *appealService) GetHistoryDetail(submissionID, studentID uint) (map[string]interface{}, error) {
	attempt, exam, answers, appeals, maxScore, err := s.appealRepo.GetSubmissionDetail(submissionID, studentID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrSubmissionNotFound
		}
		return nil, fmt.Errorf("failed to get submission detail: %w", err)
	}

	showCorrectAnswers := time.Now().After(exam.EndTime)
	if !showCorrectAnswers {
		for _, ans := range answers {
			delete(ans, "correct_option")
		}
	}

	res := map[string]interface{}{
		"submission_id":        attempt.ID,
		"exam": map[string]interface{}{
			"id":        exam.ID,
			"title":     exam.Title,
			"exam_code": exam.ExamCode,
			"duration":  exam.Duration,
			"end_time":  exam.EndTime,
		},
		"score":                attempt.Score,
		"max_score":            maxScore,
		"teacher_note":         attempt.TeacherNote,
		"show_correct_answers": showCorrectAnswers,
		"started_at":           attempt.StartedAt,
		"submitted_at":         attempt.SubmittedAt,
		"answers":              answers,
		"appeals":              appeals,
	}

	return res, nil
}

func (s *appealService) CreateAppeal(studentID uint, req dto.CreateAppealRequest) (*models.Appeal, error) {
	content := strings.TrimSpace(req.Content)
	if utf8.RuneCountInString(content) < 10 || utf8.RuneCountInString(content) > 1000 {
		return nil, ErrAppealContentLength
	}

	title := strings.TrimSpace(req.Title)
	if title == "" {
		title = "Khiếu nại điểm thi"
	}
	if utf8.RuneCountInString(title) > 255 {
		return nil, ErrAppealTitleTooLong
	}

	attempt, err := s.examRepo.FindAttemptByID(req.SubmissionID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrSubmissionNotFound
		}
		return nil, fmt.Errorf("failed to find submission: %w", err)
	}
	if attempt.UserID != studentID {
		return nil, ErrSubmissionNotFound
	}
	if attempt.Status != "completed" {
		return nil, ErrSubmissionNotCompleted
	}

	existing, err := s.appealRepo.FindPendingAppealBySubmissionAndStudent(req.SubmissionID, studentID)
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, fmt.Errorf("failed to check existing appeal: %w", err)
	}
	if existing != nil {
		return nil, ErrAppealPendingExists
	}

	exam, err := s.examRepo.FindExamByID(attempt.ExamID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrExamNotFound
		}
		return nil, fmt.Errorf("failed to find exam: %w", err)
	}

	// Accept appeals only within 14 days after the exam ends.
	if !exam.EndTime.IsZero() && time.Now().After(exam.EndTime.Add(14*24*time.Hour)) {
		return nil, ErrAppealWindowExpired
	}

	appeal := models.Appeal{
		ExamID:       exam.ID,
		SubmissionID: attempt.ID,
		StudentID:    studentID,
		TeacherID:    exam.TeacherID,
		Title:        title,
		Content:      content,
		Status:       models.AppealStatusPending,
		CreatedAt:    time.Now(),
		UpdatedAt:    time.Now(),
	}

	if err := s.appealRepo.CreateAppeal(&appeal); err != nil {
		return nil, err
	}

	if s.notifSvc != nil {
		s.notifSvc.CreateNotification(dto.CreateNotificationInput{
			UserID:    exam.TeacherID,
			Title:     "Khiếu nại / Phúc khảo mới từ sinh viên",
			Message:   "Sinh viên đã gửi đơn phúc khảo cho bài thi " + exam.Title + ": " + appeal.Title,
			TargetURL: fmt.Sprintf("/teacher/exams/%d", exam.ID),
		})
	}

	return &appeal, nil
}

func (s *appealService) ListExamAppeals(examID, teacherID uint, query dto.ExamAppealsQuery) ([]dto.TeacherAppealItem, int64, error) {
	exam, err := s.examRepo.FindExamByID(examID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, 0, ErrExamNotFound
		}
		return nil, 0, fmt.Errorf("failed to find exam: %w", err)
	}
	if exam.TeacherID != teacherID {
		return nil, 0, ErrExamNotFound
	}

	query.Normalize(10)
	return s.appealRepo.ListTeacherAppealsByExam(repository.ExamAppealsFilter{
		ExamID:    examID,
		TeacherID: teacherID,
		Status:    strings.TrimSpace(query.Status),
		Query:     strings.TrimSpace(query.Query),
		Page:      query.Page,
		PageSize:  query.PageSize,
	})
}

func (s *appealService) GetAppealDetail(appealID, teacherID uint) (map[string]interface{}, error) {
	detail, err := s.appealRepo.GetTeacherAppealDetail(appealID, teacherID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrAppealNotFound
		}
		return nil, fmt.Errorf("failed to get appeal detail: %w", err)
	}
	return detail, nil
}

func (s *appealService) GetAppeal(appealID, teacherID uint) (*models.Appeal, error) {
	appeal, err := s.appealRepo.FindAppealByID(appealID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrAppealNotFound
		}
		return nil, fmt.Errorf("failed to find appeal: %w", err)
	}
	if appeal.TeacherID != teacherID {
		return nil, ErrAppealNotFound
	}
	return appeal, nil
}

func (s *appealService) ReplyAppeal(appealID, teacherID uint, req dto.ReplyAppealRequest) (*models.Appeal, error) {
	appeal, err := s.GetAppeal(appealID, teacherID)
	if err != nil {
		return nil, err
	}
	if appeal.Status == models.AppealStatusRejected || appeal.Status == models.AppealStatusResolved {
		return nil, ErrAppealClosed
	}

	resp := strings.TrimSpace(req.Response)
	now := time.Now()
	appeal.TeacherResponse = &resp
	appeal.RespondedAt = &now
	appeal.Status = models.AppealStatusReplied
	appeal.UpdatedAt = now

	if err := s.appealRepo.UpdateAppeal(appeal); err != nil {
		return nil, err
	}

	if s.notifSvc != nil {
		s.notifSvc.CreateNotification(dto.CreateNotificationInput{
			UserID:    appeal.StudentID,
			Title:     "Cập nhật đơn phúc khảo",
			Message:   "Giảng viên đã phản hồi đơn phúc khảo của bạn: " + appeal.Title,
			TargetURL: fmt.Sprintf("/student/history/%d", appeal.SubmissionID),
		})
	}

	return appeal, nil
}

func (s *appealService) RejectAppeal(appealID, teacherID uint, req dto.ActionAppealRequest) (*models.Appeal, error) {
	appeal, err := s.GetAppeal(appealID, teacherID)
	if err != nil {
		return nil, err
	}
	if appeal.Status == models.AppealStatusRejected || appeal.Status == models.AppealStatusResolved {
		return nil, ErrAppealClosed
	}

	now := time.Now()
	if req.Response != nil && strings.TrimSpace(*req.Response) != "" {
		resp := strings.TrimSpace(*req.Response)
		appeal.TeacherResponse = &resp
		appeal.RespondedAt = &now
	}
	appeal.Status = models.AppealStatusRejected
	appeal.UpdatedAt = now

	if err := s.appealRepo.UpdateAppeal(appeal); err != nil {
		return nil, err
	}

	if s.notifSvc != nil {
		s.notifSvc.CreateNotification(dto.CreateNotificationInput{
			UserID:    appeal.StudentID,
			Title:     "Cập nhật đơn phúc khảo",
			Message:   "Đơn phúc khảo của bạn đã bị từ chối: " + appeal.Title,
			TargetURL: fmt.Sprintf("/student/history/%d", appeal.SubmissionID),
		})
	}

	return appeal, nil
}

func (s *appealService) ResolveAppeal(appealID, teacherID uint, req dto.ActionAppealRequest) (*models.Appeal, error) {
	appeal, err := s.GetAppeal(appealID, teacherID)
	if err != nil {
		return nil, err
	}
	if appeal.Status == models.AppealStatusRejected || appeal.Status == models.AppealStatusResolved {
		return nil, ErrAppealClosed
	}

	now := time.Now()
	if req.Response != nil && strings.TrimSpace(*req.Response) != "" {
		resp := strings.TrimSpace(*req.Response)
		appeal.TeacherResponse = &resp
		appeal.RespondedAt = &now
	}
	appeal.Status = models.AppealStatusResolved
	appeal.UpdatedAt = now

	if err := s.appealRepo.UpdateAppeal(appeal); err != nil {
		return nil, err
	}

	if s.notifSvc != nil {
		s.notifSvc.CreateNotification(dto.CreateNotificationInput{
			UserID:    appeal.StudentID,
			Title:     "Cập nhật đơn phúc khảo",
			Message:   "Đơn phúc khảo của bạn đã được chấp thuận: " + appeal.Title,
			TargetURL: fmt.Sprintf("/student/history/%d", appeal.SubmissionID),
		})
	}

	return appeal, nil
}
