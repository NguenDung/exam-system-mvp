package repository

import (
	"context"
	"time"

	"exam-system-mvp/apperror"
	"exam-system-mvp/models"

	"gorm.io/gorm"
)

type UserDirectoryFilter struct {
	Query      string
	Role       string
	Department string
	Major      string
	Cohort     string
	Page       int
	PageSize   int
}

type UserRepository interface {
	FindByEmail(ctx context.Context, email string) (*models.User, error)
	FindByEmailUnscoped(ctx context.Context, email string) (*models.User, error)
	FindByID(ctx context.Context, id uint) (*models.User, error)
	FindByIDUnscoped(ctx context.Context, id uint) (*models.User, error)
	FindByIDs(ctx context.Context, ids []uint) ([]models.User, error)
	FindByStudentCode(ctx context.Context, code string) (*models.User, error)
	Create(ctx context.Context, user *models.User) error
	UpdateFields(ctx context.Context, user *models.User, updates map[string]interface{}) error
	UpdateSession(ctx context.Context, userID uint, sessionID string, expectedTokenVersion uint) (int64, error)
	SoftDeleteStudentAtomic(ctx context.Context, studentID uint) error
	UpdateRole(ctx context.Context, id uint, newRole string) error
	HasOwnedResources(ctx context.Context, userID uint) (bool, error)
	CreateAuditLog(ctx context.Context, log *models.AuditLog) error
	FindDirectory(ctx context.Context, filter UserDirectoryFilter) ([]models.User, int64, error)
	FindStudentsForTeacher(ctx context.Context, teacherID uint, query string, page, pageSize int) ([]models.User, int64, error)
}

type gormUserRepository struct {
	db *gorm.DB
}

func NewUserRepository(db *gorm.DB) UserRepository {
	return &gormUserRepository{db: db}
}

func (r *gormUserRepository) FindByEmail(ctx context.Context, email string) (*models.User, error) {
	var user models.User
	if err := r.db.WithContext(ctx).Where("email = ?", email).First(&user).Error; err != nil {
		return nil, err
	}
	return &user, nil
}

func (r *gormUserRepository) FindByEmailUnscoped(ctx context.Context, email string) (*models.User, error) {
	var user models.User
	if err := r.db.WithContext(ctx).Unscoped().Where("email = ?", email).First(&user).Error; err != nil {
		return nil, err
	}
	return &user, nil
}

func (r *gormUserRepository) FindByID(ctx context.Context, id uint) (*models.User, error) {
	var user models.User
	if err := r.db.WithContext(ctx).First(&user, id).Error; err != nil {
		return nil, err
	}
	return &user, nil
}

func (r *gormUserRepository) FindByIDUnscoped(ctx context.Context, id uint) (*models.User, error) {
	var user models.User
	if err := r.db.WithContext(ctx).Unscoped().First(&user, id).Error; err != nil {
		return nil, err
	}
	return &user, nil
}

func (r *gormUserRepository) FindByIDs(ctx context.Context, ids []uint) ([]models.User, error) {
	uniqueIDs := dedupUintIDs(ids)
	if len(uniqueIDs) == 0 {
		return []models.User{}, nil
	}
	var users []models.User
	err := r.db.WithContext(ctx).Where("id IN ?", uniqueIDs).Find(&users).Error
	return users, err
}

func (r *gormUserRepository) FindByStudentCode(ctx context.Context, code string) (*models.User, error) {
	var user models.User
	if err := r.db.WithContext(ctx).Where("student_code = ?", code).First(&user).Error; err != nil {
		return nil, err
	}
	return &user, nil
}

func (r *gormUserRepository) Create(ctx context.Context, user *models.User) error {
	return r.db.WithContext(ctx).Create(user).Error
}

func (r *gormUserRepository) UpdateFields(ctx context.Context, user *models.User, updates map[string]interface{}) error {
	return r.db.WithContext(ctx).Model(user).Updates(updates).Error
}

func (r *gormUserRepository) UpdateSession(ctx context.Context, userID uint, sessionID string, expectedTokenVersion uint) (int64, error) {
	if expectedTokenVersion == 0 {
		expectedTokenVersion = 1
	}
	q := r.db.WithContext(ctx).Model(&models.User{})
	if expectedTokenVersion == 1 {
		q = q.Where("id = ? AND (token_version = ? OR token_version = 0) AND deleted_at IS NULL", userID, expectedTokenVersion)
	} else {
		q = q.Where("id = ? AND token_version = ? AND deleted_at IS NULL", userID, expectedTokenVersion)
	}
	res := q.Updates(map[string]interface{}{
		"active_session_id": sessionID,
		"token_version":     expectedTokenVersion,
	})
	return res.RowsAffected, res.Error
}

