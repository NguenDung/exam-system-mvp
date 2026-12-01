package repository

import (
	"strings"
	"time"

	"exam-system-mvp/dto"
	"exam-system-mvp/models"

	"gorm.io/gorm"
)

type ExamAppealsFilter struct {
	ExamID    uint
	TeacherID uint
	Status    string
	Query     string
	Page      int
	PageSize  int
}

type StudentHistoryFilter struct {
	StudentID uint
	Search    string
	Status    string
	Page      int
	PageSize  int
}

type AppealRepository interface {
	CreateAppeal(appeal *models.Appeal) error
	FindAppealByID(id uint) (*models.Appeal, error)
	FindAppealBySubmissionAndStudent(submissionID, studentID uint) (*models.Appeal, error)
	FindPendingAppealBySubmissionAndStudent(submissionID, studentID uint) (*models.Appeal, error)
	UpdateAppeal(appeal *models.Appeal) error
	ListAppealsByExam(filter ExamAppealsFilter) ([]models.Appeal, int64, error)
	ListTeacherAppealsByExam(filter ExamAppealsFilter) ([]dto.TeacherAppealItem, int64, error)
	GetTeacherAppealDetail(appealID, teacherID uint) (*dto.TeacherAppealDetailResponse, error)
	GetStudentHistory(filter StudentHistoryFilter) ([]dto.StudentHistoryItem, int64, error)
	GetSubmissionDetail(submissionID, studentID uint) (*models.ExamAttempt, *models.Exam, []dto.StudentHistoryAnswerDetail, []models.Appeal, float64, error)
}

type gormAppealRepository struct {
	db *gorm.DB
}

func NewAppealRepository(db *gorm.DB) AppealRepository {
	return &gormAppealRepository{db: db}
}

func (r *gormAppealRepository) CreateAppeal(appeal *models.Appeal) error {
	return r.db.Create(appeal).Error
}

func (r *gormAppealRepository) FindAppealByID(id uint) (*models.Appeal, error) {
	var appeal models.Appeal
	if err := r.db.Preload("Student").Preload("Exam").First(&appeal, id).Error; err != nil {
		return nil, err
	}
	return &appeal, nil
}

func (r *gormAppealRepository) FindAppealBySubmissionAndStudent(submissionID, studentID uint) (*models.Appeal, error) {
	var appeal models.Appeal
	if err := r.db.Where("submission_id = ? AND student_id = ?", submissionID, studentID).First(&appeal).Error; err != nil {
		return nil, err
	}
	return &appeal, nil
}

func (r *gormAppealRepository) FindPendingAppealBySubmissionAndStudent(submissionID, studentID uint) (*models.Appeal, error) {
	var appeal models.Appeal
	if err := r.db.Where("submission_id = ? AND student_id = ? AND status = ?", submissionID, studentID, models.AppealStatusPending).First(&appeal).Error; err != nil {
		return nil, err
	}
	return &appeal, nil
}

func (r *gormAppealRepository) UpdateAppeal(appeal *models.Appeal) error {
	return r.db.Save(appeal).Error
}

func (r *gormAppealRepository) ListAppealsByExam(filter ExamAppealsFilter) ([]models.Appeal, int64, error) {
	db := r.db.Model(&models.Appeal{}).
		Joins("JOIN users u ON u.id = appeals.student_id").
		Where("appeals.exam_id = ? AND appeals.teacher_id = ?", filter.ExamID, filter.TeacherID)

	if filter.Status != "" {
		db = db.Where("appeals.status = ?", filter.Status)
	}
	if filter.Query != "" {
		term := "%" + filter.Query + "%"
		db = db.Where("LOWER(appeals.title) LIKE ? OR LOWER(u.full_name) LIKE ? OR LOWER(u.email) LIKE ?", term, term, term)
	}

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	var appeals []models.Appeal
	err := db.Preload("Student").Preload("Submission").
		Order("appeals.created_at DESC").
		Offset((filter.Page - 1) * filter.PageSize).
		Limit(filter.PageSize).
		Find(&appeals).Error
	return appeals, total, err
}

