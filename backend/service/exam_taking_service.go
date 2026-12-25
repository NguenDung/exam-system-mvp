package service

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math/rand"
	"strings"
	"time"

	"exam-system-mvp/apperror"
	"exam-system-mvp/config"
	"exam-system-mvp/dto"
	"exam-system-mvp/models"
	"exam-system-mvp/repository"
	"exam-system-mvp/sse"

	"gorm.io/gorm"
)

var (
	ErrExamCodeRequired          = apperror.ErrExamCodeRequired
	ErrExamNotFoundOrUnpublished = apperror.ErrExamNotFoundOrUnpublished
	ErrExamNotEnrolled           = apperror.ErrExamNotEnrolled
	ErrExamAlreadySubmitted      = apperror.ErrExamAlreadySubmitted
	ErrExamNotSubmitted          = apperror.ErrExamNotSubmitted
	ErrSubmissionWindowClosed    = apperror.ErrSubmissionWindowClosed
	ErrInvalidChosenOption       = apperror.ErrInvalidChosenOption
)

type SubmitExamResult struct {
	Attempt               *models.ExamAttempt
	SubmittedAfterGrace   bool
	UnappliedAnswersCount int
}

type ExamTakingService interface {
	GetAvailableExams(ctx context.Context, studentID uint, query dto.PaginationQuery) ([]dto.AvailableExamItem, int64, error)
	LookupExam(ctx context.Context, studentID uint, query dto.LookupExamQuery) (*dto.LookupExamResponse, error)
	StartExam(ctx context.Context, studentID, examID uint, req dto.StartExamRequest) (*dto.StartExamResponse, error)
	SaveAnswers(ctx context.Context, studentID, attemptID uint, req dto.SaveAnswersRequest) error
	RecordViolation(ctx context.Context, studentID, attemptID uint, req dto.ViolationRequest) (*dto.ViolationResponse, error)
	SubmitExam(ctx context.Context, studentID, attemptID uint, req dto.SubmitExamRequest) (*SubmitExamResult, error)
	GetAttemptStatus(ctx context.Context, studentID, attemptID uint) (*dto.StudentAttemptStatusResponse, error)
	GetResult(ctx context.Context, studentID, attemptID uint) (*dto.StudentExamResultResponse, error)
	ListAttempts(ctx context.Context, studentID uint, query dto.PaginationQuery) ([]dto.StudentAttemptListItem, int64, error)
	AutoSubmitExpiredAttempts(ctx context.Context) error
	GetExamSchedule(ctx context.Context, userID uint, role string) (*dto.ExamScheduleResponse, error)
	SetEventPublisher(pub sse.Publisher)
}

type examTakingService struct {
	examRepo  repository.ExamRepository
	classRepo repository.ClassroomRepository
	userRepo  repository.UserRepository
	examCfg   config.ExamConfig
	ssePub    sse.Publisher
}

func (s *examTakingService) SetEventPublisher(pub sse.Publisher) {
	s.ssePub = pub
}

func NewExamTakingService(
	examRepo repository.ExamRepository,
	classRepo repository.ClassroomRepository,
	userRepo repository.UserRepository,
	examCfg ...config.ExamConfig,
) ExamTakingService {
	cfg := config.ExamConfig{
		SaveGracePeriod: 5 * time.Second,
		MaxViolations:   3,
		AppealWindow:    14 * 24 * time.Hour,
	}
	if len(examCfg) > 0 {
		if examCfg[0].SaveGracePeriod >= 0 {
			cfg.SaveGracePeriod = examCfg[0].SaveGracePeriod
		}
		if examCfg[0].MaxViolations > 0 {
			cfg.MaxViolations = examCfg[0].MaxViolations
		}
		if examCfg[0].AppealWindow > 0 {
			cfg.AppealWindow = examCfg[0].AppealWindow
		}
	}
	return &examTakingService{
		examRepo:  examRepo,
		classRepo: classRepo,
		userRepo:  userRepo,
		examCfg:   cfg,
	}
}

const autoSubmitBatchLimit = 100

func attemptDeadline(attempt models.ExamAttempt, exam models.Exam) time.Time {
	return models.AttemptDeadlineWithExtra(attempt.StartedAt, exam.Duration, attempt.ExtraMinutes, exam.EndTime)
}

func attemptDeadlineFromFields(startedAt time.Time, durationMinutes, extraMinutes int, endTime time.Time) time.Time {
	return models.AttemptDeadlineWithExtra(startedAt, durationMinutes, extraMinutes, endTime)
}

func (s *examTakingService) gradeAttemptInTransaction(ctx context.Context, attemptID uint) error {
	_, _, err := s.examRepo.GradeAttemptAtomic(ctx, attemptID)
	return err
}

