package server

import (
	"context"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"time"

	"exam-system-mvp/config"
	"exam-system-mvp/handlers"
	"exam-system-mvp/logger"
	"exam-system-mvp/mailer"
	"exam-system-mvp/middleware"
	"exam-system-mvp/repository"
	"exam-system-mvp/router"
	"exam-system-mvp/service"
	"exam-system-mvp/sse"
	"exam-system-mvp/storage"

	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
	"gorm.io/gorm"
)

// Server wires all application dependencies (repositories, services, handlers, router)
// and owns the HTTP server and background worker lifecycles.
type Server struct {
	cfg               *config.Config
	db                *gorm.DB
	logger            *slog.Logger
	closeLog          func() error
	engine            *gin.Engine
	httpServer        *http.Server
	examTakingService service.ExamTakingService
	sseHub            *sse.Hub
	redisClient       *redis.Client
	mailClient        mailer.Mailer

	workerMu     sync.Mutex
	workerCancel context.CancelFunc
	workerWG     sync.WaitGroup
}

// New constructs a Server using a logger derived from cfg.Log (discarded in gin.TestMode).
func New(cfg *config.Config, db *gorm.DB) *Server {
	if cfg == nil {
		cfg = config.LoadFromEnv()
	}

	var (
		appLogger *slog.Logger
		closeFn   func() error
	)
	if gin.Mode() == gin.TestMode {
		appLogger, closeFn, _ = logger.New(logger.Options{
			Level:         cfg.Log.Level,
			Format:        cfg.Log.Format,
			Service:       "exam-system-mvp",
			Env:           cfg.Env,
			DisableStdout: true,
		})
	} else {
		var err error
		disableStdout := !cfg.Log.ToStdout && strings.TrimSpace(cfg.Log.FilePath) != ""
		appLogger, closeFn, err = logger.New(logger.Options{
			Level:         cfg.Log.Level,
			Format:        cfg.Log.Format,
			Service:       "exam-system-mvp",
			Env:           cfg.Env,
			FilePath:      cfg.Log.FilePath,
			DailySplit:    cfg.Log.DailySplit,
			MaxSizeMB:     cfg.Log.MaxSizeMB,
			MaxBackups:    cfg.Log.MaxBackups,
			MaxAgeDays:    cfg.Log.MaxAgeDays,
			DisableStdout: disableStdout,
		})
		if err != nil {
			appLogger = logger.NewFromWriter(cfg.Log.Level, cfg.Log.Format, nil)
			appLogger.Warn("Failed to open log file, falling back to stdout only", slog.Any("error", err))
		}
	}

	srv := NewWithLogger(cfg, db, appLogger)
	srv.closeLog = closeFn
	return srv
}

