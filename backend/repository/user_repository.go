package repository

import (
	"context"
	"strings"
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
	ExistsStudentCode(ctx context.Context, code string, excludeUserID uint) (bool, error)
	Create(ctx context.Context, user *models.User) error
	UpdateFields(ctx context.Context, user *models.User, updates map[string]interface{}) error
	UpdateSession(ctx context.Context, userID uint, sessionID string, expectedTokenVersion uint) (int64, error)
	SoftDeleteStudentAtomic(ctx context.Context, actorTeacherID uint, isAdmin bool, studentID uint) error
	UpdateRoleAtomic(ctx context.Context, actorID, targetID uint, newRole string) (*models.User, string, error)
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
	if err := r.db.WithContext(ctx).
		Where("LOWER(TRIM(student_code)) = ? AND role = ? AND deleted_at IS NULL", strings.ToLower(strings.TrimSpace(code)), models.RoleStudent).
		First(&user).Error; err != nil {
		return nil, err
	}
	return &user, nil
}

func (r *gormUserRepository) ExistsStudentCode(ctx context.Context, code string, excludeUserID uint) (bool, error) {
	trimmed := strings.ToLower(strings.TrimSpace(code))
	if trimmed == "" {
		return false, nil
	}
	var cnt int64
	err := r.db.WithContext(ctx).Raw(`
		SELECT COUNT(*)
		FROM users
		WHERE deleted_at IS NULL AND id <> ? AND LOWER(TRIM(student_code)) = ?
	`, excludeUserID, trimmed).Scan(&cnt).Error
	return cnt > 0, err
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

func hasActiveAttemptInTx(tx *gorm.DB, studentID uint, now time.Time) (bool, error) {
	var rows []struct {
		StartedAt    time.Time
		ExtraMinutes int
		ExamDuration int
		ExamEndTime  time.Time
	}
	if err := tx.Raw(`
		SELECT ea.started_at, ea.extra_minutes, e.duration AS exam_duration, e.end_time AS exam_end_time
		FROM exam_attempts ea
		INNER JOIN exams e ON e.id = ea.exam_id
		WHERE ea.user_id = ? AND ea.status = 'in_progress' AND e.deleted_at IS NULL
	`, studentID).Scan(&rows).Error; err != nil {
		return false, err
	}
	for _, row := range rows {
		deadline := models.AttemptDeadlineWithExtra(row.StartedAt, row.ExamDuration, row.ExtraMinutes, row.ExamEndTime)
		if now.Before(deadline.Add(5 * time.Second)) {
			return true, nil
		}
	}
	return false, nil
}

func (r *gormUserRepository) SoftDeleteStudentAtomic(ctx context.Context, actorTeacherID uint, isAdmin bool, studentID uint) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var student models.User
		if err := lockForUpdate(tx).
			Where("id = ? AND role = ? AND deleted_at IS NULL", studentID, models.RoleStudent).
			First(&student).Error; err != nil {
			if err == gorm.ErrRecordNotFound {
				return apperror.ErrStudentNotFound
			}
			return err
		}

		now := time.Now()
		active, err := hasActiveAttemptInTx(tx, studentID, now)
		if err != nil {
			return err
		}
		if active {
			return apperror.ErrStudentHasActiveExam
		}

		// Non-admin teachers cannot delete a student who has memberships or attempts owned by another teacher.
		if !isAdmin {
			var foreignRefCount int64
			if err := tx.Raw(`
				SELECT
					(SELECT COUNT(*) FROM classroom_members cm
					 INNER JOIN classrooms c ON c.id = cm.classroom_id
					 WHERE cm.student_id = ? AND c.teacher_id <> ? AND c.deleted_at IS NULL) +
					(SELECT COUNT(*) FROM exam_attempts ea
					 INNER JOIN exams e ON e.id = ea.exam_id
					 WHERE ea.user_id = ? AND e.teacher_id <> ? AND e.deleted_at IS NULL)
			`, studentID, actorTeacherID, studentID, actorTeacherID).Scan(&foreignRefCount).Error; err != nil {
				return err
			}
			if foreignRefCount > 0 {
				return apperror.ErrPermissionDenied
			}
		}

		if err := tx.Exec(`DELETE FROM classroom_members WHERE student_id = ?`, studentID).Error; err != nil {
			return err
		}
		res := tx.Exec(`
			UPDATE users
			SET deleted_at = ?, active_session_id = '', token_version = COALESCE(token_version, 1) + 1, updated_at = ?
			WHERE id = ? AND role = ? AND deleted_at IS NULL
		`, now, now, studentID, models.RoleStudent)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return apperror.ErrStudentNotFound
		}

		return tx.Exec(`
			INSERT INTO audit_logs (actor_id, action, target_id, details, created_at)
			VALUES (?, 'DELETE_STUDENT', ?, ?, ?)
		`, actorTeacherID, studentID, "Deleted student account "+student.Email, now).Error
	})
}