func (s *examTakingService) GetAvailableExams(ctx context.Context, studentID uint, query dto.PaginationQuery) ([]dto.AvailableExamItem, int64, error) {
	query.Normalize(20)

	inProgress, err := s.examRepo.FindInProgressAttemptsByUserID(ctx, studentID)
	if err == nil && len(inProgress) > 0 {
		nowCheck := time.Now()
		for _, a := range inProgress {
			if a.Exam.ID == 0 {
				continue
			}
			if nowCheck.After(attemptDeadline(a, a.Exam).Add(s.examCfg.SaveGracePeriod)) {
				_ = s.gradeAttemptInTransaction(ctx, a.ID)
			}
		}
	}

	enrolledClasses, err := s.classRepo.FindEnrolledByStudentID(ctx, studentID)
	if err != nil {
		return nil, 0, fmt.Errorf("failed to load enrolled classrooms: %w", err)
	}
	classIDs := make([]uint, 0, len(enrolledClasses))
	classByID := make(map[uint]models.Classroom, len(enrolledClasses))
	for _, c := range enrolledClasses {
		classIDs = append(classIDs, c.ID)
		classByID[c.ID] = c
	}

	exams, total, err := s.examRepo.GetPublishedExamsPaginated(ctx, classIDs, query.Page, query.EffectivePageSize())
	if err != nil {
		return nil, 0, err
	}

	examIDs := make([]uint, 0, len(exams))
	for _, exam := range exams {
		examIDs = append(examIDs, exam.ID)
	}
	attemptMap, err := s.examRepo.FindAttemptsByExamIDsAndUser(ctx, examIDs, studentID)
	if err != nil {
		return nil, 0, fmt.Errorf("failed to load student attempts: %w", err)
	}
	qStatsMap, err := s.examRepo.GetQuestionStatsByExamIDs(ctx, examIDs)
	if err != nil {
		return nil, 0, fmt.Errorf("failed to load exam question stats: %w", err)
	}

	now := time.Now()
	items := make([]dto.AvailableExamItem, 0, len(exams))

	for _, exam := range exams {
		var examTimeStatus string
		switch {
		case now.Before(exam.StartTime):
			examTimeStatus = "not_started_yet"
		case now.After(exam.EndTime):
			examTimeStatus = "expired"
		default:
			examTimeStatus = "open"
		}

		attemptVal, hasAttempt := attemptMap[exam.ID]
		var attempt *models.ExamAttempt
		if hasAttempt {
			attemptCopy := attemptVal
			attempt = &attemptCopy
		}

		var attemptStatus string
		if hasAttempt {
			if attempt.Status == "completed" {
				attemptStatus = "submitted"
			} else {
				deadline := attemptDeadline(*attempt, exam)
				if !now.Before(deadline) {
					attemptStatus = "time_up"
				} else {
					attemptStatus = "in_progress"
				}
			}
		} else {
			attemptStatus = "not_attempted"
		}

		stats := qStatsMap[exam.ID]

		item := dto.AvailableExamItem{
			ID:                   exam.ID,
			ExamCode:             exam.ExamCode,
			Title:                exam.Title,
			Description:          exam.Description,
			Duration:             exam.Duration,
			StartTime:            exam.StartTime,
			EndTime:              exam.EndTime,
			ExamMode:             models.SafeExamMode(exam.ExamMode),
			MaxAttempts:          exam.MaxAttempts,
			ShuffleOptions:       exam.ShuffleOptions,
			PartialCredit:        exam.PartialCredit,
			DynamicQuestionCount: exam.DynamicQuestionCount,
			DynamicEasyCount:     exam.DynamicEasyCount,
			DynamicMediumCount:   exam.DynamicMediumCount,
			DynamicHardCount:     exam.DynamicHardCount,
			RequiresPassword:     strings.TrimSpace(exam.AccessPassword) != "",
			ClassroomID:          exam.ClassroomID,
			QuestionCount:        stats.Count,
			TotalPoints:          stats.Points,
			ExamStatus:           examTimeStatus,
			AttemptStatus:        attemptStatus,
		}
		if exam.ClassroomID != nil {
			if cls, ok := classByID[*exam.ClassroomID]; ok {
				item.ClassroomName = cls.Name
				item.ClassroomCode = cls.Code
			}
		}
		if hasAttempt {
			attemptID := attempt.ID
			score := attempt.Score
			item.AttemptID = &attemptID
			item.Score = &score
			item.Attempt = attempt
			item.AttemptsUsed = attempt.AttemptNumber
			if item.AttemptsUsed < 1 {
				item.AttemptsUsed = 1
			}
			if attempt.Status == "completed" && models.SafeExamMode(exam.ExamMode) == models.ExamModePractice && examTimeStatus == "open" && (exam.MaxAttempts == 0 || item.AttemptsUsed < exam.MaxAttempts) {
				item.CanRetake = true
			}
		}
		items = append(items, item)
	}

	return items, total, nil
}

