package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"exam-system-mvp/apperror"
	"exam-system-mvp/dto"
	"exam-system-mvp/models"
	"exam-system-mvp/repository"

	"gorm.io/gorm"
)

var (
	ErrAppealNotFound         = apperror.ErrAppealNotFound
	ErrSubmissionNotFound     = apperror.ErrSubmissionNotFound
	ErrAppealContentLength    = apperror.ErrAppealContentLength
	ErrAppealTitleTooLong     = apperror.ErrAppealTitleTooLong
	ErrSubmissionNotCompleted = apperror.ErrSubmissionNotCompleted
	ErrAppealWindowExpired    = apperror.ErrAppealWindowExpired
)

type AppealService interface {
	GetHistory(ctx context.Context, studentID uint, query dto.StudentHistoryQuery) ([]dto.StudentHistoryItem, int64, error)
	GetHistoryDetail(ctx context.Context, submissionID, studentID uint) (*dto.StudentHistoryDetailResponse, error)
	CreateAppeal(ctx context.Context, studentID uint, req dto.CreateAppealRequest) (*models.Appeal, error)

	ListExamAppeals(ctx context.Context, examID, teacherID uint, query dto.ExamAppealsQuery) ([]dto.TeacherAppealItem, int64, error)
	GetAppealDetail(ctx context.Context, appealID, teacherID uint) (*dto.TeacherAppealDetailResponse, error)
	ReplyAppeal(ctx context.Context, appealID, teacherID uint, req dto.ReplyAppealRequest) (*models.Appeal, error)
	RejectAppeal(ctx context.Context, appealID, teacherID uint, req dto.ActionAppealRequest) (*models.Appeal, error)
	ResolveAppeal(ctx context.Context, appealID, teacherID uint, req dto.ActionAppealRequest) (*models.Appeal, error)
}

type appealService struct {
	appealRepo   repository.AppealRepository
	examRepo     repository.ExamRepository
	notifSvc     NotificationService
	appealWindow time.Duration
}

func NewAppealService(
	appealRepo repository.AppealRepository,
	examRepo repository.ExamRepository,
	notifSvc NotificationService,
	appealWindow ...time.Duration,
) AppealService {
	win := 14 * 24 * time.Hour
	if len(appealWindow) > 0 && appealWindow[0] > 0 {
		win = appealWindow[0]
	}
	return &appealService{
		appealRepo:   appealRepo,
		examRepo:     examRepo,
		notifSvc:     notifSvc,
		appealWindow: win,
	}
}

func (s *appealService) GetHistory(ctx context.Context, studentID uint, query dto.StudentHistoryQuery) ([]dto.StudentHistoryItem, int64, error) {
	query.Normalize(10)
	return s.appealRepo.GetStudentHistory(ctx, repository.StudentHistoryFilter{
		StudentID: studentID,
		Search:    strings.TrimSpace(query.Query),
		Status:    strings.TrimSpace(query.AppealStatus),
		Page:      query.Page,
		PageSize:  query.EffectivePageSize(),
	})
}

func (s *appealService) GetHistoryDetail(ctx context.Context, submissionID, studentID uint) (*dto.StudentHistoryDetailResponse, error) {
	attempt, exam, answers, appeals, maxScore, err := s.appealRepo.GetSubmissionDetail(ctx, submissionID, studentID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrSubmissionNotFound
		}
		return nil, fmt.Errorf("failed to get submission detail: %w", err)
	}

	now := time.Now()
	hasActiveExtended, extErr := s.examRepo.HasActiveExtendedAttempt(ctx, exam.ID, now)
	if extErr != nil {
		return nil, fmt.Errorf("failed to check active extended attempts: %w", extErr)
	}
	showCorrectAnswers := (models.SafeExamMode(exam.ExamMode) == models.ExamModePractice) || (now.After(exam.EndTime) && !hasActiveExtended)
	if !showCorrectAnswers {
		for i := range answers {
			answers[i].CorrectOption = nil
			answers[i].IsCorrect = nil
			answers[i].PointsAwarded = nil
			answers[i].Explanation = nil
		}
	}

	return &dto.StudentHistoryDetailResponse{
		SubmissionID: attempt.ID,
		Exam: dto.StudentHistoryExamSummary{
			ID:       exam.ID,
			Title:    exam.Title,
			ExamCode: exam.ExamCode,
			Duration: exam.Duration,
			EndTime:  exam.EndTime,
		},
		Score:              attempt.Score,
		MaxScore:           maxScore,
		TeacherNote:        attempt.TeacherNote,
		ShowCorrectAnswers: showCorrectAnswers,
		StartedAt:          attempt.StartedAt,
		SubmittedAt:        attempt.SubmittedAt,
		Answers:            answers,
		Appeals:            appeals,
	}, nil
}

