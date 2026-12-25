package repository

import (
	"context"
	"crypto/subtle"
	"errors"
	"fmt"
	"math/rand"
	"sort"
	"strings"
	"time"

	"exam-system-mvp/apperror"
	"exam-system-mvp/models"
	"exam-system-mvp/utils"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// ErrSaveWindowClosed is returned when an attempt's deadline + grace period has elapsed
// inside a save transaction so the caller can auto-submit atomically.
var ErrSaveWindowClosed = errors.New("save window closed")

type QuestionBankFilter struct {
	Query      string
	Category   string
	Difficulty string
	Scope      string
	Page       int
	PageSize   int
}

type ReusableQuestionFilter struct {
	Query         string
	ExamID        *uint
	ExcludeExamID *uint
	Page          int
	PageSize      int
}

type ReusableQuestionRow struct {
	ID            uint
	ExamID        uint
	ExamCode      string
	ExamTitle     string
	ExamStatus    string
	SortOrder     int
	Difficulty    string
	QuestionType  string
	GroupKey      string
	PassageText   string
	Prompt        string
	OptionA       string
	OptionB       string
	OptionC       string
	OptionD       string
	CorrectOption string
	Points        float64
	Explanation   string
	MediaURL      string
	MediaType     string
	CreatedAt     time.Time
}

type RandomDrawResult struct {
	Questions      []models.Question
	EasyShortage   int
	MediumShortage int
	HardShortage   int
}

type InProgressAttemptDeadlineRow struct {
	ID           uint
	ExamID       uint
	StartedAt    time.Time
	ExtraMinutes int
	ExamDuration int
	ExamEndTime  time.Time
}

type ExamQuestionStats struct {
	Count  int64
	Points float64
}

type SubmitAttemptOutcome struct {
	Attempt               *models.ExamAttempt
	Exam                  *models.Exam
	SubmittedAfterGrace   bool
	UnappliedAnswersCount int
}

type ExamRepository interface {
	CreateExam(ctx context.Context, exam *models.Exam) error
	CloneExamAtomic(ctx context.Context, teacherID, sourceExamID uint, clone *models.Exam) (*models.Exam, error)
	FindExamByID(ctx context.Context, id uint) (*models.Exam, error)
	FindExamByIDWithQuestions(ctx context.Context, id uint) (*models.Exam, error)
	FindExamByCode(ctx context.Context, code string) (*models.Exam, error)
	ListExamsByTeacher(ctx context.Context, teacherID uint) ([]models.Exam, error)
	ListExamsByTeacherPaginated(ctx context.Context, teacherID uint, page, pageSize int) ([]models.Exam, int64, error)
	ListSharedDepartmentExamsPaginated(ctx context.Context, teacherID uint, page, pageSize int) ([]models.Exam, int64, string, error)
	SetExamShared(ctx context.Context, teacherID, examID uint, isShared bool) (*models.Exam, error)
	UpdateExamAtomic(ctx context.Context, teacherID, examID uint, updates map[string]interface{}, checkNoQuestionsForPublish bool) (*models.Exam, error)
	PublishExamAtomic(ctx context.Context, teacherID, examID uint) (*models.Exam, error)
	DeleteExamAtomic(ctx context.Context, teacherID, examID uint) error
	GetPublishedExams(ctx context.Context, enrolledClassIDs []uint) ([]models.Exam, error)
	GetPublishedExamsPaginated(ctx context.Context, enrolledClassIDs []uint, page, pageSize int) ([]models.Exam, int64, error)
	FindClassroomsByIDs(ctx context.Context, ids []uint) ([]models.Classroom, error)
	FindClassroomByID(ctx context.Context, id uint) (*models.Classroom, error)

	AddQuestionsIfDraft(ctx context.Context, teacherID, examID uint, questions []models.Question) ([]models.Question, error)
	UpdateQuestionIfDraft(ctx context.Context, teacherID, questionID uint, apply func(*models.Question)) (*models.Question, error)
	DeleteQuestionIfDraft(ctx context.Context, teacherID, questionID uint) error
	GetQuestionStats(ctx context.Context, examID uint) (count int64, points float64, err error)
	GetQuestionStatsByExamIDs(ctx context.Context, examIDs []uint) (map[uint]ExamQuestionStats, error)
	GetQuestionsByExamID(ctx context.Context, examID uint) ([]models.Question, error)
	ListReusableExamQuestions(ctx context.Context, teacherID uint, filter ReusableQuestionFilter) ([]ReusableQuestionRow, int64, error)
	CopyQuestionsToExamIfDraft(ctx context.Context, teacherID, targetExamID uint, sourceQuestionIDs, bankItemIDs []uint) ([]models.Question, error)
	RandomDrawFromBankIfDraft(ctx context.Context, teacherID, examID uint, category string, easyCount, mediumCount, hardCount int, includeDepartmentShared bool) (*RandomDrawResult, error)

	CreateQuestionBankItem(ctx context.Context, item *models.QuestionBankItem) error
	BulkCreateQuestionBankItems(ctx context.Context, items []models.QuestionBankItem) ([]models.QuestionBankItem, error)
	ListQuestionBankItems(ctx context.Context, teacherID uint, filter QuestionBankFilter) ([]models.QuestionBankItem, int64, []string, string, error)
	UpdateQuestionBankItem(ctx context.Context, teacherID, itemID uint, apply func(*models.QuestionBankItem)) (*models.QuestionBankItem, error)
	SetQuestionBankItemShared(ctx context.Context, teacherID, itemID uint, isShared bool) (*models.QuestionBankItem, error)
	DeleteQuestionBankItem(ctx context.Context, teacherID, itemID uint) error
	SaveExamQuestionsToBankAtomic(ctx context.Context, teacherID, examID uint, questionIDs []uint, category, difficulty string) ([]models.QuestionBankItem, error)

	StartAttemptAtomic(ctx context.Context, examID, studentID uint, confirmed bool, accessPassword string, now time.Time) (*models.ExamAttempt, *models.Exam, bool, error)
	FindAttemptByID(ctx context.Context, id uint) (*models.ExamAttempt, error)
	FindAttemptByExamAndUser(ctx context.Context, examID, userID uint) (*models.ExamAttempt, error)
	FindAttemptsByExamIDsAndUser(ctx context.Context, examIDs []uint, userID uint) (map[uint]models.ExamAttempt, error)
	FindInProgressAttemptDeadlines(ctx context.Context) ([]InProgressAttemptDeadlineRow, error)
	FindInProgressAttemptsByUserID(ctx context.Context, userID uint) ([]models.ExamAttempt, error)
	ListAttemptsByExamID(ctx context.Context, examID uint) ([]models.ExamAttempt, error)
	ListAttemptsByUserIDPaginated(ctx context.Context, userID uint, page, pageSize int) ([]models.ExamAttempt, int64, error)
	CountAttemptsByExamID(ctx context.Context, examID uint) (int64, error)
	CountAttemptsByExamIDs(ctx context.Context, examIDs []uint) (map[uint]int64, error)
	CountAttemptsByUserIDsForTeacher(ctx context.Context, userIDs []uint, teacherID uint) (map[uint]int, error)
	UpdateAttemptScoreAtomic(ctx context.Context, teacherID, attemptID uint, score float64, teacherNote string) (*models.ExamAttempt, string, error)
	ResetAttemptAtomic(ctx context.Context, teacherID, attemptID uint) (studentID uint, examCode string, examTitle string, err error)
	CountAnsweredByAttemptIDs(ctx context.Context, attemptIDs []uint) (map[uint]int, error)
	HasActiveExtendedAttempt(ctx context.Context, examID uint, now time.Time) (bool, error)
	ExtendAttemptTimeAtomic(ctx context.Context, teacherID, attemptID uint, extraMinutes int, reason string) (*models.ExamAttempt, *models.Exam, error)
	ForceSubmitAttemptAtomic(ctx context.Context, teacherID, attemptID uint, reason string) (*models.ExamAttempt, *models.Exam, error)

	SaveAnswersAtomic(ctx context.Context, attemptID, studentID uint, answers []models.AttemptAnswer, gracePeriod time.Duration) error
	RecordViolationAtomic(ctx context.Context, attemptID, studentID uint, maxViolations int, reason string) (attempt *models.ExamAttempt, autoSubmitted bool, err error)
	SubmitAttemptAtomic(ctx context.Context, attemptID, studentID uint, answers []models.AttemptAnswer, gracePeriod time.Duration) (*SubmitAttemptOutcome, error)
	GradeAttemptAtomic(ctx context.Context, attemptID uint) (attempt *models.ExamAttempt, graded bool, err error)
	GetAttemptAnswers(ctx context.Context, attemptID uint) ([]models.AttemptAnswer, error)
	GetCompletedAttemptAnswersByExamID(ctx context.Context, examID uint) ([]models.AttemptAnswer, error)

	CreateAuditLog(ctx context.Context, log *models.AuditLog) error
	ListAuditLogsByTeacher(ctx context.Context, teacherID uint, page, pageSize int) ([]models.AuditLog, int64, error)
	ListAuditLogsByTeacherCursor(ctx context.Context, teacherID uint, cursorTime *time.Time, cursorID uint, limit int) ([]models.AuditLog, bool, int64, error)
}

func lockForUpdate(tx *gorm.DB) *gorm.DB {
	if tx.Dialector.Name() == "sqlite" {
		return tx
	}
	return tx.Clauses(clause.Locking{Strength: "UPDATE"})
}

func lockForShare(tx *gorm.DB) *gorm.DB {
	if tx.Dialector.Name() == "sqlite" {
		return tx
	}
	return tx.Clauses(clause.Locking{Strength: "SHARE"})
}

func computeAttemptDeadline(attempt models.ExamAttempt, exam models.Exam) time.Time {
	return models.AttemptDeadlineWithExtra(attempt.StartedAt, exam.Duration, attempt.ExtraMinutes, exam.EndTime)
}

func findSameDepartmentColleagueIDs(tx *gorm.DB, teacherID uint) ([]uint, string, error) {
	var me models.User
	if err := tx.Select("id, department").First(&me, teacherID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, "", nil
		}
		return nil, "", err
	}
	dept := strings.TrimSpace(me.Department)
	if dept == "" {
		return nil, "", nil
	}
	var colleagueIDs []uint
	if err := tx.Model(&models.User{}).
		Where("role = ? AND id <> ? AND LOWER(TRIM(department)) = ?", models.RoleTeacher, teacherID, strings.ToLower(dept)).
		Pluck("id", &colleagueIDs).Error; err != nil {
		return nil, dept, err
	}
	return colleagueIDs, dept, nil
}

func enrichUsersMap(tx *gorm.DB, userIDs []uint) (map[uint]models.User, error) {
	ids := dedupUintIDs(userIDs)
	out := make(map[uint]models.User, len(ids))
	if len(ids) == 0 {
		return out, nil
	}
	var users []models.User
	if err := tx.Select("id, full_name, department").Where("id IN ?", ids).Find(&users).Error; err != nil {
		return nil, err
	}
	for _, u := range users {
		out[u.ID] = u
	}
	return out, nil
}

// autoSyncExamQuestionsToBankTx copies any non-duplicate questions from a newly published exam
// into the teacher's personal question bank so questions authored once are automatically reusable.
func autoSyncExamQuestionsToBankTx(tx *gorm.DB, teacherID uint, exam models.Exam) error {
	var examQuestions []models.Question
	if err := tx.Where("exam_id = ?", exam.ID).Order("sort_order ASC, id ASC").Find(&examQuestions).Error; err != nil {
		return err
	}
	if len(examQuestions) == 0 {
		return nil
	}

	var existingPrompts []string
	if err := tx.Model(&models.QuestionBankItem{}).
		Where("teacher_id = ?", teacherID).
		Pluck("prompt", &existingPrompts).Error; err != nil {
		return err
	}
	seenPrompts := make(map[string]struct{}, len(existingPrompts)+len(examQuestions))
	for _, p := range existingPrompts {
		key := strings.ToLower(strings.TrimSpace(p))
		if key != "" {
			seenPrompts[key] = struct{}{}
		}
	}

	category := ""
	if exam.ClassroomID != nil && *exam.ClassroomID > 0 {
		var cls models.Classroom
		if err := tx.Select("id, name").First(&cls, *exam.ClassroomID).Error; err == nil {
			category = strings.TrimSpace(cls.Name)
		}
	}
	if category == "" {
		category = exam.Title
	}
	category = utils.TruncateRunes(category, 120)

	toInsert := make([]models.QuestionBankItem, 0, len(examQuestions))
	for _, q := range examQuestions {
		key := strings.ToLower(strings.TrimSpace(q.Prompt))
		if key == "" {
			continue
		}
		if _, exists := seenPrompts[key]; exists {
			continue
		}
		seenPrompts[key] = struct{}{}
		pts := q.Points
		if pts <= 0 {
			pts = 1.0
		}
		toInsert = append(toInsert, models.QuestionBankItem{
			TeacherID:     teacherID,
			Category:      category,
			Difficulty:    models.NormalizeDifficultyLevel(q.Difficulty),
			QuestionType:  models.SafeQuestionType(q.QuestionType),
			GroupKey:      q.GroupKey,
			PassageText:   q.PassageText,
			Prompt:        q.Prompt,
			OptionA:       q.OptionA,
			OptionB:       q.OptionB,
			OptionC:       q.OptionC,
			OptionD:       q.OptionD,
			CorrectOption: q.CorrectOption,
			Explanation:   q.Explanation,
			MediaURL:      q.MediaURL,
			MediaType:     q.MediaType,
			Points:        pts,
			IsShared:      exam.IsShared,
		})
	}
	if len(toInsert) == 0 {
		return nil
	}
	return tx.Create(&toInsert).Error
}

type gormExamRepository struct {
	db *gorm.DB
}

func NewExamRepository(db *gorm.DB) ExamRepository {
	return &gormExamRepository{db: db}
}

func (r *gormExamRepository) CreateExam(ctx context.Context, exam *models.Exam) error {
	createWithShuffle := func(tx *gorm.DB) error {
		wantNoShuffle := !exam.ShuffleQuestions
		if err := tx.Create(exam).Error; err != nil {
			return err
		}
		if wantNoShuffle {
			if err := tx.Model(exam).Update("shuffle_questions", false).Error; err != nil {
				return err
			}
			exam.ShuffleQuestions = false
		}
		return nil
	}
	if exam.ClassroomID == nil {
		return r.db.WithContext(ctx).Transaction(createWithShuffle)
	}
	// Rule 6A (P1-7): lock target classroom FOR SHARE inside TX so concurrent classroom deletion
	// cannot leave a newly created exam bound to a soft-deleted classroom.
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var cls models.Classroom
		if err := lockForShare(tx).First(&cls, *exam.ClassroomID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrInvalidClassroom
			}
			return err
		}
		if cls.TeacherID != exam.TeacherID {
			return apperror.ErrInvalidClassroom
		}
		return createWithShuffle(tx)
	})
}