func (s *examTakingService) LookupExam(ctx context.Context, studentID uint, query dto.LookupExamQuery) (*dto.LookupExamResponse, error) {
	code := strings.ToUpper(strings.TrimSpace(query.Code))
	if code == "" {
		return nil, ErrExamCodeRequired
	}
	exam, err := s.examRepo.FindExamByCode(ctx, code)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrExamNotFoundOrUnpublished
		}
		return nil, fmt.Errorf("failed to lookup exam: %w", err)
	}
	if exam.Status != "published" {
		return nil, ErrExamNotFoundOrUnpublished
	}

	if exam.ClassroomID != nil {
		member, err := s.classRepo.FindMember(ctx, *exam.ClassroomID, studentID)
		if err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return nil, ErrExamNotEnrolled
			}
			return nil, fmt.Errorf("failed to verify classroom enrollment: %w", err)
		}
		if member == nil || member.Status != models.MemberStatusApproved {
			return nil, ErrExamNotEnrolled
		}
	}

	now := time.Now()
	var examTimeStatus string
	switch {
	case now.Before(exam.StartTime):
		examTimeStatus = "not_started_yet"
	case now.After(exam.EndTime):
		examTimeStatus = "expired"
	default:
		examTimeStatus = "open"
	}

	attempt, err := s.examRepo.FindAttemptByExamAndUser(ctx, exam.ID, studentID)
	hasAttempt := (err == nil && attempt != nil)

	var attemptStatus string
	if hasAttempt {
		if attempt.Status != "completed" && now.After(attemptDeadline(*attempt, *exam).Add(s.examCfg.SaveGracePeriod)) {
			if graded, _, err := s.examRepo.GradeAttemptAtomic(ctx, attempt.ID); err == nil && graded != nil {
				attempt = graded
			}
		}
		if attempt.Status == "completed" {
			attemptStatus = "submitted"
		} else {
			deadline := attemptDeadline(*attempt, *exam)
			if !now.Before(deadline) {
				attemptStatus = "time_up"
			} else {
				attemptStatus = "in_progress"
			}
		}
	} else {
		attemptStatus = "not_attempted"
	}

	qCount, qPoints, _ := s.examRepo.GetQuestionStats(ctx, exam.ID)

	res := &dto.LookupExamResponse{
		Exam:          exam,
		QuestionCount: qCount,
		TotalPoints:   qPoints,
		ExamStatus:    examTimeStatus,
		AttemptStatus: attemptStatus,
	}
	if hasAttempt {
		attemptID := attempt.ID
		score := attempt.Score
		res.AttemptID = &attemptID
		res.Score = &score
		res.Attempt = attempt
	}
	return res, nil
}

func (s *examTakingService) StartExam(ctx context.Context, studentID, examID uint, req dto.StartExamRequest) (*dto.StartExamResponse, error) {
	now := time.Now()
	attempt, exam, _, err := s.examRepo.StartAttemptAtomic(ctx, examID, studentID, req.Confirmed, req.AccessPassword, now)
	if err != nil {
		return nil, err
	}

	deadline := attemptDeadline(*attempt, *exam)
	if now.After(deadline.Add(s.examCfg.SaveGracePeriod)) {
		if attempt.Status != "completed" {
			graded, _, err := s.examRepo.GradeAttemptAtomic(ctx, attempt.ID)
			if err != nil {
				return nil, fmt.Errorf("failed to automatically submit exam: %w", err)
			}
			if graded != nil {
				attempt = graded
			}
		}
		return &dto.StartExamResponse{
			Attempt:          *attempt,
			RemainingSeconds: 0,
			AutoSubmitted:    true,
			Message:          "Time is up. Your exam has been automatically submitted.",
		}, nil
	}

	if attempt.Status == "completed" {
		if !now.Before(deadline) {
			return &dto.StartExamResponse{
				Attempt:          *attempt,
				RemainingSeconds: 0,
				AutoSubmitted:    true,
				Message:          "Time is up. Your exam has been automatically submitted.",
			}, nil
		}
		return nil, ErrExamAlreadySubmitted
	}

	remainingSeconds := int64(deadline.Sub(now).Seconds())
	if remainingSeconds < 0 {
		remainingSeconds = 0
	}

	questions, err := s.examRepo.GetQuestionsByExamID(ctx, examID)
	if err != nil {
		return nil, err
	}

	if assignedIDs := models.ParseAssignedQuestionIDs(attempt.AssignedQuestionIDs); len(assignedIDs) > 0 {
		byID := make(map[uint]models.Question, len(questions))
		for _, q := range questions {
			byID[q.ID] = q
		}
		subset := make([]models.Question, 0, len(assignedIDs))
		for _, qid := range assignedIDs {
			if q, ok := byID[qid]; ok {
				subset = append(subset, q)
			}
		}
		if len(subset) > 0 {
			questions = subset
		}
	} else if exam.ShuffleQuestions {
		questions = shuffleQuestionsPreservingClusters(questions, int64(attempt.ID))
	}

	safeQuestions := make([]models.QuestionSafe, 0, len(questions))
	for _, q := range questions {
		sq := models.ToQuestionSafe(q)
		sq.OptionOrder = models.DeterministicOptionOrder(attempt.ID, q.ID, q.QuestionType, exam.ShuffleOptions)
		safeQuestions = append(safeQuestions, sq)
	}

	savedAnswers, err := s.examRepo.GetAttemptAnswers(ctx, attempt.ID)
	if err != nil {
		return nil, fmt.Errorf("failed to load saved answers: %w", err)
	}

	if s.ssePub != nil {
		s.ssePub.PublishToUser(exam.TeacherID, "proctoring_update", map[string]any{
			"exam_id":    exam.ID,
			"attempt_id": attempt.ID,
			"student_id": studentID,
			"action":     "started",
		})
	}

	slog.InfoContext(ctx, "Exam attempt started",
		slog.String("component", "exam"),
		slog.String("event", "exam.start"),
		slog.Uint64("exam_id", uint64(exam.ID)),
		slog.String("exam_code", exam.ExamCode),
		slog.Uint64("attempt_id", uint64(attempt.ID)),
		slog.Int64("remaining_seconds", remainingSeconds),
	)

	return &dto.StartExamResponse{
		Attempt:          *attempt,
		Questions:        safeQuestions,
		Duration:         exam.Duration,
		StartTime:        exam.StartTime,
		EndTime:          exam.EndTime,
		RemainingSeconds: remainingSeconds,
		ExamMode:         models.SafeExamMode(exam.ExamMode),
		ShuffleQuestions: exam.ShuffleQuestions,
		ShuffleOptions:   exam.ShuffleOptions,
		PartialCredit:    exam.PartialCredit,
		SavedAnswers:     savedAnswers,
	}, nil
}

