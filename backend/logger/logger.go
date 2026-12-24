package logger

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

var dateDirPattern = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)

// Options configures the application slog.Logger.
type Options struct {
	Level         string    // debug | info | warn | error
	Format        string    // json | text
	Service       string    // optional service identifier attached to all log records
	Env           string    // optional runtime environment ("development", "production", ...)
	FilePath      string    // base path (e.g. "logs/app.log"); when DailySplit=true writes <dir>/YYYY-MM-DD/app.log
	ErrorFilePath string    // optional dedicated WARN/ERROR file (auto-derived as error.log when DailySplit=true)
	DailySplit    bool      // when true, writes daily folders <dir>/YYYY-MM-DD/app.log & error.log with age cleanup
	MaxSizeMB     int       // max file size in MB before rotation (default 10)
	MaxBackups    int       // max rotated backup files to retain per file (default 5)
	MaxAgeDays    int       // max daily log directories to keep when DailySplit=true (default 14; 0 = keep all)
	ExtraWriter   io.Writer // optional additional writer (primarily for tests)
	DisableStdout bool      // when true, omits os.Stdout (useful in tests and file-only production)
}

// New constructs a trace- and user-aware *slog.Logger with automatic secret redaction.
// Supports flat file rotation (DailySplit=false) as well as production daily split folders
// (<dir>/YYYY-MM-DD/app.log + <dir>/YYYY-MM-DD/error.log for WARN/ERROR) with retention cleanup.
// The returned closeFn flushes/closes all open file handles and is always safe to call.
func New(opts Options) (*slog.Logger, func() error, error) {
	writers := make([]io.Writer, 0, 3)
	closers := make([]io.Closer, 0, 2)

	if !opts.DisableStdout {
		writers = append(writers, os.Stdout)
	}

	var errWriter io.Writer
	filePath := strings.TrimSpace(opts.FilePath)
	errorFilePath := strings.TrimSpace(opts.ErrorFilePath)

	if filePath != "" {
		if opts.DailySplit {
			baseDir := filepath.Dir(filePath)
			baseName := filepath.Base(filePath)
			dw, err := newDailyRotatingFileWriter(baseDir, baseName, opts.MaxSizeMB, opts.MaxBackups, opts.MaxAgeDays)
			if err != nil {
				return nil, func() error { return nil }, err
			}
			writers = append(writers, dw)
			closers = append(closers, dw)

			errBaseName := "error.log"
			errDir := baseDir
			if errorFilePath != "" {
				errDir = filepath.Dir(errorFilePath)
				errBaseName = filepath.Base(errorFilePath)
			}
			edw, err := newDailyRotatingFileWriter(errDir, errBaseName, opts.MaxSizeMB, opts.MaxBackups, opts.MaxAgeDays)
			if err != nil {
				_ = dw.Close()
				return nil, func() error { return nil }, err
			}
			errWriter = edw
			closers = append(closers, edw)
		} else {
			rw, err := newRotatingFileWriter(filePath, opts.MaxSizeMB, opts.MaxBackups)
			if err != nil {
				return nil, func() error { return nil }, err
			}
			writers = append(writers, rw)
			closers = append(closers, rw)

			if errorFilePath != "" {
				erw, err := newRotatingFileWriter(errorFilePath, opts.MaxSizeMB, opts.MaxBackups)
				if err != nil {
					_ = rw.Close()
					return nil, func() error { return nil }, err
				}
				errWriter = erw
				closers = append(closers, erw)
			}
		}
	} else if errorFilePath != "" {
		erw, err := newRotatingFileWriter(errorFilePath, opts.MaxSizeMB, opts.MaxBackups)
		if err != nil {
			return nil, func() error { return nil }, err
		}
		errWriter = erw
		closers = append(closers, erw)
	}

	if opts.ExtraWriter != nil {
		writers = append(writers, opts.ExtraWriter)
	}

	var primaryWriter io.Writer = io.Discard
	switch len(writers) {
	case 1:
		primaryWriter = writers[0]
	default:
		if len(writers) > 1 {
			primaryWriter = io.MultiWriter(writers...)
		}
	}

	primaryHandler := buildBaseHandler(opts.Level, opts.Format, primaryWriter)
	var rootHandler slog.Handler = primaryHandler
	if errWriter != nil {
		errorHandler := buildBaseHandler("warn", opts.Format, errWriter)
		rootHandler = &fanoutHandler{handlers: []slog.Handler{primaryHandler, errorHandler}}
	}

	baseAttrs := make([]slog.Attr, 0, 2)
	if svc := strings.TrimSpace(opts.Service); svc != "" {
		baseAttrs = append(baseAttrs, slog.String("service", svc))
	}
	if env := strings.TrimSpace(opts.Env); env != "" {
		baseAttrs = append(baseAttrs, slog.String("env", env))
	}
	if len(baseAttrs) > 0 {
		rootHandler = rootHandler.WithAttrs(baseAttrs)
	}

	l := slog.New(&traceHandler{next: rootHandler})
	closeFn := func() error {
		var firstErr error
		for _, c := range closers {
			if err := c.Close(); err != nil && firstErr == nil {
				firstErr = err
			}
		}
		return firstErr
	}
	return l, closeFn, nil
}

