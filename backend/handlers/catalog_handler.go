package handlers

import (
	"errors"
	"strings"
	"time"

	"exam-system-mvp/apperror"
	"exam-system-mvp/models"
	"exam-system-mvp/response"
	"exam-system-mvp/sse"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// CatalogHandler serves university academic catalog endpoints (Departments & Semesters)
// and the Admin Dashboard real-time overview endpoint.
type CatalogHandler struct {
	db        *gorm.DB
	sseHub    *sse.Hub
	startedAt time.Time
}

func NewCatalogHandler(db *gorm.DB, sseHub *sse.Hub) *CatalogHandler {
	return &CatalogHandler{
		db:        db,
		sseHub:    sseHub,
		startedAt: time.Now(),
	}
}

type upsertDepartmentRequest struct {
	Code        string `json:"code" binding:"required,max=32"`
	Name        string `json:"name" binding:"required,max=255"`
	Description string `json:"description" binding:"omitempty,max=1000"`
	IsActive    *bool  `json:"is_active"`
}

type upsertSemesterRequest struct {
	Code       string     `json:"code" binding:"required,max=32"`
	Name       string     `json:"name" binding:"required,max=255"`
	StartDate  *time.Time `json:"start_date"`
	EndDate    *time.Time `json:"end_date"`
	IsCurrent  *bool      `json:"is_current"`
	IsArchived *bool      `json:"is_archived"`
}

// ListDepartments returns active university departments (or all when ?include_inactive=1 by admin).
func (h *CatalogHandler) ListDepartments(c *gin.Context) {
	includeInactive := c.Query("include_inactive") == "1" && c.GetBool("is_admin")
	q := h.db.WithContext(c.Request.Context()).Model(&models.Department{})
	if !includeInactive {
		q = q.Where("is_active = ?", true)
	}
	var items []models.Department
	if err := q.Order("name ASC, id ASC").Find(&items).Error; err != nil {
		response.FromError(c, apperror.ErrDatabase.Wrap(err))
		return
	}
	response.OK(c, gin.H{"departments": items})
}

// AdminCreateDepartment creates a normalized department entry.
func (h *CatalogHandler) AdminCreateDepartment(c *gin.Context) {
	var req upsertDepartmentRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}
	code := strings.ToUpper(strings.TrimSpace(req.Code))
	name := strings.TrimSpace(req.Name)
	if code == "" || name == "" {
		response.FromError(c, apperror.ErrValidationFailed)
		return
	}
	active := true
	if req.IsActive != nil {
		active = *req.IsActive
	}
	dept := models.Department{
		Code:        code,
		Name:        name,
		Description: strings.TrimSpace(req.Description),
		IsActive:    active,
	}
	if err := h.db.WithContext(c.Request.Context()).Create(&dept).Error; err != nil {
		lower := strings.ToLower(err.Error())
		if strings.Contains(lower, "unique") || strings.Contains(lower, "duplicate") {
			response.FromError(c, apperror.ErrConflict)
			return
		}
		response.FromError(c, apperror.ErrDatabase.Wrap(err))
		return
	}
	response.Created(c, gin.H{"department": dept})
}

// AdminUpdateDepartment updates an existing department entry.
func (h *CatalogHandler) AdminUpdateDepartment(c *gin.Context) {
	id, ok := parseUintParam(c, "id")
	if !ok {
		return
	}
	var req upsertDepartmentRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}
	var dept models.Department
	if err := h.db.WithContext(c.Request.Context()).First(&dept, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			response.FromError(c, apperror.ErrNotFound)
			return
		}
		response.FromError(c, apperror.ErrDatabase.Wrap(err))
		return
	}
	updates := map[string]any{
		"code":        strings.ToUpper(strings.TrimSpace(req.Code)),
		"name":        strings.TrimSpace(req.Name),
		"description": strings.TrimSpace(req.Description),
	}
	if req.IsActive != nil {
		updates["is_active"] = *req.IsActive
	}
	if err := h.db.WithContext(c.Request.Context()).Model(&dept).Updates(updates).Error; err != nil {
		lower := strings.ToLower(err.Error())
		if strings.Contains(lower, "unique") || strings.Contains(lower, "duplicate") {
			response.FromError(c, apperror.ErrConflict)
			return
		}
		response.FromError(c, apperror.ErrDatabase.Wrap(err))
		return
	}
	_ = h.db.WithContext(c.Request.Context()).First(&dept, id).Error
	response.OK(c, gin.H{"department": dept})
}

