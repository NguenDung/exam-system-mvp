package service

import (
	"context"
	"errors"
	"fmt"
	"math/rand"
	"strings"
	"time"

	"exam-system-mvp/apperror"
	"exam-system-mvp/config"
	"exam-system-mvp/dto"
	"exam-system-mvp/models"
	"exam-system-mvp/repository"

	"gorm.io/gorm"
)

var (
	ErrParticipationNotConfirmed = apperror.ErrParticipationNotConfirmed
	ErrExamCodeRequired          = apperror.ErrExamCodeRequired
	ErrExamNotFoundOrUnpublished = apperror.ErrExamNotFoundOrUnpublished
	ErrExamNotPublished          = apperror.ErrExamNotPublished
	ErrExamNotStarted            = apperror.ErrExamNotStarted
	ErrExamEnded                 = apperror.ErrExamEnded
	ErrExamNotEnrolled           = apperror.ErrExamNotEnrolled
	ErrExamAlreadySubmitted      = apperror.ErrExamAlreadySubmitted
	ErrExamNotSubmitted          = apperror.ErrExamNotSubmitted
	ErrSubmissionWindowClosed    = apperror.ErrSubmissionWindowClosed
	ErrNoAnswersProvided         = apperror.ErrNoAnswersProvided
	ErrQuestionNotInExam         = apperror.ErrQuestionNotInExam
	ErrInvalidChosenOption       = apperror.ErrInvalidChosenOption
)

type ExamTakingService interface {
	GetAvailableExams(ctx context.Context, studentID uint, query dto.PaginationQuery) ([]dto.AvailableExamItem, int64, error)
	LookupExam(ctx context.Context, studentID uint, query dto.LookupExamQuery) (*dto.LookupExamResponse, error)
	StartExam(ctx context.Context, studentID, examID uint, req dto.StartExamRequest) (*dto.StartExamResponse, error)
	SaveAnswers(ctx context.Context, studentID, attemptID uint, req dto.SaveAnswersRequest) error
	RecordViolation(ctx context.Context, studentID, attemptID uint, req dto.ViolationRequest) (*dto.ViolationResponse, error)
	SubmitExam(ctx context.Context, studentID, attemptID uint, req dto.SubmitExamRequest) (*models.ExamAttempt, error)
	GetResult(ctx context.Context, studentID, attemptID uint) (*dto.StudentExamResultResponse, error)
	ListAttempts(ctx context.Context, studentID uint, query dto.PaginationQuery) ([]dto.StudentAttemptListItem, int64, error)
	AutoSubmitExpiredAttempts(ctx context.Context) error
	GetExamSchedule(ctx context.Context, userID uint, role string) (*dto.ExamScheduleResponse, error)
}