// shuffleQuestionsPreservingClusters shuffles standalone questions and multi-question
// reading-passage clusters together as atomic blocks so siblings sharing group_key stay together in order.
func shuffleQuestionsPreservingClusters(questions []models.Question, seed int64) []models.Question {
	if len(questions) <= 1 {
		return questions
	}
	clusters := make([][]models.Question, 0, len(questions))
	clusterIndexByGroup := make(map[string]int)
	for _, q := range questions {
		gk := strings.TrimSpace(q.GroupKey)
		if gk == "" {
			clusters = append(clusters, []models.Question{q})
			continue
		}
		if idx, exists := clusterIndexByGroup[gk]; exists {
			clusters[idx] = append(clusters[idx], q)
		} else {
			clusterIndexByGroup[gk] = len(clusters)
			clusters = append(clusters, []models.Question{q})
		}
	}
	r := rand.New(rand.NewSource(seed))
	r.Shuffle(len(clusters), func(i, j int) {
		clusters[i], clusters[j] = clusters[j], clusters[i]
	})
	out := make([]models.Question, 0, len(questions))
	for _, cl := range clusters {
		out = append(out, cl...)
	}
	return out
}

// dedupAttemptAnswers collapses duplicate question_id entries (keeping the last value)
// so bulk INSERT ... ON CONFLICT DO UPDATE never triggers PostgreSQL SQLSTATE 21000.
func dedupAttemptAnswers(answers []models.AttemptAnswer) []models.AttemptAnswer {
	if len(answers) <= 1 {
		return answers
	}
	indexByQ := make(map[uint]int, len(answers))
	deduped := make([]models.AttemptAnswer, 0, len(answers))
	for _, a := range answers {
		if idx, exists := indexByQ[a.QuestionID]; exists {
			deduped[idx] = a
		} else {
			indexByQ[a.QuestionID] = len(deduped)
			deduped = append(deduped, a)
		}
	}
	return deduped
}

func (s *examTakingService) SaveAnswers(ctx context.Context, studentID, attemptID uint, req dto.SaveAnswersRequest) error {
	answersInput := req.Answers
	if len(answersInput) == 0 && req.QuestionID != 0 {
		answersInput = []dto.AnswerInputDTO{{
			QuestionID:   req.QuestionID,
			ChosenOption: req.ChosenOption,
		}}
	}

	answers := make([]models.AttemptAnswer, 0, len(answersInput))
	for _, a := range answersInput {
		var optPtr *string
		if a.ChosenOption != nil {
			trimmed := models.NormalizeShortAnswer(*a.ChosenOption)
			if trimmed != "" {
				optPtr = &trimmed
			}
		}
		answers = append(answers, models.AttemptAnswer{
			AttemptID:    attemptID,
			QuestionID:   a.QuestionID,
			ChosenOption: optPtr,
		})
	}
	answers = dedupAttemptAnswers(answers)

	err := s.examRepo.SaveAnswersAtomic(ctx, attemptID, studentID, answers, s.examCfg.SaveGracePeriod)
	if errors.Is(err, repository.ErrSaveWindowClosed) {
		_, _, _ = s.examRepo.GradeAttemptAtomic(ctx, attemptID)
		return ErrSubmissionWindowClosed
	}
	return err
}