func (r *gormAppealRepository) ListTeacherAppealsByExam(filter ExamAppealsFilter) ([]dto.TeacherAppealItem, int64, error) {
	var exam models.Exam
	if err := r.db.Where("id = ? AND teacher_id = ?", filter.ExamID, filter.TeacherID).First(&exam).Error; err != nil {
		return nil, 0, err
	}

	db := r.db.Table("appeals ap").
		Joins("JOIN users u ON u.id = ap.student_id").
		Where("ap.exam_id = ? AND ap.teacher_id = ?", filter.ExamID, filter.TeacherID)

	if filter.Status != "" {
		db = db.Where("ap.status = ?", filter.Status)
	}
	if filter.Query != "" {
		like := "%" + strings.ToLower(filter.Query) + "%"
		db = db.Where("(LOWER(u.full_name) LIKE ? OR LOWER(ap.title) LIKE ? OR LOWER(ap.content) LIKE ?)", like, like, like)
	}

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	items := make([]dto.TeacherAppealItem, 0)
	err := db.Select(`
		ap.id, ap.submission_id, ap.student_id, u.full_name AS student_name,
		u.email AS student_email, e.title AS exam_title, ap.title, ap.content,
		ap.status, ap.created_at, ea.score
	`).
		Joins("JOIN exams e ON e.id = ap.exam_id").
		Joins("JOIN exam_attempts ea ON ea.id = ap.submission_id").
		Order("ap.created_at DESC, ap.id DESC").
		Offset((filter.Page - 1) * filter.PageSize).
		Limit(filter.PageSize).
		Scan(&items).Error
	if err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

func (r *gormAppealRepository) GetTeacherAppealDetail(appealID, teacherID uint) (*dto.TeacherAppealDetailResponse, error) {
	var appeal models.Appeal
	if err := r.db.Where(`
		id = ? AND teacher_id = ?
		AND EXISTS (SELECT 1 FROM exams e WHERE e.id = appeals.exam_id AND e.teacher_id = ?)
	`, appealID, teacherID, teacherID).First(&appeal).Error; err != nil {
		return nil, err
	}

	var student models.User
	if err := r.db.Select("id, full_name, email").First(&student, appeal.StudentID).Error; err != nil {
		return nil, err
	}

	var exam models.Exam
	if err := r.db.First(&exam, appeal.ExamID).Error; err != nil {
		return nil, err
	}

	var attempt models.ExamAttempt
	if err := r.db.Where("id = ? AND exam_id = ? AND user_id = ?", appeal.SubmissionID, appeal.ExamID, appeal.StudentID).
		First(&attempt).Error; err != nil {
		return nil, err
	}

	var maxScore float64
	_ = r.db.Model(&models.Question{}).Where("exam_id = ?", exam.ID).
		Select("COALESCE(SUM(points), 0)").Scan(&maxScore)

	answers := make([]dto.TeacherAppealAnswerDetail, 0)
	_ = r.db.Table("questions q").
		Select(`
			q.id AS question_id, q.sort_order, q.prompt,
			q.option_a, q.option_b, q.option_c, q.option_d,
			aa.chosen_option, q.correct_option, COALESCE(aa.is_correct, false) AS is_correct, q.points
		`).
		Joins("LEFT JOIN attempt_answers aa ON aa.question_id = q.id AND aa.attempt_id = ?", attempt.ID).
		Where("q.exam_id = ?", exam.ID).
		Order("q.sort_order ASC, q.id ASC").
		Scan(&answers)

	return &dto.TeacherAppealDetailResponse{
		Appeal:  appeal,
		Student: student,
		Exam: dto.TeacherAppealExamSummary{
			ID:    exam.ID,
			Title: exam.Title,
		},
		Submission: dto.TeacherAppealSubmissionSummary{
			ID:          attempt.ID,
			Score:       attempt.Score,
			MaxScore:    maxScore,
			StartedAt:   attempt.StartedAt,
			SubmittedAt: attempt.SubmittedAt,
		},
		Answers: answers,
	}, nil
}

func (r *gormAppealRepository) GetStudentHistory(filter StudentHistoryFilter) ([]dto.StudentHistoryItem, int64, error) {
	query := r.db.Table("exam_attempts ea").
		Joins("JOIN exams e ON e.id = ea.exam_id").
		Where("ea.user_id = ? AND ea.status = ?", filter.StudentID, "completed")

	if filter.Search != "" {
		query = query.Where("LOWER(e.title) LIKE ?", "%"+strings.ToLower(filter.Search)+"%")
	}
	if filter.Status != "" {
		query = query.Where(`
			EXISTS (
				SELECT 1 FROM appeals ap
				WHERE ap.submission_id = ea.id AND ap.student_id = ea.user_id AND ap.status = ?
			)
		`, filter.Status)
	}

	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	type HistoryRow struct {
		SubmissionID uint
		ExamID       uint
		ExamTitle    string
		PublishedAt  *time.Time
		StartedAt    time.Time
		SubmittedAt  *time.Time
		Score        float64
		MaxScore     float64
		AppealStatus string
		AppealCount  int
	}

	var rows []HistoryRow
	err := query.Select(`
		ea.id AS submission_id,
		e.id AS exam_id,
		e.title AS exam_title,
		COALESCE(e.published_at, e.updated_at, e.created_at) AS published_at,
		ea.started_at,
		ea.submitted_at,
		ea.score,
		COALESCE((SELECT SUM(q.points) FROM questions q WHERE q.exam_id = e.id), 0) AS max_score,
		COALESCE((
			SELECT ap.status FROM appeals ap
			WHERE ap.submission_id = ea.id AND ap.student_id = ea.user_id
			ORDER BY ap.created_at DESC, ap.id DESC LIMIT 1
		), '') AS appeal_status,
		(SELECT COUNT(*) FROM appeals ap
		 WHERE ap.submission_id = ea.id AND ap.student_id = ea.user_id) AS appeal_count
	`).
		Order("ea.submitted_at DESC, ea.id DESC").
		Offset((filter.Page - 1) * filter.PageSize).
		Limit(filter.PageSize).
		Scan(&rows).Error
	if err != nil {
		return nil, 0, err
	}

	res := make([]dto.StudentHistoryItem, 0, len(rows))
	for _, rRow := range rows {
		appealStatus := rRow.AppealStatus
		if appealStatus == "" {
			appealStatus = "NOT_SUBMITTED"
		}
		res = append(res, dto.StudentHistoryItem{
			SubmissionID: rRow.SubmissionID,
			ExamID:       rRow.ExamID,
			ExamTitle:    rRow.ExamTitle,
			PublishedAt:  rRow.PublishedAt,
			StartedAt:    rRow.StartedAt,
			SubmittedAt:  rRow.SubmittedAt,
			Score:        rRow.Score,
			MaxScore:     rRow.MaxScore,
			AppealStatus: appealStatus,
			AppealCount:  rRow.AppealCount,
		})
	}

	return res, total, nil
}

func (r *gormAppealRepository) GetSubmissionDetail(submissionID, studentID uint) (*models.ExamAttempt, *models.Exam, []dto.StudentHistoryAnswerDetail, []models.Appeal, float64, error) {
	var attempt models.ExamAttempt
	if err := r.db.Where("id = ? AND user_id = ? AND status = 'completed'", submissionID, studentID).First(&attempt).Error; err != nil {
		return nil, nil, nil, nil, 0, err
	}

	var exam models.Exam
	if err := r.db.First(&exam, attempt.ExamID).Error; err != nil {
		return nil, nil, nil, nil, 0, err
	}

	type historyAnswerRow struct {
		QuestionID    uint
		SortOrder     int
		Prompt        string
		OptionA       string
		OptionB       string
		OptionC       string
		OptionD       string
		ChosenOption  *string
		CorrectOption string
		IsCorrect     bool
		Points        float64
		PointsAwarded float64
	}

	var answers []historyAnswerRow
	err := r.db.Table("questions q").
		Select(`
			q.id AS question_id, q.sort_order, q.prompt,
			q.option_a, q.option_b, q.option_c, q.option_d,
			aa.chosen_option, q.correct_option, COALESCE(aa.is_correct, false) AS is_correct,
			q.points, COALESCE(aa.points_awarded, 0) AS points_awarded
		`).
		Joins("LEFT JOIN attempt_answers aa ON aa.question_id = q.id AND aa.attempt_id = ?", attempt.ID).
		Where("q.exam_id = ?", exam.ID).
		Order("q.sort_order ASC, q.id ASC").
		Scan(&answers).Error
	if err != nil {
		return nil, nil, nil, nil, 0, err
	}

	var maxScore float64
	_ = r.db.Model(&models.Question{}).Where("exam_id = ?", exam.ID).
		Select("COALESCE(SUM(points), 0)").Scan(&maxScore)

	var appeals []models.Appeal
	_ = r.db.Where("submission_id = ? AND student_id = ?", attempt.ID, studentID).
		Order("created_at DESC, id DESC").Find(&appeals)

	ansList := make([]dto.StudentHistoryAnswerDetail, 0, len(answers))
	for _, a := range answers {
		cOpt := a.CorrectOption
		ansList = append(ansList, dto.StudentHistoryAnswerDetail{
			QuestionID:    a.QuestionID,
			SortOrder:     a.SortOrder,
			Prompt:        a.Prompt,
			OptionA:       a.OptionA,
			OptionB:       a.OptionB,
			OptionC:       a.OptionC,
			OptionD:       a.OptionD,
			ChosenOption:  a.ChosenOption,
			CorrectOption: &cOpt,
			IsCorrect:     a.IsCorrect,
			Points:        a.Points,
			PointsAwarded: a.PointsAwarded,
		})
	}

	return &attempt, &exam, ansList, appeals, maxScore, nil
}
