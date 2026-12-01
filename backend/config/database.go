package config

import (
	"fmt"
	"log/slog"
	"strings"

	"exam-system-mvp/logger"

	"gorm.io/driver/postgres"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

// buildSQLiteDSN ensures every pooled SQLite connection enforces foreign keys,
// respects busy_timeout, and uses BEGIN IMMEDIATE transactions to avoid
// SHARED->RESERVED upgrade deadlocks under concurrent writes.
func buildSQLiteDSN(path string, busyTimeoutMs int) string {
	if busyTimeoutMs <= 0 {
		busyTimeoutMs = defaultDBBusyTimeoutMs
	}
	if path == ":memory:" {
		path = "file::memory:?cache=shared"
	}
	sep := "?"
	if strings.Contains(path, "?") {
		sep = "&"
	}
	lower := strings.ToLower(path)
	isMemory := strings.Contains(lower, ":memory:") || strings.Contains(lower, "mode=memory")
	var params []string
	if !isMemory && !strings.Contains(lower, "_journal_mode") {
		params = append(params, "_journal_mode=WAL")
	}
	if !strings.Contains(lower, "_foreign_keys") {
		params = append(params, "_foreign_keys=on")
	}
	if !strings.Contains(lower, "_busy_timeout") {
		params = append(params, fmt.Sprintf("_busy_timeout=%d", busyTimeoutMs))
	}
	if !strings.Contains(lower, "_txlock") {
		params = append(params, "_txlock=immediate")
	}
	if len(params) == 0 {
		return path
	}
	return path + sep + strings.Join(params, "&")
}

// ConnectDatabase opens a GORM database handle configured with the slog adapter,
// connection pool limits, and SQLite WAL/foreign_keys/busy_timeout pragmas when using sqlite.
func ConnectDatabase(dbCfg DatabaseConfig, appLogger *slog.Logger, logLevel string) (*gorm.DB, error) {
	if appLogger == nil {
		appLogger = slog.Default()
	}

	gormLog := logger.NewGormLogger(appLogger, dbCfg.SlowQueryThreshold, logLevel)

	var (
		db  *gorm.DB
		err error
	)

	if dbCfg.Driver == "sqlite" {
		dsn := buildSQLiteDSN(dbCfg.Path, dbCfg.BusyTimeoutMs)
		db, err = gorm.Open(sqlite.Open(dsn), &gorm.Config{
			Logger: gormLog,
		})
		if err != nil {
			return nil, fmt.Errorf("connect sqlite database: %w", err)
		}
		EnableSQLitePragmas(db, dbCfg.BusyTimeoutMs)
		if strings.Contains(strings.ToLower(dsn), "cache=shared") {
			dbCfg.MaxOpenConns = 1
		}
		configurePool(db, dbCfg, appLogger)
		appLogger.Info("SQLite database connection established",
			slog.String("path", dbCfg.Path),
			slog.Int("busy_timeout_ms", dbCfg.BusyTimeoutMs),
		)
		return db, nil
	}

	dsn := fmt.Sprintf(
		"host=%s port=%s user=%s password=%s dbname=%s sslmode=%s TimeZone=%s",
		dbCfg.Host,
		dbCfg.Port,
		dbCfg.User,
		dbCfg.Password,
		dbCfg.Name,
		dbCfg.SSLMode,
		dbCfg.TimeZone,
	)

	db, err = gorm.Open(postgres.Open(dsn), &gorm.Config{
		Logger: gormLog,
	})
	if err != nil {
		return nil, fmt.Errorf("connect postgres database: %w", err)
	}

	configurePool(db, dbCfg, appLogger)
	appLogger.Info("PostgreSQL database connection established",
		slog.String("host", dbCfg.Host),
		slog.String("port", dbCfg.Port),
		slog.String("name", dbCfg.Name),
	)
	return db, nil
}

func configurePool(db *gorm.DB, dbCfg DatabaseConfig, appLogger *slog.Logger) {
	sqlDB, err := db.DB()
	if err != nil {
		appLogger.Warn("Failed to obtain underlying sql.DB for pool configuration", slog.Any("error", err))
		return
	}
	if dbCfg.MaxOpenConns > 0 {
		sqlDB.SetMaxOpenConns(dbCfg.MaxOpenConns)
	}
	if dbCfg.MaxIdleConns >= 0 {
		sqlDB.SetMaxIdleConns(dbCfg.MaxIdleConns)
	}
	if dbCfg.ConnMaxLifetime > 0 {
		sqlDB.SetConnMaxLifetime(dbCfg.ConnMaxLifetime)
	}
	if dbCfg.ConnMaxIdleTime > 0 {
		sqlDB.SetConnMaxIdleTime(dbCfg.ConnMaxIdleTime)
	}
}

// EnableSQLitePragmas enables foreign_keys enforcement, WAL mode, and busy_timeout
// to ensure relational integrity and prevent SQLite 'database is locked' errors.
func EnableSQLitePragmas(db *gorm.DB, busyTimeoutMs int) {
	if db == nil {
		return
	}
	if busyTimeoutMs <= 0 {
		busyTimeoutMs = defaultDBBusyTimeoutMs
	}
	db.Exec("PRAGMA foreign_keys = ON;")
	db.Exec("PRAGMA journal_mode=WAL;")
	db.Exec(fmt.Sprintf("PRAGMA busy_timeout=%d;", busyTimeoutMs))
}