// NewFromWriter constructs a trace- and user-aware *slog.Logger writing to w (defaults to os.Stdout).
func NewFromWriter(level, format string, w io.Writer) *slog.Logger {
	if w == nil {
		w = os.Stdout
	}
	return slog.New(&traceHandler{next: buildBaseHandler(level, format, w)})
}

func buildBaseHandler(level, format string, w io.Writer) slog.Handler {
	handlerOpts := &slog.HandlerOptions{
		Level:       ParseLevel(level),
		ReplaceAttr: RedactAttr,
	}
	if strings.EqualFold(strings.TrimSpace(format), "text") {
		return slog.NewTextHandler(w, handlerOpts)
	}
	return slog.NewJSONHandler(w, handlerOpts)
}

// ParseLevel maps a string log level to slog.Level (defaults to slog.LevelInfo).
func ParseLevel(level string) slog.Level {
	switch strings.ToLower(strings.TrimSpace(level)) {
	case "debug":
		return slog.LevelDebug
	case "warn", "warning":
		return slog.LevelWarn
	case "error":
		return slog.LevelError
	default:
		return slog.LevelInfo
	}
}

// fanoutHandler dispatches records to multiple slog.Handlers (e.g. app.log + WARN/ERROR error.log).
type fanoutHandler struct {
	handlers []slog.Handler
}

func (f *fanoutHandler) Enabled(ctx context.Context, level slog.Level) bool {
	for _, h := range f.handlers {
		if h.Enabled(ctx, level) {
			return true
		}
	}
	return false
}

func (f *fanoutHandler) Handle(ctx context.Context, r slog.Record) error {
	var firstErr error
	for _, h := range f.handlers {
		if !h.Enabled(ctx, r.Level) {
			continue
		}
		if err := h.Handle(ctx, r.Clone()); err != nil && firstErr == nil {
			firstErr = err
		}
	}
	return firstErr
}

func (f *fanoutHandler) WithAttrs(attrs []slog.Attr) slog.Handler {
	next := make([]slog.Handler, len(f.handlers))
	for i, h := range f.handlers {
		next[i] = h.WithAttrs(attrs)
	}
	return &fanoutHandler{handlers: next}
}

func (f *fanoutHandler) WithGroup(name string) slog.Handler {
	next := make([]slog.Handler, len(f.handlers))
	for i, h := range f.handlers {
		next[i] = h.WithGroup(name)
	}
	return &fanoutHandler{handlers: next}
}

// traceHandler automatically enriches every slog record with trace_id and authenticated
// user identity (user_id, user_email, user_role, session_id) from ctx whenever absent.
type traceHandler struct {
	next slog.Handler
}

func (h *traceHandler) Enabled(ctx context.Context, level slog.Level) bool {
	return h.next.Enabled(ctx, level)
}

