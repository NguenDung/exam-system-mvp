package router

import (
	"log/slog"
	"os"
	"strings"

	"exam-system-mvp/apperror"
	"exam-system-mvp/config"
	_ "exam-system-mvp/docs"
	"exam-system-mvp/dto"
	"exam-system-mvp/handlers"
	"exam-system-mvp/i18n"
	"exam-system-mvp/middleware"
	"exam-system-mvp/models"
	"exam-system-mvp/response"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	swaggerFiles "github.com/swaggo/files"
	ginSwagger "github.com/swaggo/gin-swagger"
	"gorm.io/gorm"
)

// Handlers groups all initialized HTTP handler instances passed into SetupRouter.
type Handlers struct {
	Auth         *handlers.AuthHandler
	AuthV2       *handlers.AuthV2Handler
	User         *handlers.UserHandler
	Classroom    *handlers.ClassroomHandler
	Exam         *handlers.ExamHandler
	ExamTaking   *handlers.ExamTakingHandler
	Appeal       *handlers.AppealHandler
	Notification *handlers.NotificationHandler
	Upload       *handlers.UploadHandler
	SSE          *handlers.SSEHandler
	SystemLog    *handlers.SystemLogHandler
	Catalog      *handlers.CatalogHandler
	Excel        *handlers.ExcelHandler
	V22          *handlers.V22FeaturesHandler
	Metrics      *middleware.MetricsRegistry
}

// healthCheck godoc
// @Summary Kiểm tra trạng thái hoạt động của service
// @Tags System
// @Produce json
// @Success 200 {object} dto.HealthResponse
// @Router /health [get]
func healthCheck(c *gin.Context) {
	response.OK(c, dto.HealthResponse{
		Status:  "ok",
		Service: "exam-system-mvp",
	})
}

func publicShareInfo(c *gin.Context) {
	urlFile := strings.TrimSpace(os.Getenv("PUBLIC_SHARE_URL_FILE"))
	publicURL := ""
	if urlFile != "" {
		if raw, err := os.ReadFile(urlFile); err == nil {
			candidate := strings.TrimSpace(string(raw))
			if strings.HasPrefix(candidate, "https://") && len(candidate) <= 256 {
				publicURL = candidate
			}
		}
	}
	response.OK(c, gin.H{
		"enabled":    publicURL != "",
		"public_url": publicURL,
	})
}