func (s *examTakingService) RecordViolation(ctx context.Context, studentID, attemptID uint, req dto.ViolationRequest) (*dto.ViolationResponse, error) {
	attempt, autoSubmitted, err := s.examRepo.RecordViolationAtomic(ctx, attemptID, studentID, s.examCfg.MaxViolations, req.Reason)
	if err != nil {
		return nil, err
	}

	if s.ssePub != nil {
		if exam, eErr := s.examRepo.FindExamByID(ctx, attempt.ExamID); eErr == nil && exam != nil {
			s.ssePub.PublishToUser(exam.TeacherID, "proctoring_update", map[string]any{
				"exam_id":         exam.ID,
				"attempt_id":      attempt.ID,
				"student_id":      studentID,
				"action":          "violation",
				"violation_count": attempt.ViolationCount,
				"auto_submitted":  autoSubmitted,
			})
		}
	}

	slog.WarnContext(ctx, "Exam proctoring violation recorded",
		slog.String("component", "exam"),
		slog.String("event", "exam.violation"),
		slog.Uint64("exam_id", uint64(attempt.ExamID)),
		slog.Uint64("attempt_id", uint64(attempt.ID)),
		slog.Int("violation_count", attempt.ViolationCount),
		slog.Bool("auto_submitted", autoSubmitted),
		slog.String("reason", strings.TrimSpace(req.Reason)),
	)

	return &dto.ViolationResponse{
		Message:        "Violation recorded",
		ViolationCount: attempt.ViolationCount,
		AutoSubmitted:  autoSubmitted,
		Attempt:        *attempt,
		MaxViolations:  s.examCfg.MaxViolations,
	}, nil
}

func (s *examTakingService) SubmitExam(ctx context.Context, studentID, attemptID uint, req dto.SubmitExamRequest) (*SubmitExamResult, error) {
	var finalAnswers []models.AttemptAnswer
	for _, a := range req.Answers {
		if a.ChosenOption != nil {
			trimmed := models.NormalizeShortAnswer(*a.ChosenOption)
			if trimmed != "" {
				finalAnswers = append(finalAnswers, models.AttemptAnswer{
					AttemptID:    attemptID,
					QuestionID:   a.QuestionID,
					ChosenOption: &trimmed,
				})
				continue
			}
		}
		finalAnswers = append(finalAnswers, models.AttemptAnswer{
			AttemptID:    attemptID,
			QuestionID:   a.QuestionID,
			ChosenOption: nil,
		})
	}

	finalAnswers = dedupAttemptAnswers(finalAnswers)
	outcome, err := s.examRepo.SubmitAttemptAtomic(ctx, attemptID, studentID, finalAnswers, s.examCfg.SaveGracePeriod)
	if err != nil {
		return nil, err
	}

	if outcome.Attempt != nil && outcome.Exam != nil {
		details := fmt.Sprintf("Sinh viên nộp bài thi %s (Điểm: %.2f, Đúng: %d, Sai: %d)", outcome.Exam.ExamCode, outcome.Attempt.Score, outcome.Attempt.CorrectCount, outcome.Attempt.WrongCount)
		if outcome.SubmittedAfterGrace {
			details += fmt.Sprintf(" [Nộp trễ sau thời gian ân hạn; bỏ qua %d đáp án chưa lưu]", outcome.UnappliedAnswersCount)
		}
		if err := s.examRepo.CreateAuditLog(ctx, &models.AuditLog{
			ActorID:   studentID,
			Action:    "STUDENT_SUBMIT_EXAM",
			TargetID:  attemptID,
			Details:   details,
			CreatedAt: time.Now(),
		}); err != nil {
			slog.WarnContext(ctx, "Failed to write STUDENT_SUBMIT_EXAM audit log", slog.Uint64("attempt_id", uint64(attemptID)), slog.Any("error", err))
		}
		if s.ssePub != nil {
			s.ssePub.PublishToUser(outcome.Exam.TeacherID, "proctoring_update", map[string]any{
				"exam_id":    outcome.Exam.ID,
				"attempt_id": outcome.Attempt.ID,
				"student_id": studentID,
				"action":     "submitted",
				"score":      outcome.Attempt.Score,
			})
		}
		slog.InfoContext(ctx, "Exam attempt submitted",
			slog.String("component", "exam"),
			slog.String("event", "exam.submit"),
			slog.Uint64("exam_id", uint64(outcome.Exam.ID)),
			slog.String("exam_code", outcome.Exam.ExamCode),
			slog.Uint64("attempt_id", uint64(outcome.Attempt.ID)),
			slog.Float64("score", outcome.Attempt.Score),
			slog.Bool("after_grace", outcome.SubmittedAfterGrace),
		)
	}

	return &SubmitExamResult{
		Attempt:               outcome.Attempt,
		SubmittedAfterGrace:   outcome.SubmittedAfterGrace,
		UnappliedAnswersCount: outcome.UnappliedAnswersCount,
	}, nil
}

