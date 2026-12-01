package server

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"os"
	"time"

	"exam-system-mvp/config"
	"exam-system-mvp/handlers"
	"exam-system-mvp/middleware"
	"exam-system-mvp/repository"
	"exam-system-mvp/router"
	"exam-system-mvp/service"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// Server wires all application dependencies (repositories, services, handlers, router)
// and owns the HTTP server and background worker lifecycles.
type Server struct {
	cfg               *config.Config
	db                *gorm.DB
	logger            *slog.Logger
	engine            *gin.Engine
	httpServer        *http.Server
	examTakingService service.ExamTakingService
}

// New constructs a Server by wiring repositories, services, handlers, router, and http.Server once at startup.
func New(cfg *config.Config, db *gorm.DB) *Server {
	if cfg == nil {
		cfg = config.LoadFromEnv()
	}

	var logWriter io.Writer = os.Stdout
	if gin.Mode() == gin.TestMode {
		logWriter = io.Discard
	}
	logger := middleware.NewLogger(cfg.Log.Level, cfg.Log.Format, logWriter)

	// 1. Repositories
	userRepo := repository.NewUserRepository(db)
	notifRepo := repository.NewNotificationRepository(db)
	classRepo := repository.NewClassroomRepository(db)
	examRepo := repository.NewExamRepository(db)
	appealRepo := repository.NewAppealRepository(db)

	// 2. Services
	notifSvc := service.NewNotificationService(notifRepo)
	authSvc := service.NewAuthService(userRepo, cfg.JWT)
	userSvc := service.NewUserService(userRepo, notifSvc)
	classSvc := service.NewClassroomService(classRepo, userRepo, notifSvc)
	examSvc := service.NewExamService(examRepo, userRepo, notifSvc)
	examTakingSvc := service.NewExamTakingService(examRepo, classRepo, userRepo)
	appealSvc := service.NewAppealService(appealRepo, examRepo, notifSvc)

	// 3. Handlers
	h := router.Handlers{
		Auth:         handlers.NewAuthHandler(authSvc),
		User:         handlers.NewUserHandler(userSvc),
		Classroom:    handlers.NewClassroomHandler(classSvc),
		Exam:         handlers.NewExamHandler(examSvc),
		ExamTaking:   handlers.NewExamTakingHandler(examTakingSvc),
		Appeal:       handlers.NewAppealHandler(appealSvc),
		Notification: handlers.NewNotificationHandler(notifSvc),
	}

	// 4. Router & HTTP Server
	engine := router.SetupRouter(cfg, db, h, logger)
	httpSrv := &http.Server{
		Addr:              ":" + cfg.Server.Port,
		Handler:           engine,
		ReadHeaderTimeout: 10 * time.Second,
	}

	return &Server{
		cfg:               cfg,
		db:                db,
		logger:            logger,
		engine:            engine,
		httpServer:        httpSrv,
		examTakingService: examTakingSvc,
	}
}

// Engine returns the underlying Gin engine (useful for HTTP integration tests).
func (s *Server) Engine() *gin.Engine {
	return s.engine
}

// StartWorkers launches background workers bound to the provided context.
func (s *Server) StartWorkers(ctx context.Context) {
	interval := s.cfg.Worker.AutoSubmitInterval
	if interval <= 0 {
		interval = time.Second
	}

	go func() {
		ticker := time.NewTicker(interval)
		defer ticker.Stop()

		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				if s.db != nil {
					if err := s.examTakingService.AutoSubmitExpiredAttempts(); err != nil {
						s.logger.Error("Auto-submit worker error", slog.Any("error", err))
					}
				}
			}
		}
	}()
}

// Start begins serving HTTP requests on the configured port.
func (s *Server) Start() error {
	s.logger.Info("Server listening", slog.String("addr", s.httpServer.Addr))
	return s.httpServer.ListenAndServe()
}

// Shutdown gracefully stops the HTTP server within the given context deadline.
func (s *Server) Shutdown(ctx context.Context) error {
	return s.httpServer.Shutdown(ctx)
}