func (r *gormExamRepository) CloneExamAtomic(ctx context.Context, teacherID, sourceExamID uint, clone *models.Exam) (*models.Exam, error) {
	var created models.Exam
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Lock target classroom FOR SHARE first (consistent lock order: classrooms -> exams).
		if clone.ClassroomID != nil {
			var cls models.Classroom
			if err := lockForShare(tx).First(&cls, *clone.ClassroomID).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return apperror.ErrInvalidClassroom
				}
				return err
			}
			if cls.TeacherID != teacherID {
				return apperror.ErrInvalidClassroom
			}
		}

		var src models.Exam
		if err := tx.First(&src, sourceExamID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		sourceOwnerName := ""
		if src.TeacherID != teacherID {
			if !src.IsShared {
				return apperror.ErrExamNotFound
			}
			var viewer, owner models.User
			if err := tx.Select("id, department").First(&viewer, teacherID).Error; err != nil {
				return apperror.ErrExamNotFound
			}
			if err := tx.Select("id, full_name, department").First(&owner, src.TeacherID).Error; err != nil {
				return apperror.ErrExamNotFound
			}
			if !utils.SameDepartment(viewer.Department, owner.Department) {
				return apperror.ErrExamNotFound
			}
			sourceOwnerName = owner.FullName
		}

		var srcQuestions []models.Question
		if err := tx.Where("exam_id = ?", src.ID).Order("sort_order ASC, id ASC").Find(&srcQuestions).Error; err != nil {
			return err
		}

		newExam := *clone
		newExam.ID = 0
		newExam.TeacherID = teacherID
		newExam.Status = "draft"
		newExam.PublishedAt = nil
		wantNoShuffle := !newExam.ShuffleQuestions
		if err := tx.Create(&newExam).Error; err != nil {
			return err
		}
		if wantNoShuffle {
			if err := tx.Model(&newExam).Update("shuffle_questions", false).Error; err != nil {
				return err
			}
			newExam.ShuffleQuestions = false
		}

		if len(srcQuestions) > 0 {
			clonedQuestions := make([]models.Question, len(srcQuestions))
			for i, q := range srcQuestions {
				clonedQuestions[i] = models.Question{
					ExamID:        newExam.ID,
					SortOrder:     q.SortOrder,
					Difficulty:    models.NormalizeDifficultyLevel(q.Difficulty),
					QuestionType:  models.SafeQuestionType(q.QuestionType),
					GroupKey:      q.GroupKey,
					PassageText:   q.PassageText,
					Prompt:        q.Prompt,
					OptionA:       q.OptionA,
					OptionB:       q.OptionB,
					OptionC:       q.OptionC,
					OptionD:       q.OptionD,
					CorrectOption: q.CorrectOption,
					Points:        q.Points,
					Explanation:   q.Explanation,
					MediaURL:      q.MediaURL,
					MediaType:     q.MediaType,
				}
			}
			if err := tx.Create(&clonedQuestions).Error; err != nil {
				return err
			}
		}

		cloneDetails := fmt.Sprintf("Tạo bản sao đề thi %s (%s) từ đề #%d (%s) với %d câu hỏi", newExam.ExamCode, newExam.Title, src.ID, src.ExamCode, len(srcQuestions))
		if sourceOwnerName != "" {
			cloneDetails = fmt.Sprintf("Nhân bản đề chia sẻ cùng Khoa %s (%s) từ GV %s (đề #%d - %s) với %d câu hỏi", newExam.ExamCode, newExam.Title, sourceOwnerName, src.ID, src.ExamCode, len(srcQuestions))
		}
		if err := tx.Create(&models.AuditLog{
			ActorID:   teacherID,
			Action:    "CLONE_EXAM",
			TargetID:  newExam.ID,
			Details:   cloneDetails,
			CreatedAt: time.Now(),
		}).Error; err != nil {
			return err
		}

		return tx.Preload("Questions", func(db *gorm.DB) *gorm.DB {
			return db.Order("sort_order ASC, id ASC")
		}).First(&created, newExam.ID).Error
	})
	if err != nil {
		return nil, err
	}
	return &created, nil
}

func (r *gormExamRepository) FindExamByID(ctx context.Context, id uint) (*models.Exam, error) {
	var exam models.Exam
	if err := r.db.WithContext(ctx).First(&exam, id).Error; err != nil {
		return nil, err
	}
	return &exam, nil
}

func (r *gormExamRepository) FindExamByIDWithQuestions(ctx context.Context, id uint) (*models.Exam, error) {
	var exam models.Exam
	if err := r.db.WithContext(ctx).Preload("Questions", func(db *gorm.DB) *gorm.DB {
		return db.Order("sort_order ASC, id ASC")
	}).First(&exam, id).Error; err != nil {
		return nil, err
	}
	return &exam, nil
}

func (r *gormExamRepository) FindExamByCode(ctx context.Context, code string) (*models.Exam, error) {
	var exam models.Exam
	if err := r.db.WithContext(ctx).Where("exam_code = ?", code).First(&exam).Error; err != nil {
		return nil, err
	}
	return &exam, nil
}

func (r *gormExamRepository) ListExamsByTeacher(ctx context.Context, teacherID uint) ([]models.Exam, error) {
	var exams []models.Exam
	err := r.db.WithContext(ctx).Where("teacher_id = ?", teacherID).Order("created_at DESC").Find(&exams).Error
	return exams, err
}

func (r *gormExamRepository) ListExamsByTeacherPaginated(ctx context.Context, teacherID uint, page, pageSize int) ([]models.Exam, int64, error) {
	if page < 1 {
		page = 1
	}
	if pageSize < 1 {
		pageSize = 20
	}
	offset := (page - 1) * pageSize

	var total int64
	if err := r.db.WithContext(ctx).Raw(`
		SELECT COUNT(*)
		FROM exams
		WHERE teacher_id = ? AND deleted_at IS NULL
	`, teacherID).Scan(&total).Error; err != nil {
		return nil, 0, err
	}

	exams := make([]models.Exam, 0)
	if err := r.db.WithContext(ctx).Raw(`
		SELECT id, teacher_id, classroom_id, exam_code, title, description,
		       duration, start_time, end_time, published_at, status,
		       exam_mode, max_attempts, shuffle_questions, shuffle_options, partial_credit,
		       dynamic_question_count, dynamic_easy_count, dynamic_medium_count, dynamic_hard_count,
		       is_shared, access_password,
		       created_at, updated_at, deleted_at
		FROM exams
		WHERE teacher_id = ? AND deleted_at IS NULL
		ORDER BY created_at DESC, id DESC
		LIMIT ? OFFSET ?
	`, teacherID, pageSize, offset).Scan(&exams).Error; err != nil {
		return nil, 0, err
	}
	for i := range exams {
		exams[i].SyncPasswordFlags()
	}
	return exams, total, nil
}

func (r *gormExamRepository) ListSharedDepartmentExamsPaginated(ctx context.Context, teacherID uint, page, pageSize int) ([]models.Exam, int64, string, error) {
	colleagueIDs, dept, err := findSameDepartmentColleagueIDs(r.db.WithContext(ctx), teacherID)
	if err != nil {
		return nil, 0, "", err
	}
	if dept == "" || len(colleagueIDs) == 0 {
		return []models.Exam{}, 0, dept, nil
	}

	db := r.db.WithContext(ctx).Model(&models.Exam{}).
		Where("is_shared = ? AND teacher_id IN ?", true, colleagueIDs)

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, 0, dept, err
	}

	var exams []models.Exam
	if err := db.Order("created_at DESC, id DESC").
		Offset((page - 1) * pageSize).
		Limit(pageSize).
		Find(&exams).Error; err != nil {
		return nil, 0, dept, err
	}

	if len(exams) > 0 {
		ownerIDs := make([]uint, len(exams))
		examIDs := make([]uint, len(exams))
		for i := range exams {
			ownerIDs[i] = exams[i].TeacherID
			examIDs[i] = exams[i].ID
		}
		owners, err := enrichUsersMap(r.db.WithContext(ctx), ownerIDs)
		if err != nil {
			return nil, 0, dept, err
		}
		qStats, err := r.GetQuestionStatsByExamIDs(ctx, examIDs)
		if err != nil {
			return nil, 0, dept, err
		}
		for i := range exams {
			if owner, ok := owners[exams[i].TeacherID]; ok {
				exams[i].OwnerName = owner.FullName
				exams[i].OwnerDepartment = owner.Department
			}
			exams[i].QuestionCount = qStats[exams[i].ID].Count
			// Never expose colleague's private room password, classroom assignment, or student attempt counts.
			exams[i].ClassroomID = nil
			exams[i].AccessPassword = ""
			exams[i].RoomPassword = ""
			exams[i].RequiresPassword = false
			exams[i].AttemptCount = 0
		}
	}

	return exams, total, dept, nil
}

func (r *gormExamRepository) SetExamShared(ctx context.Context, teacherID, examID uint, isShared bool) (*models.Exam, error) {
	var updated models.Exam
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var exam models.Exam
		if err := lockForUpdate(tx).First(&exam, examID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		if exam.TeacherID != teacherID {
			return apperror.ErrExamNotFound
		}
		if err := tx.Model(&models.Exam{}).Where("id = ?", examID).Update("is_shared", isShared).Error; err != nil {
			return err
		}
		action := "UNSHARE_EXAM"
		details := fmt.Sprintf("Tắt chia sẻ cùng Khoa cho đề %s (%s)", exam.ExamCode, exam.Title)
		if isShared {
			action = "SHARE_EXAM"
			details = fmt.Sprintf("Bật chia sẻ mẫu đề %s (%s) cho giảng viên cùng Khoa", exam.ExamCode, exam.Title)
		}
		if err := tx.Create(&models.AuditLog{
			ActorID:   teacherID,
			Action:    action,
			TargetID:  examID,
			Details:   details,
			CreatedAt: time.Now(),
		}).Error; err != nil {
			return err
		}
		if err := tx.First(&updated, examID).Error; err != nil {
			return err
		}
		var attemptCount int64
		if err := tx.Model(&models.ExamAttempt{}).Where("exam_id = ?", examID).Count(&attemptCount).Error; err != nil {
			return err
		}
		updated.AttemptCount = attemptCount
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &updated, nil
}

func (r *gormExamRepository) UpdateExamAtomic(
	ctx context.Context,
	teacherID, examID uint,
	updates map[string]interface{},
	checkNoQuestionsForPublish bool,
) (*models.Exam, error) {
	var updated models.Exam
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Rule 6A (P1-7): determine any classroom row involved and lock classrooms FOR SHARE
		// BEFORE locking exams FOR UPDATE (matching ClassroomRepository.DeleteAtomic lock order).
		var peek models.Exam
		if err := tx.Select("id, classroom_id").First(&peek, examID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}

		var targetClsID *uint
		if rawCls, exists := updates["classroom_id"]; exists {
			switch val := rawCls.(type) {
			case uint:
				if val > 0 {
					v := val
					targetClsID = &v
				}
			case *uint:
				if val != nil && *val > 0 {
					v := *val
					targetClsID = &v
				}
			}
		} else if checkNoQuestionsForPublish && peek.ClassroomID != nil {
			v := *peek.ClassroomID
			targetClsID = &v
		}

		if targetClsID != nil {
			var cls models.Classroom
			if err := lockForShare(tx).First(&cls, *targetClsID).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return apperror.ErrInvalidClassroom
				}
				return err
			}
			if cls.TeacherID != teacherID {
				return apperror.ErrInvalidClassroom
			}
		}

		var exam models.Exam
		if err := lockForUpdate(tx).First(&exam, examID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		if exam.TeacherID != teacherID {
			return apperror.ErrExamNotFound
		}

		// Re-verify if exam.ClassroomID changed before lock acquisition when publishing.
		if _, hasClsUpdate := updates["classroom_id"]; !hasClsUpdate && checkNoQuestionsForPublish && exam.ClassroomID != nil &&
			(targetClsID == nil || *targetClsID != *exam.ClassroomID) {
			var cls models.Classroom
			if err := lockForShare(tx).First(&cls, *exam.ClassroomID).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return apperror.ErrInvalidClassroom
				}
				return err
			}
			if cls.TeacherID != teacherID {
				return apperror.ErrInvalidClassroom
			}
		}

		// Ended Exam Guard: once a published exam has ended (now > end_time),
		// lock ALL exam fields permanently so historical exam metadata, answer visibility (Rule 3B),
		// and student access to past exams/results cannot be altered. Teachers must clone the exam instead.
		now := time.Now()
		if exam.Status == "published" && now.After(exam.EndTime) {
			return apperror.ErrExamEndedLocked
		}

		// Rule 1A + Live Exam Guard: once any student attempt exists (in_progress or completed)
		// OR while a published exam is currently live (start_time <= now <= end_time),
		// lock ALL exam fields (including title/description) — teachers must clone the exam instead.
		var attemptCount int64
		if err := tx.Model(&models.ExamAttempt{}).Where("exam_id = ?", examID).Count(&attemptCount).Error; err != nil {
			return err
		}
		if attemptCount > 0 {
			return apperror.ErrExamHasAttemptsLocked
		}
		isLiveNow := exam.Status == "published" && !now.Before(exam.StartTime) && !now.After(exam.EndTime)
		if isLiveNow {
			return apperror.ErrExamInProgressLocked
		}

		// Prevent unpublishing (published -> draft) and changing/detaching classroom_id on published exams.
		if exam.Status == "published" {
			if rawStatus, hasStatus := updates["status"]; hasStatus {
				if st, ok := rawStatus.(string); ok && st != "published" {
					return apperror.ErrInvalidExamState
				}
			}
			if _, hasClsUpdate := updates["classroom_id"]; hasClsUpdate {
				sameCls := (exam.ClassroomID == nil && targetClsID == nil) ||
					(exam.ClassroomID != nil && targetClsID != nil && *exam.ClassroomID == *targetClsID)
				if !sameCls {
					return apperror.ErrPublishedClassroomImmutable
				}
			}
		}

		// Re-validate time range against current DB values in case of concurrent edits.
		effectiveStart := exam.StartTime
		effectiveEnd := exam.EndTime
		if v, ok := updates["start_time"].(time.Time); ok {
			effectiveStart = v
		}
		if v, ok := updates["end_time"].(time.Time); ok {
			effectiveEnd = v
		}
		if !effectiveEnd.After(effectiveStart) {
			return apperror.ErrInvalidTimeRange
		}

		effectiveStatus := exam.Status
		if rawStatus, ok := updates["status"].(string); ok && rawStatus != "" {
			effectiveStatus = rawStatus
		}
		if effectiveStatus == "published" && !effectiveEnd.After(now) {
			return apperror.ErrExamEndTimeInPast
		}

		transitionedToPublished := checkNoQuestionsForPublish && exam.Status != "published"
		if transitionedToPublished {
			var qCount int64
			if err := tx.Model(&models.Question{}).Where("exam_id = ?", examID).Count(&qCount).Error; err != nil {
				return err
			}
			if qCount == 0 {
				return apperror.ErrNoQuestionsInExam
			}
			if exam.PublishedAt == nil {
				updates["published_at"] = &now
			}
		}

		if len(updates) > 0 {
			if err := tx.Model(&models.Exam{}).Where("id = ?", examID).Updates(updates).Error; err != nil {
				return err
			}
		}
		if err := tx.First(&updated, examID).Error; err != nil {
			return err
		}
		if transitionedToPublished {
			if err := autoSyncExamQuestionsToBankTx(tx, teacherID, updated); err != nil {
				return err
			}
		}
		updated.AttemptCount = attemptCount
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &updated, nil
}