func (s *examTakingService) GetAttemptStatus(ctx context.Context, studentID, attemptID uint) (*dto.StudentAttemptStatusResponse, error) {
	attempt, err := s.examRepo.FindAttemptByID(ctx, attemptID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrAttemptNotFound
		}
		return nil, fmt.Errorf("failed to find attempt: %w", err)
	}
	if attempt.UserID != studentID {
		return nil, ErrAttemptNotFound
	}

	exam, err := s.examRepo.FindExamByID(ctx, attempt.ExamID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrExamNotFound
		}
		return nil, fmt.Errorf("failed to find exam: %w", err)
	}

	now := time.Now()
	deadline := attemptDeadline(*attempt, *exam)
	if attempt.Status != "completed" && now.After(deadline.Add(s.examCfg.SaveGracePeriod)) {
		if graded, _, gErr := s.examRepo.GradeAttemptAtomic(ctx, attemptID); gErr == nil && graded != nil {
			attempt = graded
		}
	}

	remaining := int64(0)
	if attempt.Status == "in_progress" {
		remaining = int64(deadline.Sub(now).Seconds())
		if remaining < 0 {
			remaining = 0
		}
	}

	return &dto.StudentAttemptStatusResponse{
		AttemptID:        attempt.ID,
		Status:           attempt.Status,
		ExtraMinutes:     attempt.ExtraMinutes,
		RemainingSeconds: remaining,
		Deadline:         deadline,
		ViolationCount:   attempt.ViolationCount,
		Score:            attempt.Score,
		SubmittedAt:      attempt.SubmittedAt,
		TeacherNote:      attempt.TeacherNote,
	}, nil
}

func (s *examTakingService) GetResult(ctx context.Context, studentID, attemptID uint) (*dto.StudentExamResultResponse, error) {
	attempt, err := s.examRepo.FindAttemptByID(ctx, attemptID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrAttemptNotFound
		}
		return nil, fmt.Errorf("failed to find attempt: %w", err)
	}
	if attempt.UserID != studentID {
		return nil, ErrAttemptNotFound
	}

	exam, err := s.examRepo.FindExamByID(ctx, attempt.ExamID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrExamNotFound
		}
		return nil, fmt.Errorf("failed to find exam: %w", err)
	}

	now := time.Now()
	if attempt.Status != "completed" {
		// If the student's attempt deadline has elapsed (time_up) and the student explicitly
		// requests results, auto-grade on demand so "Xem kết quả" works immediately without 409.
		if !now.Before(attemptDeadline(*attempt, *exam)) {
			graded, _, gErr := s.examRepo.GradeAttemptAtomic(ctx, attemptID)
			if gErr != nil {
				return nil, fmt.Errorf("failed to auto-grade expired attempt: %w", gErr)
			}
			if graded != nil {
				attempt = graded
			}
		}
	}
	if attempt.Status != "completed" {
		return nil, ErrExamNotSubmitted
	}

	var showCorrectAnswers bool
	if models.SafeExamMode(exam.ExamMode) == models.ExamModePractice {
		// Practice exams reveal answers & explanations immediately after submission for self-study.
		showCorrectAnswers = true
	} else {
		hasActiveExtended, extErr := s.examRepo.HasActiveExtendedAttempt(ctx, exam.ID, now)
		if extErr != nil {
			return nil, fmt.Errorf("failed to check active extended attempts: %w", extErr)
		}
		showCorrectAnswers = now.After(exam.EndTime) && !hasActiveExtended
	}

	questions, err := s.examRepo.GetQuestionsByExamID(ctx, attempt.ExamID)
	if err != nil {
		return nil, err
	}
	if assignedIDs := models.ParseAssignedQuestionIDs(attempt.AssignedQuestionIDs); len(assignedIDs) > 0 {
		byID := make(map[uint]models.Question, len(questions))
		for _, q := range questions {
			byID[q.ID] = q
		}
		subset := make([]models.Question, 0, len(assignedIDs))
		for _, qid := range assignedIDs {
			if q, ok := byID[qid]; ok {
				subset = append(subset, q)
			}
		}
		if len(subset) > 0 {
			questions = subset
		}
	}

	savedAnswers, err := s.examRepo.GetAttemptAnswers(ctx, attemptID)
	if err != nil {
		return nil, err
	}
	ansMap := make(map[uint]models.AttemptAnswer, len(savedAnswers))
	for _, a := range savedAnswers {
		ansMap[a.QuestionID] = a
	}

	answers := make([]dto.ExamResultAnswerDetail, 0, len(questions))
	for _, q := range questions {
		ans, has := ansMap[q.ID]
		detail := dto.ExamResultAnswerDetail{
			QuestionID:   q.ID,
			Difficulty:   models.NormalizeDifficultyLevel(q.Difficulty),
			QuestionType: models.SafeQuestionType(q.QuestionType),
			GroupKey:     q.GroupKey,
			PassageText:  q.PassageText,
			Prompt:       q.Prompt,
			OptionA:      q.OptionA,
			OptionB:      q.OptionB,
			OptionC:      q.OptionC,
			OptionD:      q.OptionD,
			Points:       q.Points,
			MediaURL:     q.MediaURL,
			MediaType:    q.MediaType,
		}
		if has {
			detail.ChosenOption = ans.ChosenOption
		}
		if showCorrectAnswers {
			cOpt := q.CorrectOption
			detail.CorrectOption = &cOpt
			isCorrect := false
			var ptsAwarded float64
			if has {
				isCorrect = ans.IsCorrect
				ptsAwarded = ans.PointsAwarded
			}
			detail.IsCorrect = &isCorrect
			detail.PointsAwarded = &ptsAwarded
			if trimmedExp := strings.TrimSpace(q.Explanation); trimmedExp != "" {
				expVal := trimmedExp
				detail.Explanation = &expVal
			}
		}
		answers = append(answers, detail)
	}

	return &dto.StudentExamResultResponse{
		Attempt:            attempt,
		Exam:               exam,
		ShowCorrectAnswers: showCorrectAnswers,
		Answers:            answers,
	}, nil
}

