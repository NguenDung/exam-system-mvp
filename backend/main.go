package main

import (
	"context"
	"errors"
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
)

// @title Online Exam System API
// @version 1.0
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

	appLogger, closeLog, err := logger.New(logger.Options{
		Level:      cfg.Log.Level,
		Format:     cfg.Log.Format,
		FilePath:   cfg.Log.FilePath,
		MaxSizeMB:  cfg.Log.MaxSizeMB,
		MaxBackups: cfg.Log.MaxBackups,
	})
	if err != nil {
		slog.Error("Failed to initialize logger", slog.Any("error", err))
		os.Exit(1)
	}
	defer func() {
		_ = closeLog()
	}()
	slog.SetDefault(appLogger)

	if err := cfg.Validate(); err != nil {
		appLogger.Error("Invalid application configuration", slog.Any("error", err))
		os.Exit(1)
	}

	db, err := config.ConnectDatabase(cfg.Database, appLogger, cfg.Log.Level)
	if err != nil {
		appLogger.Error("Failed to connect database", slog.Any("error", err))
		os.Exit(1)
	}
	if err := models.Migrate(db); err != nil {
		appLogger.Error("Database migration failed", slog.Any("error", err))
		os.Exit(1)
	}
	models.SeedData(db, cfg.Security.PrimaryTeacherEmail)
	if !strings.EqualFold(strings.TrimSpace(os.Getenv("SEED_DEMO_DATASET")), "false") {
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