func (r *gormExamRepository) PublishExamAtomic(ctx context.Context, teacherID, examID uint) (*models.Exam, error) {
	var published models.Exam
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Rule 6A (P1-7): lock classroom FOR SHARE before locking exam FOR UPDATE
		// to match ClassroomRepository.DeleteAtomic lock order and prevent PG deadlocks.
		var peek models.Exam
		if err := tx.Select("id, classroom_id").First(&peek, examID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		if peek.ClassroomID != nil {
			var cls models.Classroom
			if err := lockForShare(tx).First(&cls, *peek.ClassroomID).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return apperror.ErrInvalidClassroom
				}
				return err
			}
			if cls.TeacherID != teacherID {
				return apperror.ErrInvalidClassroom
			}
		}

		var exam models.Exam
		if err := lockForUpdate(tx).First(&exam, examID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		if exam.TeacherID != teacherID {
			return apperror.ErrExamNotFound
		}
		if exam.ClassroomID != nil && (peek.ClassroomID == nil || *peek.ClassroomID != *exam.ClassroomID) {
			var cls models.Classroom
			if err := lockForShare(tx).First(&cls, *exam.ClassroomID).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return apperror.ErrInvalidClassroom
				}
				return err
			}
			if cls.TeacherID != teacherID {
				return apperror.ErrInvalidClassroom
			}
		}

		// Idempotent: if already published, keep original published_at intact.
		if exam.Status == "published" {
			published = exam
			return nil
		}

		now := time.Now()
		if !exam.EndTime.After(now) {
			return apperror.ErrExamEndTimeInPast
		}

		var qCount int64
		if err := tx.Model(&models.Question{}).Where("exam_id = ?", examID).Count(&qCount).Error; err != nil {
			return err
		}
		if qCount == 0 {
			return apperror.ErrNoQuestionsInExam
		}

		updates := map[string]interface{}{
			"status": "published",
		}
		if exam.PublishedAt == nil {
			updates["published_at"] = &now
		}
		if err := tx.Model(&models.Exam{}).Where("id = ? AND status != ?", examID, "published").Updates(updates).Error; err != nil {
			return err
		}
		if err := tx.First(&published, examID).Error; err != nil {
			return err
		}
		return autoSyncExamQuestionsToBankTx(tx, teacherID, published)
	})
	if err != nil {
		return nil, err
	}
	return &published, nil
}

func (r *gormExamRepository) DeleteExamAtomic(ctx context.Context, teacherID, examID uint) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var exam models.Exam
		res := tx.Raw(`
			SELECT id, teacher_id, exam_code, title, status, start_time, end_time
			FROM exams
			WHERE id = ? AND deleted_at IS NULL
			LIMIT 1`+forUpdateSQL(tx), examID).Scan(&exam)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 || exam.ID == 0 || exam.TeacherID != teacherID {
			return apperror.ErrExamNotFound
		}

		// Rule 1A + Referential Integrity Guard: forbid deleting an exam that already has
		// student attempts, recorded attempt_answers linked to its questions, or is currently live.
		var refCount int64
		if err := tx.Raw(`
			SELECT
				(SELECT COUNT(*) FROM exam_attempts WHERE exam_id = ?) +
				(SELECT COUNT(*) FROM attempt_answers aa
				 INNER JOIN questions q ON q.id = aa.question_id
				 WHERE q.exam_id = ?)
		`, examID, examID).Scan(&refCount).Error; err != nil {
			return err
		}
		if refCount > 0 {
			return apperror.ErrExamHasAttemptsLocked
		}
		now := time.Now()
		if exam.Status == "published" && !now.Before(exam.StartTime) && !now.After(exam.EndTime) {
			return apperror.ErrExamInProgressLocked
		}

		// Explicit parent-child teardown via parameterized SQL:
		// appeals -> questions -> soft-delete exam -> audit_logs.
		if err := tx.Exec(`DELETE FROM appeals WHERE exam_id = ?`, examID).Error; err != nil {
			return err
		}
		if err := tx.Exec(`DELETE FROM questions WHERE exam_id = ?`, examID).Error; err != nil {
			return err
		}
		if err := tx.Exec(`
			UPDATE exams
			SET deleted_at = ?, updated_at = ?
			WHERE id = ? AND deleted_at IS NULL
		`, now, now, examID).Error; err != nil {
			return err
		}

		return tx.Exec(`
			INSERT INTO audit_logs (actor_id, action, target_id, details, created_at)
			VALUES (?, ?, ?, ?, ?)
		`, teacherID, "DELETE_EXAM", examID, fmt.Sprintf("Deleted exam %s (%s)", exam.ExamCode, exam.Title), now).Error
	})
}

func (r *gormExamRepository) GetPublishedExams(ctx context.Context, enrolledClassIDs []uint) ([]models.Exam, error) {
	var exams []models.Exam
	query := r.db.WithContext(ctx).Where("status = ?", "published")
	if len(enrolledClassIDs) > 0 {
		query = query.Where("classroom_id IS NULL OR classroom_id IN ?", enrolledClassIDs)
	} else {
		query = query.Where("classroom_id IS NULL")
	}
	err := query.Order("start_time DESC, id DESC").Find(&exams).Error
	return exams, err
}

func (r *gormExamRepository) GetPublishedExamsPaginated(ctx context.Context, enrolledClassIDs []uint, page, pageSize int) ([]models.Exam, int64, error) {
	if page < 1 {
		page = 1
	}
	if pageSize < 1 {
		pageSize = 20
	}
	offset := (page - 1) * pageSize

	whereSQL := "deleted_at IS NULL AND status = ?"
	args := []any{"published"}
	uniqueClassIDs := dedupUintIDs(enrolledClassIDs)
	if len(uniqueClassIDs) > 0 {
		inClause, inArgs := sqlInPlaceholders(uniqueClassIDs)
		whereSQL += " AND (classroom_id IS NULL OR classroom_id IN " + inClause + ")"
		args = append(args, inArgs...)
	} else {
		whereSQL += " AND classroom_id IS NULL"
	}

	var total int64
	if err := r.db.WithContext(ctx).Raw("SELECT COUNT(*) FROM exams WHERE "+whereSQL, args...).Scan(&total).Error; err != nil {
		return nil, 0, err
	}

	queryArgs := append(append([]any{}, args...), pageSize, offset)
	exams := make([]models.Exam, 0)
	if err := r.db.WithContext(ctx).Raw(`
		SELECT id, teacher_id, classroom_id, exam_code, title, description,
		       duration, start_time, end_time, published_at, status,
		       exam_mode, max_attempts, shuffle_questions, shuffle_options, partial_credit,
		       dynamic_question_count, dynamic_easy_count, dynamic_medium_count, dynamic_hard_count,
		       is_shared, access_password,
		       created_at, updated_at, deleted_at
		FROM exams
		WHERE `+whereSQL+`
		ORDER BY start_time DESC, created_at DESC, id DESC
		LIMIT ? OFFSET ?
	`, queryArgs...).Scan(&exams).Error; err != nil {
		return nil, 0, err
	}
	for i := range exams {
		exams[i].SyncPasswordFlags()
	}
	return exams, total, nil
}

func (r *gormExamRepository) FindClassroomsByIDs(ctx context.Context, ids []uint) ([]models.Classroom, error) {
	uniqueIDs := dedupUintIDs(ids)
	if len(uniqueIDs) == 0 {
		return []models.Classroom{}, nil
	}
	var classrooms []models.Classroom
	err := r.db.WithContext(ctx).Where("id IN ?", uniqueIDs).Find(&classrooms).Error
	return classrooms, err
}

func (r *gormExamRepository) FindClassroomByID(ctx context.Context, id uint) (*models.Classroom, error) {
	var classroom models.Classroom
	if err := r.db.WithContext(ctx).First(&classroom, id).Error; err != nil {
		return nil, err
	}
	return &classroom, nil
}

func (r *gormExamRepository) AddQuestionsIfDraft(ctx context.Context, teacherID, examID uint, questions []models.Question) ([]models.Question, error) {
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var exam models.Exam
		if err := lockForUpdate(tx).First(&exam, examID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		if exam.TeacherID != teacherID {
			return apperror.ErrExamNotFound
		}
		if exam.Status != "draft" {
			return apperror.ErrExamNotDraft
		}

		var maxOrder int
		if err := tx.Model(&models.Question{}).
			Where("exam_id = ?", examID).
			Select("COALESCE(MAX(sort_order), 0)").
			Scan(&maxOrder).Error; err != nil {
			return err
		}

		for i := range questions {
			questions[i].ExamID = examID
			questions[i].SortOrder = maxOrder + i + 1
			if err := tx.Create(&questions[i]).Error; err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return questions, nil
}

func (r *gormExamRepository) UpdateQuestionIfDraft(ctx context.Context, teacherID, questionID uint, apply func(*models.Question)) (*models.Question, error) {
	var updated models.Question
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var q models.Question
		qRes := tx.Raw(`
			SELECT id, exam_id, sort_order, difficulty, question_type, group_key, passage_text, prompt,
			       option_a, option_b, option_c, option_d,
			       correct_option, explanation, media_url, media_type, points,
			       created_at, updated_at
			FROM questions
			WHERE id = ?
			LIMIT 1
		`, questionID).Scan(&q)
		if qRes.Error != nil {
			return qRes.Error
		}
		if qRes.RowsAffected == 0 || q.ID == 0 {
			return apperror.ErrQuestionNotFound
		}

		// Lock parent exam row FOR UPDATE so publish/start cannot race with question edit.
		var exam models.Exam
		eRes := tx.Raw(`
			SELECT id, teacher_id, exam_code, title, status
			FROM exams
			WHERE id = ? AND deleted_at IS NULL
			LIMIT 1`+forUpdateSQL(tx), q.ExamID).Scan(&exam)
		if eRes.Error != nil {
			return eRes.Error
		}
		if eRes.RowsAffected == 0 || exam.ID == 0 || exam.TeacherID != teacherID {
			return apperror.ErrPermissionDenied
		}
		if exam.Status != "draft" {
			return apperror.ErrExamNotDraft
		}

		// Defense-in-depth FK integrity guard: forbid editing if ANY attempt or answer exists.
		var lockedRefCount int64
		if err := tx.Raw(`
			SELECT
				(SELECT COUNT(*) FROM exam_attempts WHERE exam_id = ?) +
				(SELECT COUNT(*) FROM attempt_answers WHERE question_id = ?)
		`, exam.ID, q.ID).Scan(&lockedRefCount).Error; err != nil {
			return err
		}
		if lockedRefCount > 0 {
			return apperror.ErrExamHasAttemptsLocked
		}

		apply(&q)
		now := time.Now()
		qType := models.SafeQuestionType(q.QuestionType)
		qDiff := models.NormalizeDifficultyLevel(q.Difficulty)
		if err := tx.Exec(`
			UPDATE questions
			SET difficulty = ?, question_type = ?, group_key = ?, passage_text = ?, prompt = ?,
			    option_a = ?, option_b = ?, option_c = ?, option_d = ?,
			    correct_option = ?, points = ?, explanation = ?,
			    media_url = ?, media_type = ?, updated_at = ?
			WHERE id = ? AND exam_id = ?
		`, qDiff, qType, q.GroupKey, q.PassageText, q.Prompt, q.OptionA, q.OptionB, q.OptionC, q.OptionD,
			q.CorrectOption, q.Points, q.Explanation, q.MediaURL, q.MediaType,
			now, q.ID, exam.ID).Error; err != nil {
			return err
		}

		if err := tx.Exec(`
			INSERT INTO audit_logs (actor_id, action, target_id, details, created_at)
			VALUES (?, ?, ?, ?, ?)
		`, teacherID, "UPDATE_QUESTION", q.ID,
			fmt.Sprintf("Cập nhật câu hỏi #%d (STT %d) trong đề %s", q.ID, q.SortOrder, exam.ExamCode), now).Error; err != nil {
			return err
		}

		return tx.Raw(`
			SELECT id, exam_id, sort_order, difficulty, question_type, group_key, passage_text, prompt,
			       option_a, option_b, option_c, option_d,
			       correct_option, explanation, media_url, media_type, points,
			       created_at, updated_at
			FROM questions
			WHERE id = ?
			LIMIT 1
		`, q.ID).Scan(&updated).Error
	})
	if err != nil {
		return nil, err
	}
	return &updated, nil
}

