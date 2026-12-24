package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"

	"exam-system-mvp/config"
	"exam-system-mvp/logger"
	"exam-system-mvp/models"
	"exam-system-mvp/server"

	"github.com/gin-gonic/gin"
)

// @title Online Exam System API
// @version 1.6
// @description REST API cho he thong thi trac nghiem truc tuyen dai hoc (Golang Gin, GORM, PostgreSQL/SQLite).
// @BasePath /
// @securityDefinitions.apikey BearerAuth
// @in header
// @name Authorization
// @description Nhap JWT token theo dinh dang: Bearer <token>

func main() {
	cfg := config.Load()
	if cfg.Log.FilePath == "" {
		cfg.Log.FilePath = "logs/app.log"
	}

	// Keep CLI/stdout silent by default: suppress Gin debug route dumps and write all
	// structured JSON logs to the rotating log file (unless LOG_TO_STDOUT=true).
	if strings.TrimSpace(os.Getenv("GIN_MODE")) == "" {
		gin.SetMode(gin.ReleaseMode)
	}
	if !cfg.Log.ToStdout {
		gin.DefaultWriter = io.Discard
		gin.DefaultErrorWriter = io.Discard
	}

	appLogger, closeLog, err := logger.New(logger.Options{
		Level:         cfg.Log.Level,
		Format:        cfg.Log.Format,
		Service:       "exam-system-mvp",
		Env:           cfg.Env,
		FilePath:      cfg.Log.FilePath,
		DailySplit:    cfg.Log.DailySplit,
		MaxSizeMB:     cfg.Log.MaxSizeMB,
		MaxBackups:    cfg.Log.MaxBackups,
		MaxAgeDays:    cfg.Log.MaxAgeDays,
		DisableStdout: !cfg.Log.ToStdout,
	})
	if err != nil {
		slog.Error("Failed to initialize logger", slog.Any("error", err))
		os.Exit(1)
	}
	defer func() {
		_ = closeLog()
	}()
	slog.SetDefault(appLogger)
	appLogger.Info("Structured logger initialized",
		slog.String("component", "system"),
		slog.String("event", "system.logger.ready"),
		slog.String("log_file", cfg.Log.FilePath),
		slog.Bool("daily_split", cfg.Log.DailySplit),
		slog.Int("max_age_days", cfg.Log.MaxAgeDays),
		slog.Bool("env_file_loaded", cfg.EnvFileLoaded),
	)

	if err := cfg.Validate(); err != nil {
		appLogger.Error("Invalid application configuration", slog.Any("error", err))
		_, _ = fmt.Fprintf(os.Stderr, "startup error: invalid configuration: %v\n", err)
		os.Exit(1)
	}

	db, err := config.ConnectDatabase(cfg.Database, appLogger, cfg.Log.Level)
	if err != nil {
		appLogger.Error("Failed to connect database", slog.Any("error", err))
		_, _ = fmt.Fprintf(os.Stderr, "startup error: database connection failed: %v\n", err)
		os.Exit(1)
	}
	if err := models.Migrate(db); err != nil {
		appLogger.Error("Database migration failed", slog.Any("error", err))
		_, _ = fmt.Fprintf(os.Stderr, "startup error: database migration failed: %v\n", err)
		os.Exit(1)
	}
	seedDemoEnabled := !strings.EqualFold(strings.TrimSpace(os.Getenv("SEED_DEMO_DATASET")), "false")
	resetDemoRaw := strings.ToLower(strings.TrimSpace(os.Getenv("RESET_DEMO_DATA_ON_START")))
	resetDemoOnStart := resetDemoRaw == "true" || resetDemoRaw == "1" || resetDemoRaw == "yes"
	if seedDemoEnabled && resetDemoOnStart {
		appLogger.Warn("RESET_DEMO_DATA_ON_START is enabled: wiping database and restoring pristine demo snapshot")
		if err := models.ResetAllData(db); err != nil {
			appLogger.Error("Failed to reset demo database on startup", slog.Any("error", err))
			_, _ = fmt.Fprintf(os.Stderr, "startup error: demo database reset failed: %v\n", err)
			os.Exit(1)
		}
	}

	models.SeedData(db, cfg.Security.PrimaryTeacherEmail)
	if seedDemoEnabled {
		models.SeedDemoShowcaseData(db, cfg.Security.PrimaryTeacherEmail)
	}

	srv := server.NewWithLogger(cfg, db, appLogger)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	srv.StartWorkers(ctx)

	errCh := make(chan error, 1)
	go func() {
		if err := srv.Start(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
		close(errCh)
	}()

	select {
	case err := <-errCh:
		if err != nil {
			appLogger.Error("Server error", slog.Any("error", err))
			os.Exit(1)
		}
	case <-ctx.Done():
		appLogger.Info("Shutting down server...")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), cfg.Server.ShutdownTimeout)
		defer cancel()
		if err := srv.Shutdown(shutdownCtx); err != nil {
			appLogger.Error("Server forced to shutdown", slog.Any("error", err))
			os.Exit(1)
		}
	}
}
