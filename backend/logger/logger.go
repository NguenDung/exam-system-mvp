package logger

import (
	"context"
	"fmt"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

// Options configures the application slog.Logger.
type Options struct {
	Level         string    // debug | info | warn | error
	Format        string    // json | text
	FilePath      string    // optional path to append/rotate log file alongside stdout
	MaxSizeMB     int       // max file size in MB before rotation (default 10)
	MaxBackups    int       // max rotated backup files to retain (default 5)
	ExtraWriter   io.Writer // optional additional writer (primarily for tests)
	DisableStdout bool      // when true, omits os.Stdout (useful in tests)
}

// New constructs a trace-aware *slog.Logger that writes simultaneously to os.Stdout
// (unless DisableStdout is true) and, when FilePath is configured, to a size-rotated log file.
// The returned closeFn flushes/closes the log file handle and is always safe to call.
func New(opts Options) (*slog.Logger, func() error, error) {
	writers := make([]io.Writer, 0, 3)
	if !opts.DisableStdout {
		writers = append(writers, os.Stdout)
	}

	var rotFile *rotatingFileWriter
	if strings.TrimSpace(opts.FilePath) != "" {
		var err error
		rotFile, err = newRotatingFileWriter(opts.FilePath, opts.MaxSizeMB, opts.MaxBackups)
		if err != nil {
			return nil, func() error { return nil }, err
		}
		writers = append(writers, rotFile)
	}

	if opts.ExtraWriter != nil {
		writers = append(writers, opts.ExtraWriter)
	}

	var w io.Writer = io.Discard
	switch len(writers) {
	case 1:
		w = writers[0]
	default:
		if len(writers) > 1 {
			w = io.MultiWriter(writers...)
		}
	}

	l := NewFromWriter(opts.Level, opts.Format, w)
	closeFn := func() error {
		if rotFile != nil {
			return rotFile.Close()
		}
		return nil
	}
	return l, closeFn, nil
}

// NewFromWriter constructs a trace-aware *slog.Logger writing to w (defaults to os.Stdout).
func NewFromWriter(level, format string, w io.Writer) *slog.Logger {
	if w == nil {
		w = os.Stdout
	}
	handlerOpts := &slog.HandlerOptions{
		Level: ParseLevel(level),
	}
	var base slog.Handler
	if strings.EqualFold(strings.TrimSpace(format), "text") {
		base = slog.NewTextHandler(w, handlerOpts)
	} else {
		base = slog.NewJSONHandler(w, handlerOpts)
	}
	return slog.New(&traceHandler{next: base})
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

// traceHandler automatically enriches every slog record with trace_id from ctx
// whenever ctx carries one and the record does not already include trace_id.
type traceHandler struct {
	next slog.Handler
}

func (h *traceHandler) Enabled(ctx context.Context, level slog.Level) bool {
	return h.next.Enabled(ctx, level)
}

func (h *traceHandler) Handle(ctx context.Context, r slog.Record) error {
	if traceID := TraceIDFromContext(ctx); traceID != "" {
		hasTraceID := false
		r.Attrs(func(a slog.Attr) bool {
			if a.Key == "trace_id" {
				hasTraceID = true
				return false
			}
			return true
		})
		if !hasTraceID {
			r = r.Clone()
			r.AddAttrs(slog.String("trace_id", traceID))
		}
	}
	return h.next.Handle(ctx, r)
}

func (h *traceHandler) WithAttrs(attrs []slog.Attr) slog.Handler {
	return &traceHandler{next: h.next.WithAttrs(attrs)}
}

func (h *traceHandler) WithGroup(name string) slog.Handler {
	return &traceHandler{next: h.next.WithGroup(name)}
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
	return err
}