func (r *gormExamRepository) DeleteQuestionIfDraft(ctx context.Context, teacherID, questionID uint) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var q models.Question
		qRes := tx.Raw(`
			SELECT id, exam_id, sort_order, prompt
			FROM questions
			WHERE id = ?
			LIMIT 1
		`, questionID).Scan(&q)
		if qRes.Error != nil {
			return qRes.Error
		}
		if qRes.RowsAffected == 0 || q.ID == 0 {
			return apperror.ErrQuestionNotFound
		}

		// Lock parent exam row FOR UPDATE so concurrent publish/start cannot race with deletion.
		var exam models.Exam
		eRes := tx.Raw(`
			SELECT id, teacher_id, exam_code, title, status
			FROM exams
			WHERE id = ? AND deleted_at IS NULL
			LIMIT 1`+forUpdateSQL(tx), q.ExamID).Scan(&exam)
		if eRes.Error != nil {
			return eRes.Error
		}
		if eRes.RowsAffected == 0 || exam.ID == 0 || exam.TeacherID != teacherID {
			return apperror.ErrPermissionDenied
		}
		if exam.Status != "draft" {
			return apperror.ErrExamNotDraft
		}

		// Defense-in-depth FK integrity guard: reject delete if any attempt or answer references this exam/question.
		var lockedRefCount int64
		if err := tx.Raw(`
			SELECT
				(SELECT COUNT(*) FROM exam_attempts WHERE exam_id = ?) +
				(SELECT COUNT(*) FROM attempt_answers WHERE question_id = ?)
		`, exam.ID, q.ID).Scan(&lockedRefCount).Error; err != nil {
			return err
		}
		if lockedRefCount > 0 {
			return apperror.ErrExamHasAttemptsLocked
		}

		now := time.Now()
		delRes := tx.Exec(`DELETE FROM questions WHERE id = ? AND exam_id = ?`, q.ID, exam.ID)
		if delRes.Error != nil {
			return delRes.Error
		}
		if delRes.RowsAffected == 0 {
			return apperror.ErrQuestionNotFound
		}

		// Compact sort_order sequentially so remaining questions stay numbered 1..N without gaps.
		if err := tx.Exec(`
			UPDATE questions
			SET sort_order = sort_order - 1, updated_at = ?
			WHERE exam_id = ? AND sort_order > ?
		`, now, exam.ID, q.SortOrder).Error; err != nil {
			return err
		}

		return tx.Exec(`
			INSERT INTO audit_logs (actor_id, action, target_id, details, created_at)
			VALUES (?, ?, ?, ?, ?)
		`, teacherID, "DELETE_QUESTION", q.ID,
			fmt.Sprintf("Xóa câu hỏi #%d (STT %d) khỏi đề nháp %s", q.ID, q.SortOrder, exam.ExamCode), now).Error
	})
}

func (r *gormExamRepository) GetQuestionStats(ctx context.Context, examID uint) (count int64, points float64, err error) {
	var stats struct {
		Count  int64
		Points float64
	}
	err = r.db.WithContext(ctx).Model(&models.Question{}).
		Where("exam_id = ?", examID).
		Select("COUNT(id) AS count, COALESCE(SUM(points), 0) AS points").
		Scan(&stats).Error
	return stats.Count, stats.Points, err
}

func (r *gormExamRepository) GetQuestionStatsByExamIDs(ctx context.Context, examIDs []uint) (map[uint]ExamQuestionStats, error) {
	uniqueIDs := dedupUintIDs(examIDs)
	result := make(map[uint]ExamQuestionStats, len(uniqueIDs))
	if len(uniqueIDs) == 0 {
		return result, nil
	}
	var rows []struct {
		ExamID uint
		Count  int64
		Points float64
	}
	err := r.db.WithContext(ctx).Model(&models.Question{}).
		Select("exam_id, COUNT(id) AS count, COALESCE(SUM(points), 0) AS points").
		Where("exam_id IN ?", uniqueIDs).
		Group("exam_id").
		Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		result[row.ExamID] = ExamQuestionStats{
			Count:  row.Count,
			Points: row.Points,
		}
	}
	return result, nil
}

func (r *gormExamRepository) GetQuestionsByExamID(ctx context.Context, examID uint) ([]models.Question, error) {
	var questions []models.Question
	err := r.db.WithContext(ctx).Where("exam_id = ?", examID).Order("sort_order ASC, id ASC").Find(&questions).Error
	return questions, err
}

func dedupUintIDs(ids []uint) []uint {
	if len(ids) == 0 {
		return nil
	}
	seen := make(map[uint]struct{}, len(ids))
	out := make([]uint, 0, len(ids))
	for _, id := range ids {
		if id == 0 {
			continue
		}
		if _, ok := seen[id]; ok {
			continue
		}
		seen[id] = struct{}{}
		out = append(out, id)
	}
	return out
}

func (r *gormExamRepository) ListReusableExamQuestions(ctx context.Context, teacherID uint, filter ReusableQuestionFilter) ([]ReusableQuestionRow, int64, error) {
	db := r.db.WithContext(ctx).
		Table("questions").
		Joins("JOIN exams ON exams.id = questions.exam_id").
		Where("exams.teacher_id = ? AND exams.deleted_at IS NULL", teacherID)

	if filter.ExamID != nil && *filter.ExamID > 0 {
		db = db.Where("questions.exam_id = ?", *filter.ExamID)
	}
	if filter.ExcludeExamID != nil && *filter.ExcludeExamID > 0 {
		db = db.Where("questions.exam_id <> ?", *filter.ExcludeExamID)
	}
	if q := strings.ToLower(strings.TrimSpace(filter.Query)); q != "" {
		term := "%" + q + "%"
		db = db.Where(
			"LOWER(questions.prompt) LIKE ? OR LOWER(questions.option_a) LIKE ? OR LOWER(questions.option_b) LIKE ? OR LOWER(questions.option_c) LIKE ? OR LOWER(questions.option_d) LIKE ? OR LOWER(exams.title) LIKE ? OR LOWER(exams.exam_code) LIKE ?",
			term, term, term, term, term, term, term,
		)
	}

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	page := filter.Page
	if page < 1 {
		page = 1
	}
	pageSize := filter.PageSize
	if pageSize < 1 {
		pageSize = 20
	}

	var rows []ReusableQuestionRow
	err := db.Select(`
			questions.id,
			questions.exam_id,
			exams.exam_code,
			exams.title AS exam_title,
			exams.status AS exam_status,
			questions.sort_order,
			questions.difficulty,
			questions.question_type,
			questions.group_key,
			questions.passage_text,
			questions.prompt,
			questions.option_a,
			questions.option_b,
			questions.option_c,
			questions.option_d,
			questions.correct_option,
			questions.points,
			questions.explanation,
			questions.media_url,
			questions.media_type,
			questions.created_at
		`).
		Order("questions.created_at DESC, questions.id DESC").
		Offset((page - 1) * pageSize).
		Limit(pageSize).
		Scan(&rows).Error
	return rows, total, err
}

func (r *gormExamRepository) CopyQuestionsToExamIfDraft(
	ctx context.Context,
	teacherID, targetExamID uint,
	sourceQuestionIDs, bankItemIDs []uint,
) ([]models.Question, error) {
	qIDs := dedupUintIDs(sourceQuestionIDs)
	bIDs := dedupUintIDs(bankItemIDs)
	if len(qIDs) == 0 && len(bIDs) == 0 {
		return nil, apperror.ErrEmptyQuestions
	}

	var created []models.Question
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var targetExam models.Exam
		if err := lockForUpdate(tx).First(&targetExam, targetExamID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		if targetExam.TeacherID != teacherID {
			return apperror.ErrExamNotFound
		}
		if targetExam.Status != "draft" {
			return apperror.ErrExamNotDraft
		}

		toInsert := make([]models.Question, 0, len(qIDs)+len(bIDs))

		if len(qIDs) > 0 {
			var srcQuestions []models.Question
			if err := tx.Table("questions").
				Select("questions.*").
				Joins("JOIN exams ON exams.id = questions.exam_id").
				Where("questions.id IN ? AND exams.teacher_id = ? AND exams.deleted_at IS NULL", qIDs, teacherID).
				Find(&srcQuestions).Error; err != nil {
				return err
			}
			qMap := make(map[uint]models.Question, len(srcQuestions))
			for _, q := range srcQuestions {
				qMap[q.ID] = q
			}
			for _, reqID := range qIDs {
				q, ok := qMap[reqID]
				if !ok {
					return apperror.ErrQuestionNotFound
				}
				toInsert = append(toInsert, models.Question{
					ExamID:        targetExamID,
					Difficulty:    models.NormalizeDifficultyLevel(q.Difficulty),
					QuestionType:  models.SafeQuestionType(q.QuestionType),
					GroupKey:      q.GroupKey,
					PassageText:   q.PassageText,
					Prompt:        q.Prompt,
					OptionA:       q.OptionA,
					OptionB:       q.OptionB,
					OptionC:       q.OptionC,
					OptionD:       q.OptionD,
					CorrectOption: q.CorrectOption,
					Points:        q.Points,
					Explanation:   q.Explanation,
					MediaURL:      q.MediaURL,
					MediaType:     q.MediaType,
				})
			}
		}

		if len(bIDs) > 0 {
			colleagueIDs, _, err := findSameDepartmentColleagueIDs(tx, teacherID)
			if err != nil {
				return err
			}
			var bankItems []models.QuestionBankItem
			bankQuery := tx.Where("id IN ?", bIDs)
			if len(colleagueIDs) > 0 {
				bankQuery = bankQuery.Where("(teacher_id = ? OR (is_shared = ? AND teacher_id IN ?))", teacherID, true, colleagueIDs)
			} else {
				bankQuery = bankQuery.Where("teacher_id = ?", teacherID)
			}
			if err := bankQuery.Find(&bankItems).Error; err != nil {
				return err
			}
			bMap := make(map[uint]models.QuestionBankItem, len(bankItems))
			for _, b := range bankItems {
				bMap[b.ID] = b
			}
			for _, reqID := range bIDs {
				b, ok := bMap[reqID]
				if !ok {
					return apperror.ErrQuestionBankItemNotFound
				}
				toInsert = append(toInsert, models.Question{
					ExamID:        targetExamID,
					Difficulty:    models.NormalizeDifficultyLevel(b.Difficulty),
					QuestionType:  models.SafeQuestionType(b.QuestionType),
					GroupKey:      b.GroupKey,
					PassageText:   b.PassageText,
					Prompt:        b.Prompt,
					OptionA:       b.OptionA,
					OptionB:       b.OptionB,
					OptionC:       b.OptionC,
					OptionD:       b.OptionD,
					CorrectOption: b.CorrectOption,
					Points:        b.Points,
					Explanation:   b.Explanation,
					MediaURL:      b.MediaURL,
					MediaType:     b.MediaType,
				})
			}
		}

		var maxOrder int
		if err := tx.Model(&models.Question{}).
			Where("exam_id = ?", targetExamID).
			Select("COALESCE(MAX(sort_order), 0)").
			Scan(&maxOrder).Error; err != nil {
			return err
		}

		for i := range toInsert {
			toInsert[i].SortOrder = maxOrder + i + 1
			if err := tx.Create(&toInsert[i]).Error; err != nil {
				return err
			}
		}

		if err := tx.Create(&models.AuditLog{
			ActorID:   teacherID,
			Action:    "COPY_QUESTIONS",
			TargetID:  targetExamID,
			Details:   fmt.Sprintf("Sao chép %d câu hỏi (%d từ đề cũ, %d từ ngân hàng câu hỏi) vào đề %s (%s)", len(toInsert), len(qIDs), len(bIDs), targetExam.ExamCode, targetExam.Title),
			CreatedAt: time.Now(),
		}).Error; err != nil {
			return err
		}

		created = toInsert
		return nil
	})
	if err != nil {
		return nil, err
	}
	return created, nil
}

func (r *gormExamRepository) RandomDrawFromBankIfDraft(
	ctx context.Context,
	teacherID, examID uint,
	category string,
	easyCount, mediumCount, hardCount int,
	includeDepartmentShared bool,
) (*RandomDrawResult, error) {
	if easyCount < 0 || mediumCount < 0 || hardCount < 0 || (easyCount+mediumCount+hardCount) == 0 {
		return nil, apperror.ErrInvalidRandomDraw
	}

	result := &RandomDrawResult{
		Questions: []models.Question{},
	}

	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var exam models.Exam
		if err := lockForUpdate(tx).First(&exam, examID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		if exam.TeacherID != teacherID {
			return apperror.ErrExamNotFound
		}
		if exam.Status != "draft" {
			return apperror.ErrExamNotDraft
		}

		var existingPrompts []string
		if err := tx.Model(&models.Question{}).Where("exam_id = ?", examID).Pluck("prompt", &existingPrompts).Error; err != nil {
			return err
		}
		seenPrompts := make(map[string]struct{}, len(existingPrompts))
		for _, p := range existingPrompts {
			seenPrompts[strings.ToLower(strings.TrimSpace(p))] = struct{}{}
		}

		bankQuery := tx.Model(&models.QuestionBankItem{})
		if includeDepartmentShared {
			colleagueIDs, _, err := findSameDepartmentColleagueIDs(tx, teacherID)
			if err != nil {
				return err
			}
			if len(colleagueIDs) > 0 {
				bankQuery = bankQuery.Where("(teacher_id = ? OR (is_shared = ? AND teacher_id IN ?))", teacherID, true, colleagueIDs)
			} else {
				bankQuery = bankQuery.Where("teacher_id = ?", teacherID)
			}
		} else {
			bankQuery = bankQuery.Where("teacher_id = ?", teacherID)
		}
		if cat := strings.TrimSpace(category); cat != "" {
			bankQuery = bankQuery.Where("LOWER(category) = ?", strings.ToLower(cat))
		}
		var candidates []models.QuestionBankItem
		if err := bankQuery.Find(&candidates).Error; err != nil {
			return err
		}

		// Prioritize teacher's own items before colleagues' shared items when deduplicating prompts.
		orderedCandidates := make([]models.QuestionBankItem, 0, len(candidates))
		for _, item := range candidates {
			if item.TeacherID == teacherID {
				orderedCandidates = append(orderedCandidates, item)
			}
		}
		for _, item := range candidates {
			if item.TeacherID != teacherID {
				orderedCandidates = append(orderedCandidates, item)
			}
		}

		buckets := map[string][]models.QuestionBankItem{
			models.DifficultyEasy:   {},
			models.DifficultyMedium: {},
			models.DifficultyHard:   {},
		}
		for _, item := range orderedCandidates {
			key := strings.ToLower(strings.TrimSpace(item.Prompt))
			if _, exists := seenPrompts[key]; exists {
				continue
			}
			seenPrompts[key] = struct{}{}
			diff := strings.ToLower(strings.TrimSpace(item.Difficulty))
			if _, ok := buckets[diff]; !ok {
				diff = models.DifficultyMedium
			}
			buckets[diff] = append(buckets[diff], item)
		}

		rng := rand.New(rand.NewSource(time.Now().UnixNano()))
		pickBucket := func(diff string, want int) ([]models.QuestionBankItem, int) {
			if want <= 0 {
				return nil, 0
			}
			pool := buckets[diff]
			rng.Shuffle(len(pool), func(i, j int) { pool[i], pool[j] = pool[j], pool[i] })
			if len(pool) <= want {
				return pool, want - len(pool)
			}
			return pool[:want], 0
		}

		pickedEasy, easyShort := pickBucket(models.DifficultyEasy, easyCount)
		pickedMedium, medShort := pickBucket(models.DifficultyMedium, mediumCount)
		pickedHard, hardShort := pickBucket(models.DifficultyHard, hardCount)

		result.EasyShortage = easyShort
		result.MediumShortage = medShort
		result.HardShortage = hardShort

		combined := make([]models.QuestionBankItem, 0, len(pickedEasy)+len(pickedMedium)+len(pickedHard))
		combined = append(combined, pickedEasy...)
		combined = append(combined, pickedMedium...)
		combined = append(combined, pickedHard...)

		if len(combined) == 0 {
			return nil
		}

		var maxOrder int
		if err := tx.Model(&models.Question{}).
			Where("exam_id = ?", examID).
			Select("COALESCE(MAX(sort_order), 0)").
			Scan(&maxOrder).Error; err != nil {
			return err
		}

		toInsert := make([]models.Question, len(combined))
		for i, b := range combined {
			toInsert[i] = models.Question{
				ExamID:        examID,
				SortOrder:     maxOrder + i + 1,
				Difficulty:    models.NormalizeDifficultyLevel(b.Difficulty),
				QuestionType:  models.SafeQuestionType(b.QuestionType),
				GroupKey:      b.GroupKey,
				PassageText:   b.PassageText,
				Prompt:        b.Prompt,
				OptionA:       b.OptionA,
				OptionB:       b.OptionB,
				OptionC:       b.OptionC,
				OptionD:       b.OptionD,
				CorrectOption: b.CorrectOption,
				Points:        b.Points,
				Explanation:   b.Explanation,
				MediaURL:      b.MediaURL,
				MediaType:     b.MediaType,
			}
			if err := tx.Create(&toInsert[i]).Error; err != nil {
				return err
			}
		}

		if err := tx.Create(&models.AuditLog{
			ActorID:   teacherID,
			Action:    "RANDOM_DRAW_QUESTIONS",
			TargetID:  examID,
			Details:   fmt.Sprintf("Rút ngẫu nhiên %d câu từ Kho (Dễ:%d, TB:%d, Khó:%d; chủ đề: %s) vào đề %s", len(toInsert), len(pickedEasy), len(pickedMedium), len(pickedHard), strings.TrimSpace(category), exam.ExamCode),
			CreatedAt: time.Now(),
		}).Error; err != nil {
			return err
		}

		result.Questions = toInsert
		return nil
	})
	if err != nil {
		return nil, err
	}
	return result, nil
}