func (h *traceHandler) Handle(ctx context.Context, r slog.Record) error {
	traceID := TraceIDFromContext(ctx)
	actor, hasActor := ActorFromContext(ctx)
	if traceID == "" && !hasActor {
		return h.next.Handle(ctx, r)
	}

	var hasTraceID, hasUserID, hasUserEmail, hasUserRole, hasSessionID bool
	r.Attrs(func(a slog.Attr) bool {
		switch a.Key {
		case "trace_id":
			hasTraceID = true
		case "user_id":
			hasUserID = true
		case "user_email":
			hasUserEmail = true
		case "user_role":
			hasUserRole = true
		case "session_id":
			hasSessionID = true
		}
		return true
	})

	extra := make([]slog.Attr, 0, 5)
	if traceID != "" && !hasTraceID {
		extra = append(extra, slog.String("trace_id", traceID))
	}
	if hasActor {
		if actor.UserID > 0 && !hasUserID {
			extra = append(extra, slog.Uint64("user_id", uint64(actor.UserID)))
		}
		if actor.Email != "" && !hasUserEmail {
			extra = append(extra, slog.String("user_email", actor.Email))
		}
		if actor.Role != "" && !hasUserRole {
			extra = append(extra, slog.String("user_role", actor.Role))
		}
		if actor.SessionPrefix != "" && !hasSessionID {
			extra = append(extra, slog.String("session_id", actor.SessionPrefix))
		}
	}
	if len(extra) > 0 {
		r = r.Clone()
		r.AddAttrs(extra...)
	}
	return h.next.Handle(ctx, r)
}

func (h *traceHandler) WithAttrs(attrs []slog.Attr) slog.Handler {
	return &traceHandler{next: h.next.WithAttrs(attrs)}
}

func (h *traceHandler) WithGroup(name string) slog.Handler {
	return &traceHandler{next: h.next.WithGroup(name)}
}

// dailyRotatingFileWriter organizes log files into <baseDir>/<YYYY-MM-DD>/<fileName>,
// rotates by size within each day, rolls over automatically at midnight, and prunes
// directories older than maxAgeDays.
type dailyRotatingFileWriter struct {
	mu          sync.Mutex
	baseDir     string
	fileName    string
	maxSizeMB   int
	maxBackups  int
	maxAgeDays  int
	nowFn       func() time.Time
	currentDate string
	active      *rotatingFileWriter
	closed      bool
}

func newDailyRotatingFileWriter(baseDir, fileName string, maxSizeMB, maxBackups, maxAgeDays int) (*dailyRotatingFileWriter, error) {
	if strings.TrimSpace(baseDir) == "" {
		baseDir = "logs"
	}
	if strings.TrimSpace(fileName) == "" {
		fileName = "app.log"
	}
	if maxSizeMB <= 0 {
		maxSizeMB = 10
	}
	if maxBackups < 0 {
		maxBackups = 0
	}
	if maxAgeDays < 0 {
		maxAgeDays = 0
	}

	dw := &dailyRotatingFileWriter{
		baseDir:    baseDir,
		fileName:   fileName,
		maxSizeMB:  maxSizeMB,
		maxBackups: maxBackups,
		maxAgeDays: maxAgeDays,
		nowFn:      time.Now,
	}
	if err := dw.ensureDayLocked(dw.nowFn()); err != nil {
		return nil, err
	}
	return dw, nil
}

func (d *dailyRotatingFileWriter) ensureDayLocked(now time.Time) error {
	day := now.Format("2006-01-02")
	if d.active != nil && d.currentDate == day {
		return nil
	}
	if d.active != nil {
		_ = d.active.Close()
		d.active = nil
	}
	dayPath := filepath.Join(d.baseDir, day, d.fileName)
	rw, err := newRotatingFileWriter(dayPath, d.maxSizeMB, d.maxBackups)
	if err != nil {
		return err
	}
	d.active = rw
	d.currentDate = day
	if d.maxAgeDays > 0 {
		pruneOldDailyDirs(d.baseDir, now, d.maxAgeDays)
	}
	return nil
}