// AdminDeleteDepartment removes a department catalog item.
func (h *CatalogHandler) AdminDeleteDepartment(c *gin.Context) {
	id, ok := parseUintParam(c, "id")
	if !ok {
		return
	}
	res := h.db.WithContext(c.Request.Context()).Delete(&models.Department{}, id)
	if res.Error != nil {
		response.FromError(c, apperror.ErrDatabase.Wrap(res.Error))
		return
	}
	if res.RowsAffected == 0 {
		response.FromError(c, apperror.ErrNotFound)
		return
	}
	response.OK(c, gin.H{"deleted": true})
}

// ListSemesters returns all academic semesters (current first, then newest).
func (h *CatalogHandler) ListSemesters(c *gin.Context) {
	var items []models.Semester
	if err := h.db.WithContext(c.Request.Context()).
		Order("is_current DESC, is_archived ASC, code DESC, id DESC").
		Find(&items).Error; err != nil {
		response.FromError(c, apperror.ErrDatabase.Wrap(err))
		return
	}
	response.OK(c, gin.H{"semesters": items})
}

// AdminCreateSemester creates a new academic semester (clearing previous is_current if marked current).
func (h *CatalogHandler) AdminCreateSemester(c *gin.Context) {
	var req upsertSemesterRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}
	code := strings.ToUpper(strings.TrimSpace(req.Code))
	name := strings.TrimSpace(req.Name)
	if code == "" || name == "" {
		response.FromError(c, apperror.ErrValidationFailed)
		return
	}
	if req.StartDate != nil && req.EndDate != nil && !req.EndDate.After(*req.StartDate) {
		response.FromError(c, apperror.ErrInvalidTimeRange)
		return
	}
	sem := models.Semester{
		Code:       code,
		Name:       name,
		StartDate:  req.StartDate,
		EndDate:    req.EndDate,
		IsCurrent:  req.IsCurrent != nil && *req.IsCurrent,
		IsArchived: req.IsArchived != nil && *req.IsArchived,
	}
	err := h.db.WithContext(c.Request.Context()).Transaction(func(tx *gorm.DB) error {
		if sem.IsCurrent {
			if err := tx.Model(&models.Semester{}).Where("is_current = ?", true).Update("is_current", false).Error; err != nil {
				return err
			}
			sem.IsArchived = false
		}
		return tx.Create(&sem).Error
	})
	if err != nil {
		lower := strings.ToLower(err.Error())
		if strings.Contains(lower, "unique") || strings.Contains(lower, "duplicate") {
			response.FromError(c, apperror.ErrConflict)
			return
		}
		response.FromError(c, apperror.ErrDatabase.Wrap(err))
		return
	}
	response.Created(c, gin.H{"semester": sem})
}

// AdminUpdateSemester updates an existing semester and optionally flips is_current/is_archived.
func (h *CatalogHandler) AdminUpdateSemester(c *gin.Context) {
	id, ok := parseUintParam(c, "id")
	if !ok {
		return
	}
	var req upsertSemesterRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}
	if req.StartDate != nil && req.EndDate != nil && !req.EndDate.After(*req.StartDate) {
		response.FromError(c, apperror.ErrInvalidTimeRange)
		return
	}
	var sem models.Semester
	err := h.db.WithContext(c.Request.Context()).Transaction(func(tx *gorm.DB) error {
		if err := tx.First(&sem, id).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrNotFound
			}
			return err
		}
		updates := map[string]any{
			"code":       strings.ToUpper(strings.TrimSpace(req.Code)),
			"name":       strings.TrimSpace(req.Name),
			"start_date": req.StartDate,
			"end_date":   req.EndDate,
		}
		if req.IsCurrent != nil {
			if *req.IsCurrent {
				if err := tx.Model(&models.Semester{}).Where("id <> ? AND is_current = ?", id, true).Update("is_current", false).Error; err != nil {
					return err
				}
				updates["is_archived"] = false
			}
			updates["is_current"] = *req.IsCurrent
		}
		if req.IsArchived != nil {
			updates["is_archived"] = *req.IsArchived
			if *req.IsArchived {
				updates["is_current"] = false
			}
		}
		if err := tx.Model(&sem).Updates(updates).Error; err != nil {
			return err
		}
		return tx.First(&sem, id).Error
	})
	if err != nil {
		if _, isApp := apperror.As(err); isApp {
			response.FromError(c, err)
			return
		}
		lower := strings.ToLower(err.Error())
		if strings.Contains(lower, "unique") || strings.Contains(lower, "duplicate") {
			response.FromError(c, apperror.ErrConflict)
			return
		}
		response.FromError(c, apperror.ErrDatabase.Wrap(err))
		return
	}
	response.OK(c, gin.H{"semester": sem})
}