func (r *gormExamRepository) CreateQuestionBankItem(ctx context.Context, item *models.QuestionBankItem) error {
	return r.db.WithContext(ctx).Create(item).Error
}

func (r *gormExamRepository) BulkCreateQuestionBankItems(ctx context.Context, items []models.QuestionBankItem) ([]models.QuestionBankItem, error) {
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		for i := range items {
			if err := tx.Create(&items[i]).Error; err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return items, nil
}

func (r *gormExamRepository) ListQuestionBankItems(ctx context.Context, teacherID uint, filter QuestionBankFilter) ([]models.QuestionBankItem, int64, []string, string, error) {
	scope := strings.ToLower(strings.TrimSpace(filter.Scope))
	if scope == "" {
		scope = "mine"
	}

	colleagueIDs, dept, err := findSameDepartmentColleagueIDs(r.db.WithContext(ctx), teacherID)
	if err != nil {
		return nil, 0, nil, "", err
	}

	var scopeClause string
	var scopeArgs []any
	switch scope {
	case "department":
		if dept == "" || len(colleagueIDs) == 0 {
			return []models.QuestionBankItem{}, 0, []string{}, dept, nil
		}
		inClause, inArgs := sqlInPlaceholders(colleagueIDs)
		scopeClause = "is_shared = ? AND teacher_id IN " + inClause
		scopeArgs = append([]any{true}, inArgs...)
	case "all":
		if len(colleagueIDs) > 0 {
			inClause, inArgs := sqlInPlaceholders(colleagueIDs)
			scopeClause = "(teacher_id = ? OR (is_shared = ? AND teacher_id IN " + inClause + "))"
			scopeArgs = append([]any{teacherID, true}, inArgs...)
		} else {
			scopeClause = "teacher_id = ?"
			scopeArgs = []any{teacherID}
		}
	default:
		scopeClause = "teacher_id = ?"
		scopeArgs = []any{teacherID}
	}

	clauses := []string{scopeClause}
	args := append([]any{}, scopeArgs...)

	if cat := strings.TrimSpace(filter.Category); cat != "" {
		clauses = append(clauses, "LOWER(category) = ?")
		args = append(args, strings.ToLower(cat))
	}
	if diff := strings.ToLower(strings.TrimSpace(filter.Difficulty)); diff != "" {
		clauses = append(clauses, "difficulty = ?")
		args = append(args, diff)
	}
	if q := strings.ToLower(strings.TrimSpace(filter.Query)); q != "" {
		term := "%" + q + "%"
		clauses = append(clauses, "(LOWER(prompt) LIKE ? OR LOWER(option_a) LIKE ? OR LOWER(option_b) LIKE ? OR LOWER(option_c) LIKE ? OR LOWER(option_d) LIKE ? OR LOWER(category) LIKE ?)")
		args = append(args, term, term, term, term, term, term)
	}

	whereSQL := strings.Join(clauses, " AND ")

	var total int64
	if err := r.db.WithContext(ctx).Raw("SELECT COUNT(*) FROM question_bank_items WHERE "+whereSQL, args...).Scan(&total).Error; err != nil {
		return nil, 0, nil, dept, err
	}

	page := filter.Page
	if page < 1 {
		page = 1
	}
	pageSize := filter.PageSize
	if pageSize < 1 {
		pageSize = 20
	}
	offset := (page - 1) * pageSize

	queryArgs := append(append([]any{}, args...), pageSize, offset)
	items := make([]models.QuestionBankItem, 0)
	if err := r.db.WithContext(ctx).Raw(`
		SELECT id, teacher_id, category, difficulty, question_type, group_key, passage_text, prompt,
		       option_a, option_b, option_c, option_d, correct_option,
		       explanation, media_url, media_type, points, is_shared,
		       created_at, updated_at
		FROM question_bank_items
		WHERE `+whereSQL+`
		ORDER BY created_at DESC, id DESC
		LIMIT ? OFFSET ?
	`, queryArgs...).Scan(&items).Error; err != nil {
		return nil, 0, nil, dept, err
	}

	if len(items) > 0 {
		ownerIDs := make([]uint, len(items))
		for i := range items {
			ownerIDs[i] = items[i].TeacherID
		}
		owners, err := enrichUsersMap(r.db.WithContext(ctx), ownerIDs)
		if err != nil {
			return nil, 0, nil, dept, err
		}
		for i := range items {
			if owner, ok := owners[items[i].TeacherID]; ok {
				items[i].OwnerName = owner.FullName
				items[i].OwnerDepartment = owner.Department
			}
		}
	}

	categories := make([]string, 0)
	if err := r.db.WithContext(ctx).Raw(`
		SELECT DISTINCT category
		FROM question_bank_items
		WHERE `+scopeClause+` AND category <> ''
		ORDER BY category ASC
	`, scopeArgs...).Scan(&categories).Error; err != nil {
		return nil, 0, nil, dept, err
	}

	return items, total, categories, dept, nil
}

func (r *gormExamRepository) UpdateQuestionBankItem(ctx context.Context, teacherID, itemID uint, apply func(*models.QuestionBankItem)) (*models.QuestionBankItem, error) {
	var updated models.QuestionBankItem
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var item models.QuestionBankItem
		if err := lockForUpdate(tx).First(&item, itemID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrQuestionBankItemNotFound
			}
			return err
		}
		if item.TeacherID != teacherID {
			return apperror.ErrPermissionDenied
		}

		apply(&item)
		if err := tx.Model(&models.QuestionBankItem{}).Where("id = ?", item.ID).Updates(map[string]interface{}{
			"category":       item.Category,
			"difficulty":     item.Difficulty,
			"question_type":  models.SafeQuestionType(item.QuestionType),
			"group_key":      item.GroupKey,
			"passage_text":   item.PassageText,
			"prompt":         item.Prompt,
			"option_a":       item.OptionA,
			"option_b":       item.OptionB,
			"option_c":       item.OptionC,
			"option_d":       item.OptionD,
			"correct_option": item.CorrectOption,
			"points":         item.Points,
			"explanation":    item.Explanation,
			"media_url":      item.MediaURL,
			"media_type":     item.MediaType,
			"is_shared":      item.IsShared,
		}).Error; err != nil {
			return err
		}
		return tx.First(&updated, item.ID).Error
	})
	if err != nil {
		return nil, err
	}
	return &updated, nil
}

func (r *gormExamRepository) SetQuestionBankItemShared(ctx context.Context, teacherID, itemID uint, isShared bool) (*models.QuestionBankItem, error) {
	var updated models.QuestionBankItem
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var item models.QuestionBankItem
		if err := lockForUpdate(tx).First(&item, itemID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrQuestionBankItemNotFound
			}
			return err
		}
		if item.TeacherID != teacherID {
			return apperror.ErrPermissionDenied
		}
		if err := tx.Model(&models.QuestionBankItem{}).Where("id = ?", item.ID).Update("is_shared", isShared).Error; err != nil {
			return err
		}
		return tx.First(&updated, item.ID).Error
	})
	if err != nil {
		return nil, err
	}
	return &updated, nil
}

func (r *gormExamRepository) DeleteQuestionBankItem(ctx context.Context, teacherID, itemID uint) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var item models.QuestionBankItem
		if err := lockForUpdate(tx).First(&item, itemID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrQuestionBankItemNotFound
			}
			return err
		}
		if item.TeacherID != teacherID {
			return apperror.ErrPermissionDenied
		}

		// Guard: forbid deleting a question bank item while a matching prompt is actively used
		// in any open/upcoming published exam or any exam with an in_progress student attempt.
		promptKey := strings.ToLower(strings.TrimSpace(item.Prompt))
		if promptKey != "" {
			ownerIDs := []uint{teacherID}
			if item.IsShared {
				if colleagues, _, cErr := findSameDepartmentColleagueIDs(tx, teacherID); cErr == nil && len(colleagues) > 0 {
					ownerIDs = append(ownerIDs, colleagues...)
				}
			}
			inClause, inArgs := sqlInPlaceholders(dedupUintIDs(ownerIDs))
			now := time.Now()
			args := append([]any{promptKey}, inArgs...)
			args = append(args, now)

			var activeUsageCount int64
			if err := tx.Raw(`
				SELECT COUNT(*)
				FROM questions q
				INNER JOIN exams e ON e.id = q.exam_id
				WHERE e.deleted_at IS NULL
				  AND LOWER(TRIM(q.prompt)) = ?
				  AND e.teacher_id IN `+inClause+`
				  AND (
				      (e.status = 'published' AND e.end_time > ?)
				      OR EXISTS (
				          SELECT 1 FROM exam_attempts ea
				          WHERE ea.exam_id = e.id AND ea.status = 'in_progress'
				      )
				  )
			`, args...).Scan(&activeUsageCount).Error; err != nil {
				return err
			}
			if activeUsageCount > 0 {
				return apperror.ErrBankItemUsedInActiveExam
			}
		}

		return tx.Exec(`DELETE FROM question_bank_items WHERE id = ? AND teacher_id = ?`, item.ID, teacherID).Error
	})
}

func (r *gormExamRepository) SaveExamQuestionsToBankAtomic(
	ctx context.Context,
	teacherID, examID uint,
	questionIDs []uint,
	category, difficulty string,
) ([]models.QuestionBankItem, error) {
	reqIDs := dedupUintIDs(questionIDs)

	var created []models.QuestionBankItem
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var exam models.Exam
		if err := tx.First(&exam, examID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		if exam.TeacherID != teacherID {
			return apperror.ErrExamNotFound
		}

		var srcQuestions []models.Question
		q := tx.Where("exam_id = ?", examID).Order("sort_order ASC, id ASC")
		if len(reqIDs) > 0 {
			q = q.Where("id IN ?", reqIDs)
		}
		if err := q.Find(&srcQuestions).Error; err != nil {
			return err
		}
		if len(reqIDs) > 0 && len(srcQuestions) != len(reqIDs) {
			return apperror.ErrQuestionNotFound
		}
		if len(srcQuestions) == 0 {
			return apperror.ErrEmptyQuestions
		}

		cat := strings.TrimSpace(category)
		if cat == "" {
			cat = strings.TrimSpace(exam.Title)
			if runes := []rune(cat); len(runes) > 120 {
				cat = string(runes[:120])
			}
		}
		diff := strings.ToLower(strings.TrimSpace(difficulty))
		if diff == "" {
			diff = models.DifficultyMedium
		}

		items := make([]models.QuestionBankItem, len(srcQuestions))
		for i, sq := range srcQuestions {
			itemDiff := diff
			if sq.Difficulty != "" && strings.TrimSpace(difficulty) == "" {
				itemDiff = models.NormalizeDifficultyLevel(sq.Difficulty)
			}
			items[i] = models.QuestionBankItem{
				TeacherID:     teacherID,
				Category:      cat,
				Difficulty:    itemDiff,
				QuestionType:  models.SafeQuestionType(sq.QuestionType),
				GroupKey:      sq.GroupKey,
				PassageText:   sq.PassageText,
				Prompt:        sq.Prompt,
				OptionA:       sq.OptionA,
				OptionB:       sq.OptionB,
				OptionC:       sq.OptionC,
				OptionD:       sq.OptionD,
				CorrectOption: sq.CorrectOption,
				Points:        sq.Points,
				Explanation:   sq.Explanation,
				MediaURL:      sq.MediaURL,
				MediaType:     sq.MediaType,
			}
			if err := tx.Create(&items[i]).Error; err != nil {
				return err
			}
		}

		created = items
		return nil
	})
	if err != nil {
		return nil, err
	}
	return created, nil
}