func (d *dailyRotatingFileWriter) Write(p []byte) (int, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.closed {
		return 0, os.ErrClosed
	}
	if err := d.ensureDayLocked(d.nowFn()); err != nil {
		return 0, err
	}
	return d.active.Write(p)
}

func (d *dailyRotatingFileWriter) Close() error {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.closed = true
	if d.active == nil {
		return nil
	}
	err := d.active.Close()
	d.active = nil
	return err
}

func pruneOldDailyDirs(baseDir string, now time.Time, maxAgeDays int) {
	if maxAgeDays <= 0 {
		return
	}
	entries, err := os.ReadDir(baseDir)
	if err != nil {
		return
	}
	cutoff := now.AddDate(0, 0, -maxAgeDays).Format("2006-01-02")
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		name := entry.Name()
		if !dateDirPattern.MatchString(name) {
			continue
		}
		if name < cutoff {
			_ = os.RemoveAll(filepath.Join(baseDir, name))
		}
	}
}

// rotatingFileWriter is a concurrency-safe io.WriteCloser that rotates the log file
// once its size exceeds maxBytes, keeping up to maxBackups historical files (.1 .. .N).
type rotatingFileWriter struct {
	mu         sync.Mutex
	path       string
	maxBytes   int64
	maxBackups int
	file       *os.File
	size       int64
	closed     bool
}

func newRotatingFileWriter(path string, maxSizeMB, maxBackups int) (*rotatingFileWriter, error) {
	if maxSizeMB <= 0 {
		maxSizeMB = 10
	}
	if maxBackups < 0 {
		maxBackups = 0
	}

	dir := filepath.Dir(path)
	if dir != "" && dir != "." {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return nil, fmt.Errorf("create log directory %q: %w", dir, err)
		}
	}

	rw := &rotatingFileWriter{
		path:       path,
		maxBytes:   int64(maxSizeMB) * 1024 * 1024,
		maxBackups: maxBackups,
	}
	if err := rw.openExistingOrNew(); err != nil {
		return nil, err
	}
	return rw, nil
}

func (w *rotatingFileWriter) openExistingOrNew() error {
	f, err := os.OpenFile(w.path, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if err != nil {
		return fmt.Errorf("open log file %q: %w", w.path, err)
	}
	info, err := f.Stat()
	if err != nil {
		_ = f.Close()
		return fmt.Errorf("stat log file %q: %w", w.path, err)
	}
	w.file = f
	w.size = info.Size()
	return nil
}

func (w *rotatingFileWriter) Write(p []byte) (int, error) {
	w.mu.Lock()
	defer w.mu.Unlock()

	if w.closed {
		return 0, os.ErrClosed
	}

	if w.file == nil {
		if err := w.openExistingOrNew(); err != nil {
			return 0, err
		}
	}

	if w.maxBytes > 0 && w.size+int64(len(p)) > w.maxBytes && w.size > 0 {
		if err := w.rotateLocked(); err != nil {
			return 0, err
		}
	}

	n, err := w.file.Write(p)
	w.size += int64(n)
	return n, err
}

func (w *rotatingFileWriter) rotateLocked() error {
	if w.file != nil {
		_ = w.file.Close()
		w.file = nil
	}

	if w.maxBackups == 0 {
		_ = os.Remove(w.path)
	} else {
		oldest := fmt.Sprintf("%s.%d", w.path, w.maxBackups)
		_ = os.Remove(oldest)
		for i := w.maxBackups - 1; i >= 1; i-- {
			src := fmt.Sprintf("%s.%d", w.path, i)
			dst := fmt.Sprintf("%s.%d", w.path, i+1)
			if _, err := os.Stat(src); err == nil {
				_ = os.Rename(src, dst)
			}
		}
		_ = os.Rename(w.path, fmt.Sprintf("%s.1", w.path))
	}

	return w.openExistingOrNew()
}

func (w *rotatingFileWriter) Close() error {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.closed = true
	if w.file == nil {
		return nil
	}
	err := w.file.Close()
	w.file = nil
	if errors.Is(err, os.ErrClosed) {
		return nil
	}
	return err
}