// AdminSetCurrentSemester promotes one semester to active current semester atomically.
func (h *CatalogHandler) AdminSetCurrentSemester(c *gin.Context) {
	id, ok := parseUintParam(c, "id")
	if !ok {
		return
	}
	var sem models.Semester
	err := h.db.WithContext(c.Request.Context()).Transaction(func(tx *gorm.DB) error {
		if err := tx.First(&sem, id).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrNotFound
			}
			return err
		}
		if err := tx.Model(&models.Semester{}).Where("is_current = ?", true).Update("is_current", false).Error; err != nil {
			return err
		}
		if err := tx.Model(&sem).Updates(map[string]any{"is_current": true, "is_archived": false}).Error; err != nil {
			return err
		}
		return tx.First(&sem, id).Error
	})
	if err != nil {
		response.FromError(c, err)
		return
	}
	response.OK(c, gin.H{"semester": sem})
}

// AdminOverview aggregates real-time university-wide KPIs for the dedicated Admin Portal.
func (h *CatalogHandler) AdminOverview(c *gin.Context) {
	ctx := c.Request.Context()
	now := time.Now()

	var (
		totalUsers       int64
		teacherCount     int64
		studentCount     int64
		adminCount       int64
		totalClasses     int64
		archivedClasses  int64
		totalExams       int64
		liveExams        int64
		practiceExams    int64
		totalQuestions   int64
		bankItems        int64
		totalAttempts    int64
		liveAttempts     int64
		flaggedAttempts  int64
		pendingAppeals   int64
		departmentsCount int64
		semestersCount   int64
	)

	db := h.db.WithContext(ctx)
	db.Model(&models.User{}).Count(&totalUsers)
	db.Model(&models.User{}).Where("role = ?", models.RoleTeacher).Count(&teacherCount)
	db.Model(&models.User{}).Where("role = ?", models.RoleStudent).Count(&studentCount)
	db.Model(&models.User{}).Where("is_admin = ?", true).Count(&adminCount)
	db.Model(&models.Classroom{}).Count(&totalClasses)
	db.Model(&models.Classroom{}).Where("is_archived = ?", true).Count(&archivedClasses)
	db.Model(&models.Exam{}).Count(&totalExams)
	db.Model(&models.Exam{}).Where("status = ? AND start_time <= ? AND end_time >= ?", "published", now, now).Count(&liveExams)
	db.Model(&models.Exam{}).Where("exam_mode = ?", models.ExamModePractice).Count(&practiceExams)
	db.Model(&models.Question{}).Count(&totalQuestions)
	db.Model(&models.QuestionBankItem{}).Count(&bankItems)
	db.Model(&models.ExamAttempt{}).Count(&totalAttempts)
	db.Model(&models.ExamAttempt{}).Where("status = ?", "in_progress").Count(&liveAttempts)
	db.Model(&models.ExamAttempt{}).Where("violation_count > 0").Count(&flaggedAttempts)
	db.Model(&models.Appeal{}).Where("status IN ?", []string{models.AppealStatusPending, models.AppealStatusReplied}).Count(&pendingAppeals)
	db.Model(&models.Department{}).Where("is_active = ?", true).Count(&departmentsCount)
	db.Model(&models.Semester{}).Count(&semestersCount)

	var currentSemester models.Semester
	var currentSemPtr *models.Semester
	if err := db.Where("is_current = ?", true).First(&currentSemester).Error; err == nil {
		currentSemPtr = &currentSemester
	}

	migrations, _ := models.ListAppliedMigrations(h.db)
	sseActive := 0
	if h.sseHub != nil {
		sseActive = h.sseHub.ActiveConnections()
	}

	var dbOpen, dbInUse int
	if sqlDB, err := h.db.DB(); err == nil {
		st := sqlDB.Stats()
		dbOpen = st.OpenConnections
		dbInUse = st.InUse
	}

	response.OK(c, gin.H{
		"users": gin.H{
			"total":    totalUsers,
			"teachers": teacherCount,
			"students": studentCount,
			"admins":   adminCount,
		},
		"academics": gin.H{
			"departments":      departmentsCount,
			"semesters":        semestersCount,
			"current_semester": currentSemPtr,
			"classrooms":       totalClasses,
			"archived_classes": archivedClasses,
		},
		"exams": gin.H{
			"total":            totalExams,
			"live_now":         liveExams,
			"practice_mode":    practiceExams,
			"questions":        totalQuestions,
			"bank_items":       bankItems,
			"total_attempts":   totalAttempts,
			"live_attempts":    liveAttempts,
			"flagged_attempts": flaggedAttempts,
			"pending_appeals":  pendingAppeals,
		},
		"runtime": gin.H{
			"uptime_seconds":         int64(time.Since(h.startedAt).Seconds()),
			"sse_active_connections": sseActive,
			"db_open_connections":    dbOpen,
			"db_in_use_connections":  dbInUse,
			"applied_migrations":     migrations,
		},
	})
}