func (r *gormExamRepository) StartAttemptAtomic(
	ctx context.Context,
	examID, studentID uint,
	confirmed bool,
	accessPassword string,
	now time.Time,
) (*models.ExamAttempt, *models.Exam, bool, error) {
	var (
		attempt models.ExamAttempt
		exam    models.Exam
		created bool
	)

	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockForShare(tx).First(&exam, examID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		if exam.Status != "published" {
			return apperror.ErrExamNotPublished
		}
		if now.Before(exam.StartTime) {
			return apperror.ErrExamNotStarted
		}

		if exam.ClassroomID != nil {
			var member models.ClassroomMember
			if err := lockForShare(tx).
				Where("classroom_id = ? AND student_id = ? AND status = ?", *exam.ClassroomID, studentID, models.MemberStatusApproved).
				First(&member).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return apperror.ErrExamNotEnrolled
				}
				return err
			}
		}

		// Look up latest attempt BEFORE enforcing exam.EndTime so students whose time
		// was extended past exam.EndTime (extra_minutes > 0) can still resume after a refresh.
		nextAttemptNumber := 1
		err := tx.Where("exam_id = ? AND user_id = ?", examID, studentID).
			Order("attempt_number DESC, id DESC").
			First(&attempt).Error
		if err == nil {
			if attempt.Status == "in_progress" {
				if now.After(exam.EndTime) {
					deadline := computeAttemptDeadline(attempt, exam)
					if !now.Before(deadline) {
						return nil
					}
				}
				return nil
			}
			// Completed attempt exists: official exams allow only 1 attempt; practice exams may allow retakes.
			if models.SafeExamMode(exam.ExamMode) != models.ExamModePractice {
				return nil
			}
			if exam.MaxAttempts > 0 && attempt.AttemptNumber >= exam.MaxAttempts {
				return nil
			}
			nextAttemptNumber = attempt.AttemptNumber + 1
			attempt = models.ExamAttempt{}
		} else if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}

		if now.After(exam.EndTime) {
			return apperror.ErrExamEnded
		}

		if !confirmed {
			return apperror.ErrParticipationNotConfirmed
		}

		expectedPwd := strings.TrimSpace(exam.AccessPassword)
		if expectedPwd != "" {
			providedPwd := strings.TrimSpace(accessPassword)
			if subtle.ConstantTimeCompare([]byte(providedPwd), []byte(expectedPwd)) != 1 {
				return apperror.ErrInvalidExamPassword
			}
		}

		// Per-student dynamic variant: supports both difficulty matrix (easy/medium/hard quotas)
		// and total random pool count (dynamic_question_count), preserving reading-passage clusters.
		assignedIDsStr := ""
		matrixTotal := exam.DynamicEasyCount + exam.DynamicMediumCount + exam.DynamicHardCount
		if matrixTotal > 0 || exam.DynamicQuestionCount > 0 {
			var allQs []models.Question
			if err := tx.Select("id, difficulty, group_key, sort_order").
				Where("exam_id = ?", examID).
				Order("sort_order ASC, id ASC").
				Find(&allQs).Error; err != nil {
				return err
			}
			seed := int64(examID)*1000003 ^ int64(studentID)*9176 ^ int64(nextAttemptNumber)*31337 ^ now.UnixNano()
			rng := rand.New(rand.NewSource(seed))

			orderSelected := func(selected []models.Question) []uint {
				if len(selected) == 0 {
					return nil
				}
				// Sort canonically by sort_order, id first so cluster members stay in authored order.
				sort.Slice(selected, func(i, j int) bool {
					if selected[i].SortOrder != selected[j].SortOrder {
						return selected[i].SortOrder < selected[j].SortOrder
					}
					return selected[i].ID < selected[j].ID
				})
				if !exam.ShuffleQuestions || len(selected) == 1 {
					ids := make([]uint, len(selected))
					for i, q := range selected {
						ids[i] = q.ID
					}
					return ids
				}
				// Group siblings sharing group_key into atomic blocks before shuffling.
				blocks := make([][]models.Question, 0, len(selected))
				blockIdxByGroup := make(map[string]int)
				for _, q := range selected {
					gk := strings.TrimSpace(q.GroupKey)
					if gk == "" {
						blocks = append(blocks, []models.Question{q})
						continue
					}
					if idx, exists := blockIdxByGroup[gk]; exists {
						blocks[idx] = append(blocks[idx], q)
					} else {
						blockIdxByGroup[gk] = len(blocks)
						blocks = append(blocks, []models.Question{q})
					}
				}
				rng.Shuffle(len(blocks), func(i, j int) {
					blocks[i], blocks[j] = blocks[j], blocks[i]
				})
				ids := make([]uint, 0, len(selected))
				for _, bl := range blocks {
					for _, q := range bl {
						ids = append(ids, q.ID)
					}
				}
				return ids
			}

			if matrixTotal > 0 && len(allQs) > 0 {
				byDiff := map[string][]models.Question{
					models.DifficultyEasy:   {},
					models.DifficultyMedium: {},
					models.DifficultyHard:   {},
				}
				for _, q := range allQs {
					d := models.NormalizeDifficultyLevel(q.Difficulty)
					byDiff[d] = append(byDiff[d], q)
				}
				selectedQs := make([]models.Question, 0, matrixTotal)
				sampleBucket := func(diff string, want int) {
					if want <= 0 {
						return
					}
					pool := append([]models.Question(nil), byDiff[diff]...)
					rng.Shuffle(len(pool), func(i, j int) { pool[i], pool[j] = pool[j], pool[i] })
					if len(pool) > want {
						pool = pool[:want]
					}
					selectedQs = append(selectedQs, pool...)
				}
				sampleBucket(models.DifficultyEasy, exam.DynamicEasyCount)
				sampleBucket(models.DifficultyMedium, exam.DynamicMediumCount)
				sampleBucket(models.DifficultyHard, exam.DynamicHardCount)
				assignedIDsStr = models.FormatAssignedQuestionIDs(orderSelected(selectedQs))
			} else if exam.DynamicQuestionCount > 0 && exam.DynamicQuestionCount < len(allQs) {
				pool := append([]models.Question(nil), allQs...)
				rng.Shuffle(len(pool), func(i, j int) {
					pool[i], pool[j] = pool[j], pool[i]
				})
				assignedIDsStr = models.FormatAssignedQuestionIDs(orderSelected(pool[:exam.DynamicQuestionCount]))
			}
		}

		newAttempt := models.ExamAttempt{
			ExamID:              examID,
			UserID:              studentID,
			AttemptNumber:       nextAttemptNumber,
			AssignedQuestionIDs: assignedIDsStr,
			Status:              "in_progress",
			StartedAt:           now,
			ViolationCount:      0,
		}
		res := tx.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "exam_id"}, {Name: "user_id"}, {Name: "attempt_number"}},
			DoNothing: true,
		}).Create(&newAttempt)
		if res.Error != nil {
			// Handle concurrent duplicate in_progress from partial unique index cleanly.
			if isUniqueError(res.Error) {
				if fErr := tx.Where("exam_id = ? AND user_id = ?", examID, studentID).
					Order("attempt_number DESC, id DESC").
					First(&attempt).Error; fErr == nil {
					return nil
				}
			}
			return res.Error
		}
		if res.RowsAffected == 0 {
			if err := tx.Where("exam_id = ? AND user_id = ? AND attempt_number = ?", examID, studentID, nextAttemptNumber).First(&attempt).Error; err != nil {
				return err
			}
			return nil
		}

		attempt = newAttempt
		created = true
		return nil
	})
	if err != nil {
		return nil, nil, false, err
	}
	return &attempt, &exam, created, nil
}

func (r *gormExamRepository) FindAttemptByID(ctx context.Context, id uint) (*models.ExamAttempt, error) {
	var attempt models.ExamAttempt
	if err := r.db.WithContext(ctx).First(&attempt, id).Error; err != nil {
		return nil, err
	}
	return &attempt, nil
}

func (r *gormExamRepository) FindAttemptByExamAndUser(ctx context.Context, examID, userID uint) (*models.ExamAttempt, error) {
	var attempt models.ExamAttempt
	if err := r.db.WithContext(ctx).
		Where("exam_id = ? AND user_id = ?", examID, userID).
		Order("attempt_number DESC, id DESC").
		First(&attempt).Error; err != nil {
		return nil, err
	}
	return &attempt, nil
}

func (r *gormExamRepository) FindAttemptsByExamIDsAndUser(ctx context.Context, examIDs []uint, userID uint) (map[uint]models.ExamAttempt, error) {
	uniqueIDs := dedupUintIDs(examIDs)
	result := make(map[uint]models.ExamAttempt, len(uniqueIDs))
	if len(uniqueIDs) == 0 {
		return result, nil
	}
	var attempts []models.ExamAttempt
	if err := r.db.WithContext(ctx).
		Where("user_id = ? AND exam_id IN ?", userID, uniqueIDs).
		Order("attempt_number ASC, id ASC").
		Find(&attempts).Error; err != nil {
		return nil, err
	}
	for _, a := range attempts {
		result[a.ExamID] = a
	}
	return result, nil
}

func (r *gormExamRepository) FindInProgressAttemptDeadlines(ctx context.Context) ([]InProgressAttemptDeadlineRow, error) {
	var rows []InProgressAttemptDeadlineRow
	err := r.db.WithContext(ctx).
		Table("exam_attempts").
		Select("exam_attempts.id, exam_attempts.exam_id, exam_attempts.started_at, exam_attempts.extra_minutes, exams.duration AS exam_duration, exams.end_time AS exam_end_time").
		Joins("JOIN exams ON exams.id = exam_attempts.exam_id").
		Where("exam_attempts.status = ? AND exams.deleted_at IS NULL", "in_progress").
		Order("exam_attempts.started_at ASC, exam_attempts.id ASC").
		Scan(&rows).Error
	return rows, err
}

func (r *gormExamRepository) FindInProgressAttemptsByUserID(ctx context.Context, userID uint) ([]models.ExamAttempt, error) {
	var attempts []models.ExamAttempt
	err := r.db.WithContext(ctx).
		Where("user_id = ? AND status = ?", userID, "in_progress").
		Preload("Exam").
		Find(&attempts).Error
	return attempts, err
}

func (r *gormExamRepository) ListAttemptsByExamID(ctx context.Context, examID uint) ([]models.ExamAttempt, error) {
	var attempts []models.ExamAttempt
	err := r.db.WithContext(ctx).
		Where("exam_id = ?", examID).
		Preload("User", func(db *gorm.DB) *gorm.DB { return db.Unscoped() }).
		Order("started_at DESC").
		Find(&attempts).Error
	return attempts, err
}

func (r *gormExamRepository) ListAttemptsByUserIDPaginated(ctx context.Context, userID uint, page, pageSize int) ([]models.ExamAttempt, int64, error) {
	if page < 1 {
		page = 1
	}
	if pageSize < 1 {
		pageSize = 20
	}
	offset := (page - 1) * pageSize

	var total int64
	if err := r.db.WithContext(ctx).Raw(`
		SELECT COUNT(*)
		FROM exam_attempts
		WHERE user_id = ?
	`, userID).Scan(&total).Error; err != nil {
		return nil, 0, err
	}

	attempts := make([]models.ExamAttempt, 0)
	if err := r.db.WithContext(ctx).Raw(`
		SELECT id, exam_id, user_id, status, score, teacher_note,
		       violation_count, extra_minutes, correct_count, wrong_count,
		       started_at, last_saved_at, submitted_at
		FROM exam_attempts
		WHERE user_id = ?
		ORDER BY started_at DESC, id DESC
		LIMIT ? OFFSET ?
	`, userID, pageSize, offset).Scan(&attempts).Error; err != nil {
		return nil, 0, err
	}

	if len(attempts) > 0 {
		examIDs := make([]uint, 0, len(attempts))
		for _, a := range attempts {
			examIDs = append(examIDs, a.ExamID)
		}
		uniqueExamIDs := dedupUintIDs(examIDs)
		if len(uniqueExamIDs) > 0 {
			inClause, inArgs := sqlInPlaceholders(uniqueExamIDs)
			var exams []models.Exam
			if err := r.db.WithContext(ctx).Raw(`
				SELECT id, teacher_id, classroom_id, exam_code, title, description,
				       duration, start_time, end_time, published_at, status,
				       exam_mode, max_attempts, shuffle_questions, shuffle_options, partial_credit,
				       dynamic_question_count, dynamic_easy_count, dynamic_medium_count, dynamic_hard_count,
				       is_shared, access_password,
				       created_at, updated_at, deleted_at
				FROM exams
				WHERE id IN `+inClause, inArgs...).Scan(&exams).Error; err != nil {
				return nil, 0, err
			}
			examMap := make(map[uint]models.Exam, len(exams))
			for i := range exams {
				exams[i].SyncPasswordFlags()
				examMap[exams[i].ID] = exams[i]
			}
			for i := range attempts {
				if ex, ok := examMap[attempts[i].ExamID]; ok {
					attempts[i].Exam = ex
				}
			}
		}
	}

	return attempts, total, nil
}

func (r *gormExamRepository) CountAttemptsByExamID(ctx context.Context, examID uint) (int64, error) {
	var count int64
	err := r.db.WithContext(ctx).Model(&models.ExamAttempt{}).Where("exam_id = ?", examID).Count(&count).Error
	return count, err
}

func (r *gormExamRepository) CountAttemptsByExamIDs(ctx context.Context, examIDs []uint) (map[uint]int64, error) {
	uniqueIDs := dedupUintIDs(examIDs)
	counts := make(map[uint]int64, len(uniqueIDs))
	if len(uniqueIDs) == 0 {
		return counts, nil
	}
	var rows []struct {
		ExamID uint
		Count  int64
	}
	err := r.db.WithContext(ctx).Model(&models.ExamAttempt{}).
		Select("exam_id, COUNT(*) AS count").
		Where("exam_id IN ?", uniqueIDs).
		Group("exam_id").
		Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		counts[row.ExamID] = row.Count
	}
	return counts, nil
}

func (r *gormExamRepository) CountAttemptsByUserIDsForTeacher(ctx context.Context, userIDs []uint, teacherID uint) (map[uint]int, error) {
	uniqueIDs := dedupUintIDs(userIDs)
	counts := make(map[uint]int, len(uniqueIDs))
	if len(uniqueIDs) == 0 {
		return counts, nil
	}
	var rows []struct {
		UserID uint
		Count  int
	}
	err := r.db.WithContext(ctx).
		Table("exam_attempts").
		Select("exam_attempts.user_id, COUNT(*) AS count").
		Joins("JOIN exams ON exams.id = exam_attempts.exam_id").
		Where("exam_attempts.user_id IN ? AND exams.teacher_id = ? AND exams.deleted_at IS NULL", uniqueIDs, teacherID).
		Group("exam_attempts.user_id").
		Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		counts[row.UserID] = row.Count
	}
	return counts, nil
}