func (s *examTakingService) ListAttempts(ctx context.Context, studentID uint, query dto.PaginationQuery) ([]dto.StudentAttemptListItem, int64, error) {
	query.Normalize(20)
	attempts, total, err := s.examRepo.ListAttemptsByUserIDPaginated(ctx, studentID, query.Page, query.EffectivePageSize())
	if err != nil {
		return nil, 0, err
	}
	now := time.Now()
	examIDs := make([]uint, 0, len(attempts))
	for _, a := range attempts {
		examIDs = append(examIDs, a.ExamID)
	}
	qStatsMap, err := s.examRepo.GetQuestionStatsByExamIDs(ctx, examIDs)
	if err != nil {
		return nil, 0, fmt.Errorf("failed to load attempt question stats: %w", err)
	}

	res := make([]dto.StudentAttemptListItem, 0, len(attempts))
	for _, a := range attempts {
		if a.Status != "completed" && a.Exam.ID > 0 && now.After(attemptDeadline(a, a.Exam).Add(s.examCfg.SaveGracePeriod)) {
			if graded, _, gErr := s.examRepo.GradeAttemptAtomic(ctx, a.ID); gErr == nil && graded != nil {
				a.Status = graded.Status
				a.Score = graded.Score
				a.CorrectCount = graded.CorrectCount
				a.WrongCount = graded.WrongCount
				a.SubmittedAt = graded.SubmittedAt
			}
		}
		totalPoints := qStatsMap[a.ExamID].Points
		item := dto.StudentAttemptListItem{
			ID:             a.ID,
			ExamID:         a.ExamID,
			UserID:         a.UserID,
			Status:         a.Status,
			Score:          a.Score,
			TotalPoints:    totalPoints,
			TeacherNote:    a.TeacherNote,
			ViolationCount: a.ViolationCount,
			CorrectCount:   a.CorrectCount,
			WrongCount:     a.WrongCount,
			StartedAt:      a.StartedAt,
			LastSavedAt:    a.LastSavedAt,
			SubmittedAt:    a.SubmittedAt,
			ExamTitle:      a.Exam.Title,
			ExamCode:       a.Exam.ExamCode,
			ExamDuration:   a.Exam.Duration,
		}
		res = append(res, item)
	}
	return res, total, nil
}

func (s *examTakingService) AutoSubmitExpiredAttempts(ctx context.Context) error {
	rows, err := s.examRepo.FindInProgressAttemptDeadlines(ctx)
	if err != nil {
		return err
	}
	now := time.Now()
	expiredIDs := make([]uint, 0)
	for _, row := range rows {
		deadline := attemptDeadlineFromFields(row.StartedAt, row.ExamDuration, row.ExtraMinutes, row.ExamEndTime)
		if now.After(deadline.Add(s.examCfg.SaveGracePeriod)) {
			expiredIDs = append(expiredIDs, row.ID)
			if len(expiredIDs) >= autoSubmitBatchLimit {
				break
			}
		}
	}

	var firstErr error
	for _, attemptID := range expiredIDs {
		if err := ctx.Err(); err != nil {
			return err
		}
		if err := s.gradeAttemptInTransaction(ctx, attemptID); err != nil && firstErr == nil {
			firstErr = err
		}
	}
	return firstErr
}