// NewWithLogger constructs a Server with an explicitly provided *slog.Logger.
func NewWithLogger(cfg *config.Config, db *gorm.DB, appLogger *slog.Logger) *Server {
	if cfg == nil {
		cfg = config.LoadFromEnv()
	}
	if appLogger == nil {
		appLogger = slog.Default()
	}

	// 1. Repositories
	userRepo := repository.NewUserRepository(db)
	notifRepo := repository.NewNotificationRepository(db)
	classRepo := repository.NewClassroomRepository(db)
	examRepo := repository.NewExamRepository(db)
	appealRepo := repository.NewAppealRepository(db)

	// 2. Services, Real-Time SSE Hub, Optional Redis Bridge, Mailer & Object Storage
	sseHub := sse.NewHub()
	var redisClient *redis.Client
	if strings.TrimSpace(cfg.Redis.Addr) != "" {
		rdb := redis.NewClient(&redis.Options{
			Addr:     cfg.Redis.Addr,
			Password: cfg.Redis.Password,
			DB:       cfg.Redis.DB,
		})
		pingCtx, pingCancel := context.WithTimeout(context.Background(), 2*time.Second)
		if err := rdb.Ping(pingCtx).Err(); err != nil {
			appLogger.Warn("Redis configured but unreachable; continuing with local in-memory SSE & rate limiting",
				slog.String("component", "system"),
				slog.String("redis_addr", cfg.Redis.Addr),
				slog.Any("error", err),
			)
			_ = rdb.Close()
		} else {
			redisClient = rdb
			sseHub.AttachRedis(context.Background(), rdb)
			middleware.SetRedisRateLimitClient(rdb)
			appLogger.Info("Redis connected for distributed SSE Pub/Sub and rate limiting",
				slog.String("component", "system"),
				slog.String("event", "system.redis.connected"),
				slog.String("redis_addr", cfg.Redis.Addr),
			)
		}
		pingCancel()
	}

	mailClient := mailer.New(cfg.SMTP)
	objStore := storage.New(cfg.Storage)
	metricsReg := middleware.NewMetricsRegistry(db, sseHub, cfg.Metrics.Token)

	notifSvc := service.NewNotificationService(notifRepo, appLogger)
	notifSvc.SetEventPublisher(sseHub)
	authSvc := service.NewAuthService(userRepo, cfg.JWT)
	authSvc.SetSessionDisconnector(sseHub)
	userSvc := service.NewUserService(userRepo, notifSvc)
	userSvc.SetSessionDisconnector(sseHub)
	classSvc := service.NewClassroomService(classRepo, userRepo, notifSvc)
	examSvc := service.NewExamService(examRepo, userRepo, notifSvc)
	examSvc.SetEventPublisher(sseHub)
	examSvc.SetSessionDisconnector(sseHub)
	examTakingSvc := service.NewExamTakingService(examRepo, classRepo, userRepo, cfg.Exam)
	examTakingSvc.SetEventPublisher(sseHub)
	appealSvc := service.NewAppealService(appealRepo, examRepo, notifSvc, cfg.Exam.AppealWindow)

	// 3. Handlers
	uploadHandler := handlers.NewUploadHandler(cfg.Storage.LocalDir, db)
	uploadHandler.SetStorage(objStore)
	authHandler := handlers.NewAuthHandler(authSvc)
	authV2Handler := handlers.NewAuthV2Handler(db, cfg, mailClient, sseHub)
	authHandler.SetV2Handler(authV2Handler)

	h := router.Handlers{
		Auth:         authHandler,
		AuthV2:       authV2Handler,
		User:         handlers.NewUserHandler(userSvc),
		Classroom:    handlers.NewClassroomHandler(classSvc, uploadHandler),
		Exam:         handlers.NewExamHandler(examSvc),
		ExamTaking:   handlers.NewExamTakingHandler(examTakingSvc),
		Appeal:       handlers.NewAppealHandler(appealSvc),
		Notification: handlers.NewNotificationHandler(notifSvc),
		Upload:       uploadHandler,
		SSE:          handlers.NewSSEHandler(sseHub),
		SystemLog:    handlers.NewSystemLogHandler(cfg.Log.FilePath),
		Catalog:      handlers.NewCatalogHandler(db, sseHub),
		Excel:        handlers.NewExcelHandler(db, examSvc, classSvc),
		V22:          handlers.NewV22FeaturesHandler(db, examSvc, notifSvc, sseHub),
		Metrics:      metricsReg,
	}

	// 4. Router & HTTP Server
	engine := router.SetupRouter(cfg, db, h, appLogger)
	httpSrv := &http.Server{
		Addr:              ":" + cfg.Server.Port,
		Handler:           engine,
		ErrorLog:          slog.NewLogLogger(appLogger.Handler(), slog.LevelError),
		ReadHeaderTimeout: cfg.Server.ReadHeaderTimeout,
		ReadTimeout:       cfg.Server.ReadTimeout,
		WriteTimeout:      cfg.Server.WriteTimeout,
		IdleTimeout:       cfg.Server.IdleTimeout,
	}

	return &Server{
		cfg:               cfg,
		db:                db,
		logger:            appLogger,
		engine:            engine,
		httpServer:        httpSrv,
		examTakingService: examTakingSvc,
		sseHub:            sseHub,
		redisClient:       redisClient,
		mailClient:        mailClient,
	}
}

// Mailer exposes the configured mailer (used by integration tests to inspect dev outbox OTPs).
func (s *Server) Mailer() mailer.Mailer {
	return s.mailClient
}

// Engine returns the underlying Gin engine (useful for HTTP integration tests).
func (s *Server) Engine() *gin.Engine {
	return s.engine
}

// StartWorkers launches background workers bound to the provided context.
func (s *Server) StartWorkers(ctx context.Context) {
	interval := s.cfg.Worker.AutoSubmitInterval
	if interval <= 0 {
		interval = 5 * time.Second
	}

	workerRootCtx, cancel := context.WithCancel(ctx)
	s.workerMu.Lock()
	if s.workerCancel != nil {
		s.workerCancel()
	}
	s.workerCancel = cancel
	s.workerMu.Unlock()

	s.workerWG.Add(1)
	go func() {
		defer s.workerWG.Done()
		ticker := time.NewTicker(interval)
		defer ticker.Stop()

		for {
			select {
			case <-workerRootCtx.Done():
				return
			case <-ticker.C:
				if s.db != nil {
					workerCtx := logger.WithTraceID(workerRootCtx, "worker-"+logger.NewTraceID()[:12])
					if err := s.examTakingService.AutoSubmitExpiredAttempts(workerCtx); err != nil {
						if workerRootCtx.Err() == nil {
							s.logger.ErrorContext(workerCtx, "Auto-submit worker error",
								slog.String("component", "worker"),
								slog.String("event", "worker.auto_submit.error"),
								slog.Any("error", err),
							)
						}
					}
				}
			}
		}
	}()
}

// Start begins serving HTTP requests on the configured port.
func (s *Server) Start() error {
	s.logger.Info("Server listening",
		slog.String("component", "system"),
		slog.String("event", "system.server.start"),
		slog.String("addr", s.httpServer.Addr),
	)
	return s.httpServer.ListenAndServe()
}

// Shutdown gracefully stops the HTTP server, waits for background workers to exit,
// and flushes/closes the log file handle.
func (s *Server) Shutdown(ctx context.Context) error {
	if s.sseHub != nil {
		s.sseHub.CloseAll()
	}
	err := s.httpServer.Shutdown(ctx)

	s.workerMu.Lock()
	cancel := s.workerCancel
	s.workerCancel = nil
	s.workerMu.Unlock()
	if cancel != nil {
		cancel()
	}
	s.workerWG.Wait()

	if s.redisClient != nil {
		middleware.SetRedisRateLimitClient(nil)
		_ = s.redisClient.Close()
	}
	if s.closeLog != nil {
		_ = s.closeLog()
	}
	return err
}