func (r *gormExamRepository) UpdateAttemptScoreAtomic(
	ctx context.Context,
	teacherID, attemptID uint,
	score float64,
	teacherNote string,
) (*models.ExamAttempt, string, error) {
	var (
		updated   models.ExamAttempt
		examTitle string
	)
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var existing models.ExamAttempt
		if err := lockForUpdate(tx).First(&existing, attemptID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrAttemptNotFound
			}
			return err
		}

		var exam models.Exam
		if err := tx.First(&exam, existing.ExamID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrPermissionDenied
			}
			return err
		}
		if exam.TeacherID != teacherID {
			return apperror.ErrPermissionDenied
		}
		if existing.Status != "completed" {
			return apperror.ErrAttemptNotCompleted
		}

		var maxPoints float64
		if err := tx.Model(&models.Question{}).
			Where("exam_id = ?", existing.ExamID).
			Select("COALESCE(SUM(points), 0)").
			Scan(&maxPoints).Error; err != nil {
			return err
		}
		if score > maxPoints+1e-6 {
			return apperror.ErrScoreExceedsMaxPoints.WithArgs(maxPoints)
		}

		oldScore := existing.Score
		res := tx.Model(&models.ExamAttempt{}).
			Where("id = ? AND status = ?", attemptID, "completed").
			Updates(map[string]interface{}{
				"score":        score,
				"teacher_note": teacherNote,
			})
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return apperror.ErrAttemptNotCompleted
		}

		if err := tx.Create(&models.AuditLog{
			ActorID:   teacherID,
			Action:    "UPDATE_SCORE",
			TargetID:  attemptID,
			Details:   fmt.Sprintf("Changed score from %.2f to %.2f. Note: %s", oldScore, score, teacherNote),
			CreatedAt: time.Now(),
		}).Error; err != nil {
			return err
		}

		examTitle = exam.Title
		return tx.First(&updated, attemptID).Error
	})
	if err != nil {
		return nil, "", err
	}
	return &updated, examTitle, nil
}

func (r *gormExamRepository) ResetAttemptAtomic(ctx context.Context, teacherID, attemptID uint) (uint, string, string, error) {
	var (
		studentID uint
		examCode  string
		examTitle string
	)
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var attempt models.ExamAttempt
		if err := lockForUpdate(tx).First(&attempt, attemptID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrAttemptNotFound
			}
			return err
		}

		var exam models.Exam
		if err := tx.First(&exam, attempt.ExamID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrPermissionDenied
			}
			return err
		}
		if exam.TeacherID != teacherID {
			return apperror.ErrPermissionDenied
		}

		now := time.Now()
		if now.After(exam.EndTime) {
			return apperror.ErrExamEndedResetForbidden
		}
		if attempt.Status == "in_progress" {
			deadline := computeAttemptDeadline(attempt, exam)
			if now.Before(deadline.Add(5 * time.Second)) {
				return apperror.ErrAttemptInProgressResetForbidden
			}
		}

		if err := tx.Where("submission_id = ?", attemptID).Delete(&models.Appeal{}).Error; err != nil {
			return err
		}
		if err := tx.Where("attempt_id = ?", attemptID).Delete(&models.AttemptAnswer{}).Error; err != nil {
			return err
		}
		res := tx.Delete(&models.ExamAttempt{}, attemptID)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return apperror.ErrAttemptNotFound
		}

		if err := tx.Create(&models.AuditLog{
			ActorID:   teacherID,
			Action:    "RESET_ATTEMPT",
			TargetID:  attemptID,
			Details:   fmt.Sprintf("Reset attempt for student ID %d on exam %s", attempt.UserID, exam.ExamCode),
			CreatedAt: time.Now(),
		}).Error; err != nil {
			return err
		}

		studentID = attempt.UserID
		examCode = exam.ExamCode
		examTitle = exam.Title
		return nil
	})
	if err != nil {
		return 0, "", "", err
	}
	return studentID, examCode, examTitle, nil
}

func (r *gormExamRepository) SaveAnswersAtomic(
	ctx context.Context,
	attemptID, studentID uint,
	answers []models.AttemptAnswer,
	gracePeriod time.Duration,
) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		now := time.Now()

		// Conditional update first: acquires row lock (PostgreSQL) / write lock (SQLite)
		// and ensures only an in_progress attempt owned by studentID can be saved.
		// Never uses tx.Save(attempt) so status, score, and violation_count cannot be clobbered.
		res := tx.Model(&models.ExamAttempt{}).
			Where("id = ? AND user_id = ? AND status = ?", attemptID, studentID, "in_progress").
			Update("last_saved_at", now)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			var existing models.ExamAttempt
			if err := tx.First(&existing, attemptID).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return apperror.ErrAttemptNotFound
				}
				return err
			}
			if existing.UserID != studentID {
				return apperror.ErrAttemptNotFound
			}
			return apperror.ErrExamAlreadySubmitted
		}

		var attempt models.ExamAttempt
		if err := tx.First(&attempt, attemptID).Error; err != nil {
			return err
		}

		var exam models.Exam
		if err := tx.First(&exam, attempt.ExamID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}

		deadline := computeAttemptDeadline(attempt, exam)
		if now.After(deadline.Add(gracePeriod)) {
			// Roll back last_saved_at and signal caller to auto-submit.
			return ErrSaveWindowClosed
		}

		if len(answers) == 0 {
			return apperror.ErrNoAnswersProvided
		}

		var examQuestions []struct {
			ID           uint
			QuestionType string
		}
		if err := tx.Model(&models.Question{}).
			Select("id, question_type").
			Where("exam_id = ?", attempt.ExamID).
			Scan(&examQuestions).Error; err != nil {
			return err
		}
		qTypeMap := make(map[uint]string, len(examQuestions))
		for _, q := range examQuestions {
			qTypeMap[q.ID] = models.SafeQuestionType(q.QuestionType)
		}

		rows := make([]models.AttemptAnswer, len(answers))
		for i := range answers {
			qType, ok := qTypeMap[answers[i].QuestionID]
			if !ok {
				return apperror.ErrQuestionNotInExam
			}
			var normalizedChoice *string
			if answers[i].ChosenOption != nil {
				canon, valid := models.NormalizeAnswerInput(qType, *answers[i].ChosenOption)
				if !valid {
					return apperror.ErrInvalidChosenOption
				}
				normalizedChoice = &canon
			}
			rows[i] = models.AttemptAnswer{
				AttemptID:    attemptID,
				QuestionID:   answers[i].QuestionID,
				ChosenOption: normalizedChoice,
				UpdatedAt:    now,
			}
		}

		return tx.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "attempt_id"}, {Name: "question_id"}},
			DoUpdates: clause.AssignmentColumns([]string{"chosen_option", "updated_at"}),
		}).Create(&rows).Error
	})
}

func (r *gormExamRepository) RecordViolationAtomic(
	ctx context.Context,
	attemptID, studentID uint,
	maxViolations int,
	reason string,
) (*models.ExamAttempt, bool, error) {
	var (
		attempt       models.ExamAttempt
		autoSubmitted bool
	)

	cleanReason := strings.TrimSpace(reason)
	if cleanReason == "" {
		cleanReason = "unknown"
	}
	if runes := []rune(cleanReason); len(runes) > 120 {
		cleanReason = string(runes[:120])
	}

	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Atomic in-DB increment gated on status='in_progress' prevents lost updates
		// and prevents reopening an already-submitted attempt.
		res := tx.Model(&models.ExamAttempt{}).
			Where("id = ? AND user_id = ? AND status = ?", attemptID, studentID, "in_progress").
			Update("violation_count", gorm.Expr("violation_count + 1"))
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			var existing models.ExamAttempt
			if err := tx.First(&existing, attemptID).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return apperror.ErrAttemptNotFound
				}
				return err
			}
			if existing.UserID != studentID {
				return apperror.ErrAttemptNotFound
			}
			return apperror.ErrExamAlreadySubmitted
		}

		if err := tx.First(&attempt, attemptID).Error; err != nil {
			return err
		}

		now := time.Now()
		if err := tx.Create(&models.AuditLog{
			ActorID:   studentID,
			Action:    "EXAM_VIOLATION",
			TargetID:  attemptID,
			Details:   fmt.Sprintf("Vi phạm phòng thi lần %d/%d (lý do: %s)", attempt.ViolationCount, maxViolations, cleanReason),
			CreatedAt: now,
		}).Error; err != nil {
			return err
		}

		if attempt.ViolationCount >= maxViolations {
			if err := gradeClaimedAttemptInTx(tx, &attempt, now); err != nil {
				return err
			}
			if err := tx.Create(&models.AuditLog{
				ActorID:   studentID,
				Action:    "CHEATING_VIOLATION_AUTO_SUBMIT",
				TargetID:  attemptID,
				Details:   fmt.Sprintf("Tự động thu bài attempt #%d do vi phạm quy chế phòng thi %d lần (lý do cuối: %s)", attemptID, attempt.ViolationCount, cleanReason),
				CreatedAt: now,
			}).Error; err != nil {
				return err
			}
			autoSubmitted = true
		}

		return nil
	})
	if err != nil {
		return nil, false, err
	}
	return &attempt, autoSubmitted, nil
}

func (r *gormExamRepository) SubmitAttemptAtomic(
	ctx context.Context,
	attemptID, studentID uint,
	answers []models.AttemptAnswer,
	gracePeriod time.Duration,
) (*SubmitAttemptOutcome, error) {
	var (
		attempt               models.ExamAttempt
		exam                  models.Exam
		submittedAfterGrace   bool
		unappliedAnswersCount int
	)

	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Claim the in_progress -> completed transition atomically first so concurrent
		// SubmitExam / AutoSubmit / SaveAnswers cannot interleave.
		res := tx.Model(&models.ExamAttempt{}).
			Where("id = ? AND user_id = ? AND status = ?", attemptID, studentID, "in_progress").
			Update("status", "completed")
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			var existing models.ExamAttempt
			if err := tx.First(&existing, attemptID).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return apperror.ErrAttemptNotFound
				}
				return err
			}
			if existing.UserID != studentID {
				return apperror.ErrAttemptNotFound
			}
			return apperror.ErrExamAlreadySubmitted
		}

		if err := tx.First(&attempt, attemptID).Error; err != nil {
			return err
		}
		if err := tx.First(&exam, attempt.ExamID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}

		now := time.Now()
		deadline := computeAttemptDeadline(attempt, exam)
		isExpired := now.After(deadline.Add(gracePeriod))
		submittedAfterGrace = isExpired

		if len(answers) > 0 {
			var examQuestions []struct {
				ID           uint
				QuestionType string
			}
			if err := tx.Model(&models.Question{}).
				Select("id, question_type").
				Where("exam_id = ?", attempt.ExamID).
				Scan(&examQuestions).Error; err != nil {
				return err
			}
			qTypeMap := make(map[uint]string, len(examQuestions))
			for _, q := range examQuestions {
				qTypeMap[q.ID] = models.SafeQuestionType(q.QuestionType)
			}

			if !isExpired {
				var validRows []models.AttemptAnswer
				for _, a := range answers {
					qType, ok := qTypeMap[a.QuestionID]
					if !ok {
						continue
					}
					var normalizedChoice *string
					if a.ChosenOption != nil {
						canon, valid := models.NormalizeAnswerInput(qType, *a.ChosenOption)
						if !valid {
							return apperror.ErrInvalidChosenOption
						}
						normalizedChoice = &canon
					}
					validRows = append(validRows, models.AttemptAnswer{
						AttemptID:    attemptID,
						QuestionID:   a.QuestionID,
						ChosenOption: normalizedChoice,
						UpdatedAt:    now,
					})
				}
				if len(validRows) > 0 {
					if err := tx.Clauses(clause.OnConflict{
						Columns:   []clause.Column{{Name: "attempt_id"}, {Name: "question_id"}},
						DoUpdates: clause.AssignmentColumns([]string{"chosen_option", "updated_at"}),
					}).Create(&validRows).Error; err != nil {
						return err
					}
				}
			} else {
				var existingSaved []models.AttemptAnswer
				if err := tx.Where("attempt_id = ?", attemptID).Find(&existingSaved).Error; err != nil {
					return err
				}
				savedChoiceByQ := make(map[uint]string, len(existingSaved))
				for _, sa := range existingSaved {
					if sa.ChosenOption != nil {
						qType := qTypeMap[sa.QuestionID]
						if canon, ok := models.NormalizeOptionSelection(qType, *sa.ChosenOption); ok {
							savedChoiceByQ[sa.QuestionID] = canon
						} else {
							savedChoiceByQ[sa.QuestionID] = strings.ToUpper(strings.TrimSpace(*sa.ChosenOption))
						}
					}
				}
				for _, a := range answers {
					qType, ok := qTypeMap[a.QuestionID]
					if !ok {
						continue
					}
					incoming := ""
					if a.ChosenOption != nil {
						if canon, valid := models.NormalizeAnswerInput(qType, *a.ChosenOption); valid {
							incoming = canon
						} else {
							incoming = strings.TrimSpace(*a.ChosenOption)
						}
					}
					if savedChoiceByQ[a.QuestionID] != incoming {
						unappliedAnswersCount++
					}
				}
			}
		}

		return gradeClaimedAttemptInTx(tx, &attempt, now)
	})
	if err != nil {
		return nil, err
	}
	return &SubmitAttemptOutcome{
		Attempt:               &attempt,
		Exam:                  &exam,
		SubmittedAfterGrace:   submittedAfterGrace,
		UnappliedAnswersCount: unappliedAnswersCount,
	}, nil
}

func (r *gormExamRepository) GradeAttemptAtomic(ctx context.Context, attemptID uint) (*models.ExamAttempt, bool, error) {
	var (
		attempt models.ExamAttempt
		graded  bool
	)

	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		res := tx.Model(&models.ExamAttempt{}).
			Where("id = ? AND status = ?", attemptID, "in_progress").
			Update("status", "completed")
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			if err := tx.First(&attempt, attemptID).Error; err != nil {
				return err
			}
			return nil
		}

		if err := tx.First(&attempt, attemptID).Error; err != nil {
			return err
		}
		if err := gradeClaimedAttemptInTx(tx, &attempt, time.Now()); err != nil {
			return err
		}
		graded = true
		return nil
	})
	if err != nil {
		return nil, false, err
	}
	return &attempt, graded, nil
}