func (s *examTakingService) GetExamSchedule(ctx context.Context, userID uint, role string) (*dto.ExamScheduleResponse, error) {
	now := time.Now()
	var exams []models.Exam
	var err error

	if role == models.RoleTeacher {
		exams, err = s.examRepo.ListExamsByTeacher(ctx, userID)
	} else {
		enrolledClasses, cErr := s.classRepo.FindEnrolledByStudentID(ctx, userID)
		if cErr != nil {
			return nil, fmt.Errorf("failed to load enrolled classrooms: %w", cErr)
		}
		var classIDs []uint
		for _, c := range enrolledClasses {
			classIDs = append(classIDs, c.ID)
		}
		exams, err = s.examRepo.GetPublishedExams(ctx, classIDs)
	}
	if err != nil {
		return nil, err
	}

	ongoing := make([]dto.ExamScheduleItem, 0)
	upcoming := make([]dto.ExamScheduleItem, 0)
	past := make([]dto.ExamScheduleItem, 0)

	examIDs := make([]uint, 0, len(exams))
	referencedClassIDs := make([]uint, 0, len(exams))
	teacherIDs := make([]uint, 0, len(exams))
	for _, exam := range exams {
		examIDs = append(examIDs, exam.ID)
		teacherIDs = append(teacherIDs, exam.TeacherID)
		if exam.ClassroomID != nil {
			referencedClassIDs = append(referencedClassIDs, *exam.ClassroomID)
		}
	}

	classrooms, err := s.examRepo.FindClassroomsByIDs(ctx, referencedClassIDs)
	if err != nil {
		return nil, fmt.Errorf("failed to load schedule classrooms: %w", err)
	}
	classMap := make(map[uint]models.Classroom, len(classrooms))
	for _, c := range classrooms {
		classMap[c.ID] = c
	}

	teachers, err := s.userRepo.FindByIDs(ctx, teacherIDs)
	if err != nil {
		return nil, fmt.Errorf("failed to load schedule teachers: %w", err)
	}
	teacherNameMap := make(map[uint]string, len(teachers))
	for _, tUser := range teachers {
		if tUser.FullName != "" {
			teacherNameMap[tUser.ID] = tUser.FullName
		}
	}

	qStatsMap, err := s.examRepo.GetQuestionStatsByExamIDs(ctx, examIDs)
	if err != nil {
		return nil, fmt.Errorf("failed to load schedule question stats: %w", err)
	}

	var (
		attemptCountsMap  map[uint]int64
		studentAttemptMap map[uint]models.ExamAttempt
	)
	if role == models.RoleTeacher {
		attemptCountsMap, err = s.examRepo.CountAttemptsByExamIDs(ctx, examIDs)
		if err != nil {
			return nil, fmt.Errorf("failed to count exam attempts: %w", err)
		}
	} else {
		studentAttemptMap, err = s.examRepo.FindAttemptsByExamIDsAndUser(ctx, examIDs, userID)
		if err != nil {
			return nil, fmt.Errorf("failed to load student schedule attempts: %w", err)
		}
	}

	for _, exam := range exams {
		teacherName := teacherNameMap[exam.TeacherID]
		if teacherName == "" {
			teacherName = "Giảng viên"
		}

		var timeStatus string
		var countdownSeconds int64

		if now.Before(exam.StartTime) {
			timeStatus = "upcoming"
			countdownSeconds = int64(exam.StartTime.Sub(now).Seconds())
			if countdownSeconds < 0 {
				countdownSeconds = 0
			}
		} else if now.After(exam.EndTime) {
			timeStatus = "past"
			countdownSeconds = 0
		} else {
			timeStatus = "ongoing"
			countdownSeconds = int64(exam.EndTime.Sub(now).Seconds())
			if countdownSeconds < 0 {
				countdownSeconds = 0
			}
		}

		stats := qStatsMap[exam.ID]

		className := "Toàn trường"
		classCode := ""
		if exam.ClassroomID != nil {
			if cls, ok := classMap[*exam.ClassroomID]; ok {
				className = cls.Name
				classCode = cls.Code
			}
		}

		item := dto.ExamScheduleItem{
			ID:               exam.ID,
			ExamCode:         exam.ExamCode,
			Title:            exam.Title,
			Description:      exam.Description,
			Duration:         exam.Duration,
			StartTime:        exam.StartTime,
			EndTime:          exam.EndTime,
			Status:           exam.Status,
			RequiresPassword: strings.TrimSpace(exam.AccessPassword) != "",
			ClassroomID:      exam.ClassroomID,
			ClassroomName:    className,
			ClassroomCode:    classCode,
			TeacherID:        exam.TeacherID,
			TeacherName:      teacherName,
			QuestionCount:    stats.Count,
			TotalPoints:      stats.Points,
			CountdownSeconds: countdownSeconds,
			TimeStatus:       timeStatus,
		}

		if role == models.RoleTeacher {
			attemptsCount := attemptCountsMap[exam.ID]
			item.TotalAttempts = &attemptsCount
		} else {
			attemptVal, hasAttempt := studentAttemptMap[exam.ID]
			if hasAttempt {
				attempt := &attemptVal
				if attempt.Status != "completed" && now.After(attemptDeadline(*attempt, exam).Add(s.examCfg.SaveGracePeriod)) {
					if graded, _, gErr := s.examRepo.GradeAttemptAtomic(ctx, attempt.ID); gErr == nil && graded != nil {
						attempt = graded
					}
				}
				attemptID := attempt.ID
				item.AttemptID = &attemptID
				if attempt.Status == "completed" {
					item.AttemptStatus = "submitted"
					score := attempt.Score
					item.Score = &score
				} else {
					deadline := attemptDeadline(*attempt, exam)
					if !now.Before(deadline) {
						item.AttemptStatus = "time_up"
					} else {
						item.AttemptStatus = "in_progress"
					}
				}
			} else {
				item.AttemptStatus = "not_attempted"
			}
		}

		switch timeStatus {
		case "ongoing":
			ongoing = append(ongoing, item)
		case "upcoming":
			upcoming = append(upcoming, item)
		case "past":
			past = append(past, item)
		}
	}

	return &dto.ExamScheduleResponse{
		Role:     role,
		Ongoing:  ongoing,
		Upcoming: upcoming,
		Past:     past,
		Summary: dto.ExamScheduleSummary{
			OngoingCount:  len(ongoing),
			UpcomingCount: len(upcoming),
			PastCount:     len(past),
			Total:         len(ongoing) + len(upcoming) + len(past),
		},
	}, nil
}