type examTakingService struct {
	examRepo  repository.ExamRepository
	classRepo repository.ClassroomRepository
	userRepo  repository.UserRepository
	examCfg   config.ExamConfig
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

func attemptDeadline(startedAt time.Time, exam models.Exam) time.Time {
	durationDeadline := startedAt.Add(time.Duration(exam.Duration) * time.Minute)
	if durationDeadline.Before(exam.EndTime) {
		return durationDeadline
	}
	return exam.EndTime
}

func (s *examTakingService) gradeAttemptInTransaction(ctx context.Context, attemptID uint) error {
	_, _, err := s.examRepo.GradeAttemptAtomic(ctx, attemptID)
	return err
}

func (s *examTakingService) GetAvailableExams(ctx context.Context, studentID uint, query dto.PaginationQuery) ([]dto.AvailableExamItem, int64, error) {
	query.Normalize(20)

	inProgress, _ := s.examRepo.FindAllInProgressAttempts(ctx)
	for _, a := range inProgress {
		if a.UserID == studentID {
			exam, err := s.examRepo.FindExamByID(ctx, a.ExamID)
			if err == nil {
				if time.Now().After(attemptDeadline(a.StartedAt, *exam).Add(s.examCfg.SaveGracePeriod)) {
					_ = s.gradeAttemptInTransaction(ctx, a.ID)
				}
			}
		}
	}

	enrolledClasses, _ := s.classRepo.FindEnrolledByStudentID(ctx, studentID)
	var classIDs []uint
	for _, c := range enrolledClasses {
		classIDs = append(classIDs, c.ID)
	}

	exams, total, err := s.examRepo.GetPublishedExamsPaginated(ctx, classIDs, query.Page, query.EffectivePageSize())
	if err != nil {
		return nil, 0, err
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

		attempt, err := s.examRepo.FindAttemptByExamAndUser(ctx, exam.ID, studentID)
		hasAttempt := (err == nil && attempt != nil)

		var attemptStatus string
		if hasAttempt {
			if attempt.Status == "completed" {
				attemptStatus = "submitted"
			} else {
				deadline := attemptDeadline(attempt.StartedAt, exam)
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

		item := dto.AvailableExamItem{
			ID:            exam.ID,
			ExamCode:      exam.ExamCode,
			Title:         exam.Title,
			Description:   exam.Description,
			Duration:      exam.Duration,
			StartTime:     exam.StartTime,
			EndTime:       exam.EndTime,
			QuestionCount: qCount,
			TotalPoints:   qPoints,
			ExamStatus:    examTimeStatus,
			AttemptStatus: attemptStatus,
		}
		if hasAttempt {
			attemptID := attempt.ID
			score := attempt.Score
			item.AttemptID = &attemptID
			item.Score = &score
			item.Attempt = attempt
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
		if member == nil {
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
		if attempt.Status != "completed" && now.After(attemptDeadline(attempt.StartedAt, *exam).Add(s.examCfg.SaveGracePeriod)) {
			if graded, _, err := s.examRepo.GradeAttemptAtomic(ctx, attempt.ID); err == nil && graded != nil {
				attempt = graded
			}
		}
		if attempt.Status == "completed" {
			attemptStatus = "submitted"
		} else {
			deadline := attemptDeadline(attempt.StartedAt, *exam)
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
	attempt, exam, _, err := s.examRepo.StartAttemptAtomic(ctx, examID, studentID, req.Confirmed, now)
	if err != nil {
		return nil, err
	}

	deadline := attemptDeadline(attempt.StartedAt, *exam)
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

	r := rand.New(rand.NewSource(int64(attempt.ID)))
	r.Shuffle(len(questions), func(i, j int) {
		questions[i], questions[j] = questions[j], questions[i]
	})

	safeQuestions := make([]models.QuestionSafe, 0, len(questions))
	for _, q := range questions {
		safeQuestions = append(safeQuestions, models.ToQuestionSafe(q))
	}

	savedAnswers, _ := s.examRepo.GetAttemptAnswers(ctx, attempt.ID)

	return &dto.StartExamResponse{
		Attempt:          *attempt,
		Questions:        safeQuestions,
		Duration:         exam.Duration,
		StartTime:        exam.StartTime,
		EndTime:          exam.EndTime,
		RemainingSeconds: remainingSeconds,
		SavedAnswers:     savedAnswers,
	}, nil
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
		if a.ChosenOption != nil && *a.ChosenOption != "" {
			trimmed := strings.ToUpper(strings.TrimSpace(*a.ChosenOption))
			if trimmed != "" {
				if trimmed != "A" && trimmed != "B" && trimmed != "C" && trimmed != "D" {
					return ErrInvalidChosenOption
				}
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
	attempt, autoSubmitted, err := s.examRepo.RecordViolationAtomic(ctx, attemptID, studentID, s.examCfg.MaxViolations)
	if err != nil {
		return nil, err
	}

	return &dto.ViolationResponse{
		Message:        "Violation recorded",
		ViolationCount: attempt.ViolationCount,
		AutoSubmitted:  autoSubmitted,
		Attempt:        *attempt,
		MaxViolations:  s.examCfg.MaxViolations,
	}, nil
}

func (s *examTakingService) SubmitExam(ctx context.Context, studentID, attemptID uint, req dto.SubmitExamRequest) (*models.ExamAttempt, error) {
	var finalAnswers []models.AttemptAnswer
	for _, a := range req.Answers {
		if a.ChosenOption != nil && *a.ChosenOption != "" {
			opt := strings.ToUpper(strings.TrimSpace(*a.ChosenOption))
			if opt == "A" || opt == "B" || opt == "C" || opt == "D" {
				finalAnswers = append(finalAnswers, models.AttemptAnswer{
					AttemptID:    attemptID,
					QuestionID:   a.QuestionID,
					ChosenOption: &opt,
				})
			}
		} else {
			finalAnswers = append(finalAnswers, models.AttemptAnswer{
				AttemptID:    attemptID,
				QuestionID:   a.QuestionID,
				ChosenOption: nil,
			})
		}
	}

	finalAnswers = dedupAttemptAnswers(finalAnswers)
	updated, exam, err := s.examRepo.SubmitAttemptAtomic(ctx, attemptID, studentID, finalAnswers, s.examCfg.SaveGracePeriod)
	if err != nil {
		return nil, err
	}

	if updated != nil && exam != nil {
		_ = s.examRepo.CreateAuditLog(ctx, &models.AuditLog{
			ActorID:   studentID,
			Action:    "STUDENT_SUBMIT_EXAM",
			TargetID:  attemptID,
			Details:   fmt.Sprintf("Sinh viên nộp bài thi %s (Điểm: %.2f, Đúng: %d, Sai: %d)", exam.ExamCode, updated.Score, updated.CorrectCount, updated.WrongCount),
			CreatedAt: time.Now(),
		})
	}

	return updated, nil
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
		// If the student's attempt deadline has elapsed (time_up), auto-grade on demand
		// so clicking "Xem kết quả" immediately succeeds instead of returning 409.
		if !now.Before(attemptDeadline(attempt.StartedAt, *exam)) {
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

	showCorrectAnswers := now.After(exam.EndTime)

	questions, err := s.examRepo.GetQuestionsByExamID(ctx, attempt.ExamID)
	if err != nil {
		return nil, err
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
			QuestionID: q.ID,
			Prompt:     q.Prompt,
			OptionA:    q.OptionA,
			OptionB:    q.OptionB,
			OptionC:    q.OptionC,
			OptionD:    q.OptionD,
			Points:     q.Points,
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
	pointsCache := make(map[uint]float64)
	res := make([]dto.StudentAttemptListItem, 0, len(attempts))
	for _, a := range attempts {
		if a.Status != "completed" && a.Exam.ID > 0 && !now.Before(attemptDeadline(a.StartedAt, a.Exam)) {
			if graded, _, gErr := s.examRepo.GradeAttemptAtomic(ctx, a.ID); gErr == nil && graded != nil {
				a.Status = graded.Status
				a.Score = graded.Score
				a.CorrectCount = graded.CorrectCount
				a.WrongCount = graded.WrongCount
				a.SubmittedAt = graded.SubmittedAt
			}
		}
		totalPoints, ok := pointsCache[a.ExamID]
		if !ok {
			_, pts, _ := s.examRepo.GetQuestionStats(ctx, a.ExamID)
			totalPoints = pts
			pointsCache[a.ExamID] = pts
		}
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
	attempts, err := s.examRepo.FindAllInProgressAttempts(ctx)
	if err != nil {
		return err
	}
	now := time.Now()
	for _, a := range attempts {
		exam, err := s.examRepo.FindExamByID(ctx, a.ExamID)
		if err == nil {
			if now.After(attemptDeadline(a.StartedAt, *exam).Add(s.examCfg.SaveGracePeriod)) {
				_ = s.gradeAttemptInTransaction(ctx, a.ID)
			}
		}
	}
	return nil
}

func (s *examTakingService) GetExamSchedule(ctx context.Context, userID uint, role string) (*dto.ExamScheduleResponse, error) {
	now := time.Now()
	var exams []models.Exam
	var err error

	if role == models.RoleTeacher {
		exams, err = s.examRepo.ListExamsByTeacher(ctx, userID)
	} else {
		enrolledClasses, _ := s.classRepo.FindEnrolledByStudentID(ctx, userID)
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

	classrooms, _ := s.examRepo.GetAllClassrooms(ctx)
	classMap := make(map[uint]models.Classroom)
	for _, c := range classrooms {
		classMap[c.ID] = c
	}

	teacherNameMap := make(map[uint]string)

	for _, exam := range exams {
		teacherName, ok := teacherNameMap[exam.TeacherID]
		if !ok {
			teacherName = "Giảng viên"
			if tUser, err := s.userRepo.FindByID(ctx, exam.TeacherID); err == nil && tUser != nil && tUser.FullName != "" {
				teacherName = tUser.FullName
			}
			teacherNameMap[exam.TeacherID] = teacherName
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

		qCount, qPoints, _ := s.examRepo.GetQuestionStats(ctx, exam.ID)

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
			ClassroomID:      exam.ClassroomID,
			ClassroomName:    className,
			ClassroomCode:    classCode,
			TeacherID:        exam.TeacherID,
			TeacherName:      teacherName,
			QuestionCount:    qCount,
			TotalPoints:      qPoints,
			CountdownSeconds: countdownSeconds,
			TimeStatus:       timeStatus,
		}

		if role == models.RoleTeacher {
			attemptsCount, _ := s.examRepo.CountAttemptsByExamID(ctx, exam.ID)
			item.TotalAttempts = &attemptsCount
		} else {
			attempt, err := s.examRepo.FindAttemptByExamAndUser(ctx, exam.ID, userID)
			if err == nil && attempt != nil {
				if attempt.Status != "completed" && now.After(attemptDeadline(attempt.StartedAt, exam).Add(s.examCfg.SaveGracePeriod)) {
					if gErr := s.gradeAttemptInTransaction(ctx, attempt.ID); gErr == nil {
						if reloaded, rErr := s.examRepo.FindAttemptByID(ctx, attempt.ID); rErr == nil {
							attempt = reloaded
						}
					}
				}
				attemptID := attempt.ID
				item.AttemptID = &attemptID
				if attempt.Status == "completed" {
					item.AttemptStatus = "submitted"
					score := attempt.Score
					item.Score = &score
				} else {
					deadline := attemptDeadline(attempt.StartedAt, exam)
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