// gradeClaimedAttemptInTx reads questions and saved answers INSIDE the active transaction,
// computes the score, updates only grading columns (never overwriting chosen_option on conflict),
// and finalizes the attempt row.
func gradeClaimedAttemptInTx(tx *gorm.DB, attempt *models.ExamAttempt, now time.Time) error {
	var exam models.Exam
	_ = tx.Select("id, partial_credit").First(&exam, attempt.ExamID).Error

	var questions []models.Question
	if err := tx.Where("exam_id = ?", attempt.ExamID).
		Order("sort_order ASC, id ASC").
		Find(&questions).Error; err != nil {
		return err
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

	var savedAnswers []models.AttemptAnswer
	if err := tx.Where("attempt_id = ?", attempt.ID).Find(&savedAnswers).Error; err != nil {
		return err
	}

	ansMap := make(map[uint]models.AttemptAnswer, len(savedAnswers))
	for _, a := range savedAnswers {
		ansMap[a.QuestionID] = a
	}

	var (
		totalScore   float64
		correctCount int
		wrongCount   int
		gradedRows   = make([]models.AttemptAnswer, 0, len(questions))
	)

	for _, q := range questions {
		userAns, hasAns := ansMap[q.ID]
		isCorrect := false
		var pts float64

		if hasAns && userAns.ChosenOption != nil {
			matched, awarded := models.ScoreQuestionAttempt(q, *userAns.ChosenOption, exam.PartialCredit)
			isCorrect = matched
			pts = awarded
			if matched {
				correctCount++
			} else {
				wrongCount++
			}
			gradedRows = append(gradedRows, models.AttemptAnswer{
				AttemptID:     attempt.ID,
				QuestionID:    q.ID,
				ChosenOption:  userAns.ChosenOption,
				IsCorrect:     isCorrect,
				PointsAwarded: pts,
				UpdatedAt:     now,
			})
		} else {
			wrongCount++
			gradedRows = append(gradedRows, models.AttemptAnswer{
				AttemptID:     attempt.ID,
				QuestionID:    q.ID,
				ChosenOption:  nil,
				IsCorrect:     false,
				PointsAwarded: 0,
				UpdatedAt:     now,
			})
		}
		totalScore += pts
	}

	if len(gradedRows) > 0 {
		// OnConflict MUST NOT include chosen_option in DoUpdates so existing saved choices
		// are never overwritten during grading.
		if err := tx.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "attempt_id"}, {Name: "question_id"}},
			DoUpdates: clause.AssignmentColumns([]string{"is_correct", "points_awarded", "updated_at"}),
		}).Create(&gradedRows).Error; err != nil {
			return err
		}
	}

	if err := tx.Model(&models.ExamAttempt{}).
		Where("id = ?", attempt.ID).
		Updates(map[string]interface{}{
			"score":         totalScore,
			"correct_count": correctCount,
			"wrong_count":   wrongCount,
			"status":        "completed",
			"submitted_at":  &now,
		}).Error; err != nil {
		return err
	}

	attempt.Score = totalScore
	attempt.CorrectCount = correctCount
	attempt.WrongCount = wrongCount
	attempt.Status = "completed"
	attempt.SubmittedAt = &now
	return nil
}

func (r *gormExamRepository) CountAnsweredByAttemptIDs(ctx context.Context, attemptIDs []uint) (map[uint]int, error) {
	uniqueIDs := dedupUintIDs(attemptIDs)
	result := make(map[uint]int, len(uniqueIDs))
	if len(uniqueIDs) == 0 {
		return result, nil
	}
	var rows []struct {
		AttemptID uint
		Cnt       int
	}
	err := r.db.WithContext(ctx).
		Table("attempt_answers").
		Select("attempt_id, COUNT(*) AS cnt").
		Where("attempt_id IN ? AND chosen_option IS NOT NULL AND TRIM(chosen_option) <> ''", uniqueIDs).
		Group("attempt_id").
		Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		result[row.AttemptID] = row.Cnt
	}
	return result, nil
}

func (r *gormExamRepository) HasActiveExtendedAttempt(ctx context.Context, examID uint, now time.Time) (bool, error) {
	var rows []struct {
		StartedAt    time.Time
		ExtraMinutes int
		ExamDuration int
		ExamEndTime  time.Time
	}
	if err := r.db.WithContext(ctx).Raw(`
		SELECT ea.started_at, ea.extra_minutes, e.duration AS exam_duration, e.end_time AS exam_end_time
		FROM exam_attempts ea
		INNER JOIN exams e ON e.id = ea.exam_id
		WHERE ea.exam_id = ? AND ea.status = 'in_progress' AND ea.extra_minutes > 0 AND e.deleted_at IS NULL
	`, examID).Scan(&rows).Error; err != nil {
		return false, err
	}
	for _, row := range rows {
		deadline := models.AttemptDeadlineWithExtra(row.StartedAt, row.ExamDuration, row.ExtraMinutes, row.ExamEndTime)
		if now.Before(deadline) {
			return true, nil
		}
	}
	return false, nil
}

func (r *gormExamRepository) ExtendAttemptTimeAtomic(ctx context.Context, teacherID, attemptID uint, extraMinutes int, reason string) (*models.ExamAttempt, *models.Exam, error) {
	const maxTotalExtraMinutes = 180
	var (
		attempt models.ExamAttempt
		exam    models.Exam
	)
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockForUpdate(tx).First(&attempt, attemptID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrAttemptNotFound
			}
			return err
		}
		if err := tx.First(&exam, attempt.ExamID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		if exam.TeacherID != teacherID {
			return apperror.ErrPermissionDenied
		}
		if attempt.Status != "in_progress" {
			return apperror.ErrExamAlreadySubmitted
		}
		now := time.Now()
		currentDeadline := computeAttemptDeadline(attempt, exam)
		// Reject resurrecting an expired attempt or extending after exam.EndTime once answers were already exposed.
		if now.After(currentDeadline.Add(5*time.Second)) || (now.After(exam.EndTime) && attempt.ExtraMinutes == 0) {
			return apperror.ErrAttemptExpiredExtendForbidden
		}
		newTotal := attempt.ExtraMinutes + extraMinutes
		if newTotal > maxTotalExtraMinutes {
			return apperror.ErrExtraMinutesLimitExceeded
		}
		if err := tx.Model(&models.ExamAttempt{}).
			Where("id = ? AND status = ?", attemptID, "in_progress").
			Update("extra_minutes", newTotal).Error; err != nil {
			return err
		}
		attempt.ExtraMinutes = newTotal

		details := fmt.Sprintf("Gia hạn thêm +%d phút (tổng +%d phút) cho lượt thi #%d của đề %s", extraMinutes, newTotal, attempt.ID, exam.ExamCode)
		if trimmed := strings.TrimSpace(reason); trimmed != "" {
			details += " — Lý do: " + trimmed
		}
		if err := tx.Create(&models.AuditLog{
			ActorID:   teacherID,
			Action:    "EXTEND_ATTEMPT_TIME",
			TargetID:  attempt.ID,
			Details:   details,
			CreatedAt: time.Now(),
		}).Error; err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		return nil, nil, err
	}
	return &attempt, &exam, nil
}

func (r *gormExamRepository) ForceSubmitAttemptAtomic(ctx context.Context, teacherID, attemptID uint, reason string) (*models.ExamAttempt, *models.Exam, error) {
	var (
		attempt models.ExamAttempt
		exam    models.Exam
	)
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockForUpdate(tx).First(&attempt, attemptID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrAttemptNotFound
			}
			return err
		}
		if err := tx.First(&exam, attempt.ExamID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		if exam.TeacherID != teacherID {
			return apperror.ErrPermissionDenied
		}
		if attempt.Status != "in_progress" {
			return apperror.ErrExamAlreadySubmitted
		}

		res := tx.Model(&models.ExamAttempt{}).
			Where("id = ? AND status = ?", attemptID, "in_progress").
			Update("status", "completed")
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return apperror.ErrExamAlreadySubmitted
		}

		now := time.Now()
		if err := gradeClaimedAttemptInTx(tx, &attempt, now); err != nil {
			return err
		}

		noteTag := "[Giảng viên buộc thu bài]"
		if trimmed := strings.TrimSpace(reason); trimmed != "" {
			noteTag = fmt.Sprintf("[Giảng viên buộc thu bài: %s]", trimmed)
		}
		newNote := noteTag
		if strings.TrimSpace(attempt.TeacherNote) != "" {
			newNote = strings.TrimSpace(attempt.TeacherNote) + " | " + noteTag
		}
		if err := tx.Model(&models.ExamAttempt{}).
			Where("id = ?", attempt.ID).
			Update("teacher_note", newNote).Error; err != nil {
			return err
		}
		attempt.TeacherNote = newNote

		details := fmt.Sprintf("Giảng viên buộc thu bài lượt thi #%d của đề %s (Điểm: %.2f, Đúng: %d, Sai: %d)", attempt.ID, exam.ExamCode, attempt.Score, attempt.CorrectCount, attempt.WrongCount)
		if trimmed := strings.TrimSpace(reason); trimmed != "" {
			details += " — Lý do: " + trimmed
		}
		if err := tx.Create(&models.AuditLog{
			ActorID:   teacherID,
			Action:    "FORCE_SUBMIT_ATTEMPT",
			TargetID:  attempt.ID,
			Details:   details,
			CreatedAt: now,
		}).Error; err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		return nil, nil, err
	}
	return &attempt, &exam, nil
}

func (r *gormExamRepository) GetAttemptAnswers(ctx context.Context, attemptID uint) ([]models.AttemptAnswer, error) {
	var answers []models.AttemptAnswer
	err := r.db.WithContext(ctx).Where("attempt_id = ?", attemptID).Find(&answers).Error
	return answers, err
}

func (r *gormExamRepository) GetCompletedAttemptAnswersByExamID(ctx context.Context, examID uint) ([]models.AttemptAnswer, error) {
	var rows []models.AttemptAnswer
	err := r.db.WithContext(ctx).
		Table("attempt_answers").
		Select("attempt_answers.*").
		Joins("JOIN exam_attempts ON exam_attempts.id = attempt_answers.attempt_id").
		Where("exam_attempts.exam_id = ? AND exam_attempts.status = ?", examID, "completed").
		Find(&rows).Error
	return rows, err
}

func (r *gormExamRepository) CreateAuditLog(ctx context.Context, log *models.AuditLog) error {
	return r.db.WithContext(ctx).Create(log).Error
}

const auditLogTeacherScopeWhere = `
		audit_logs.actor_id = ?
		OR (
			audit_logs.action IN ('STUDENT_SUBMIT_EXAM', 'EXAM_VIOLATION', 'CHEATING_VIOLATION_AUTO_SUBMIT')
			AND EXISTS (
				SELECT 1 FROM exam_attempts ea
				INNER JOIN exams e ON e.id = ea.exam_id
				WHERE ea.id = audit_logs.target_id AND e.teacher_id = ?
			)
		)
	`

func (r *gormExamRepository) hydrateAuditLogActors(ctx context.Context, logs []models.AuditLog) error {
	if len(logs) == 0 {
		return nil
	}
	actorIDs := make([]uint, 0, len(logs))
	for _, l := range logs {
		actorIDs = append(actorIDs, l.ActorID)
	}
	uniqueActorIDs := dedupUintIDs(actorIDs)
	if len(uniqueActorIDs) == 0 {
		return nil
	}
	inClause, inArgs := sqlInPlaceholders(uniqueActorIDs)
	var actors []models.User
	if err := r.db.WithContext(ctx).Raw(`
		SELECT id, email, full_name, role, avatar_url, department, student_code
		FROM users
		WHERE id IN `+inClause, inArgs...).Scan(&actors).Error; err != nil {
		return err
	}
	actorMap := make(map[uint]models.User, len(actors))
	for _, a := range actors {
		actorMap[a.ID] = a
	}
	for i := range logs {
		if actor, ok := actorMap[logs[i].ActorID]; ok {
			logs[i].Actor = actor
		}
	}
	return nil
}

func (r *gormExamRepository) ListAuditLogsByTeacher(ctx context.Context, teacherID uint, page, pageSize int) ([]models.AuditLog, int64, error) {
	if page < 1 {
		page = 1
	}
	if pageSize < 1 {
		pageSize = 20
	}
	offset := (page - 1) * pageSize

	var total int64
	if err := r.db.WithContext(ctx).Raw(`
		SELECT COUNT(*)
		FROM audit_logs
		WHERE `+auditLogTeacherScopeWhere, teacherID, teacherID).Scan(&total).Error; err != nil {
		return nil, 0, err
	}

	logs := make([]models.AuditLog, 0)
	if err := r.db.WithContext(ctx).Raw(`
		SELECT id, actor_id, action, target_id, details, created_at
		FROM audit_logs
		WHERE `+auditLogTeacherScopeWhere+`
		ORDER BY created_at DESC, id DESC
		LIMIT ? OFFSET ?
	`, teacherID, teacherID, pageSize, offset).Scan(&logs).Error; err != nil {
		return nil, 0, err
	}

	if err := r.hydrateAuditLogActors(ctx, logs); err != nil {
		return nil, 0, err
	}

	return logs, total, nil
}

func (r *gormExamRepository) ListAuditLogsByTeacherCursor(ctx context.Context, teacherID uint, cursorTime *time.Time, cursorID uint, limit int) ([]models.AuditLog, bool, int64, error) {
	if limit < 1 {
		limit = 20
	}

	var total int64
	if err := r.db.WithContext(ctx).Raw(`
		SELECT COUNT(*)
		FROM audit_logs
		WHERE `+auditLogTeacherScopeWhere, teacherID, teacherID).Scan(&total).Error; err != nil {
		return nil, false, 0, err
	}

	logs := make([]models.AuditLog, 0, limit+1)
	var err error
	if cursorTime != nil && cursorID > 0 {
		err = r.db.WithContext(ctx).Raw(`
			SELECT id, actor_id, action, target_id, details, created_at
			FROM audit_logs
			WHERE (`+auditLogTeacherScopeWhere+`)
			  AND (created_at < ? OR (created_at = ? AND id < ?))
			ORDER BY created_at DESC, id DESC
			LIMIT ?
		`, teacherID, teacherID, *cursorTime, *cursorTime, cursorID, limit+1).Scan(&logs).Error
	} else {
		err = r.db.WithContext(ctx).Raw(`
			SELECT id, actor_id, action, target_id, details, created_at
			FROM audit_logs
			WHERE `+auditLogTeacherScopeWhere+`
			ORDER BY created_at DESC, id DESC
			LIMIT ?
		`, teacherID, teacherID, limit+1).Scan(&logs).Error
	}
	if err != nil {
		return nil, false, 0, err
	}

	hasMore := len(logs) > limit
	if hasMore {
		logs = logs[:limit]
	}

	if err := r.hydrateAuditLogActors(ctx, logs); err != nil {
		return nil, false, 0, err
	}

	return logs, hasMore, total, nil
}