func SetupRouter(cfg *config.Config, db *gorm.DB, h Handlers, logger *slog.Logger) *gin.Engine {
	if cfg == nil {
		cfg = config.LoadFromEnv()
	}
	if logger == nil {
		logger = middleware.NewLogger(cfg.Log.Level, cfg.Log.Format, nil)
	}

	r := gin.New()
	r.HandleMethodNotAllowed = true
	if err := r.SetTrustedProxies(cfg.Security.TrustedProxies); err != nil {
		logger.Warn("Failed to configure trusted proxies", slog.Any("error", err))
	}
	r.Use(middleware.RequestIDMiddleware())
	r.Use(i18n.Middleware())
	if h.Metrics != nil && cfg.Metrics.Enabled {
		r.Use(h.Metrics.Middleware())
	}
	r.Use(middleware.LoggerMiddleware(logger))
	r.Use(middleware.RecoveryMiddleware(logger))
	r.NoRoute(func(c *gin.Context) {
		response.FromError(c, apperror.ErrRouteNotFound)
	})
	r.NoMethod(func(c *gin.Context) {
		response.FromError(c, apperror.ErrMethodNotAllowed)
	})

	r.Use(cors.New(cors.Config{
		AllowOrigins:     cfg.CORS.AllowOrigins,
		AllowMethods:     []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowHeaders:     []string{"Origin", "Content-Type", "Authorization", "Accept", "Accept-Language", middleware.RequestIDHeader, middleware.TraceIDHeader},
		ExposeHeaders:    []string{"Content-Length", "Content-Language", "Content-Disposition", "Date", middleware.RequestIDHeader, middleware.TraceIDHeader, middleware.ServerTimeHeader, response.ResponseCodeHeader},
		AllowCredentials: true,
		MaxAge:           cfg.CORS.MaxAge,
	}))

	r.Use(middleware.SecurityMiddleware(cfg.Security.MaxBodyBytes))

	r.Match([]string{"GET", "HEAD"}, "/health", healthCheck)
	if h.Metrics != nil && cfg.Metrics.Enabled {
		r.GET("/metrics", h.Metrics.Handler())
	}
	r.GET("/swagger/*any", ginSwagger.WrapHandler(swaggerFiles.Handler))

	api := r.Group("/api")
	api.GET("/system/share", publicShareInfo)

	auth := api.Group("/auth")
	{
		auth.POST("/register", middleware.UserOrIPRateLimit(cfg.RateLimit.LookupMax, cfg.RateLimit.LookupWindow, cfg.RateLimit.Disabled), h.Auth.Register)
		auth.POST("/login", middleware.LoginRateLimit(cfg.RateLimit.LoginMax, cfg.RateLimit.LoginWindow, cfg.RateLimit.Disabled), h.Auth.Login)
		if h.AuthV2 != nil {
			auth.POST("/refresh", h.AuthV2.Refresh)
			auth.POST("/logout", h.AuthV2.Logout)
			auth.POST("/forgot-password", middleware.LoginRateLimit(cfg.RateLimit.LoginMax, cfg.RateLimit.LoginWindow, cfg.RateLimit.Disabled), h.AuthV2.ForgotPassword)
			auth.POST("/reset-password", middleware.LoginRateLimit(cfg.RateLimit.LoginMax, cfg.RateLimit.LoginWindow, cfg.RateLimit.Disabled), h.AuthV2.ResetPassword)
			auth.GET("/sso/providers", h.AuthV2.SSOProviders)
			auth.GET("/sso/:provider/login", h.AuthV2.SSOLogin)
			auth.GET("/sso/:provider/callback", h.AuthV2.SSOCallback)
			auth.POST("/sso/exchange", h.AuthV2.SSOExchange)
		}
	}

	authMiddleware := middleware.AuthRequired(cfg.JWT.Secret, db)
	if h.Upload != nil {
		api.GET("/media/:filename", authMiddleware, h.Upload.ServeQuestionMedia)
	}
	if h.SSE != nil {
		api.GET("/events/stream", authMiddleware, h.SSE.Stream)
	}

	teacher := api.Group("/teacher")
	teacher.Use(authMiddleware, middleware.RequireRole(models.RoleTeacher))
	{
		teacher.GET("/exams", h.Exam.TeacherListExams)
		teacher.POST("/exams", h.Exam.TeacherCreateExam)
		teacher.GET("/exams/:id", h.Exam.TeacherGetExam)
		teacher.POST("/exams/:id/clone", h.Exam.TeacherCloneExam)
		teacher.PUT("/exams/:id", h.Exam.TeacherUpdateExam)
		teacher.DELETE("/exams/:id", h.Exam.TeacherDeleteExam)
		teacher.POST("/exams/:id/questions", h.Exam.TeacherAddQuestions)
		teacher.POST("/exams/:id/questions/bulk", h.Exam.TeacherBulkAddQuestions)
		teacher.POST("/exams/:id/questions/copy", h.Exam.TeacherCopyQuestionsToExam)
		teacher.POST("/exams/:id/questions/random-draw", h.Exam.TeacherRandomDrawQuestions)
		teacher.POST("/exams/:id/questions/save-to-bank", h.Exam.TeacherSaveExamQuestionsToBank)
		teacher.PATCH("/exams/:id/publish", h.Exam.TeacherPublishExam)
		teacher.PATCH("/exams/:id/share", h.Exam.TeacherSetExamShared)
		teacher.GET("/exams/:id/results", h.Exam.TeacherGetResults)
		teacher.GET("/exams/:id/live", h.Exam.TeacherGetLiveMonitor)
		teacher.GET("/exams/:id/results/export", h.Exam.TeacherExportResultsCSV)
		teacher.GET("/exams/:id/appeals", h.Appeal.TeacherListExamAppeals)
		teacher.GET("/appeals/:appealId", h.Appeal.TeacherGetAppeal)
		teacher.PATCH("/appeals/:appealId/reply", h.Appeal.TeacherReplyAppeal)
		teacher.PATCH("/appeals/:appealId/reject", h.Appeal.TeacherRejectAppeal)
		teacher.PATCH("/appeals/:appealId/resolve", h.Appeal.TeacherResolveAppeal)
		teacher.GET("/questions", h.Exam.TeacherListReusableQuestions)
		teacher.PUT("/questions/:id", h.Exam.TeacherUpdateQuestion)
		teacher.DELETE("/questions/:question_id", h.Exam.TeacherDeleteQuestion)
		teacher.GET("/question-bank", h.Exam.TeacherListQuestionBank)
		teacher.POST("/question-bank", h.Exam.TeacherCreateQuestionBankItem)
		teacher.POST("/question-bank/bulk", h.Exam.TeacherBulkCreateQuestionBankItems)
		if h.V22 != nil {
			teacher.POST("/question-bank/bulk-update", h.V22.TeacherBulkUpdateQuestionBank)
			teacher.POST("/question-bank/bulk-delete", h.V22.TeacherBulkDeleteQuestionBank)
			teacher.GET("/question-bank/export", h.V22.TeacherExportQuestionBank)
			teacher.GET("/exams/:id/short-answers", h.V22.TeacherGetShortAnswerGroups)
			teacher.POST("/exams/:id/short-answers/grade", h.V22.TeacherGradeShortAnswerGroup)
		}
		teacher.PUT("/question-bank/:id", h.Exam.TeacherUpdateQuestionBankItem)
		teacher.PATCH("/question-bank/:id/share", h.Exam.TeacherSetQuestionBankItemShared)
		teacher.DELETE("/question-bank/:id", h.Exam.TeacherDeleteQuestionBankItem)
		teacher.GET("/attempts/:id", h.Exam.TeacherGetAttemptDetail)
		teacher.PATCH("/attempts/:id/score", h.Exam.TeacherUpdateAttemptScore)
		teacher.POST("/attempts/:id/extend", h.Exam.TeacherExtendAttemptTime)
		teacher.POST("/attempts/:id/force-submit", h.Exam.TeacherForceSubmitAttempt)
		teacher.DELETE("/attempts/:id", h.Exam.TeacherResetAttempt)
		teacher.GET("/audit-logs", h.Exam.TeacherGetAuditLogs)
		teacher.GET("/students", h.Exam.TeacherListStudents)
		teacher.POST("/students", h.Exam.TeacherCreateStudent)
		teacher.PUT("/students/:id", h.Exam.TeacherUpdateStudent)
		teacher.POST("/students/:id/reset-password", h.Exam.TeacherResetStudentPassword)
		teacher.DELETE("/students/:id", h.Exam.TeacherDeleteStudent)
		teacher.PATCH("/users/:id/role", h.User.TeacherUpdateUserRole)
		teacher.POST("/classes", h.Classroom.TeacherCreateClass)
		teacher.PUT("/classes/:id", h.Classroom.TeacherUpdateClass)
		teacher.PATCH("/classes/:id/archive", h.Classroom.TeacherArchiveClass)
		teacher.POST("/classes/:id/rotate-code", h.Classroom.TeacherRotateClassCode)
		teacher.DELETE("/classes/:id", h.Classroom.TeacherDeleteClass)
		teacher.POST("/classes/:id/members", h.Classroom.TeacherAddClassMember)
		teacher.POST("/classes/:id/members/approve-all", h.Classroom.TeacherApproveAllClassMembers)
		teacher.PATCH("/classes/:id/members/:studentId/approve", h.Classroom.TeacherApproveClassMember)
		teacher.DELETE("/classes/:id/members/:studentId/reject", h.Classroom.TeacherRejectClassMember)
		teacher.DELETE("/classes/:id/members/:studentId", h.Classroom.TeacherRemoveClassMember)
		teacher.GET("/classes/:id/gradebook", h.Classroom.TeacherGetClassGradebook)
		teacher.POST("/classes/:id/announcements", h.Classroom.TeacherCreateAnnouncement)
		teacher.PUT("/classes/:id/announcements/:announcementId", h.Classroom.TeacherUpdateAnnouncement)
		teacher.DELETE("/classes/:id/announcements/:announcementId", h.Classroom.TeacherDeleteAnnouncement)
		if h.Upload != nil {
			teacher.POST("/uploads", h.Upload.TeacherUpload)
		}
		if h.Excel != nil {
			teacher.GET("/templates/:type", h.Excel.DownloadTemplate)
			teacher.POST("/students/import", h.Excel.ImportStudents)
			teacher.POST("/classes/:id/members/import", h.Excel.ImportClassMembers)
			teacher.POST("/exams/:id/questions/import", h.Excel.ImportExamQuestions)
			teacher.POST("/question-bank/import", h.Excel.ImportQuestionBank)
			teacher.GET("/classes/:id/gradebook/export", h.Excel.ExportClassGradebookXLSX)
			teacher.GET("/exams/:id/results/export-xlsx", h.Excel.ExportExamResultsXLSX)
		}
	}

	student := api.Group("/student")
	student.Use(authMiddleware, middleware.RequireRole(models.RoleStudent))
	{
		student.GET("/exams/available", h.ExamTaking.StudentGetAvailableExams)
		student.GET("/exams/lookup", middleware.UserOrIPRateLimit(cfg.RateLimit.LookupMax, cfg.RateLimit.LookupWindow, cfg.RateLimit.Disabled), h.ExamTaking.StudentLookupExam)
		student.GET("/history", h.Appeal.StudentGetHistory)
		student.GET("/history/:submissionId", h.Appeal.StudentGetHistoryDetail)
		student.POST("/appeals", h.Appeal.StudentCreateAppeal)
		student.GET("/attempts", h.ExamTaking.StudentListAttempts)
		student.POST("/exams/:id/start", middleware.UserOrIPRateLimit(cfg.RateLimit.LookupMax, cfg.RateLimit.LookupWindow, cfg.RateLimit.Disabled), h.ExamTaking.StudentStartExam)
		student.POST("/attempts/:attempt_id/save", h.ExamTaking.StudentSaveAnswers)
		student.POST("/attempts/:attempt_id/submit", h.ExamTaking.StudentSubmitExam)
		student.POST("/attempts/:attempt_id/violation", h.ExamTaking.StudentRecordViolation)
		student.GET("/attempts/:attempt_id/status", h.ExamTaking.StudentGetAttemptStatus)
		student.GET("/attempts/:attempt_id/result", h.ExamTaking.StudentGetResult)
		if h.V22 != nil {
			student.GET("/mistakes", h.V22.StudentGetMistakes)
		}
		student.POST("/classes/join", middleware.UserOrIPRateLimit(cfg.RateLimit.LookupMax, cfg.RateLimit.LookupWindow, cfg.RateLimit.Disabled), h.Classroom.StudentJoinClass)
	}

	common := api.Group("")
	common.Use(authMiddleware)
	{
		common.GET("/profile", h.User.GetProfile)
		common.PUT("/profile", h.User.UpdateProfile)
		common.POST("/profile/revoke-sessions", h.User.RevokeSessions)
		common.GET("/users/directory", h.User.GetDirectory)
		common.GET("/classes", h.Classroom.ListClasses)
		common.GET("/classes/:id", h.Classroom.GetClassDetail)
		common.GET("/classes/:id/announcements", h.Classroom.ListClassAnnouncements)
		common.GET("/classes/:id/announcements/:announcementId/download", h.Classroom.DownloadAnnouncementAttachment)
		common.GET("/exams/schedule", h.ExamTaking.GetExamSchedule)
		if h.Catalog != nil {
			common.GET("/catalog/departments", h.Catalog.ListDepartments)
			common.GET("/catalog/semesters", h.Catalog.ListSemesters)
		}
	}

	notifications := api.Group("/notifications")
	notifications.Use(authMiddleware)
	{
		notifications.GET("", h.Notification.GetNotifications)
		notifications.PATCH("/:id/read", h.Notification.MarkNotificationAsRead)
		notifications.PATCH("/read-all", h.Notification.MarkAllNotificationsAsRead)
		notifications.DELETE("/clear-read", h.Notification.ClearReadNotifications)
		notifications.DELETE("/:id", h.Notification.DeleteNotification)
	}

	if h.SystemLog != nil || h.Catalog != nil {
		admin := api.Group("/admin")
		admin.Use(authMiddleware, middleware.RequireAdmin())
		{
			if h.SystemLog != nil {
				admin.GET("/system-logs", h.SystemLog.QuerySystemLogs)
			}
			if h.Catalog != nil {
				admin.GET("/overview", h.Catalog.AdminOverview)
				admin.GET("/audit-logs", h.Catalog.AdminListAuditLogs)
				admin.POST("/departments", h.Catalog.AdminCreateDepartment)
				admin.PUT("/departments/:id", h.Catalog.AdminUpdateDepartment)
				admin.DELETE("/departments/:id", h.Catalog.AdminDeleteDepartment)
				admin.POST("/semesters", h.Catalog.AdminCreateSemester)
				admin.PUT("/semesters/:id", h.Catalog.AdminUpdateSemester)
				admin.PATCH("/semesters/:id/set-current", h.Catalog.AdminSetCurrentSemester)
			}
		}
	}

	return r
}