func (s *appealService) CreateAppeal(ctx context.Context, studentID uint, req dto.CreateAppealRequest) (*models.Appeal, error) {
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

	attempt, err := s.examRepo.FindAttemptByID(ctx, req.SubmissionID)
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

	exam, err := s.examRepo.FindExamByID(ctx, attempt.ExamID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrExamNotFound
		}
		return nil, fmt.Errorf("failed to find exam: %w", err)
	}

	// Rule 5A: appeals are only allowed after exam.EndTime (and after any extended attempts finish) within the appeal window.
	// Fail closed if exam.EndTime is unset/zero.
	now := time.Now()
	hasActiveExtended, extErr := s.examRepo.HasActiveExtendedAttempt(ctx, exam.ID, now)
	if extErr != nil {
		return nil, fmt.Errorf("failed to check active extended attempts: %w", extErr)
	}
	if exam.EndTime.IsZero() || !now.After(exam.EndTime) || hasActiveExtended {
		return nil, apperror.ErrAppealBeforeExamEnd
	}
	if now.After(exam.EndTime.Add(s.appealWindow)) {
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
		CreatedAt:    now,
		UpdatedAt:    now,
	}

	// Rule 5A: enforce max 1 appeal per submission atomically.
	if err := s.appealRepo.CreateAppealAtomic(ctx, &appeal); err != nil {
		return nil, err
	}

	if s.notifSvc != nil {
		s.notifSvc.CreateNotification(ctx, dto.CreateNotificationInput{
			UserID:    exam.TeacherID,
			Title:     "Khiếu nại / Phúc khảo mới từ sinh viên",
			Message:   "Sinh viên đã gửi đơn phúc khảo cho bài thi " + exam.Title + ": " + appeal.Title,
			TargetURL: fmt.Sprintf("/teacher/exams/%d", exam.ID),
		})
	}

	return &appeal, nil
}

func (s *appealService) ListExamAppeals(ctx context.Context, examID, teacherID uint, query dto.ExamAppealsQuery) ([]dto.TeacherAppealItem, int64, error) {
	exam, err := s.examRepo.FindExamByID(ctx, examID)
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
	return s.appealRepo.ListTeacherAppealsByExam(ctx, repository.ExamAppealsFilter{
		ExamID:    examID,
		TeacherID: teacherID,
		Status:    strings.TrimSpace(query.Status),
		Query:     strings.TrimSpace(query.Query),
		Page:      query.Page,
		PageSize:  query.EffectivePageSize(),
	})
}

func (s *appealService) GetAppealDetail(ctx context.Context, appealID, teacherID uint) (*dto.TeacherAppealDetailResponse, error) {
	detail, err := s.appealRepo.GetTeacherAppealDetail(ctx, appealID, teacherID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrAppealNotFound
		}
		return nil, fmt.Errorf("failed to get appeal detail: %w", err)
	}
	return detail, nil
}

func (s *appealService) ReplyAppeal(ctx context.Context, appealID, teacherID uint, req dto.ReplyAppealRequest) (*models.Appeal, error) {
	resp := strings.TrimSpace(req.Response)
	now := time.Now()
	appeal, err := s.appealRepo.UpdateAppealStatusAtomic(ctx, appealID, teacherID, models.AppealStatusReplied, &resp, now)
	if err != nil {
		return nil, err
	}

	if s.notifSvc != nil {
		s.notifSvc.CreateNotification(ctx, dto.CreateNotificationInput{
			UserID:    appeal.StudentID,
			Title:     "Cập nhật đơn phúc khảo",
			Message:   "Giảng viên đã phản hồi đơn phúc khảo của bạn: " + appeal.Title,
			TargetURL: fmt.Sprintf("/student/history/%d", appeal.SubmissionID),
		})
	}

	return appeal, nil
}

func (s *appealService) RejectAppeal(ctx context.Context, appealID, teacherID uint, req dto.ActionAppealRequest) (*models.Appeal, error) {
	var respPtr *string
	if req.Response != nil && strings.TrimSpace(*req.Response) != "" {
		resp := strings.TrimSpace(*req.Response)
		respPtr = &resp
	}
	now := time.Now()
	appeal, err := s.appealRepo.UpdateAppealStatusAtomic(ctx, appealID, teacherID, models.AppealStatusRejected, respPtr, now)
	if err != nil {
		return nil, err
	}

	if s.notifSvc != nil {
		s.notifSvc.CreateNotification(ctx, dto.CreateNotificationInput{
			UserID:    appeal.StudentID,
			Title:     "Cập nhật đơn phúc khảo",
			Message:   "Đơn phúc khảo của bạn đã bị từ chối: " + appeal.Title,
			TargetURL: fmt.Sprintf("/student/history/%d", appeal.SubmissionID),
		})
	}

	return appeal, nil
}

func (s *appealService) ResolveAppeal(ctx context.Context, appealID, teacherID uint, req dto.ActionAppealRequest) (*models.Appeal, error) {
	var respPtr *string
	if req.Response != nil && strings.TrimSpace(*req.Response) != "" {
		resp := strings.TrimSpace(*req.Response)
		respPtr = &resp
	}
	now := time.Now()
	appeal, err := s.appealRepo.ResolveAppealAtomic(ctx, appealID, teacherID, respPtr, req.NewScore, now)
	if err != nil {
		return nil, err
	}

	if s.notifSvc != nil {
		msg := "Đơn phúc khảo của bạn đã được chấp thuận: " + appeal.Title
		if appeal.OldScore != nil && appeal.NewScore != nil {
			msg = fmt.Sprintf("Đơn phúc khảo của bạn đã được chấp thuận (Điểm: %.2f → %.2f): %s", *appeal.OldScore, *appeal.NewScore, appeal.Title)
		}
		s.notifSvc.CreateNotification(ctx, dto.CreateNotificationInput{
			UserID:    appeal.StudentID,
			Title:     "Cập nhật đơn phúc khảo",
			Message:   msg,
			TargetURL: fmt.Sprintf("/student/history/%d", appeal.SubmissionID),
		})
	}

	return appeal, nil
}
