package logger

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"gorm.io/gorm"
	gormlogger "gorm.io/gorm/logger"
)

// GormSlogLogger bridges GORM query/lifecycle logging into slog with automatic
// trace_id propagation from ctx (supplied by db.WithContext(ctx)).
type GormSlogLogger struct {
	log                       *slog.Logger
	level                     gormlogger.LogLevel
	slowThreshold             time.Duration
	ignoreRecordNotFoundError bool
}

// NewGormLogger creates a GORM logger adapter backed by slog.
func NewGormLogger(l *slog.Logger, slowThreshold time.Duration, logLevel string) gormlogger.Interface {
	if l == nil {
		l = slog.Default()
	}
	if slowThreshold <= 0 {
		slowThreshold = 200 * time.Millisecond
	}
	return &GormSlogLogger{
		log:                       l,
		level:                     parseGormLevel(logLevel),
		slowThreshold:             slowThreshold,
		ignoreRecordNotFoundError: true,
	}
}

func parseGormLevel(level string) gormlogger.LogLevel {
	switch ParseLevel(level) {
	case slog.LevelDebug:
		return gormlogger.Info
	case slog.LevelWarn:
		return gormlogger.Warn
	case slog.LevelError:
		return gormlogger.Error
	default:
		return gormlogger.Warn
	}
}

func (g *GormSlogLogger) LogMode(level gormlogger.LogLevel) gormlogger.Interface {
	cp := *g
	cp.level = level
	return &cp
}

func (g *GormSlogLogger) Info(ctx context.Context, msg string, data ...interface{}) {
	if g.level >= gormlogger.Info {
		g.log.InfoContext(ctx, fmt.Sprintf(msg, data...), slog.String("component", "gorm"))
	}
}

func (g *GormSlogLogger) Warn(ctx context.Context, msg string, data ...interface{}) {
	if g.level >= gormlogger.Warn {
		g.log.WarnContext(ctx, fmt.Sprintf(msg, data...), slog.String("component", "gorm"))
	}
}

func (g *GormSlogLogger) Error(ctx context.Context, msg string, data ...interface{}) {
	if g.level >= gormlogger.Error {
		g.log.ErrorContext(ctx, fmt.Sprintf(msg, data...), slog.String("component", "gorm"))
	}
}

func (g *GormSlogLogger) Trace(ctx context.Context, begin time.Time, fc func() (sql string, rowsAffected int64), err error) {
	if g.level <= gormlogger.Silent {
		return
	}

	elapsed := time.Since(begin)
	latencyMs := float64(elapsed.Microseconds()) / 1000.0

	switch {
	case err != nil && g.level >= gormlogger.Error && (!errors.Is(err, gorm.ErrRecordNotFound) || !g.ignoreRecordNotFoundError):
		sql, rows := fc()
		g.log.ErrorContext(ctx, "GORM query error",
			slog.String("component", "gorm"),
			slog.Float64("latency_ms", latencyMs),
			slog.Int64("rows", rows),
			slog.String("sql", sql),
			slog.Any("error", err),
		)
	case g.slowThreshold > 0 && elapsed > g.slowThreshold && g.level >= gormlogger.Warn:
		sql, rows := fc()
		g.log.WarnContext(ctx, "GORM slow query",
			slog.String("component", "gorm"),
			slog.Float64("latency_ms", latencyMs),
			slog.Int64("rows", rows),
			slog.String("sql", sql),
		)
	case g.level >= gormlogger.Info:
		sql, rows := fc()
		g.log.DebugContext(ctx, "GORM query",
			slog.String("component", "gorm"),
			slog.Float64("latency_ms", latencyMs),
			slog.Int64("rows", rows),
			slog.String("sql", sql),
		)
	}
}