func (r *gormUserRepository) SoftDeleteStudentAtomic(ctx context.Context, studentID uint) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("student_id = ?", studentID).Delete(&models.ClassroomMember{}).Error; err != nil {
			return err
		}
		res := tx.Model(&models.User{}).
			Where("id = ? AND role = ? AND deleted_at IS NULL", studentID, models.RoleStudent).
			Updates(map[string]interface{}{
				"deleted_at":        time.Now(),
				"active_session_id": "",
				"token_version":     gorm.Expr("token_version + 1"),
			})
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return apperror.ErrStudentNotFound
		}
		return nil
	})
}

func (r *gormUserRepository) UpdateRole(ctx context.Context, id uint, newRole string) error {
	return r.db.WithContext(ctx).Model(&models.User{}).Where("id = ?", id).Updates(map[string]interface{}{
		"role":              newRole,
		"active_session_id": "",
		"token_version":     gorm.Expr("COALESCE(token_version, 1) + 1"),
	}).Error
}

func (r *gormUserRepository) HasOwnedResources(ctx context.Context, userID uint) (bool, error) {
	var examCount int64
	if err := r.db.WithContext(ctx).Model(&models.Exam{}).Where("teacher_id = ?", userID).Count(&examCount).Error; err != nil {
		return false, err
	}
	if examCount > 0 {
		return true, nil
	}

	var classCount int64
	if err := r.db.WithContext(ctx).Model(&models.Classroom{}).Where("teacher_id = ?", userID).Count(&classCount).Error; err != nil {
		return false, err
	}
	if classCount > 0 {
		return true, nil
	}

	var bankCount int64
	if err := r.db.WithContext(ctx).Model(&models.QuestionBankItem{}).Where("teacher_id = ?", userID).Count(&bankCount).Error; err != nil {
		return false, err
	}
	return bankCount > 0, nil
}

func (r *gormUserRepository) CreateAuditLog(ctx context.Context, log *models.AuditLog) error {
	return r.db.WithContext(ctx).Create(log).Error
}

func (r *gormUserRepository) FindDirectory(ctx context.Context, filter UserDirectoryFilter) ([]models.User, int64, error) {
	db := r.db.WithContext(ctx).Model(&models.User{})

	if filter.Role == models.RoleTeacher || filter.Role == models.RoleStudent {
		db = db.Where("role = ?", filter.Role)
	}
	if filter.Department != "" {
		db = db.Where("LOWER(department) LIKE ?", "%"+filter.Department+"%")
	}
	if filter.Major != "" {
		db = db.Where("LOWER(major) LIKE ?", "%"+filter.Major+"%")
	}
	if filter.Cohort != "" {
		db = db.Where("LOWER(cohort) = ?", filter.Cohort)
	}
	if filter.Query != "" {
		term := "%" + filter.Query + "%"
		db = db.Where("LOWER(full_name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(student_code) LIKE ? OR LOWER(department) LIKE ? OR LOWER(major) LIKE ? OR LOWER(cohort) LIKE ?", term, term, term, term, term, term)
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

	var users []models.User
	err := db.Order("CASE WHEN role = 'teacher' THEN 0 ELSE 1 END ASC, CASE WHEN student_code = '' THEN 1 ELSE 0 END ASC, student_code ASC, full_name ASC, id ASC").
		Offset((page - 1) * pageSize).
		Limit(pageSize).
		Find(&users).Error
	return users, total, err
}

const teacherStudentScopeSQL = `(
	users.created_by_teacher_id = ?
	OR EXISTS (
		SELECT 1 FROM classroom_members cm
		JOIN classrooms c ON c.id = cm.classroom_id
		WHERE cm.student_id = users.id AND c.teacher_id = ? AND c.deleted_at IS NULL
	)
	OR EXISTS (
		SELECT 1 FROM exam_attempts ea
		JOIN exams e ON e.id = ea.exam_id
		WHERE ea.user_id = users.id AND e.teacher_id = ? AND e.deleted_at IS NULL
	)
)`

func (r *gormUserRepository) FindStudentsForTeacher(ctx context.Context, teacherID uint, query string, page, pageSize int) ([]models.User, int64, error) {
	db := r.db.WithContext(ctx).Model(&models.User{}).
		Where("role = ?", models.RoleStudent).
		Where(teacherStudentScopeSQL, teacherID, teacherID, teacherID)

	if query != "" {
		term := "%" + query + "%"
		db = db.Where("LOWER(full_name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(student_code) LIKE ? OR LOWER(department) LIKE ? OR LOWER(major) LIKE ? OR LOWER(cohort) LIKE ?", term, term, term, term, term, term)
	}

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	if page < 1 {
		page = 1
	}
	if pageSize < 1 {
		pageSize = 20
	}

	var users []models.User
	err := db.Order("CASE WHEN student_code = '' THEN 1 ELSE 0 END ASC, student_code ASC, full_name ASC, id ASC").
		Offset((page - 1) * pageSize).
		Limit(pageSize).
		Find(&users).Error
	return users, total, err
}