func (r *gormUserRepository) UpdateRoleAtomic(ctx context.Context, actorID, targetID uint, newRole string) (*models.User, string, error) {
	var (
		target  models.User
		oldRole string
	)
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockForUpdate(tx).First(&target, targetID).Error; err != nil {
			if err == gorm.ErrRecordNotFound {
				return apperror.ErrUserNotFound
			}
			return err
		}
		oldRole = target.Role
		if oldRole == newRole {
			return nil
		}

		now := time.Now()
		if newRole == models.RoleStudent {
			if target.IsAdmin {
				return apperror.ErrCannotDemotePrimaryTeacher
			}
			var ownedCount int64
			if err := tx.Raw(`
				SELECT
					(SELECT COUNT(*) FROM exams WHERE teacher_id = ? AND deleted_at IS NULL) +
					(SELECT COUNT(*) FROM classrooms WHERE teacher_id = ? AND deleted_at IS NULL) +
					(SELECT COUNT(*) FROM question_bank_items WHERE teacher_id = ?) +
					(SELECT COUNT(*) FROM users WHERE created_by_teacher_id = ? AND deleted_at IS NULL)
			`, targetID, targetID, targetID, targetID).Scan(&ownedCount).Error; err != nil {
				return err
			}
			if ownedCount > 0 {
				return apperror.ErrTeacherHasOwnedResources
			}
		} else if newRole == models.RoleTeacher {
			active, err := hasActiveAttemptInTx(tx, targetID, now)
			if err != nil {
				return err
			}
			if active {
				return apperror.ErrStudentHasActiveExam
			}
			// Clean up stale student classroom memberships so promoted teachers do not remain in class gradebooks.
			if err := tx.Exec(`DELETE FROM classroom_members WHERE student_id = ?`, targetID).Error; err != nil {
				return err
			}
		}

		if err := tx.Exec(`
			UPDATE users
			SET role = ?, active_session_id = '', token_version = COALESCE(token_version, 1) + 1, updated_at = ?
			WHERE id = ? AND deleted_at IS NULL
		`, newRole, now, targetID).Error; err != nil {
			return err
		}

		if err := tx.Exec(`
			INSERT INTO audit_logs (actor_id, action, target_id, details, created_at)
			VALUES (?, 'UPDATE_USER_ROLE', ?, ?, ?)
		`, actorID, targetID, "Changed role of "+target.Email+" from "+oldRole+" to "+newRole, now).Error; err != nil {
			return err
		}

		target.Role = newRole
		target.ActiveSessionID = ""
		target.TokenVersion++
		return nil
	})
	if err != nil {
		return nil, "", err
	}
	return &target, oldRole, nil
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
	clauses := []string{"deleted_at IS NULL"}
	args := make([]any, 0, 12)

	if filter.Role == models.RoleTeacher || filter.Role == models.RoleStudent {
		clauses = append(clauses, "role = ?")
		args = append(args, filter.Role)
	}
	if filter.Department != "" {
		clauses = append(clauses, "LOWER(department) LIKE ?")
		args = append(args, "%"+filter.Department+"%")
	}
	if filter.Major != "" {
		clauses = append(clauses, "LOWER(major) LIKE ?")
		args = append(args, "%"+filter.Major+"%")
	}
	if filter.Cohort != "" {
		clauses = append(clauses, "LOWER(cohort) = ?")
		args = append(args, filter.Cohort)
	}
	if filter.Query != "" {
		term := "%" + filter.Query + "%"
		clauses = append(clauses, "(LOWER(full_name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(student_code) LIKE ? OR LOWER(department) LIKE ? OR LOWER(major) LIKE ? OR LOWER(cohort) LIKE ?)")
		args = append(args, term, term, term, term, term, term)
	}

	whereSQL := strings.Join(clauses, " AND ")

	var total int64
	if err := r.db.WithContext(ctx).Raw("SELECT COUNT(*) FROM users WHERE "+whereSQL, args...).Scan(&total).Error; err != nil {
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
	offset := (page - 1) * pageSize

	queryArgs := append(append([]any{}, args...), pageSize, offset)
	users := make([]models.User, 0)
	err := r.db.WithContext(ctx).Raw(`
		SELECT id, email, full_name, role, is_admin, avatar_url, bio,
		       department, major, cohort, student_code, created_by_teacher_id,
		       created_at, updated_at
		FROM users
		WHERE `+whereSQL+`
		ORDER BY CASE WHEN role = 'teacher' THEN 0 ELSE 1 END ASC,
		         CASE WHEN student_code = '' THEN 1 ELSE 0 END ASC,
		         student_code ASC, created_at DESC, id DESC
		LIMIT ? OFFSET ?
	`, queryArgs...).Scan(&users).Error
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
	clauses := []string{
		"users.deleted_at IS NULL",
		"users.role = ?",
		teacherStudentScopeSQL,
	}
	args := []any{models.RoleStudent, teacherID, teacherID, teacherID}

	if query != "" {
		term := "%" + query + "%"
		clauses = append(clauses, "(LOWER(users.full_name) LIKE ? OR LOWER(users.email) LIKE ? OR LOWER(users.student_code) LIKE ? OR LOWER(users.department) LIKE ? OR LOWER(users.major) LIKE ? OR LOWER(users.cohort) LIKE ?)")
		args = append(args, term, term, term, term, term, term)
	}

	whereSQL := strings.Join(clauses, " AND ")

	var total int64
	if err := r.db.WithContext(ctx).Raw("SELECT COUNT(*) FROM users WHERE "+whereSQL, args...).Scan(&total).Error; err != nil {
		return nil, 0, err
	}

	if page < 1 {
		page = 1
	}
	if pageSize < 1 {
		pageSize = 20
	}
	offset := (page - 1) * pageSize

	queryArgs := append(append([]any{}, args...), pageSize, offset)
	users := make([]models.User, 0)
	err := r.db.WithContext(ctx).Raw(`
		SELECT users.id, users.email, users.full_name, users.role, users.is_admin,
		       users.avatar_url, users.bio, users.department, users.major, users.cohort,
		       users.student_code, users.created_by_teacher_id, users.created_at, users.updated_at
		FROM users
		WHERE `+whereSQL+`
		ORDER BY CASE WHEN users.student_code = '' THEN 1 ELSE 0 END ASC,
		         users.student_code ASC, users.created_at DESC, users.id DESC
		LIMIT ? OFFSET ?
	`, queryArgs...).Scan(&users).Error
	return users, total, err
}
